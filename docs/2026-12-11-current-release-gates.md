# Sentinel AI — Current Release Gates and Deferred Work

Date: 2026-12-12  
Repository: `kshahwali533-cyber/sentinel-ai`

This is a current status snapshot. Historical issue and release notes remain preserved, but their older PR numbers, deployment IDs, and gate statements must not be treated as current when they conflict with this document.

## Current Production

- Production URL: https://project-3jyda.vercel.app/
- Latest Production commit: `f71e0c551a321249d9ebf2edf6c8c49c06a564b0` (PR #129).
- Vercel deployment: `dpl_WPrvYat7tU6RuGtSybtYTqTbQkpB` — **READY**.
- PR #129 passed all 7 GitHub workflow runs, was squash-merged, and its Production deployment reached READY.
- PR #129 corrects report action-plan wording for scans with zero warnings and adds regression coverage.
- PR #128 is also merged; its report print/PDF and CSV export asset paths were corrected. Physical Android verification of those report actions remains owner-side.
- The latest owner-provided live Production evidence showed account sign-in/status, cloud scan history, scanner, Analytics, Monitoring, Intelligence, Research, Teams, and Usage available. A previously shared self-scan showed 100/100 and Low risk; this is a point-in-time result, not a permanent guarantee.

## Explicitly deferred by owner

These remain postponed and must not be repeatedly reopened as active tasks without the owner's request:

1. **Database backup and restore rehearsal** — runbook exists, but no export, encrypted off-site transfer, new project, or restore has been performed. Keep DEFERRED. Do not create a cloud workstation, use a third-party shell, enter credentials, or incur charges without separate approval.
2. **Gmail / external email delivery** — keep OAuth consent, refresh-token setup, sender configuration, monitoring-worker email connection, and real inbox delivery DEFERRED. Do not send email or request passwords, OTPs, OAuth secrets, or refresh tokens.

PR #119 remains Draft/unmerged. Its email sender stays disconnected from the monitoring worker.

## Integrated work already merged

- PR #121 — account-status/dashboard isolation.
- PR #122 — installable PWA and restricted offline app shell; browser installation only, not an APK or Play Store release.
- PR #124 — automatic PWA install offer.
- PR #125 — product positioning and Lighthouse retry improvements.
- PR #126 — professional report title and accurate API disclaimer.
- PR #127 — duplicate disclaimer cleanup and global cyber-defense footer wording.
- PR #128 — report print/PDF and CSV export asset-path fix.
- PR #129 — accurate action-plan wording for zero-warning reports.

Do not recreate these features or reopen completed PRs as new work unless a reproducible regression is found.

## Remaining owner-side checks and decisions

| Gate | Status | What closes it |
|---|---|---|
| Protected hosted Preview interactive test | PENDING | Owner tests in their authenticated browser session; never bypass SSO or access private account data |
| Physical Android check | PENDING | Owner tests install/open/offline behavior and key report actions on their phone; automated CI is not a physical-device test |
| Supabase Free leaked-password protection | PENDING decision | Owner accepts documented residual risk/compensating controls, or separately approves a paid plan/Auth change |
| Final integrated security review | PENDING | Review current Production commit, exact-commit CI, Preview evidence, known limitations, and rollback point |
| Final public-beta acceptance | PENDING | Owner reviews the live product and explicitly accepts the remaining limitations |

The default Vercel hostname is sufficient for beta; a custom domain is optional. Do not buy a domain or upgrade Vercel/Supabase without explicit cost approval. No paid AI provider request is authorized.

## Safe work boundaries

- Continue only focused, non-invasive verification and fixes for reproducible defects in current-main behavior.
- Keep Preview browser/mobile audit evidence distinct from real owner-device verification.
- Do not change live Supabase schema, data, or Auth settings without explicit approval.
- Do not configure external OAuth/email, trigger paid services, export/restore the database, or delete branches, deployments, user data, or backups without explicit approval.
- Preserve the current Production deployment as the rollback point.
- A READY deployment and passing CI demonstrate the tested commit passed its automated gates; they do not replace owner-side physical testing or guarantee every third-party network path.
