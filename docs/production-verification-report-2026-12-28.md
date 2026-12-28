# Sentinel AI — Production Verification Report (Self-Assessment)

**Prepared:** 2026-12-28  
**Status:** Preliminary evidence-based self-assessment; **not** an independent audit, penetration test, certification, or blanket statement that every feature is fully verified.  
**Repository:** `kshahwali533-cyber/sentinel-ai`  
**Reviewed Production commit:** `b974b8b103efd918ab229059e5562a80f4cd6a86`  
**Production deployment:** `dpl_BduZFAPGZqRVScUjbaueQKnw15NA` — READY  
**Canonical URL:** https://project-3jyda.vercel.app/

## 1. Executive result

Sentinel AI has a meaningful defensive foundation and multiple successful automated and live Production checks. The current evidence supports calling it a **Production Beta cyber-defense workspace**. It does not support calling it an enterprise-certified platform, a full penetration-testing system, or a product whose every module has passed complete end-to-end verification.

The 14 navigation sections are not 14 separate AI models. Several are product/overview pages; some are operational modules; AI Mentor is a cross-cutting service. Their actual scope is distinguished below.

## 2. Evidence checked

### Production and CI

For the reviewed Production commit, these GitHub Actions workflows completed successfully on 2026-12-26:

- Production Scanner Smoke Test — live, non-invasive scan of the owned Production homepage.
- Production Passive Security Baseline — OWASP ZAP baseline.
- Mobile Lighthouse Audit.
- Sentinel AI Security API Checks.
- Main Security Hardening.
- CodeQL Security Analysis.

Relevant run IDs:
- Scanner: 52020195612
- ZAP baseline: 52020195687
- Lighthouse: 52020195686
- Security API checks: 52020195606
- Main Security Hardening: 52020195614
- CodeQL: 52020195619

### Live Production scanner result

The scanner smoke test sent a non-invasive request to Sentinel AI's own Production homepage and verified:
- 20 structured checks returned.
- Score: 100/100.
- Final URL remained on the requested Production origin.
- 4 surface candidates were discovered.
- 0 unconfirmed Sensitive Surface findings were emitted.

This verifies one owned-domain smoke test. It does not prove every scanner branch, every external target, or every possible website configuration works correctly.

### Passive ZAP baseline

The Production passive baseline reported:
- 60 PASS
- 0 FAIL
- 8 WARN
- No active exploitation or intrusive penetration test was performed.

Warnings/observations included:
- Public-resource CORS responses using `Access-Control-Allow-Origin: *`.
- COEP missing and COOP reported as weaker than ZAP's preferred policy.
- Permissions-Policy and X-Content-Type-Options findings on Vercel's platform-managed `/_vercel/insights/script.js`, not on the main application document.
- Informational cache-control/cache retrieval and suspicious-comment observations.
- A no-store runtime-config response was also classified as non-storable content.

These findings require contextual review; they must not all be described as exploitable application vulnerabilities. COOP/COEP changes must be tested against authentication popups, Supabase, CDN resources, and Vercel Insights before changing policy.

### Mobile Lighthouse

Latest recorded mobile audit:
- Performance: 81/100
- Accessibility: 100/100
- SEO: 100/100
- Best Practices: no score was available in the recorded output.

The previously recorded 99 performance score is not the current result for this commit. Performance optimization remains open.

### Automated tests and coverage

- Main Security Hardening completed successfully; Node test runner reported 475 tests.
- Security API checks completed successfully; the job reported 376 tests and also ran PostgreSQL-backed concurrency/quota and two-user Research Lab isolation checks, pinned-DNS guards, response-header checks, and redirect-safety checks.
- Coverage for the Main Security Hardening run:
  - All files: 67.87% lines, 76.72% branches, 86.87% functions.
  - `api/research.js`: 19.12% lines, 64.86% branches, 40.00% functions.
  - `api/scan.js`: 50.18% lines, 51.14% branches, 33.33% functions.
  - `api/assistant.js`: 63.73% lines, 57.89% branches, 40.00% functions.
  - `api/monitoring-run.js`: 100% lines, 95.65% branches, 100% functions.

A green workflow means the tests that exist passed; it does not mean untested branches are proven correct. Research, Scanner, and AI Mentor handler coverage are the largest measurable test gaps.

## 3. Production database and runtime evidence

Read-only checks of the linked Production Supabase project found:
- 26 recorded application migrations.
- Application tables inspected have Row Level Security enabled.
- One active monitoring site.
- 3,159 monitoring runs recorded as `succeeded`; latest recorded run: 2026-12-28 18:00:03 UTC.
- One monitoring alert record.
- Mentor usage telemetry includes 6 events marked `AI_RESPONSE_VALIDATED` for model `gpt-6-luna`, plus 6 events marked as fallback use. This is application telemetry, not an independent OpenAI billing or provider-side audit.

The Production environment contains an `OPENAI_API_KEY` entry. Its secret value was not retrieved or exposed. The model ID `gpt-6-luna` is listed in current official OpenAI API model documentation: https://developers.openai.com/api/docs/models/gpt-6-luna. The existence of the environment variable and telemetry are useful evidence, but a fresh paid provider call was not made during this review.

### Supabase advisor findings

- Leaked Password Protection is disabled. The current project is on the Supabase Free tier; the existing release-readiness record states this control requires a paid tier. This is a plan limitation, not something that can be fixed in application code.
- Two “RLS enabled, no policy” informational findings relate to server-only tables: `private.scan_usage_reservations` and `public.organization_audit_events`. The latter migration explicitly revokes direct authenticated SELECT and routes reads through the server workspace API. These should remain server-only; do not add broad client policies just to silence an advisor.
- Twenty unused-index advisories were reported. Do not remove indexes solely from a low-volume usage snapshot; review query plans and production workload first.

## 4. Fourteen-section capability matrix

Status labels:
- **Verified evidence:** a relevant live check, automated test, or Production database/runtime evidence exists.
- **Partial:** implementation exists, but full module-level end-to-end verification is incomplete.
- **Informational:** primarily content/navigation, not an independent backend product engine.

| # | Section | Current truthful scope | Status / evidence gap |
|---|---|---|---|
| 1 | Home | Public landing page and product introduction. | Informational; page is deployed. |
| 2 | Command Center | Aggregates vulnerability intelligence and the user's defensive workspace. Globe is illustrative, not a live attack map. | Partial; API/feed integration exists, but full fresh-source and UI failure-state verification remains. |
| 3 | Platform | Explains the existing platform capabilities. | Informational; not a separate security engine. |
| 4 | Scanner | Public-facing website security posture checks; includes DNS/IP validation, pinned outbound connections, redirect validation, and bounded responses. | Verified for the owned Production homepage (20 checks, 100/100); broad target matrix and deeper branch coverage remain. Not a full penetration test. |
| 5 | AI Agent Security | Deterministic review of user-declared agent configuration. Does not execute tools or test a live agent at runtime. | Partial; dedicated unit tests exist, but runtime-agent testing is intentionally out of scope. |
| 6 | Analytics | Product activity and account usage summaries. | Partial; event storage exists (1,255 product events observed), but metric correctness and all user journeys need end-to-end assertions. |
| 7 | History | Owner-scoped saved scan history. | Partial; RLS-enabled table and 52 rows observed; full two-account history isolation and UI workflow need current direct verification. |
| 8 | Monitoring | Scheduled scans of verified websites, run history, and posture-change alerts. | Strong Production evidence: one active site, 3,159 successful runs, latest success recorded on Dec 28, and one alert record. External alert delivery remains unverified. |
| 9 | Intelligence | Exact CVE lookup and CISA KEV/NIST NVD sourced vulnerability data with caching/rate controls. | Partial; code and source integration exist; a fresh end-to-end provider refresh was not performed in this review. |
| 10 | Research | Authorized, bounded research-case workflow and review/approval records. | Partial; database isolation checks passed, but handler coverage is low (19.12% lines). It does not perform active target testing. |
| 11 | Challenge Hub | Private analysis-only CTF/bug-bounty/code-review notes and evidence workflow. | Partial; Production tables and RLS are present; complete current owner-isolation/UI workflow evidence still needed. No exploit execution or public bounty submission. |
| 12 | Teams | Workspace membership, roles, shared assets, and audit workflow. | Partial; server-side role checks and database migrations exist; invite email delivery is not verified and invitations are manually shared. |
| 13 | Usage | Usage metering and beta entitlements. | Partial; usage backend exists. No payment provider, checkout, recurring billing, or automatic payment activation is connected. |
| 14 | Mission | Product mission and explanatory content. | Informational; not an independent operational security engine. |

### Cross-cutting AI Mentor

AI Mentor is not a fifteenth navigation section. Production telemetry records validated `gpt-6-luna` responses as well as fallback responses. The UI and all future customer-facing materials must clearly distinguish AI-generated guidance from deterministic fallback guidance. A successful API response must never be described as a guarantee that the suggested remediation is correct for every environment.

## 5. Confirmed limitations and release blockers

1. **Public access:** Vercel SSO protection is enabled for all deployments except custom domains. The current canonical Production address is a `.vercel.app` domain, so public customer access must be resolved before inviting external buyers. Do not disable protection without an explicit access/security decision.
2. **Auth password protection:** Leaked Password Protection is disabled on the current Free tier.
3. **Coverage:** Research, Scanner, and AI Mentor need significantly more behavior-focused handler tests.
4. **ZAP warnings:** Review each warning in its context; do not apply COOP/COEP changes blindly.
5. **Mobile performance:** Latest measured Performance score is 81/100.
6. **External delivery:** SMTP/team invitation delivery and monitoring webhook delivery have not been proven end-to-end.
7. **Backup/restore:** A complete off-site backup and restore drill is not verified.
8. **Payment:** No live payment processor or automated subscription lifecycle is connected.
9. **Independent assurance:** No external penetration test, independent code audit, or third-party certification has been completed.

## 6. Remediation plan

Priority order:
1. Add focused tests for Research API, Scanner API, and AI Mentor branches; preserve the existing safety guards.
2. Run full account-isolation tests for scan history, teams, Research, and Challenge Hub using separate test identities and non-production fixtures.
3. Inspect the eight ZAP warning classes and classify each as application defect, platform-managed behavior, intentional public-resource behavior, or accepted limitation.
4. Improve mobile performance without weakening security headers or breaking PWA/auth behavior.
5. Verify current CISA/NVD refresh behavior, Monitoring alert persistence, and webhook delivery using authorized test endpoints.
6. Resolve the public-access/SSO decision before external customer onboarding.
7. Perform backup/restore rehearsal and document recovery objectives.
8. Arrange an independent third-party security assessment before making independent-verification or certification claims.

## 7. Claims permitted today

Safe, evidence-aligned description:

> Sentinel AI is a Production Beta cyber-defense workspace that provides public-facing website security posture checks, scheduled monitoring for verified websites, NIST NVD/CISA KEV vulnerability intelligence, deterministic AI-agent configuration reviews, AI Mentor guidance with fallback handling, and controlled analysis workflows for research and challenge records.

Do not claim:
- “100% secure,” “zero vulnerabilities,” or guaranteed protection.
- Full penetration testing, exploit validation, or live attack detection.
- AI-powered behavior in every module.
- Active global bug-bounty/challenge discovery or automatic submission.
- Enterprise certification or independent audit approval.
- Fully automated paid subscriptions or verified external email/webhook delivery.

## 8. Verification boundary

This document is an internal self-assessment compiled from repository source, GitHub Actions evidence, Vercel deployment metadata, read-only Supabase metadata/aggregate queries, and Production telemetry. It is not an independent audit. No Production code, database schema, user records, secrets, or environment values were changed or retrieved during this review.
