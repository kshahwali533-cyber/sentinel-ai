# Sentinel AI — Ethical Hacking & Challenge Hub MVP Design

Status: **Proposed implementation design — not deployed**
Branch: `feat/challenge-hub-foundation-20261214`
Related: GitHub Issue #137

## Product boundary

The Challenge Hub is a private workflow layer for CTF challenges, bug-bounty program work, authorized assessments, and code-review tasks. It is not an exploit engine, public bounty submission portal, or promise of global challenge coverage.

The first release is **analysis-only**. Creating or editing a challenge must never initiate network traffic to its source, target, or program. External active validation remains disabled until a separate reviewed execution gate exists and the user explicitly approves a specific action.

## User workflow

1. Create a private challenge record from a user-provided description or official source URL.
2. Classify it as `ctf`, `bug_bounty`, `authorized_assessment`, or `code_review`.
3. Record source provenance, last-checked time, source status, and a human-reviewed rules/scope snapshot.
4. Extract assets, exclusions, allowed methods, disclosure terms, and deadlines as **unverified draft data**. Any ambiguity keeps the case analysis-only.
5. Add hypotheses, research notes, and evidence references.
6. Record one of four user-reported outcomes: `VERIFIED`, `REFUTED`, `INCONCLUSIVE`, or `SOLVED`. `VERIFIED` and `REFUTED` require evidence IDs, but Sentinel AI does not independently adjudicate the finding or determine bounty acceptance. A solved challenge is not automatically a verified vulnerability.
7. Export a redacted report for human review. No automatic disclosure submission.

## Data model proposal

Use a dedicated `research_challenges` table rather than overloading `research_findings` or existing authorization `research_cases`.

### research_challenges

- `id`: UUID primary key.
- `owner_user_id`: UUID FK to `auth.users`, required.
- `title`: 1–160 characters.
- `challenge_type`: `ctf`, `bug_bounty`, `authorized_assessment`, or `code_review`.
- `description`: bounded text.
- `source_url`: optional HTTPS URL; no URL fetch on create/update.
- `source_name`: optional bounded label.
- `source_checked_at`: nullable timestamp; set only after a real source review.
- `source_status`: `unknown`, `active`, `paused`, `closed`, `stale`.
- `source_snapshot`: JSON object containing the user-reviewed source/rules snapshot and provenance; never store credentials or session data.
- `scope_snapshot`: JSON object with candidate in-scope assets, exclusions, allowed methods, disclosure rules, and uncertainty notes. It is informational and is not an authorization grant.
- `authorization_case_id`: nullable FK to an existing `research_cases` record. Linking does not grant permission; the existing reviewer/approval workflow remains authoritative.
- `workflow_status`: `open`, `researching`, `report_ready`, `submitted`, `closed`, `archived`.
- `result_state`: `INCONCLUSIVE` by default; allowed values: `VERIFIED`, `REFUTED`, `INCONCLUSIVE`, `SOLVED`.
- `confidence`: `low`, `medium`, `high`; confidence never replaces evidence.
- `limitations`, `remediation`, `acceptance_criteria`: bounded text.
- `result_evidence_ids`: JSON array of evidence IDs verified by the server to belong to this challenge.
- `created_at`, `updated_at`, `archived_at`.

### research_challenge_notes

Append-only notes linked to challenge and owner. Types: `observation`, `hypothesis`, `test_plan`, `conclusion`, `remediation`. A hypothesis is never rendered as a verified finding without evidence and explicit adjudication.

### research_challenge_evidence

Append-only evidence metadata linked to challenge and owner. Types: `text_excerpt`, `file_reference`, `hash`, `screenshot_reference`, `log_excerpt`, `reproduction_step`. Store only safe references and sanitized excerpts; do not store credentials, cookies, private keys, tokens, or unrelated personal data. File uploads are out of MVP.

### research_challenge_events

Append-only audit events linked to challenge and owner. Record challenge creation, updates, note/evidence additions, state transitions, exports, and source-review timestamps. Event details must be bounded JSON objects and secret-redacted.

## Access and database controls

- Enable RLS on every new table.
- Every client-visible policy must bind `owner_user_id = (select auth.uid())` and verify parent ownership for child rows.
- No `anon` or direct browser table access. Revoke all `anon`/`authenticated` table privileges; the browser uses the authenticated server API only.
- Grant only the server-side `service_role` access; keep its key exclusively in Vercel server environment. RLS remains enabled as defense in depth.
- Child tables use composite `(challenge_id, owner_user_id)` foreign keys. Authorization-case links use `(authorization_case_id, owner_user_id)` and never grant permission.
- Notes, evidence, and events are append-only through the API. There is no delete action; challenges are archived.
- Keep authorization fields in the existing authorization workflow; challenge metadata cannot self-authorize a target.
- The server must validate the caller's access token and ownership before using service-role access. Service-role credentials remain server-only.
- No live migration is part of this design. Migration naming/creation and staging validation must use the project's Supabase CLI workflow before a migration file is treated as deployable.

## API contract proposal

The existing authenticated `/api/research` route now hosts Challenge Hub actions, avoiding an extra Vercel Serverless Function. It verifies the Supabase access token, scopes every record query to the authenticated owner, and returns `feature_not_activated` while the schema is absent. Actions are explicit and bounded:

- `challenge_create`: validates fields and creates a private analysis-only record; no outbound request.
- `challenge_update`: owner-only descriptive/workflow updates; cannot set authorization to approved.
- `challenge_add_note`: append-only note.
- `challenge_add_evidence`: append-only metadata with strict type/length validation.
- `challenge_set_result`: owner-only state transition with required evidence references for `VERIFIED` and `REFUTED`; `SOLVED` requires documented acceptance criteria and evidence.
- `challenge_archive`: soft archive, never hard delete.
- `challenge_review_source`: records a human-reviewed source snapshot and checked timestamp; it must not fetch the URL automatically in MVP.
- `challenge_export`: returns a redacted JSON report; private notes, raw evidence, and audit events are excluded by default.

GET `/api/research?workspace=challenges` returns the owner's challenges, notes, evidence metadata, and audit events. The Challenge Hub handler has no fetch/network call, no hard-delete action, and forces new records to `INCONCLUSIVE`, `unknown` source status, and `open` workflow state. A source URL change resets source status and the prior reviewed snapshot.

Every action returns explicit status and safe error messages. Missing tables or migration readiness must fail closed with a clear `feature_not_activated` response and must not break the existing Research Workspace.

## Result adjudication rules

- `VERIFIED`: reproducible evidence supports the specific vulnerability claim under documented authorized conditions.
- `REFUTED`: reproducible contradictory evidence adequately tests the claim; absence of evidence is not enough.
- `INCONCLUSIVE`: evidence, access, or conditions are insufficient.
- `SOLVED`: stated challenge acceptance criteria were met and checked. This is separate from vulnerability verification.

The UI must show source freshness and scope uncertainty separately from result state.

## Safety and privacy

- CTF testing stays inside the official sandbox.
- Bug-bounty work requires exact current published scope and the researcher's written authorization.
- Missing, ambiguous, expired, revoked, or mismatched authorization means analysis-only.
- No autonomous exploitation, persistence, credential theft, data exfiltration, destructive writes, or denial-of-service.
- No active target traffic, URL fetching, automatic scanning, or platform submission in this MVP.
- Human review is required before external disclosure or any future active test.
- Exports redact secrets and default to excluding raw evidence and private notes.

## Acceptance tests before implementation can be released

1. Challenge creation is private and generates zero outbound target/source requests.
2. User A cannot read or mutate User B's challenge, notes, evidence, or events.
3. Anonymous requests cannot access challenge data.
4. A child row cannot be attached to another owner's challenge.
5. Client roles cannot delete or rewrite append-only notes/evidence/events.
6. Challenge metadata cannot grant or extend an authorization case.
7. `VERIFIED` and `REFUTED` require evidence references and recorded limitations.
8. `SOLVED` remains distinct from vulnerability verification.
9. Source URL input is validated but never fetched in MVP; stale/unknown status is explicit.
10. Exports redact secrets and do not include private notes/evidence unless the owner explicitly selects them.
11. Existing Research Workspace, authentication, scanner, and AI Mentor regressions remain green.
12. Mobile and accessibility audits pass.

## Implementation sequence

1. Review the additive schema draft against the existing production research schema.
2. Generated `supabase/migrations/20261214182554_challenge_hub.sql` using the pinned Supabase CLI.
3. Applied that migration successfully in disposable local Supabase and passed two-user RLS/ownership checks; it has not been applied to Production.
4. Complete the mobile-first Challenge Hub interface, AI Mentor review, and redacted report export.
5. Run authenticated API, regression, security, and mobile/accessibility tests.
6. Only after all checks pass and the owner approves the live schema change, apply the migration to Production, release the code, and let the owner perform practical live testing.

## Migration status

The generated migration `supabase/migrations/20261214182554_challenge_hub.sql` is committed in PR #139. It was created with the pinned Supabase CLI and successfully applied to the disposable local Supabase stack, including the two-user ownership/RLS test. It has **not** been applied to the Production project.

## Current known platform consideration

Supabase's Data API no longer automatically exposes newly created public tables by default (enforced for existing projects from October 30, 2026). The final migration must explicitly review grants and RLS together; neither is a substitute for the other.
