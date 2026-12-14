# AI Research Lab — Verified Implementation Status

Last reconciled: December 14, 2026.
Status: **Research Workspace foundation is integrated in main. The broader Ethical Hacking & Challenge Hub is not complete.**
Source of truth: current `main` code, PR #136 merged, Production UI refresh deployed separately.

## Already present in the current application

- Authenticated Research Workspace in `index.html` with project, verified-asset, finding, evidence, notes, export, and status controls.
- Private research projects and findings handled by `api/research.js`.
- Written-authorization case creation with HTTPS asset/path scope, allowed safe methods/categories, and bounded authorization window.
- Authorization revocation and invalidation of pending/approved per-plan approvals.
- Independent reviewer assignment, case submission/review, and reviewer separation.
- Short-lived per-plan approval request, decision, and revocation actions.
- Read-only scope decision action that loads authorization and approval records server-side and returns a decision; it does not send traffic to a target.
- Research workspace loader that returns owner-scoped cases and reviewer-assigned cases, with related approvals and case events.
- Evidence normalization, export redaction, and research safety tests.
- Researcher Preview Guide accurately describes this as a controlled evaluation preview, not a public bug-bounty program.

## Existing adjacent product capabilities

- Security Scanner and evidence/results.
- AI Security Mentor / Agent (model id remains `gpt-6-luna`).
- Exact-CVE and CISA KEV intelligence.
- Monitoring, Reports, History, and Teams provide integration points for future challenge cases.

## Not yet implemented — Challenge Hub gaps

- Dedicated challenge intake and structured types for CTF, bug bounty, authorized assessment, and code review.
- A first-class challenge record with source provenance, official URL, program/challenge status, source freshness, rules snapshot, and lifecycle.
- Trusted global program/challenge discovery catalog. No claim of complete worldwide coverage is justified.
- Structured extraction of in-scope assets, exclusions, allowed methods, disclosure terms, deadlines, and uncertainty.
- Hypothesis tracking and evidence-linked result states: VERIFIED, REFUTED, INCONCLUSIVE, and SOLVED.
- A complete challenge report and responsible-disclosure handoff/outcome workflow.
- Automated source refresh, deduplication, and stale-program detection.
- No active testing engine is enabled. Current scope checks are decision-only.

## Database and release boundary

- The repository contains the authorization foundation migration and design documents.
- This status file does not assert that any new migration has been applied to the live Supabase project. Production migration-ledger state must be confirmed through an explicitly approved read-only check before planning a deployment that depends on a new table.
- No live Supabase schema, data, or Auth changes are part of this work.
- Any future Challenge Hub schema must be additive, owner-isolated, RLS-protected, and tested with two separate accounts in an isolated/staging environment before production rollout.
- Keep the feature analysis-only by default. Missing, ambiguous, expired, revoked, or out-of-scope authorization means no active test.
- CTF work stays inside the official lab/sandbox. Bug-bounty testing is restricted to exact current published scope and the researcher's written authorization.

## Next implementation sequence

1. Add a dedicated challenge data model that supports analysis-only CTF intake without pretending it is an authorized external assessment.
2. Add private challenge CRUD and audit events; no case creation may trigger target traffic.
3. Add a mobile-first Challenge Hub UI that connects to Research Workspace, AI Mentor, Scanner evidence, CVE Intelligence, and Reports.
4. Add source provenance/freshness and program-rule snapshots for any future discovery integrations.
5. Add evidence-backed hypotheses and separate VERIFIED / REFUTED / INCONCLUSIVE / SOLVED states.
6. Add responsible-disclosure export and outcome tracking.
7. Run authorization, tenant-isolation, secret-redaction, stale-source, mobile, and accessibility tests.
8. Keep all active external validation disabled until a separate, reviewed authorization-and-execution safety gate exists.

Track the product work in GitHub Issue #137.
