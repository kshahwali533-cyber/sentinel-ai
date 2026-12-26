-- Keep shared-asset mutations and their audit records in the same transaction.
-- These functions are server-only; the API verifies the user's Supabase session
-- and the functions independently enforce workspace role, policy, and ownership.

create or replace function public.share_organization_asset(
  p_organization_id uuid,
  p_monitoring_site_id uuid,
  p_actor_user_id uuid
)
returns public.organization_assets
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_role text;
  v_site public.monitoring_sites;
  v_asset public.organization_assets;
begin
  if p_organization_id is null or p_monitoring_site_id is null or p_actor_user_id is null then
    raise exception 'INVALID_ASSET_SHARE_REQUEST';
  end if;

  select m.role into v_role
  from public.organization_members as m
  where m.organization_id = p_organization_id
    and m.user_id = p_actor_user_id;

  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'WORKSPACE_ASSET_ROLE_REQUIRED' using errcode = '42501';
  end if;

  if not coalesce((
    select p.allow_asset_sharing
    from public.organization_policies as p
    where p.organization_id = p_organization_id
  ), true) then
    raise exception 'WORKSPACE_ASSET_SHARING_DISABLED';
  end if;

  select s.* into v_site
  from public.monitoring_sites as s
  where s.id = p_monitoring_site_id
    and s.user_id = p_actor_user_id
    and s.verified_at is not null;

  if not found then
    raise exception 'VERIFIED_MEMBER_ASSET_REQUIRED';
  end if;

  insert into public.organization_assets (
    organization_id, monitoring_site_id, added_by
  ) values (
    p_organization_id, p_monitoring_site_id, p_actor_user_id
  )
  returning * into v_asset;

  insert into public.organization_audit_events (
    organization_id, actor_user_id, target_user_id, event_type, details
  ) values (
    p_organization_id, p_actor_user_id, v_site.user_id,
    'asset.shared', pg_catalog.jsonb_build_object('hostname', v_site.hostname)
  );

  return v_asset;
end;
$function$;

create or replace function public.remove_organization_asset(
  p_organization_id uuid,
  p_asset_id uuid,
  p_actor_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_role text;
  v_target_user_id uuid;
  v_hostname text;
begin
  if p_organization_id is null or p_asset_id is null or p_actor_user_id is null then
    raise exception 'INVALID_ASSET_REMOVE_REQUEST';
  end if;

  select m.role into v_role
  from public.organization_members as m
  where m.organization_id = p_organization_id
    and m.user_id = p_actor_user_id;

  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'WORKSPACE_ASSET_ROLE_REQUIRED' using errcode = '42501';
  end if;

  if not coalesce((
    select p.allow_asset_sharing
    from public.organization_policies as p
    where p.organization_id = p_organization_id
  ), true) then
    raise exception 'WORKSPACE_ASSET_SHARING_DISABLED';
  end if;

  select s.user_id, s.hostname
    into v_target_user_id, v_hostname
  from public.organization_assets as a
  join public.monitoring_sites as s on s.id = a.monitoring_site_id
  where a.id = p_asset_id
    and a.organization_id = p_organization_id
  for update of a;

  if not found then
    return false;
  end if;

  delete from public.organization_assets as a
  where a.id = p_asset_id
    and a.organization_id = p_organization_id;

  insert into public.organization_audit_events (
    organization_id, actor_user_id, target_user_id, event_type, details
  ) values (
    p_organization_id, p_actor_user_id, v_target_user_id,
    'asset.removed', pg_catalog.jsonb_build_object('hostname', v_hostname)
  );

  return true;
end;
$function$;

revoke all on function public.share_organization_asset(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.remove_organization_asset(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.share_organization_asset(uuid, uuid, uuid) to service_role;
grant execute on function public.remove_organization_asset(uuid, uuid, uuid) to service_role;
