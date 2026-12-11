# Sentinel AI — Integrated Release Inventory
Date: 2026-12-09
Branch: chore/release-integration-inventory-20261209
Baseline: main at f49de80cd954714b1c77986a39914d85c57f2245
Production deployment: dpl_7WYckCrUaDSKhnpQcn5T3oeeA7TM (READY)
Production URL: https://project-3jyda.vercel.app/

## Release objective

Deliver one coherent, tested Cyber Defense Platform release. Do not merge stale branches wholesale, do not bypass a release gate, and do not change live Supabase schema/data/auth settings or Production configuration without the separate approval required for those operations. Preserve the current Production deployment as the rollback point. Do not delete branches, files, or deployments.

## Current Production evidence

- The owner supplied the current live page showing successful sign-in as the existing account, account status active, cloud scan history loaded (32 saved scans), Analytics loaded, Monitoring active for project-3jyda.vercel.app with a latest 100/100 Low result, Teams workspace available, and Usage showing 3/100 scans for the current UTC month.
- This user-visible evidence supersedes older documentation that described account history/monitoring as unverified or empty.
- Current Production deployment is READY. No new Production deployment is part of this inventory work.
- The badssl.com score of 64/100 is a scan result for that test target, not a Sentinel AI production health score.

## Pull-request inventory (refreshed 2026-12-09)

Current open PR search returns exactly four: #116 (review-ready), #117 (Draft), #118 (Draft documentation inventory), and #90 (Draft stale release candidate). The previous count of eight referred to the earlier audit snapshot and is no longer current.

Five superseded PRs have now been closed without deleting their branches or commits: #84 and #85 (their parser/URL protections and tests are already on current main), #89 (domain verification/Smart Auto Verify and auth-flow improvements superseded by stronger current-main implementations), #108 (Agent Security code/tests carried in #116), and #110 (expanded account-data E2E carried in #116).

| PR | Branch / scope | Current evidence | Disposition |
|---|---|---|---|
| #117 | feature/gmail-oauth-delivery-prep-20261207 — Gmail OAuth email adapter | Draft; based directly on current main; Gmail adapter only; monitoring email integration removed until per-user verified preferences and consent exist; latest CI result recorded below | Retain as adapter-only candidate; no delivery enabled |
| #116 | test/port-account-monitoring-e2e-main-20261207 — account-data E2E, team E2E, Agent Security first slice | Ready for review; based directly on current main; 7/7 workflows passed; mergeable | Primary integration candidate; review feedback and final security checks remain before merge |
| #110 | test/isolated-supabase-account-alert-e2e — earlier account/alert E2E | Closed as superseded; branch preserved | Expanded E2E carried in #116 |
| #108 | feature/agent-security-assessment-20261126 — Agent Security first slice | Closed as superseded; branch preserved | Engine and tests carried in #116; main security workflow runs the complete test suite |
| #90 | fix/api-request-size-limits-2026-11-24 — large release candidate | Draft; 154 commits; diverged from current main by 16 commits; merge conflict reported | Do not merge wholesale; extract only missing, still-relevant changes |
| #89 | preview/integration-83-84-85-20261124 — domain verification and scanner hardening | Closed as superseded; branch preserved | Domain verification, Smart Auto Verify, pinned verification fetches, and auth-flow coverage are present in stronger current-main implementations |
| #85 | security/url-scheme-allowlist-20261124 — HTTP(S)-only URL parsing | Closed as superseded; branch and commits preserved | Current main already contains HTTP(S)-only parsing and regression coverage; no branch deletion |
| #84 | security/html5-link-parser-20261124 — HTML5 link parsing | Closed as superseded; branch preserved | HTML5 parser, dependency, and tests already on current main |

## Candidate CI evidence

- PR #116 head 6a2957ea501b47cc71e21113ca4afe2d7ddbab40: 7 completed workflows, all successful; GitHub currently reports it as open, non-Draft, and mergeable (Research Scope, CodeQL, Main Security Hardening, Preview browser/mobile audit, security API checks, isolated Supabase account-data/alert E2E, isolated Supabase Auth E2E).
- PR #117 application-code head bc0121d7ed679e11d04cd226c23a013205007ab4: all six workflows passed, including real isolated Supabase Auth E2E for per-user consent and two-account isolation. Main Security Hardening: 358 passed, 0 failed, 4 skipped (the local-only Auth test is skipped in the non-Auth suite and runs in the dedicated Auth workflow). Security API, Research Scope, CodeQL, and Preview browser/mobile also passed. Latest PR head 4ad9ac3c45faf2fe6284153169d398c16d0260ba is documentation-only; all six workflows and its Vercel Preview status are successful on this exact head. Gmail sending remains disconnected.
- CI success is not proof of live Google delivery, a live external AI provider call, or a hosted protected-Preview interactive session.

## Technical findings requiring action

1. The first Gmail candidate wired a single global SENTINEL_ALERT_EMAIL_TO destination into the monitoring worker. That unsafe integration has been removed. PR #117 now stores per-user consent in server-managed Supabase app_metadata (off by default, verified-email requirement, consent/disable timestamps and consent version), exposes an account-level disable control, and includes an owner-ID-only recipient resolver plus multi-account unit tests. The resolver is prepared but the OAuth sender remains disconnected; real Auth-backed preference persistence and one-click email unsubscribe behavior still need verification before sending.
2. Gmail OAuth tests mock Google endpoints. Real account consent, refresh-token behavior, sender authorization, and inbox delivery remain unverified. Never request passwords, OTPs, client secrets, or refresh tokens in chat.
3. Agent Security is explicitly a static review of user-declared capability/safeguard fields. It does not inspect source code, execute agents, monitor runtime behavior, or enforce policies. Keep that limitation clear in the UI and product claims.
4. The current release-readiness document on main still contains stale PR #109 / deployment references and older account/monitoring status. This inventory is the current reconciliation point; update the canonical release document as part of the integration candidate.
5. The old PR #84/#85/#89/#90 branches predate current main. Check exact file-level overlap and preserve the current SSRF-safe scanner, pinned DNS, same-origin auth proxy, Preview Safe Mode, security headers, and Vercel Hobby function limit.
6. PR #110 and #108 overlap with newer #116. Avoid duplicate commits and duplicate tests.
7. Monitoring is scheduled and in-app alerts are the source of truth. A real, owner-controlled test alert and external delivery are separate gates; never induce a Production vulnerability or regression to manufacture an alert.

## Release gates — do not mark complete until evidence exists

- [x] Current Production account sign-in and account-status UI verified by owner-provided live page.
- [x] Cloud scan history and Analytics loaded in Production.
- [x] Monitoring active and latest project-3jyda.vercel.app result shown as 100/100 Low in owner-provided live page.
- [x] PR #116 isolated account-data, team workspace, and Auth CI workflows passed.
- [x] PR #117 six workflows passed, including isolated Auth-backed per-user preference persistence and two-account isolation; Google OAuth and real inbox delivery remain unverified.
- [ ] Complete code review and reconcile PR #116 against current main; confirm every included test is deterministic and no Preview/Production safety boundary is weakened.
- [ ] Reconcile unique changes from #84, #85, #89, and #90 against current main; add missing regression tests on a fresh current-main branch.
- [x] Per-user verified opt-in preference, explicit consent, server-managed storage, and account disable control implemented in PR #117; in-app alerts remain the source of truth.
- [x] Real isolated Supabase Auth integration test for preference persistence and two-account isolation passed; connect no sender until OAuth is separately approved and a real non-production inbox test succeeds.
- [ ] Owner completes Google OAuth consent and a non-production real inbox test only if/when per-user email delivery is implemented and separately approved. Current PR #117 intentionally does not send mail.
- [ ] Live external AI provider request test in an authorized non-production environment; no paid call without explicit cost approval.
- [ ] Hosted protected Preview browser test without bypassing SSO or exposing live data.
- [ ] Full domain-ownership proof using a domain the owner controls; do not require purchasing a domain.
- [ ] Supabase Free-plan leaked-password protection gap: document compensating controls and obtain explicit risk acceptance, or seek separate approval for any paid upgrade. No upgrade without approval.
- [ ] Execute the documented non-destructive backup/export, checksum, encrypted off-site storage, and isolated restore rehearsal. Do not restore over Production.
- [ ] Real-device and cross-browser checks beyond the automated local Playwright suite.
- [ ] Reconcile and update the canonical release-readiness document with current deployment IDs, current main SHA, verified account/monitoring evidence, and remaining gates.
- [ ] Final security review, all CI green on one integrated current-main candidate, Preview validation, owner approval, then one consolidated Production release and post-deploy smoke test.

## Non-negotiable release safeguards

- No merge to main while a required release gate is open.
- No Production deployment before final owner approval and a green integrated candidate.
- No live Supabase schema, data, or Auth-setting mutation without separate explicit approval.
- No paid plan, paid service, custom domain, or paid AI call without explicit cost approval.
- No OAuth secrets, refresh tokens, passwords, or OTPs in chat or source control.
- No destructive deletion of branches, files, deployments, or user data.
- Keep the existing Production deployment available as rollback until the new release is verified.


### PR #90 stale-branch reconciliation (2026-12-09)

A path-by-path check of all 53 filenames changed by PR #90 confirms that every one of those paths already exists on current `main` (including the API modules, security/domain helpers, migration, tests, workflows, package files, and UI files). This establishes that PR #90 is not needed to introduce any missing file path. It does **not** establish that every old-branch file version is identical or safer than current `main`; its 154-commit/16-commit divergence and old base make wholesale merging unsafe. Keep the branch/PR preserved for audit history; do not merge it wholesale or delete it. Current main's versions remain authoritative unless a specific, reviewed behavioral difference is proven necessary.


PR #117 application-code checkpoint `bc0121d7ed679e11d04cd226c23a013205007ab4` and latest documentation-only head `4ad9ac3c45faf2fe6284153169d398c16d0260ba` both passed all six workflows; the latest Vercel Preview is READY. The isolated Auth test confirms per-user consent persistence and two-account isolation. Neither checkpoint verifies live Google OAuth or real email delivery.

A deeper feature comparison of the core PR #90 modules against current `main` also confirmed the major behaviors are already present: DNS/HTTPS-file/HTML-meta/automatic domain ownership verification; pinned SSRF-safe scanner and ownership fetches; HTML5 `parse5` link discovery; Preview fail-closed runtime configuration; monitoring worker retry/persistence handling; and current security response-header analysis. No unique release-required behavior was identified in these core areas, so no wholesale merge or speculative port is justified.

## Live Production monitoring evidence — 2026-12-09

Read-only aggregate checks against the main Supabase project confirm:
- 1 active site with a non-null ownership verification timestamp; 0 unverified sites.
- 672 monitoring runs in the last 7 days; 672 succeeded.
- Latest recorded scan: 2026-12-08 23:15:04 UTC; current stored score 100/100.
- 1 real alert record exists; latest 2026-12-06 14:30:04 UTC. No synthetic alert or Production regression was created.
- The Supabase Security Advisor still reports one warning: Leaked Password Protection Disabled (Free-plan limitation). No paid upgrade or Auth setting change was made.

The existing monitored asset's ownership gate is closed. Backup/restore, external OAuth/email delivery, external AI provider testing, risk acceptance for the leaked-password warning, protected hosted Preview session, and final owner-approved rollout remain open.


## Current verified checkpoint — 2026-12-11

This section supersedes the dated PR inventory and CI checkpoint above where they conflict. Historical entries are retained for audit context.

- Current Production `main`: `4a7f25fa3321ab45afd5fbb9d690c3c6d485a6a4`; the authorized Vercel Production deployment remains READY on that exact commit. No Production deployment or main-branch change was made during this checkpoint.
- Open pull requests currently verified: #119 (Draft; current candidate) and #118 (Draft; this inventory). PR #119 head is `8465cdd6840ce28c4173d459f3c92217062fd98d`, based on `main`, not merged.
- PR #119 Vercel Preview deployment `dpl_64GJZppgbqNV1BjUBU7ivm4sYHt7` is READY. This is a Preview build, not Production.
- All 9 GitHub check-runs on PR #119 head `8465cdd6840ce28c4173d459f3c92217062fd98d` completed successfully: CodeQL, local Auth E2E, disposable Supabase data E2E, Vercel Preview Comments, Preview browser audit, security tests, JavaScript analysis, syntax/SSRF guard, and scope-gate tests. 9 passed, 0 failed, 0 pending at the time checked.
- The Gmail OAuth adapter now bounds Google token and Gmail API response bodies to 16 KiB and applies a 10-second overall body-read timeout; malformed/oversized provider responses fail closed without exposing provider response content. Two regression tests cover oversized token and send responses.
- The unsubscribe expiry tests were made time-independent (use the runtime clock rather than a fixed 2026-12-09 timestamp); the complete PR #119 workflow suite then passed. This is test determinism only; no live Supabase data or Auth settings were changed.
- PR #119 remains deliberately disconnected from the monitoring worker. No email is sent, and no OAuth secret, refresh token, unsubscribe secret, or Vercel environment variable was configured.

### Non-Google work completed in this checkpoint

- Reviewed the current-main SSRF path: pinned DNS lookup, pinned socket transport, per-redirect target validation, redirect ceiling, IPv4/IPv6 public-address policy, and streamed response-body limits have dedicated unit/integration coverage.
- Reviewed AI Mentor validation and upstream response parsing: bounded request input, normalized evidence, fixed scanner finding/severity/status, defensive response checks, and bounded OpenAI response parsing are covered by tests.
- Reviewed Report API request and evidence normalization tests, including website scheme restrictions, score/check-count bounds, field-size limits, and safe evidence fields.
- Research workspace already has owner-scoped finding creation, update, delete, notes, and authorization-case workflow in current `main`; the older roadmap wording that finding editing is still outstanding is stale.
- No current evidence justifies importing stale PR #90 code: its unique file paths and core security behavior were previously reconciled against current `main`. It remains closed/preserved and must not be merged wholesale.

### Remaining gates not requiring Google setup

- [ ] Hosted protected Preview interactive session: requires the owner's authenticated browser session; do not bypass SSO or access protected account data.
- [ ] Controlled-domain ownership proof: requires a domain the owner controls or a user-approved test domain.
- [ ] Backup/export, checksum, encrypted off-site storage, and isolated restore rehearsal: requires an explicitly approved data-handling destination and must never restore over Production.
- [ ] Supabase Free-plan leaked-password-protection gap: document compensating controls and obtain explicit owner risk acceptance; no paid upgrade or Auth-setting change without approval.
- [ ] Real-device/cross-browser verification: automated Preview browser audit passed, but physical-device testing is not established by CI.
- [ ] External AI provider request: not run because a paid upstream call needs explicit cost approval; built-in fallback and isolated account-data tests are not evidence of a live paid provider call.
- [ ] Final integrated release review, owner approval, one consolidated Production rollout, and post-deploy smoke test.

Do not mark any of these gates complete from unit tests or a READY Preview alone. No main merge, Production deployment, Supabase schema/data/environment change, paid action, or destructive deletion is authorized by this checkpoint.


### Follow-up verification — 2026-12-11 (PR #119 head e56dbd749c857378271aa18def9c195157c40517)

- PR #119 remains Draft and unmerged. Its latest head is `e56dbd749c857378271aa18def9c195157c40517`; its Vercel Preview deployment `dpl_G7dLaNo9LtySo7CBjvEjdQp1YygF` is READY at `https://project-3jyda-ac8zjoc41-sentinel-ai14.vercel.app`.
- All 7 required GitHub workflows completed successfully on that exact head: CodeQL, isolated Supabase Auth E2E, isolated Supabase account-data/alert E2E, Preview browser/mobile audit, Main Security Hardening, Research Scope, and security API checks. 7 passed, 0 failed, 0 pending when checked.
- Additional review found that HTTPS-only unsubscribe validation did not yet bind the link to the configured Sentinel public origin. The Gmail sender now requires the unsubscribe URL origin to exactly match the configured public origin (or the existing Production-host fallback); cross-origin HTTPS links fail before any Google network request. A custom HTTPS Sentinel domain is accepted when it is the explicitly configured public URL. Regression tests cover both cases.
- The sender remains disconnected from the monitoring worker. This is code-level validation only: no Google OAuth, real inbox delivery, secret, Vercel environment variable, Supabase data/schema/Auth setting, Production deployment, or main merge was changed.
- The other non-Google release gates listed above remain open. A READY Preview and green CI do not replace owner-only protected-session testing, controlled-domain proof, approved backup/restore rehearsal, risk acceptance for the Free-plan leaked-password-protection gap, physical-device testing, or final owner release approval.


### Backup/restore preparation — 2026-12-11

- Added `docs/backup-restore-runbook.md` on the documentation-only PR #118 branch. It records the current Supabase Free-plan limitation (no automatic daily backups), official CLI logical-export commands, exclusions such as Storage object bytes and platform Auth/Function/Realtime settings, checksum/encryption requirements, and an isolated restore rehearsal that must never target Production.
- This is preparation only. No database export, secret access, off-site transfer, new Supabase project, restore, or live data change was performed. The backup/restore release gate remains **PENDING** until the owner approves a secure destination and an authorized workstation/operator completes and verifies the rehearsal.
