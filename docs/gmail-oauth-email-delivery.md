# Gmail API OAuth email delivery

Status: **Draft adapter plus per-user consent controls. The sender is not connected to the monitoring worker, no OAuth credentials are configured, and no email has been sent.**

This change prepares a server-side Gmail API OAuth sender and unit tests for the provider adapter. Monitoring continues to use in-app alerts as its source of truth. No email recipient is selected by this code.

## Why delivery is not enabled

A single global `SENTINEL_ALERT_EMAIL_TO` recipient is not safe for a multi-user monitoring product; that integration was removed. PR #117 now implements per-user consent in server-managed Supabase `app_metadata` (default off, verified-email requirement, consent/disable timestamps, and a consent version), an account-level disable control, and an owner-ID-only recipient resolver. Unit and isolated Supabase Auth tests cover multi-account separation. The sender remains disconnected until owner-led OAuth consent and a non-production real-inbox test are completed.

## Server-only OAuth configuration (not yet configured)

Potential server-side variables, only after owner-led OAuth consent and a separate approval:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`
- `SENTINEL_GMAIL_FROM`
- `SENTINEL_UNSUBSCRIBE_SECRET` (at least 32 random bytes; server-only)
- `SENTINEL_PUBLIC_URL` (canonical HTTPS production origin; defaults to `https://project-3jyda.vercel.app`)

Never commit credentials, expose them in browser code, prefix them with `NEXT_PUBLIC_`, or paste passwords, OTPs, client secrets, or refresh tokens into chat. Do not enable Production delivery from this draft.

## One-click unsubscribe

The signed unsubscribe route is implemented at `GET/POST /api/monitoring?action=unsubscribe_email`. GET displays a confirmation page and does not unsubscribe automatically; the form submits POST. Gmail's one-click POST is also accepted. Every Gmail message must include both `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers plus a visible unsubscribe URL. The sender refuses to send if a valid HTTPS unsubscribe URL is not supplied. Tokens are HMAC-SHA256 signed, bound to one Auth user ID, expire after one year, and only disable that user's server-managed email preference. Unit tests cover signature, tampering, expiry, and HTTPS origin validation; isolated Supabase Auth E2E covers the actual disable operation.

Before any future sender integration, the owner must generate a random secret of at least 32 bytes and set `SENTINEL_UNSUBSCRIBE_SECRET` and the canonical HTTPS `SENTINEL_PUBLIC_URL` privately in Vercel. Do not paste the secret into ChatGPT or commit it to GitHub. The Gmail sender remains disconnected until the separate OAuth and real-inbox checks are completed.

## Google OAuth owner steps

1. Enable Gmail API in the intended Google Cloud project.
2. Configure the consent screen with the minimum `gmail.send` scope.
3. Create the OAuth client and configure its exact redirect URI.
4. Complete authorization and obtain offline access privately.
5. Review test-user, publishing, verification, and refresh-token expiry requirements.
6. The owner performs all account identity checks and consent personally.

## Validation and release gates

- Adapter tests mock Google endpoints; they do not contact Google or send real messages.
- Real OAuth consent, token refresh under the owner's account, sender authorization, and inbox delivery remain unverified.
- Per-user verified preferences, owner-scoped isolation, and signed one-click unsubscribe are implemented and covered by unit plus isolated Auth E2E tests. Real OAuth consent and real inbox delivery remain open.
- No live Supabase schema/data, Google account settings, Vercel environment variables, or Production deployment are changed by this Draft.
