-- Allow the trusted server-side service role to ingest and read privacy-minimized
-- product analytics events. Direct client access remains revoked and blocked by RLS.
GRANT INSERT, SELECT ON TABLE public.product_events TO service_role;
