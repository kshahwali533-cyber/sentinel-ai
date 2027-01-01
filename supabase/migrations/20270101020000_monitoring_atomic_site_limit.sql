-- Enforce the five-site beta entitlement under a per-owner transaction lock.
-- The count and insert must be serialized so concurrent requests cannot exceed the cap.
create or replace function public.create_monitoring_site_with_limit(
  p_user_id uuid,
  p_url text,
  p_hostname text,
  p_verification_token text,
  p_limit integer default 5
)
returns table (
  id uuid,
  url text,
  hostname text,
  status text,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  effective_limit integer := least(greatest(coalesce(p_limit, 5), 1), 5);
  existing_count integer;
begin
  if p_user_id is null
     or p_url is null or pg_catalog.char_length(p_url) not between 8 and 2048
     or p_hostname is null or pg_catalog.char_length(p_hostname) not between 1 and 253
     or p_verification_token is null or pg_catalog.char_length(p_verification_token) not between 32 and 128 then
    raise exception 'MONITORING_SITE_INPUT_INVALID' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select pg_catalog.count(*)::integer
    into existing_count
    from public.monitoring_sites as sites
   where sites.user_id = p_user_id;

  if existing_count >= effective_limit then
    return;
  end if;

  return query
    insert into public.monitoring_sites (
      user_id, url, hostname, verification_token, status
    )
    values (
      p_user_id, p_url, p_hostname, p_verification_token, 'pending'
    )
    returning monitoring_sites.id,
              monitoring_sites.url,
              monitoring_sites.hostname,
              monitoring_sites.status,
              monitoring_sites.created_at;
end;
$function$;

revoke all on function public.create_monitoring_site_with_limit(uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.create_monitoring_site_with_limit(uuid, text, text, text, integer)
  to service_role;
