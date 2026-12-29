# Sentinel AI — Early Access Support & Security Operations Runbook

> **INTERNAL DRAFT — NOT CUSTOMER-FACING.** No support mailbox or response SLA has been verified. Do not promise a response time until a monitored contact and staffing coverage exist.

## 1. Current support readiness

- Support email: **NOT CONFIGURED / OWNER ACTION REQUIRED**
- Security vulnerability contact: **NOT CONFIGURED / OWNER ACTION REQUIRED**
- Incident escalation owner: **NOT FORMALLY ASSIGNED**
- Public status page: **NOT VERIFIED**
- Paid customer support: **NOT AVAILABLE**
- SLA / response-time commitment: **NONE**

Do not advertise support hours, guaranteed response times, 24/7 monitoring, incident response, or remediation.

## 2. Intake fields

When a monitored mailbox is established, collect only what is necessary:
- Requester's account email and preferred reply channel.
- Product area and approximate time of issue (include timezone).
- A concise description and exact error text.
- Browser/device and app version when relevant.
- Affected scan ID or monitoring site identifier (not passwords or tokens).
- Whether the requester owns the target or has written authorization.

Never request passwords, one-time codes, API keys, cookies, private keys, payment-card details, or raw authentication tokens.

## 3. Triage

Classify each report:
- **P0 — Security incident:** suspected account compromise, cross-account data exposure, leaked secret, unauthorized access, or active service abuse.
- **P1 — Service outage / data integrity:** core login, scanning, monitoring, or account data unavailable or corrupted.
- **P2 — Functional defect:** a feature fails for a user without evidence of cross-account exposure.
- **P3 — General question / feedback:** usage question, onboarding, or improvement request.

These are internal labels only. Do not present them as customer SLAs.

## 4. Security incident handling

1. Acknowledge receipt only after the mailbox is actively monitored.
2. Preserve relevant timestamps, deployment commit, request IDs, and minimal logs.
3. Do not copy secrets or unnecessary personal data into tickets or chat.
4. Assess whether customer accounts, scan targets, or workspace data may be affected.
5. Escalate immediately to the designated operator/security owner.
6. Contain only with approved access and a documented change plan; do not make destructive changes.
7. Notify affected users and authorities where required by applicable law and counsel.
8. Record root cause, scope, remediation, and follow-up verification.
9. Do not claim an incident is resolved until the fix is deployed and independently verified.

## 5. Privacy and data requests

The current application has a scan-history clearing action, but no complete self-service account deletion flow was verified. The rate-limit IP table has no verified expiry schedule. Until a deletion workflow and retention schedule are implemented and tested:
- Do not promise a specific deletion deadline.
- Do not manually delete customer records without verifying identity, scope, dependencies, backups, and authorization.
- Route privacy requests to the designated privacy contact once configured.
- Record request receipt, verification, decision, completion, and any lawful retention exception.

## 6. Customer onboarding checklist

- Confirm the customer has ordinary access to the approved Production hostname.
- Explain beta scope and limitations before onboarding.
- Confirm written authorization for every external target.
- Start with one low-risk customer-owned website.
- Confirm domain ownership before enabling monitoring.
- Explain scan findings as signals, not proof of compromise or safety.
- Explain that the service is not a full penetration test, managed SOC, incident-response service, or compliance certification.
- Record feedback and obtain permission before using any testimonial or logo.

## 7. Launch blockers

- [ ] Establish monitored support and security-reporting mailboxes.
- [ ] Assign an operational incident owner and backup.
- [ ] Define support hours and realistic response expectations.
- [ ] Publish customer-facing privacy, terms, and acceptable-use documents after legal review.
- [ ] Implement and test account deletion and retention controls.
- [ ] Verify backups and restore procedure under an approved isolated process.
- [ ] Complete external-customer access and live acceptance checks.
