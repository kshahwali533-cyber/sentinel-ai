# AI Research Lab — Authorization and Scope Gate

Status: **Authorization workflow and decision-only scope gate implemented; active target testing NOT IMPLEMENTED and disabled.**
Last reconciled: December 21, 2026.
Source of truth: current `main` code, including `api/research.js`, `api/_lib/research-scope-gate.js`, and the Research Scope Gate / isolated Auth / account-data CI workflows.
Applies to: AI Research Lab authorization workflow and any future active validation workflow.

## 1. Default operating mode

- Challenge Hub records and Research Workspace operations are analysis-only by default.
- Analysis-only work may summarize user-provided text/code and public documentation without sending test traffic to a target.
- Creating a case, challenge, note, evidence record, or report must never start a scan or external request.
- The current scope endpoint returns a decision only. It does not execute a request against the target.
- The server-side authorization foundation supports a reviewed case plus a separate, short-lived approval for an exact plan. This is not an active-testing engine.
- Missing, ambiguous, expired, contradictory, or unverifiable permission means deny and remain analysis-only.

## 2. Authorization evidence by case type

The system must not treat a verified domain as proof of permission for every security test.

- Owner-controlled defensive assessment: require a domain/control verification plus confirmation that the submitter is authorized to administer the asset.
- Bug bounty: require the official program URL, the exact in-scope asset entry, program rules, prohibited methods, and a dated record of the submitter's authorization to participate. Follow the program's current rules, not assumptions.
- CTF/lab: require the official challenge/lab source and its written rules; restrict activity to the supplied lab environment.
- Code review: require confirmation that the submitter owns the code or has permission to share and assess it.
- Other: no active testing until a human reviewer records the legal basis and exact scope.

A public website, public IP, search result, or successful domain verification alone is not authorization to test a third-party system.

## 3. Implemented authorization foundation

The current Research API implements:
- Authenticated server-side user verification using Supabase Auth.
- Owner-scoped case creation and reads, written authorization references/evidence, HTTPS origin/path scope, safe methods/categories, and a bounded authorization window.
- Independent reviewer assignment; a case owner cannot approve their own authorization.
- Reviewer case decisions and reviewer-assignment revocation.
- Separate, short-lived per-plan approval tied to a fingerprint of the exact case, target origin/path, method, and test category.
- Server-side, deny-by-default scope decisions that load trusted case/approval records and re-check case state, reviewer assignment, time windows, target scope, method, category, and exact plan.
- Audit-event writes that fail visibly rather than being silently ignored.

These controls are authorization and decision logic only. They do not prove the underlying evidence is legally valid, and they do not send target traffic.

## 4. Active-test safety boundary — NOT IMPLEMENTED

Do not build or enable active validation until a separate execution engine has:
- A strict hostname/IP/port/path allowlist and validation of every redirect destination.
- DNS resolution and pinned-connection checks immediately before connection; blocking loopback, link-local, private, reserved, and metadata-service destinations unless an explicitly approved isolated lab requires them.
- Rejection of URL credentials, unexpected ports, unsupported IP-literal targets, and ambiguous internationalized hostnames.
- Low request rates, concurrency caps, total request budgets, short timeouts, response-size caps, and a global kill switch.
- Non-destructive checks only; denial of service, persistence, credential theft, privilege escalation, data exfiltration, destructive writes, and social engineering prohibited.
- Stop behavior for out-of-scope redirects, rate-limit responses, unexpected authentication boundaries, instability, or operator stop requests.
- No automatic promotion of discovered links into new targets.

## 5. Server and secret handling

- All authorization checks run server-side on every request; never trust client-supplied owner IDs, roles, approval states, or scope.
- Verify the Supabase access token with Supabase Auth before acting.
- Keep service-role credentials only in server-side environment variables; never return them to the browser or logs.
- Use least-privilege database grants and RLS as defense in depth.
- Do not store passwords, session cookies, API keys, private keys, bearer tokens, or raw authentication headers.
- Redact secrets and unrelated personal data from request/response excerpts before persistence.
- Audit authorization submissions, reviewer decisions, scope changes, approvals, denials, and future test lifecycle events.

## 6. Required denial behavior

Return a safe denial and perform no network activity when:
- Permission evidence is missing or cannot be verified.
- The asset is not an exact member of the approved scope.
- The requested method or test category is excluded.
- The approval has expired or been revoked.
- The plan has not received its own human approval.
- A future execution budget, timeout, or emergency stop would be exceeded or is active.
- The target is invalid, private/reserved, or a redirect leaves scope.

Do not reveal internal secrets, tokens, private network details, or other users' case data in denial messages.

## 7. Minimum test matrix before enabling active validation

Use two unrelated test accounts and a controlled staging target only.

1. Unauthenticated request: denied; zero outbound requests.
2. Authenticated user without permission evidence: analysis-only; zero outbound requests.
3. Verified domain but no explicit test authorization: active test denied.
4. Bug-bounty case with an out-of-scope asset: denied; zero outbound requests.
5. Allowed asset but excluded method: denied; zero outbound requests.
6. Expired/revoked approval: denied; zero outbound requests.
7. Changed scope after approval: prior approval invalidated.
8. Redirect to a different host or private/reserved IP: blocked by any future execution layer.
9. Missing per-test human approval: denied; zero outbound requests.
10. Budget/timeout/emergency stop reached: future test stops and audit event is written.
11. User A attempts to read or use User B's case: denied.
12. Audit records cannot be created or altered by browser/client roles.

## 8. Legal and product boundary

Sentinel AI is a technical assistance tool, not a legal authorization service and not a guarantee that a test is lawful. Users must obtain permission from the system owner or follow the exact written rules of the relevant program/lab and applicable law. The product must not encourage testing outside that scope. When permission is unclear, the safe outcome is analysis-only.

## 9. Implementation gate

**Active testing remains disabled** until all of the following are complete:
- Execution engine and database changes reviewed and validated in an isolated/staging environment.
- Authorization evidence and human review workflow re-verified against the exact active-test path.
- Server-side scope enforcement implemented on every active-test path.
- DNS, redirect, private-network, request-budget, timeout, and emergency-stop protections tested.
- Two-user isolation and audit immutability tests pass.
- Security Advisor checks reviewed and all high-risk findings resolved.
- Explicit product-owner approval recorded before any production rollout.
