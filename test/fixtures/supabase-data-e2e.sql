-- Disposable local Supabase fixture for account-data and monitoring-alert E2E.
-- This fixture mirrors the final monitoring table definitions and access model
-- from the repository migrations. It runs only inside the ephemeral CI stack.
-- scan_history is a minimal isolated fixture because its original table creation
-- predates the checked-in migration set; its RLS rules mirror the hardening migration.

create table public.scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  website text not null,
  security_score smallint not null check (security_score between 0 and 100),
  risk_level text not null,
  scan_id text not null,
  checks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.scan_history enable row level security;
revoke all on public.scan_history from anon;
grant select, insert, delete on public.scan_history to authenticated;
create policy "Users can view own scan history"
  on public.scan_history for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert own scan history"
  on public.scan_history for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can delete own scan history"
  on public.scan_history for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Final schema after 20261114114525 monitoring foundation and
-- 20261115231717 15-minute scheduler migrations.
create table public.monitoring_sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (char_length(url) between 8 and 2048),
  hostname text not null check (char_length(hostname) between 1 and 253),
  verification_token text not null check (char_length(verification_token) between 32 and 128),
  verified_at timestamptz,
  status text not null default 'pending' check (status in ('pending','active','paused')),
  next_scan_at timestamptz,
  last_scan_at timestamptz,
  last_score smallint check (last_score between 0 and 100),
  last_risk_level text,
  last_result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  scan_interval_minutes smallint not null default 15 check (scan_interval_minutes = 15),
  unique (user_id, hostname)
);
create table public.monitoring_runs (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.monitoring_sites(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('running','succeeded','failed')),
  score smallint check (score between 0 and 100),
  risk_level text,
  result jsonb,
  error_code text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.monitoring_alerts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.monitoring_sites(id) on delete cascade,
  run_id uuid references public.monitoring_runs(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_type text not null,
  severity text not null check (severity in ('info','low','medium','high','critical')),
  title text not null check (char_length(title) between 1 and 160),
  message text not null check (char_length(message) between 1 and 2000),
  details jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index monitoring_sites_due_idx
  on public.monitoring_sites (next_scan_at)
  where status = 'active' and verified_at is not null;
create index monitoring_sites_owner_idx
  on public.monitoring_sites (user_id, created_at desc);
create index monitoring_runs_owner_idx
  on public.monitoring_runs (user_id, created_at desc);
create index monitoring_runs_site_idx
  on public.monitoring_runs (site_id, created_at desc);
create index monitoring_alerts_owner_idx
  on public.monitoring_alerts (user_id, is_read, created_at desc);

alter table public.monitoring_sites enable row level security;
alter table public.monitoring_runs enable row level security;
alter table public.monitoring_alerts enable row level security;
revoke all on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts from anon, authenticated;
grant select on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts to authenticated;
grant all on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts to service_role;

create policy "Owners can view monitored sites"
  on public.monitoring_sites for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Owners can view monitoring runs"
  on public.monitoring_runs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Owners can view monitoring alerts"
  on public.monitoring_alerts for select to authenticated
  using ((select auth.uid()) = user_id);
