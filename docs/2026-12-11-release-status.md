# Sentinel AI — Current Release Status

Date: 2026-12-12  
This document is the current release-status addendum. Older release notes remain historical and must not override the evidence below.

## Production baseline

- Production branch: `main`
- Production commit: `f71e0c551a321249d9ebf2edf6c8c49c06a564b0`
- Vercel deployment: `dpl_WPrvYat7tU6RuGtSybtYTqTbQkpB`
- Deployment state: **READY**
- Production URL: https://project-3jyda.vercel.app/
- PR #129 was merged after all 7 GitHub workflow runs completed successfully. Its Production build completed and Vercel confirmed READY.
- PR #129 makes report action-plan guidance accurate when scans have zero warnings.
- PR #128 previously merged the report print/PDF and CSV export asset-path fix. The code is deployed; real-device confirmation remains pending.
- Owner-provided live page evidence showed account status/sign-in, cloud scan history, scanner, Analytics, Monitoring, Intelligence, Research, Teams, and Usage available. A shared self-scan showed 100/100 Low risk at that point in time; it is not a guarantee for future scans or other targets.

## Recently merged PRs

- #121 account-status/dashboard isolation.
- #122 installable PWA with restricted offline app shell.
- #124 automatic PWA install offer.
- #125 product positioning and Lighthouse retry.
- #126 professional report title and accurate API disclaimer.
- #127 duplicate disclaimer cleanup and global cyber-defense footer.
- #128 report print/PDF and CSV export asset-path correction.
- #129 zero-warning report action-plan correction.

PWA installation is browser-based; it is not an APK or Play Store release.

## Draft / deferred work

- PR #119 remains Draft and unmerged. Gmail OAuth and external email delivery are intentionally deferred; sender remains disconnected, and no live credentials or real inbox delivery are configured.
- Database backup/export/restore rehearsal remains DEFERRED. A runbook exists, but no database export, off-site transfer, new project, or restore has been performed.
- Do not reopen these deferred items or ask the owner for passwords, OTPs, OAuth secrets, or refresh tokens unless the owner explicitly asks to resume that work.

## Remaining owner-side verification

| Gate | State | Closure |
|---|---|---|
| Protected hosted Preview interactive session | PENDING | Owner tests in their authenticated browser session; no SSO bypass |
| Physical Android verification | PENDING | Owner tests installation, opening, offline shell, and key report actions; CI does not replace device testing |
| Supabase Free leaked-password protection | PENDING decision | Document compensating controls and obtain explicit risk acceptance, or separately approve a paid plan/Auth change |
| Final integrated security review | PENDING | Review current Production commit, exact-commit CI, deployment, known limitations, and rollback point |
| Public-beta acceptance | PENDING | Owner reviews the live service and explicitly accepts remaining limitations |

The default Vercel hostname is sufficient for beta. A custom domain is optional and must not be purchased without approval. No paid AI provider request or paid-plan upgrade is authorized.

## Safety boundaries

- Keep Gmail/OAuth and backup/export/restore deferred.
- No live Supabase schema/data/Auth changes without explicit approval.
- No paid services, custom-domain purchase, external email delivery, or destructive deletion without explicit approval.
- Preserve the current Production deployment as rollback.
- Automated CI and Vercel READY status are evidence for the tested commit, not a substitute for owner-side browser/device checks or a guarantee against third-party network failures.
