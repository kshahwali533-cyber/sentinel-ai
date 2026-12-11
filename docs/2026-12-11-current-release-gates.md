# Sentinel AI — Current Release Gates and Deferred Work

Date: 2026-12-12  
Repository: `kshahwali533-cyber/sentinel-ai`

This document supersedes older roadmap/issue wording where it conflicts with the current verified release checkpoint. Historical issues remain available for audit; old statements about empty monitoring, missing account history, or earlier PR counts must not be treated as current without re-verification.

## Explicitly deferred by owner

These are intentionally postponed and are not tasks to keep asking the owner to complete now:

1. **Database backup and restore rehearsal** — runbook is prepared, but no export, encrypted off-site transfer, new project, or restore has been run. Keep status DEFERRED. Do not create a cloud workstation, use a third-party shell, enter credentials, or incur charges without separate approval.
2. **Gmail / external email delivery** — keep Gmail OAuth consent, refresh-token setup, sender configuration, monitoring-worker email connection, and real inbox delivery DEFERRED. Do not send email. Keep the sender disconnected. Do not request or handle passwords, OTPs, OAuth secrets, or refresh tokens in chat.

PR #119 is a Draft candidate and is not Production functionality. Its seven required CI workflows passed on head `e56dbd749c857378271aa18def9c195157c40517`, and its Preview is READY, but it must remain unmerged while email delivery is deferred.

## Work that can continue without the deferred items

- Maintain the existing Production service; do not merge or deploy a candidate without final approval.
- Continue code review and non-invasive tests on current-main behavior, especially account-status/login reliability, scanner safety, report generation, monitoring persistence, research ownership isolation, team role isolation, and mobile responsiveness.
- Keep automated Preview browser/mobile audit evidence distinct from a real physical-device check.
- Reconcile stale issue/roadmap statements against current verified evidence rather than implementing duplicate or superseded features.
- Keep product claims accurate: Agent Security is a static assessment of user-declared capabilities and safeguards; it is not source-code scanning, runtime execution, or continuous enforcement.

## Remaining gates requiring owner participation or a later explicit decision

| Gate | Current status | What closes it |
|---|---|---|
| Protected Preview interactive test | PENDING | Owner tests in their authenticated browser session; never bypass SSO or access private account data |
| Physical-device check | PENDING | Owner tests key flows on their Android phone; CI audit is not a substitute |
| Domain ownership proof | PENDING / optional for default-host beta | Use a domain the owner already controls or an explicitly approved test domain; no purchase required |
| Supabase Free leaked-password protection | PENDING decision | Owner accepts documented residual risk/compensating controls, or separately approves a paid plan/Auth change |
| External paid AI provider request | DEFERRED pending cost approval | Explicit approval for a non-production upstream request; do not incur cost silently |
| Final integrated security review | PENDING | Review one current-main candidate, exact commit CI, Preview evidence, and rollback point |
| Production rollout | NOT AUTHORIZED YET | Owner's explicit final approval, then one consolidated rollout and post-deploy smoke test |

## Latest verification — PR #120 and account reliability

- PR #120 latest documentation head `3c1752b4ea41325616ebb379857567c414a48106` completed all 7 required workflows successfully. Its Vercel Preview deployment `dpl_7u6xje9CW9HgREYy6vsxtXVhchRo` is READY at https://project-3jyda-p1rjsavme-sentinel-ai14.vercel.app. It remains Draft/unmerged.
- PR #121 account-status/dashboard isolation fix, head `12b84e50c62bd5d3e48634b3e9e89f5d1399fdd2`, passed all 7 required workflows and is Ready for Review, not merged.
- PR #122 installable PWA, head `a26772b78d0492c01645c8ebce528453b83ead57`, passed all 7 required workflows before a final HTML whitespace correction. Corrected head `a26772b78d0492c01645c8ebce528453b83ead57` Preview `dpl_2grSAYohPXRBSETzP1efRoWjvbif` is READY; CI on that corrected head is still being re-verified. PR #122 is Ready for Review, not merged. It supports browser installation and a restricted offline app shell, not APK/Play Store distribution.
- Read-only Vercel review found no Production runtime error clusters in the last 24 hours and no matching `error`/`fatal` logs for the exact Production deployment in the latest 50-minute query. This is server-side evidence only; it cannot exclude browser/network failures.
- Static review confirms the same-origin Supabase proxy, synchronous auth-state subscription with deferred UI refresh, and an 8-second `getSession()` timeout. Existing isolated Auth E2E and auth-flow regression tests pass. The protected owner browser session and real Android check remain pending; no private account session was accessed.

## Verified evidence at this checkpoint

- Current Production commit `4a7f25fa3321ab45afd5fbb9d690c3c6d485a6a4`; deployment `dpl_6F1aoAaTHCUBb6WgHs2c8xu3L7s5` is READY.
- Six workflows on that exact Production commit completed successfully: Main Security Hardening, Security API checks, Production Scanner Smoke Test, CodeQL, Mobile Lighthouse Audit, and Production Passive Security Baseline.
- PR #119 remains Draft and unmerged. Its head `e56dbd749c857378271aa18def9c195157c40517` passed all 7 required workflows; its Preview is READY.
- Owner-provided Production evidence previously showed sign-in/account status, cloud scan history, Analytics, Monitoring, Teams, and Usage working. The integrated inventory records 672 successful monitoring runs in a seven-day window at its December 9 read-only check.
- No Production merge/deployment, Supabase schema/data/Auth mutation, paid action, backup export/restore, or Gmail delivery was performed as part of this checkpoint.

## Operating rules

- Keep PR #119 Draft until Gmail is explicitly reopened and its independent gates are satisfied.
- Do not treat a READY Preview or passing CI as Production release approval.
- Do not upgrade Vercel/Supabase, buy a domain, create another Supabase project, or trigger paid AI requests without explicit cost approval.
- Do not delete branches, deployments, user data, or existing backups.
- Keep current Production available as the rollback point.
