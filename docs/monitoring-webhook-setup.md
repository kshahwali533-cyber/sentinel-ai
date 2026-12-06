# Monitoring alert webhook

Sentinel AI can optionally deliver persisted monitoring alerts to an operator-managed HTTPS webhook. In-app alert persistence remains the source of truth; webhook delivery failure does not erase an alert or mark a successful scan as failed.

## Vercel environment variables

Configure both values only in the Vercel project settings, never in Git or a pull request:

- `MONITORING_ALERT_WEBHOOK_URL`: the provider's HTTPS webhook URL.
- `MONITORING_ALERT_WEBHOOK_SECRET`: optional bearer token expected by the receiving endpoint.

Use Preview first with a test-only endpoint. Add Production values only after the endpoint is verified and explicitly approved by the project owner. Do not use a URL that redirects; Sentinel sends directly to the configured HTTPS host and treats non-2xx responses as delivery failures.

## Delivery safeguards

- HTTPS only; credentials embedded in the URL, IP literals, non-standard ports, and local/test hostnames are rejected.
- DNS is resolved before delivery; if any returned address is not public, the request is blocked.
- The HTTPS request connects to the validated IP through the pinned transport, preserving TLS hostname verification.
- Redirects are not followed. A non-2xx response is recorded as a notification failure in the worker summary.
- The payload contains alert metadata and internal site/run identifiers only; it does not include scan response bodies, verification tokens, or account credentials.

## Payload shape

```json
{
  "event": "monitoring.alert",
  "alert_type": "security_posture_changed",
  "severity": "medium",
  "title": "Website security posture changed",
  "message": "Risk level worsened from Low to Medium",
  "site_id": "internal-site-id",
  "run_id": "internal-run-id",
  "occurred_at": "2026-12-04T12:00:00.000Z"
}
```

## Release status

The delivery transport and isolated tests are in the release-candidate branch. External delivery is **not configured or verified** until an operator supplies a real provider URL and secret in Vercel and confirms a successful test delivery. Keep this feature described as optional until that evidence exists.
