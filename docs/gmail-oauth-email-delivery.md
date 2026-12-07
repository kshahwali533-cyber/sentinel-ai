# Gmail API OAuth email delivery — preparation

Status: **Draft technical adapter and mocked unit tests only. Not connected to monitoring, not configured in Vercel, and no email has been sent.**

The intended sender is the existing project Gmail account `kshahwali533@gmail.com`. This adapter uses the Gmail API with OAuth 2.0 refresh tokens; it does not use a Gmail password or an App Password.

## Server-only Vercel environment variables

Only configure these after the project owner completes Google OAuth setup and approves a test send:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`
- `SENTINEL_GMAIL_FROM` — must match the Google account that granted the OAuth permission.

Never commit these values, put them in browser code, prefix them with `NEXT_PUBLIC_`, or paste them into chat/issues. Store them as encrypted server-side Vercel environment secrets. Do not configure Production until a separate approval is given.

## Google OAuth requirements

1. In Google Cloud Console, create/select a project and enable the Gmail API.
2. Configure the OAuth consent screen for the intended account and add the minimum scope `https://www.googleapis.com/auth/gmail.send`.
3. Create an OAuth client suitable for a server-side web application and configure its exact redirect URI.
4. Complete the authorization-code flow with offline access and obtain a refresh token for the intended sender account.
5. Review Google's OAuth publishing, test-user, token-expiry, and verification requirements before relying on unattended delivery. A refresh token issued while an app is in Testing may expire after seven days; do not treat that setup as production-ready.
6. Keep the refresh token and client secret private. If Google requires verification or a publishing decision, stop and review before proceeding.

The owner must perform Google account consent and any identity checks personally. The assistant must never request the Google password, OTP, client secret, or refresh token in chat.

## Implementation contract

`api/_lib/gmail-oauth-delivery.js` exports a small server-side sender:
- refreshes an access token over HTTPS;
- caches it only in the running process until shortly before expiry;
- sends plain-text MIME messages through `users.messages.send`;
- rejects invalid addresses, CR/LF header injection, empty/oversized bodies, and incomplete configuration;
- emits fixed error codes rather than logging provider response bodies or credentials.

The current code is deliberately not wired to the monitoring worker. No external message can be sent merely by merging this adapter. A later change must add explicit recipient policy, rate limits, deduplication/idempotency, safe alert templates, and tests before integration.

## Validation and release gates

- Unit tests use mocked Google token and Gmail API responses; they do not contact Google.
- Real delivery is unverified until an owner-approved test recipient receives a test message.
- No Production secrets, live account settings, or Supabase data are changed by this preparation.
- Do not enable automated monitoring email until OAuth token lifecycle, recipient ownership, alert deduplication, and user opt-in are verified.
