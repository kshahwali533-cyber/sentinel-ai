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

