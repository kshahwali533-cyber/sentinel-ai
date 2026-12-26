# AI Research Lab and Challenge Hub — Verified Implementation Status

Last reconciled: December 27, 2026.

Status: **Research Workspace and the analysis-only Challenge Hub workflow are integrated in main and their Production database migrations are applied. Active external testing and global program discovery are not implemented.**

Source of truth: current `main` code, live Supabase migration ledger, Production table/RLS metadata, `api/research.js`, `api/_lib/challenge-api.js`, and isolated account-data/Auth E2E workflows.

## Production migration and RLS verification

The live Production migration ledger includes:

- `20261114115929_sentinel_research_workspace_20261114`
- `20261120115348_sentinel_research_authorization_foundation`
- `20261214183908_challenge_hub`
- `20261219231856_challenge_hub_fk_indexes`

The following Challenge Hub tables are present in Production, have RLS enabled, and each has an explicit policy:

- `research_challenges`
- `research_challenge_notes`
- `research_challenge_evidence`
- `research_challenge_events`

This verifies database activation and tenant-policy presence; it does not certify the legal validity of user-provided authorization evidence or enable active target testing. Only schema/policy metadata and aggregate table counts were inspected during this reconciliation; private record contents were not read.

## Research Workspace — implemented

- Authenticated Research Workspace in `index.html` with project, verified-asset, finding, evidence, notes, export, and status controls.
- Private research projects and findings handled by `api/research.js`.
- Written-authorization case creation with HTTPS asset/path scope, allowed safe methods/categories, and bounded authorization window.
- Authorization revocation and invalidation of pending/approved per-plan approvals.
- Independent reviewer assignment; case owners cannot approve their own authorization.
- Case submission/review, reviewer revocation, and short-lived per-plan approval request/decision/revocation.
- Read-only scope decision action that loads authorization and approval records server-side and returns a decision; it does not send traffic to a target.
- Research workspace loader that returns owner-scoped cases and reviewer-assigned cases, with related approvals and case events.
- Evidence normalization, export redaction, and research safety tests.

## Challenge Hub — implemented analysis-only foundation

- Dedicated challenge records with structured types for CTF, bug bounty, authorized assessment, and code review.
- Owner-scoped challenge creation, reading, updating, and archiving through the existing Research API route; no additional Vercel function.
- Challenge notes and evidence records with input validation and secret-like reference rejection.
- Evidence-linked result states, including VERIFIED, REFUTED, INCONCLUSIVE, and SOLVED, with ownership checks on evidence references.
- Human-reviewed source status and bounded source/scope snapshots. Recording a source review does not fetch the source URL or send target traffic.
- Scope-text analysis returns an unpersisted draft and performs no target traffic.
- Challenge report export excludes private notes, raw evidence, and audit events.
- Challenge actions write audit events; audit write failure is surfaced rather than silently ignored.
- Missing required private tables fail closed with a feature-not-activated response.

## Not yet implemented

- Trusted global program/challenge discovery catalog. No claim of complete worldwide coverage is justified.
- Automated source refresh, deduplication, and stale-program detection.
- Automated extraction/verification of current program scope, exclusions, disclosure terms, deadlines, or authorization evidence.
- Private evidence file uploads and associated storage/malware/retention controls.
- A live active-testing engine. Current authorization scope checks are decision-only and do not connect to targets.
- Responsible-disclosure submission or external program handoff.


## Security and release boundary

- The Research API verifies the Supabase access token server-side and scopes records to the authenticated user or assigned reviewer.
- The authorization foundation requires independent review and a separate exact-plan approval for its decision-only scope check.
- Challenge creation, updates, evidence, notes, source review, and exports do not initiate target requests.
- Keep all Challenge Hub work analysis-only by default. Missing, ambiguous, expired, revoked, or out-of-scope authorization means no active test.
- No claim is made that a human-provided authorization reference has been independently verified as legally sufficient.
- Any future active-testing implementation must pass the separate authorization/execution safety gate, isolated two-user tests, scanner network protections, and explicit product-owner approval.
- Any new database schema must be additive, owner-isolated, RLS-protected, and tested with two separate accounts in an isolated/staging environment before production rollout.
- Do not infer live Supabase migration state from repository files; confirm the Production migration ledger before planning a deployment that depends on a new table.

## Next implementation sequence

1. Complete a focused code review of authorization transitions, race conditions, audit consistency, and tenant isolation.
2. Add regression tests for any confirmed edge cases before changing runtime behavior.
3. Improve coverage reporting for critical scanner/auth/scope helpers using a measured baseline.
4. Add conservative linting without mass-reformatting the existing application.
5. Keep global discovery and active external validation disabled until separately scoped, tested, and approved.

