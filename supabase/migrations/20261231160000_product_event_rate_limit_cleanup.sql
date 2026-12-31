-- Keep the shared product-event IP limiter bounded without storing raw event payloads.
create index if not exists intelligence_rate_limits_updated_at_idx
  on public.intelligence_rate_limits (updated_at);

select cron.schedule(
  'sentinel-intelligence-rate-limit-cleanup',
  '*/15 * * * *',
  $job$
    delete from public.intelligence_rate_limits
    where updated_at < pg_catalog.now() - interval '23 hours 45 minutes';
  $job$
);
