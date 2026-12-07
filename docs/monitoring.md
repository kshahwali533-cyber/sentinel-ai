# Sentinel AI Continuous Monitoring (Beta)

## Current beta behavior

- Only authenticated users can manage monitoring.
- Add only a public HTTPS domain that you own or are authorized to manage.
- Ownership can be verified with either a DNS TXT record at `_sentinel-ai-verification.<domain>` or a plain-text HTTPS file at `/.well-known/sentinel-ai-verification.txt`.
- HTTPS file verification uses DNS-resolution checks, pinned public-IP requests, HTTPS-only transport, no redirects, a strict text/plain response, and a 512-byte response limit to prevent SSRF and redirect-based verification bypasses.
- The file must contain exactly `sentinel-ai-verification=<per-site-token>`; upload it only to the website being verified. A Vercel-provided hostname does not automatically grant control over other websites.
- The beta currently allows up to five monitored domains per account.
- Verified domains are scheduled for security scans every 15 minutes, aligned to UTC quarter-hour boundaries.
- The Supabase Cron worker claims at most three due sites per run and invokes the existing SSRF-safe `/api/scan` endpoint.
- The first successful scan establishes a baseline. Later scans create an in-app alert when a new warning appears, risk worsens, or the score drops by at least ten points.
- Users can pause, resume, remove monitored domains, and mark alerts as read.
- Scan runs and alerts are visible only to their owner through RLS-protected reads.
- This is periodic monitoring, not instantaneous real-time detection.

## Alert delivery

- In-app alerts are the source of truth.
- Gmail API OAuth delivery is integrated in the monitoring worker but disabled by default.
- Email sends only when `SENTINEL_MONITORING_EMAIL_ENABLED=true`, the Gmail OAuth variables are valid, and `SENTINEL_ALERT_EMAIL_TO` is explicitly configured.
- The worker sends only after alert, site, and run persistence succeeds. Email failure does not undo a scan or its in-app alert.
- Delivery is best-effort and not retried automatically to avoid duplicate messages. A failed/interrupted email remains visible as an in-app alert.
- Google OAuth credentials must remain server-side. Never use a Gmail password or App Password.

## Required server configuration

Set these only in the appropriate server-side environment:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`

For optional Gmail notifications, see [Gmail OAuth email delivery](./gmail-oauth-email-delivery.md). Do not enable Production email until the owner has completed Google OAuth consent and a non-production test has been confirmed.

## Operational safety

- Never bypass scanner DNS pinning or public-IP checks.
- The database claim function is executable only by `service_role`.
- Browser roles have SELECT-only access; writes go through authenticated server APIs.
- Do not describe the product as launch-ready until remaining backup/restore, live monitoring, domain ownership, and release gates are verified.
