-- Enforce the three-workspace beta limit atomically.
-- The advisory transaction lock serializes creation attempts for the same user,
-- preventing concurrent requests from both claiming the final available slot.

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
  existing_workspace_count bigint;
begin
  if p_user_id is null
     or p_name is null
     or char_length(trim(p_name)) not between 2 and 100
     or p_slug is null
     or p_slug !~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$' then
    raise exception 'INVALID_ORGANIZATION';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select count(*) into existing_workspace_count
  from public.organization_members
  where user_id = p_user_id;

  if existing_workspace_count >= 3 then
    raise exception 'WORKSPACE_LIMIT_REACHED';
  end if;

  insert into public.organizations (name, slug, created_by)
  values (trim(p_name), p_slug, p_user_id)
  returning * into created;

  insert into public.organization_members (organization_id, user_id, role)
  values (created.id, p_user_id, 'owner');

  insert into public.organization_audit_events (organization_id, actor_user_id, event_type)
  values (created.id, p_user_id, 'organization.created');

  return created;
end;
$function$;

revoke all on function public.create_organization_with_owner(uuid,text,text) from public, anon, authenticated;
grant execute on function public.create_organization_with_owner(uuid,text,text) to service_role;
