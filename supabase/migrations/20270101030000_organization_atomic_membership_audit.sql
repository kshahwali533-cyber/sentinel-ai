-- Enforce the three-workspace-per-account beta cap under a user lock.
create or replace function public.create_organization_with_owner(
  p_user_id uuid,
  p_name text,
  p_slug text
)
returns public.organizations
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  created public.organizations;
  existing_count integer;
begin
  if p_user_id is null
     or p_name is null
     or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 2 and 100
     or p_slug is null
     or p_slug !~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$' then
    raise exception 'INVALID_ORGANIZATION' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select pg_catalog.count(*)::integer into existing_count
    from public.organization_members
   where user_id = p_user_id;
  if existing_count >= 3 then
    raise exception 'ORGANIZATION_WORKSPACE_LIMIT_REACHED' using errcode = '23514';
  end if;

  insert into public.organizations (name, slug, created_by)
  values (pg_catalog.btrim(p_name), p_slug, p_user_id)
  returning * into created;

  insert into public.organization_members (organization_id, user_id, role)
  values (created.id, p_user_id, 'owner');

  insert into public.organization_audit_events (organization_id, actor_user_id, event_type)
  values (created.id, p_user_id, 'organization.created');

  return created;
end;
$function$;

-- Serialize workspace membership mutations and persist their audit events
-- in the same transaction. The server API is the only caller.
create or replace function public.mutate_organization_with_event(
  p_action text,
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid default null,
  p_role text default null,
  p_email text default null,
  p_invitation_id uuid default null,
  p_token_hash text default null,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  actor_role text;
  target_role text;
  allow_invites boolean;
  member_count integer;
  pending_invite_count integer;
  created_invitation public.organization_invitations;
  changed_member public.organization_members;
  removed_id uuid;
begin
  if p_action is null
     or p_action not in ('invite', 'change_role', 'remove_member', 'revoke_invitation')
     or p_organization_id is null
     or p_actor_user_id is null then
    raise exception 'INVALID_ORGANIZATION_ACTION' using errcode = '22023';
  end if;

  -- One lock serializes member/invitation caps and fixes the lock order:
  -- organization -> member/invitation row -> audit event.
  perform 1
    from public.organizations
   where id = p_organization_id
   for update;
  if not found then
    raise exception 'ORGANIZATION_NOT_FOUND' using errcode = 'P0002';
  end if;

  select role into actor_role
    from public.organization_members
   where organization_id = p_organization_id
     and user_id = p_actor_user_id
   for update;
  if actor_role is null then
    raise exception 'ORGANIZATION_MEMBERSHIP_REQUIRED' using errcode = '42501';
  end if;

  if p_action = 'invite' then
    if actor_role not in ('owner', 'admin') then
      raise exception 'INVITE_ROLE_FORBIDDEN' using errcode = '42501';
    end if;
    if p_role is null
       or p_role not in ('admin', 'member', 'analyst')
       or (actor_role = 'admin' and p_role = 'admin') then
      raise exception 'INVITE_ROLE_FORBIDDEN' using errcode = '42501';
    end if;
    if p_email is null or char_length(p_email) > 254
       or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
       or p_expires_at is null
       or p_expires_at <= pg_catalog.now()
       or p_expires_at > pg_catalog.now() + interval '8 days' then
      raise exception 'INVITATION_INPUT_INVALID' using errcode = '22023';
    end if;

    select coalesce(allow_member_invites, true) into allow_invites
      from public.organization_policies
     where organization_id = p_organization_id;
    if not coalesce(allow_invites, true) then
      raise exception 'INVITATIONS_DISABLED' using errcode = '42501';
    end if;

    if exists (
      select 1 from public.organization_invitations
       where organization_id = p_organization_id
         and lower(email) = lower(p_email)
         and accepted_at is null
         and expires_at > pg_catalog.now()
    ) then
      raise exception 'INVITATION_ALREADY_PENDING' using errcode = '23505';
    end if;

    select count(*)::integer into member_count
      from public.organization_members
     where organization_id = p_organization_id;
    select count(*)::integer into pending_invite_count
      from public.organization_invitations
     where organization_id = p_organization_id
       and accepted_at is null
       and expires_at > pg_catalog.now();
    if member_count >= 20 or pending_invite_count >= 10 then
      raise exception 'ORGANIZATION_BETA_LIMIT_REACHED' using errcode = '23514';
    end if;

    insert into public.organization_invitations (
      organization_id, email, role, token_hash, invited_by, expires_at
    )
    values (
      p_organization_id, lower(p_email), p_role, p_token_hash, p_actor_user_id, p_expires_at
    )
    returning * into created_invitation;

    insert into public.organization_audit_events (
      organization_id, actor_user_id, event_type, details
    )
    values (
      p_organization_id, p_actor_user_id, 'member.invited',
      pg_catalog.jsonb_build_object('email', lower(p_email), 'role', p_role)
    );

    return pg_catalog.jsonb_build_object(
      'id', created_invitation.id,
      'email', created_invitation.email,
      'role', created_invitation.role,
      'expires_at', created_invitation.expires_at,
      'created_at', created_invitation.created_at
    );
  elsif p_action = 'change_role' then
    if actor_role <> 'owner' then
      raise exception 'ROLE_CHANGE_FORBIDDEN' using errcode = '42501';
    end if;
    if p_target_user_id is null
       or p_role is null
       or p_role not in ('admin', 'member', 'analyst') then
      raise exception 'ROLE_CHANGE_INPUT_INVALID' using errcode = '22023';
    end if;

    select role into target_role
      from public.organization_members
     where organization_id = p_organization_id
       and user_id = p_target_user_id
     for update;
    if target_role is null or target_role = 'owner' then
      raise exception 'TARGET_MEMBER_NOT_FOUND' using errcode = 'P0002';
    end if;

    update public.organization_members
       set role = p_role
     where organization_id = p_organization_id
       and user_id = p_target_user_id
    returning * into changed_member;

    insert into public.organization_audit_events (
      organization_id, actor_user_id, event_type, target_user_id, details
    )
    values (
      p_organization_id, p_actor_user_id, 'member.role_changed',
      p_target_user_id, pg_catalog.jsonb_build_object('role', p_role)
    );

    return pg_catalog.jsonb_build_object('user_id', changed_member.user_id, 'role', changed_member.role);
  elsif p_action = 'remove_member' then
    if actor_role not in ('owner', 'admin') or p_target_user_id is null then
      raise exception 'MEMBER_REMOVAL_FORBIDDEN' using errcode = '42501';
    end if;
    if actor_role = 'owner' and p_target_user_id = p_actor_user_id then
      raise exception 'OWNER_CANNOT_REMOVE_SELF' using errcode = '42501';
    end if;

    select role into target_role
      from public.organization_members
     where organization_id = p_organization_id
       and user_id = p_target_user_id
     for update;
    if target_role is null or target_role = 'owner'
       or (actor_role = 'admin' and target_role = 'admin') then
      raise exception 'TARGET_MEMBER_NOT_REMOVABLE' using errcode = 'P0002';
    end if;

    delete from public.organization_members
     where organization_id = p_organization_id
       and user_id = p_target_user_id
    returning user_id into removed_id;

    insert into public.organization_audit_events (
      organization_id, actor_user_id, event_type, target_user_id
    )
    values (p_organization_id, p_actor_user_id, 'member.removed', removed_id);

    return pg_catalog.jsonb_build_object('removed', true);
  elsif p_action = 'revoke_invitation' then
    if actor_role not in ('owner', 'admin') or p_invitation_id is null then
      raise exception 'INVITATION_REVOCATION_FORBIDDEN' using errcode = '42501';
    end if;

    delete from public.organization_invitations
     where id = p_invitation_id
       and organization_id = p_organization_id
       and accepted_at is null
    returning id into removed_id;
    if removed_id is null then
      raise exception 'PENDING_INVITATION_NOT_FOUND' using errcode = 'P0002';
    end if;

    insert into public.organization_audit_events (
      organization_id, actor_user_id, event_type
    )
    values (p_organization_id, p_actor_user_id, 'member.invitation_revoked');

    return pg_catalog.jsonb_build_object('revoked', true);
  end if;

  raise exception 'UNSUPPORTED_ORGANIZATION_ACTION' using errcode = '22023';
end;
$function$;

-- Acceptance also serializes against invitation creation and other acceptances,
-- and enforces the member cap at the point membership is granted.
create or replace function public.accept_organization_invitation(
  p_user_id uuid,
  p_email text,
  p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  invite public.organization_invitations;
  invite_org_id uuid;
  member_count integer;
begin
  if p_user_id is null or p_email is null or p_token_hash is null
     or p_token_hash !~ '^[a-f0-9]{64}

  select organization_id into invite_org_id
    from public.organization_invitations
   where token_hash = p_token_hash
     and lower(email) = lower(p_email)
     and accepted_at is null
     and expires_at > pg_catalog.now();
  if invite_org_id is null then
    raise exception 'INVITATION_INVALID_OR_EXPIRED' using errcode = 'P0002';
  end if;

  perform 1 from public.organizations where id = invite_org_id for update;
  if not found then
    raise exception 'ORGANIZATION_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into invite
    from public.organization_invitations
   where token_hash = p_token_hash
     and lower(email) = lower(p_email)
     and accepted_at is null
     and expires_at > pg_catalog.now()
   for update;
  if not found then
    raise exception 'INVITATION_INVALID_OR_EXPIRED' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.organization_members
     where organization_id = invite.organization_id
       and user_id = p_user_id
  ) then
    raise exception 'USER_ALREADY_IN_ORGANIZATION' using errcode = '23505';
  end if;

  select count(*)::integer into member_count
    from public.organization_members
   where organization_id = invite.organization_id;
  if member_count >= 20 then
    raise exception 'ORGANIZATION_MEMBER_LIMIT_REACHED' using errcode = '23514';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (invite.organization_id, p_user_id, invite.role)
  on conflict (organization_id, user_id) do nothing;

  update public.organization_invitations
     set accepted_at = pg_catalog.now()
   where id = invite.id;

  insert into public.organization_audit_events (organization_id, actor_user_id, event_type)
  values (invite.organization_id, p_user_id, 'member.invitation_accepted');

  return invite.organization_id;
end;
$function$;

revoke all on function public.mutate_organization_with_event(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.mutate_organization_with_event(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz)
  to service_role;
revoke all on function public.accept_organization_invitation(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.accept_organization_invitation(uuid,text,text)
  to service_role;
 then
    raise exception 'INVALID_INVITATION' using errcode = '22023';
  end if;

  select organization_id into invite_org_id
    from public.organization_invitations
   where token_hash = p_token_hash
     and lower(email) = lower(p_email)
     and accepted_at is null
     and expires_at > pg_catalog.now();
  if invite_org_id is null then
    raise exception 'INVITATION_INVALID_OR_EXPIRED' using errcode = 'P0002';
  end if;

  perform 1 from public.organizations where id = invite_org_id for update;
  if not found then
    raise exception 'ORGANIZATION_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into invite
    from public.organization_invitations
   where token_hash = p_token_hash
     and lower(email) = lower(p_email)
     and accepted_at is null
     and expires_at > pg_catalog.now()
   for update;
  if not found then
    raise exception 'INVITATION_INVALID_OR_EXPIRED' using errcode = 'P0002';
  end if;

  select count(*)::integer into member_count
    from public.organization_members
   where organization_id = invite.organization_id;
  if member_count >= 20 then
    raise exception 'ORGANIZATION_MEMBER_LIMIT_REACHED' using errcode = '23514';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (invite.organization_id, p_user_id, invite.role)
  on conflict (organization_id, user_id) do nothing;

  update public.organization_invitations
     set accepted_at = pg_catalog.now()
   where id = invite.id;

  insert into public.organization_audit_events (organization_id, actor_user_id, event_type)
  values (invite.organization_id, p_user_id, 'member.invitation_accepted');

  return invite.organization_id;
end;
$function$;

revoke all on function public.mutate_organization_with_event(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.mutate_organization_with_event(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz)
  to service_role;
revoke all on function public.accept_organization_invitation(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.accept_organization_invitation(uuid,text,text)
  to service_role;
