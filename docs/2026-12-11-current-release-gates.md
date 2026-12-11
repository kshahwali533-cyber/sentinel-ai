# Sentinel AI — Current Release Gates and Deferred Work

Date: 2026-12-11  
Repository: `kshahwali533-cyber/sentinel-ai`  
Production: `https://project-3jyda.vercel.app/`  
Current Production baseline recorded in the release inventory: `4a7f25fa3321ab45afd5fbb9d690c3c6d485a6a4`

This document supersedes older roadmap/issue wording where it conflicts with the verified December 11 checkpoint. Historical issues remain available for audit; old statements about empty monitoring, missing account history, or earlier PR counts must not be treated as current without re-verification.

## Explicitly deferred by owner

These are intentionally postponed and are not tasks to keep asking the owner to complete now:

1. **Database backup and restore rehearsal** — runbook is prepared, but no export, encrypted off-site transfer, new project, or restore has been run. Keep status DEFERRED. Do not create a cloud workstation, use a third-party shell, enter credentials, or incur charges without separate approval.
2. **Gmail / external email delivery** — keep Gmail OAuth consent, refresh-token setup, sender configuration, monitoring-worker email connection, and real inbox delivery DEFERRED. Do not send email. Keep the sender disconnected. Do not request or handle passwords, OTPs, OAuth secrets, or refresh tokens in chat.

The code in PR #119 is still a Draft candidate and is not Production functionality. Its seven required CI workflows passed on head `e56dbd749c857378271aa18def9c195157c40517`, and its Preview is READY, but the candidate must remain unmerged while email delivery is deferred. The latest Preview/CI evidence validates code paths; it does not validate live Google delivery.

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

## Verified evidence at this checkpoint

- PR #119 remains Draft and unmerged.
- PR #119 head `e56dbd749c857378271aa18def9c195157c40517`: all 7 required workflows passed.
- PR #119 Preview `dpl_G7dLaNo9LtySo7CBjvEjdQp1YygF`: READY.
- Documentation Preview for this inventory branch commit `b61b4b6031dd979db23bc807e4414c6478d71258`: READY at `https://project-3jyda-ptf7evw9q-sentinel-ai14.vercel.app`.
- The owner previously supplied Production evidence showing sign-in/account status, cloud scan history, Analytics, Monitoring, Teams, and Usage working. The release inventory also records 672 successful monitoring runs in a seven-day window at its December 9 read-only check. Do not rely on older issue text that says monitoring is unconfigured without checking newer evidence.
- No Production merge/deployment, Supabase schema/data/Auth mutation, paid action, backup export/restore, or Gmail delivery was performed as part of this checkpoint.

## Operating rules

- Keep PR #118 and PR #119 Draft until their respective gates and final owner approval are satisfied.
- Do not treat a READY Preview or passing CI as Production release approval.
- Do not upgrade Vercel/Supabase, buy a domain, create another Supabase project, or trigger paid AI requests without explicit cost approval.
- Do not delete branches, deployments, user data, or existing backups.
- Keep current Production available as the rollback point.
