# Gmail API OAuth email delivery

Status: **Integrated into the monitoring worker behind an explicit opt-in flag. Draft-only; no Google OAuth credentials are configured, no real email has been sent, and Production is not enabled.**

The intended sender and notification recipient is the existing project Gmail account `kshahwali533@gmail.com`. The implementation uses Gmail API OAuth 2.0; it does not use a Gmail password or App Password.

## Server-only Vercel environment variables

Configure these only after the project owner completes Google OAuth consent and privately adds the credentials in Vercel:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`
- `SENTINEL_GMAIL_FROM` — `kshahwali533@gmail.com`
- `SENTINEL_ALERT_EMAIL_TO` — `kshahwali533@gmail.com`
- `SENTINEL_MONITORING_EMAIL_ENABLED` — must be exactly `true` to enable sending; leave unset/false until an owner-approved test is complete.

Keep all credentials server-side and encrypted. Never commit them, expose them in browser code, prefix them with `NEXT_PUBLIC_`, or paste them into chat/issues. Do not enable Production until a separate release decision is made.

## Google OAuth requirements

1. In Google Cloud Console, create/select a project and enable the Gmail API.
2. Configure the OAuth consent screen for the intended account and add only `https://www.googleapis.com/auth/gmail.send`.
3. Create a suitable OAuth client and configure its exact redirect URI.
4. Complete the authorization-code flow with offline access and obtain a refresh token for the intended sender.
5. Review Google's OAuth publishing, test-user, token-expiry, and verification requirements. A refresh token issued while an app is in Testing may expire after seven days; do not treat that setup as unattended production-ready.
6. The owner must perform account consent and identity checks personally. Never share the Google password, OTP, client secret, or refresh token in chat.

## Delivery behavior and safety

- Email delivery is disabled unless `SENTINEL_MONITORING_EMAIL_ENABLED=true`.
- The worker sends only for a newly persisted monitoring alert and only after the monitoring site and run state have both been successfully persisted.
- The recipient is an explicit server-side environment setting; no visitor-provided address is used.
- The email contains a short alert summary and website URL, not credentials or scan secrets.
- Email is best-effort. In-app alerts remain the source of truth; delivery errors do not fail a successful scan.
- Delivery is intentionally not automatically retried. This avoids duplicate email sends if a provider accepted a message but the response was lost. An interruption between persistence and sending can therefore leave the in-app alert without an email; the dashboard remains authoritative.
- The Gmail sender validates addresses and headers, enforces request timeouts, uses a short-lived cached OAuth access token, and does not log provider response bodies or secrets.

## Validation and release gates

- Automated tests mock Google OAuth and Gmail; they do not contact Google or send real messages.
- A real test is unverified until the owner privately configures OAuth, explicitly enables the flag in a non-production environment, and confirms receipt.
- No live Supabase schema/data, Google account settings, Vercel environment variables, or Production deployment are changed by this Draft work.
