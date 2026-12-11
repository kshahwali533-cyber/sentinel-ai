# Sentinel AI — Current Release Status

Date: 2026-12-12  
This is the authoritative status addendum for the release-readiness document. It supersedes older PR numbers, deployment IDs, and gate statements where they conflict with the evidence below. Historical records remain preserved.

## Production baseline

- Production branch: `main`
- Production commit: `4a7f25fa3321ab45afd5fbb9d690c3c6d485a6a4`
- Production Vercel deployment: `dpl_6F1aoAaTHCUBb6WgHs2c8xu3L7s5`
- Production state: **READY**
- Production URL: https://project-3jyda.vercel.app/
- Six workflows on the exact Production commit completed successfully: Main Security Hardening, Security API checks, Production Scanner Smoke Test, CodeQL, Mobile Lighthouse Audit, and Production Passive Security Baseline. 6 passed, 0 failed.
- Owner-provided live page evidence previously confirmed sign-in/account status, cloud scan history, Analytics, Monitoring, Teams, and Usage working. The integrated inventory records 672 successful monitoring runs in a seven-day read-only check. Do not use older issue text that predates this evidence as current status.

## Candidate code

- PR #119 remains Draft and unmerged. Head: `e56dbd749c857378271aa18def9c195157c40517`.
- All 7 required workflows passed on that exact head; Preview deployment `dpl_G7dLaNo9LtySo7CBjvEjdQp1YygF` is READY.
- PR #119 contains per-user email consent and Gmail OAuth sender work. The sender is disconnected from the monitoring worker. No email is sent and no live OAuth credentials are configured.
- A READY Preview and green CI are not Production approval.

## Latest verification — PR #120 and account reliability

- PR #120 latest documentation head `3c1752b4ea41325616ebb379857567c414a48106` completed all 7 required workflows successfully, including isolated Supabase Auth E2E, account-data/alert E2E, Preview browser/mobile audit, CodeQL, Main Security Hardening, Research Scope Gate Tests, and Security API checks. Its Vercel Preview deployment `dpl_7u6xje9CW9HgREYy6vsxtXVhchRo` is READY at https://project-3jyda-p1rjsavme-sentinel-ai14.vercel.app. It remains Draft and unmerged.
- PR #121 account-status/dashboard isolation fix, head `12b84e50c62bd5d3e48634b3e9e89f5d1399fdd2`, passed all 7 required workflows and is Ready for Review, not merged.
- PR #122 installable PWA, head `a26772b78d0492c01645c8ebce528453b83ead57`, passed all 7 required workflows before a final HTML whitespace correction. The corrected head `a26772b78d0492c01645c8ebce528453b83ead57` has a READY Preview deployment `dpl_2grSAYohPXRBSETzP1efRoWjvbif`; CI on the corrected head is still being re-verified at https://project-3jyda-og86jk17j-sentinel-ai14.vercel.app. PR #122 is Ready for Review, not merged. It provides browser-based installation and a restricted offline app shell; it is not an APK or Play Store release.
- Read-only Vercel review found no Production runtime error clusters in the last 24 hours. The exact Production deployment also returned no matching `error`/`fatal` runtime-log entries in the latest 50-minute query. This does not rule out browser-only failures.
- Code review confirms the browser auth flow uses the same-origin Supabase proxy, subscribes to auth-state changes synchronously, defers UI refresh outside the callback, and bounds `getSession()` with an 8-second timeout. Existing isolated Auth E2E and auth-flow regression tests pass. A protected owner browser session and physical Android verification remain open; no private account session was accessed.

## Explicitly deferred by owner

1. **Backup/export/restore:** the runbook is prepared, but no database export, encrypted off-site copy, new project, or restore has been performed. Keep this DEFERRED. Do not ask the owner to arrange a computer/cloud workstation now, create cloud resources, or incur charges.
2. **Gmail/OAuth/external email:** defer OAuth consent, refresh-token setup, sender configuration, worker integration, and real inbox delivery. Keep the sender disconnected; do not send email or request secrets/OTP/passwords.

Do not make these two items active tasks until the owner explicitly reopens them.

## Remaining gates

| Gate | State | Evidence/closure |
|---|---|---|
| Protected hosted Preview interactive session | PENDING | Owner's authenticated browser session; no SSO bypass |
| Real Android device verification | PENDING | Owner checks key flows on their phone; automated CI is not a physical-device test |
| Controlled-domain ownership proof | PENDING / optional for default-host beta | Use a domain already controlled by the owner or an approved test domain; no purchase required |
| Supabase Free leaked-password protection | PENDING decision | Document compensating controls and obtain explicit owner risk acceptance; no paid upgrade/Auth change without approval |
| External paid AI provider request | DEFERRED pending explicit cost approval | No paid upstream request without permission |
| Final integrated security review | PENDING | Review a single current-main candidate and exact-commit CI/Preview evidence |
| Production rollout | NOT AUTHORIZED | Requires final owner approval, one consolidated rollout, and post-deploy smoke test |

## Safe work that can continue

- Non-invasive review and automated tests for account/login reliability, scanner safety, reports, monitoring persistence, Research ownership isolation, Team role isolation, and mobile responsiveness.
- Reconcile old issue/roadmap statements against current evidence; do not duplicate already integrated features.
- Keep all candidate changes on branches/Preview until final release approval.

## Safety boundaries

- No Production merge/deployment is authorized by this status note.
- No live Supabase schema/data/Auth changes, paid plans/services, custom-domain purchase, OAuth secret handling, or destructive deletion.
- Preserve the existing Production deployment as rollback.
- Keep PR #119 Draft while Gmail delivery is deferred.
