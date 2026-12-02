-- Disposable local Supabase fixture for account-data and monitoring-alert E2E.
-- This schema is created only inside the ephemeral GitHub Actions Supabase stack.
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
create policy "E2E users read own scan history"
  on public.scan_history for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "E2E users insert own scan history"
  on public.scan_history for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "E2E users delete own scan history"
  on public.scan_history for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.monitoring_sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  hostname text not null,
  verification_token text not null,
  verified_at timestamptz,
  status text not null default 'pending',
  scan_interval_days smallint not null default 1,
  scan_interval_minutes smallint not null default 15,
  next_scan_at timestamptz,
  last_scan_at timestamptz,
  last_score smallint,
  last_risk_level text,
  last_result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.monitoring_runs (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.monitoring_sites(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null,
  score smallint,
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
  severity text not null,
  title text not null,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.monitoring_sites enable row level security;
alter table public.monitoring_runs enable row level security;
alter table public.monitoring_alerts enable row level security;
revoke all on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts from anon, authenticated;
grant select on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts to authenticated;
grant all on public.monitoring_sites, public.monitoring_runs, public.monitoring_alerts to service_role;
create policy "E2E owners read monitored sites"
  on public.monitoring_sites for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "E2E owners read monitoring runs"
  on public.monitoring_runs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "E2E owners read monitoring alerts"
  on public.monitoring_alerts for select to authenticated
  using ((select auth.uid()) = user_id);
