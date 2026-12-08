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
- Gmail API OAuth is a **standalone draft sender adapter only**; it is not imported or called by the monitoring worker.
- Monitoring sends **no email**. There is no global recipient setting and no email-delivery environment flag is supported by this release candidate.
- In-app alerts remain the only notification channel implemented by the monitoring worker; optional webhook delivery is separately configured and is not email.
- Per-user email preference is implemented in server-managed Supabase Auth `app_metadata`: it is off by default, opt-in requires the account's confirmed email, and the latest consent/disable timestamps plus a consent version are recorded.
- Users can review and disable their preference from the Monitoring panel. The API updates only the authenticated user's Auth record; the browser cannot supply a recipient address or owner ID.
- The owner-scoped recipient resolver looks up only the monitoring site's trusted owner ID and returns an address only when that exact account has a confirmed email and current opt-in. It ignores user-editable `user_metadata`.
- The Gmail sender adapter remains disconnected from the monitoring worker. Monitoring sends no email; in-app alerts remain the source of truth.
- Before any future sender connection, require owner-led OAuth consent, an isolated real-inbox test, and a direct unsubscribe path in every email. Never use a Gmail password or App Password.
- Supabase documents that `app_metadata` is server-managed while `user_metadata` is user-editable: https://supabase.com/docs/guides/auth/managing-user-data. Only the small consent state is stored there; no email address or secret is stored in metadata.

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
