# Sentinel AI — Early Access Sales Readiness

**Status:** Internal working document — owner review required  
**Positioning:** Limited Early Access / Public Beta  
**Product:** Sentinel AI — Understand Risk. Strengthen Defense.  
**Production URL:** https://project-3jyda.vercel.app/  
**Last source review:** 2026-12-29

## 1. Current verified release baseline

- GitHub repository: `kshahwali533-cyber/sentinel-ai` (public; default branch `main`).
- Current Production source commit: `772840b92dc9a085ba7f697b5cef43b3e8290978`.
- Vercel Production deployment: `dpl_EtPMBf1pPLsvrzQHcKsJLz26LbAo`, state `READY`, linked to the same `main` commit.
- Six GitHub Actions runs on that exact Production commit completed successfully: Production Scanner Smoke Test, Main Security Hardening, CodeQL, Security API Checks, Mobile Lighthouse Audit, and Production Passive Security Baseline.
- The existing Early Access sales-readiness PR (#201) has seven successful PR workflow runs on its current head, including isolated Supabase Auth and account-data E2E, browser/mobile audit, Research Scope, CodeQL, Security API, and Main Security Hardening.
- Vercel project metadata reports SSO protection enabled for all deployments except custom domains. The only attached domain returned by Vercel is the default `project-3jyda.vercel.app`; no custom domain is attached. Public access for an ordinary external customer is therefore **not verified and must be treated as blocked** until tested and explicitly authorized for any setting change.
- The application’s Usage section states that no payment provider is connected and no subscription or charge is active. No checkout, paid subscription, invoice automation, or payment collection is available in the current product.
- Current Vercel project uses Node.js `24.x`; the repository package manifest pins `@supabase/supabase-js` `2.119.0` and `parse5` `8.1.1`.

This status is a source-based snapshot, not a certification, independent penetration test, or guarantee of security.

## 2. What we can honestly offer today

Sentinel AI is a defensive security workspace intended to help website owners and security practitioners review website security posture, follow public vulnerability intelligence, organize monitoring and scan history, and understand findings.

Current product areas include:
- Website security posture scanning and findings.
- Account-based scan history and security analytics.
- Monitoring workspace for verified assets.
- Public vulnerability intelligence with source attribution, including CISA KEV.
- Static/configuration review for AI agent security.
- Private team workspaces and collaboration records.
- Research and Challenge workspaces for organizing authorized, analysis-only work.

This is an early-access product, not a managed security service, penetration-testing engagement, incident-response service, compliance certification, or guarantee that a website is secure.

## 3. Customer-facing description

**Short description**

Sentinel AI is an early-access cyber defense workspace that brings website security checks, scan history, monitoring workflows, vulnerability intelligence, and guided security reviews into one place.

**Long description**

Understand your website's security posture and keep your defensive work organized. Sentinel AI brings together website security checks, account-based scan history and analytics, monitoring workflows for verified assets, public vulnerability intelligence with source attribution, and structured reviews for AI agent configurations. It is currently offered as limited Early Access. Findings are signals for investigation—not proof that a system is secure or compromised.

## 4. Scope and safe-use boundaries

- Users may scan only websites and systems they own or are explicitly authorized to assess.
- A scan is a limited security-configuration review, not a full penetration test or exhaustive vulnerability assessment.
- Public vulnerability catalog entries describe the source catalog; they do not indicate attacks against a customer's asset.
- AI agent reviews are configuration/static reviews; do not represent them as runtime red-team testing.
- Research and Challenge Hub records are organizational and analysis-only; they do not execute exploits, send target traffic, or submit reports.
- Team invitations are currently shared manually; do not advertise automated email delivery.
- Do not imply that every module is production-grade or that monitoring guarantees detection or response.
- Do not promise a service-level agreement, guaranteed detection, uninterrupted monitoring, remediation, or incident response.

## 5. Commercial status — hard release blockers

**Do not accept paid customers or collect money through the app yet.**

1. **Public access:** Vercel reports SSO protection enabled and no custom domain attached. Confirm ordinary external access first. Any change to Vercel SSO/deployment protection requires the owner's explicit approval.
2. **Payments:** No payment provider, checkout, subscription, invoice automation, or billing lifecycle is implemented. Research provider eligibility for a Pakistan-based seller, including receiving and withdrawal capability, before selecting an integration. Do not assume a provider is available based on marketing pages alone.
3. **Legal and trust:** Review and publish accurate Terms of Service, Privacy Policy, acceptable-use and scan-authorization rules, support contact, retention/deletion disclosures, refund/cancellation terms, and the seller's legal/tax details before paid onboarding.
4. **Support and operations:** Define a real support mailbox, response expectations, account recovery route, incident contact, backup/restore approach, and a process for handling customer data requests.
5. **Live acceptance:** Complete owner-led live checks for signup/login/recovery, a customer-authorized scan, saved history, report export, usage limits, monitoring verification/alerts, and account isolation. CI success is not a substitute for this test.

## 6. Fastest safe launch sequence

### Gate A — Limited no-charge evaluation
- Resolve public access only after owner authorization.
- Invite a maximum of 5 website-owning businesses and 5 security practitioners for a clearly labelled, no-charge Early Access evaluation.
- Obtain written permission for every website added or scanned.
- Start with one low-risk customer-owned website per participant.
- Provide manual onboarding and support; do not promise automated email invitations.
- Collect feedback and record any inaccurate or unclear finding.

### Gate B — Paid offer definition
- Select one narrow paid offer based on validated customer demand and measured service cost.
- Specify price, billing period, included scans/sites/seats, fair-use limits, overage behavior, cancellation, refund rules, and support scope.
- Confirm payment provider eligibility for a Pakistan-based seller, successful receipt, withdrawal to the seller's own account, fees, settlement time, refunds, disputes, and tax obligations.
- Obtain owner approval for the provider, price, and any recurring-billing behavior before implementation.

### Gate C — Paid launch
- Implement payment checkout and server-side verification only after Gate B approval.
- Enforce plan entitlements on the server; never trust browser-only plan labels or client-supplied usage counts.
- Add payment webhook signature verification, idempotency, replay protection, subscription state reconciliation, cancellation/refund handling, and audit events.
- Test with provider sandbox/test mode, then owner-approved low-value live transaction and refund.
- Publish accurate terms and pricing only after all preceding checks pass.

## 7. Sales qualification and onboarding

Before enabling an external customer:
1. Confirm the customer owns or is authorized to assess each target.
2. Explain Early Access scope and known limitations.
3. Have the customer create an account and verify access to the live product.
4. Start with one low-risk, customer-authorized website.
5. Review output with the customer and distinguish confirmed observations from informational signals.
6. Record feedback on accuracy, clarity, usefulness, monitoring expectations, and willingness to pay.
7. Do not promise remediation, incident response, or a security certification.

## 8. Claims we must not make

Do not claim:
- Enterprise-grade certification or independent audit unless documented.
- Complete protection, guaranteed security, zero vulnerabilities, or guaranteed detection.
- Full penetration testing, autonomous exploitation, or incident response.
- Live global attack tracking; the globe illustration is illustrative, not a live attack map.
- Automated team email invitations or payment processing.
- Customer outcomes, testimonials, uptime, or detection rates without measured evidence and permission.

## 9. Owner decisions / actions required

The next customer-visible release is blocked until the owner explicitly authorizes the public-access decision. The exact Vercel project setting currently reports SSO protection enabled, and no custom domain is attached.

**Single next owner action:** confirm whether you authorize disabling Vercel SSO/deployment protection for the Production `project-3jyda.vercel.app` hostname so ordinary customers can access the public product. No setting will be changed until that explicit approval is received.

Separate owner approvals will still be required for:
- Payment provider and legal seller/receiving-account verification.
- First paid offer, price, billing period, and refund/cancellation rules.
- Support contact and final legal/trust wording.
- Any Production release, Supabase changes, secrets, OAuth, custom domain/DNS, or paid plan upgrade.

---
This is an internal sales-readiness baseline. It does not activate billing, change Production behavior, change Vercel settings, or create a customer contract.

## 10. Additional source-code review — 2026-12-29

Reviewed the current `main` source for `index.html`, `api/scan.js`, `api/usage.js`, `api/monitoring-run.js`, `api/_lib/safe-fetch.js`, `api/_lib/pinned-request.js`, `api/_lib/public-ip.js`, `api/_lib/supabase-admin.js`, and the dashboard/action/analytics browser scripts.

Verified positive controls:
- Authenticated scans reserve monthly allowance through the server-side `reserve_scan_allowance` RPC and complete/cancel that reservation through server-side RPCs; the client cannot directly set its own quota.
- Scanner target validation checks HTTP(S), rejects credential-bearing URLs and private/local destinations, resolves hostnames, validates resolved addresses, pins the outbound connection to a validated IP, and manually validates redirect destinations.
- Scan responses are limited in size, discovery is bounded, and the scanner describes path/parameter findings as indicators rather than proof of a vulnerability.
- Preview deployments fail closed for the production Supabase service-role client.
- Usage API reads the account entitlement and metered events server-side; it explicitly reports that billing is not connected.
- The public HTML footer contains a privacy/analytics explanation, but the reviewed footer has no visible Terms of Service, Privacy Policy, Acceptable Use / scan authorization links, or support contact. These are launch blockers, not reasons to invent legal text or contact details.

Review boundary:
- This was a source review, not a full repository audit, live exploit test, independent penetration test, or legal review.
- No code, database, environment variable, Vercel setting, or Production behavior was changed by this review.

## 11. Payment-provider research refresh — official Paddle sources checked 2026-12-29

Paddle remains the first provider worth an owner-led eligibility check, but approval and a usable Pakistan payout route are not yet verified for this seller.

Official references:
- Paddle supplier-country policy: https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle
- Paddle Pakistan business page: https://www.paddle.com/billing/pakistan
- Paddle payout schedule and methods: https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid
- Paddle payout currencies: https://www.paddle.com/help/manage/get-paid/can-i-be-paid-in-my-local-currency
- Paddle public pricing: https://www.paddle.com/pricing
- Paddle identity verification: https://www.paddle.com/help/start/account-verification/what-is-identity-verification
- Stripe country availability: https://stripe.com/global

What the official pages currently say:
- Pakistan does not appear in Paddle's published unsupported-supplier-country list, and Paddle has a Pakistan-focused business page. This makes an application reasonable to investigate, but neither page guarantees acceptance of this specific seller or business.
- Paddle's published standard pay-as-you-go price is 5% + USD 0.50 per checkout transaction; confirm applicable terms and any exceptions in the approved account.
- Payouts follow a monthly schedule, normally sent between the 2nd and 15th after the balance reaches the minimum USD 100 threshold (or equivalent GBP/EUR threshold).
- Published bank/wire payout currencies include USD, GBP, EUR and others, but not PKR. The receiving bank or payout partner may apply conversion and fees. The actual Pakistan bank/Payoneer route must be confirmed in the seller's own approved payout settings.
- Paddle describes identity verification and may request government-issued ID and proof of address depending on the seller's details.
- Stripe's global availability list does not list Pakistan as a supported account country at the time checked.

Decision: **Do not integrate Paddle or Stripe yet.** The owner must complete genuine identity/business verification and confirm that the seller's own Pakistan payout destination is accepted, including currency, fees, minimum threshold and settlement timing. Do not use another person's identity, country, or bank details. No provider account was connected and no payment credentials were requested or changed.

## 12. Privacy accuracy issue found and corrected in the working branch

A deeper source review found that the previous footer statement, "We do not store IP addresses", was inaccurate:
- `api/scan.js` calls `getTrustedClientIp` and passes the client IP to `check_scan_rate_limit`.
- The database function stores the IP address as the primary key in `scan_rate_limits`, with a request counter and rate-window timestamp.
- The reviewed schema/function does not define an automatic expiry/deletion schedule for these rows.
- The product analytics event stream is separate: it records a random browser-session identifier, path, coarse country, broad device category, referring domain, feature and static action labels. It does not intentionally collect typed form values, passwords, or scan evidence as analytics labels.
- Authenticated scan history stores website URL, score, risk level, scan ID and structured checks. Monitoring tables store verified-domain metadata, monitoring results and alerts. Research/team features store user-entered workspace records.

**Working-branch correction:** the public footer copy in `index.html` was changed to disclose IP-based scan rate limiting separately from product analytics. This is a code change on the unmerged PR branch only; Production is unchanged. It must pass CI and receive owner approval before any Production release.

## 13. Customer legal and support document drafts created

The following internal drafts were added to this same PR branch:
- `docs/customer-privacy-notice-draft.md` — source-based inventory of account, scan, monitoring, research, team, analytics, browser-storage, provider, and IP-rate-limit data.
- `docs/customer-terms-of-service-draft.md` — beta service scope, authorization duties, acceptable-use boundaries, limitations, and legal-review placeholders.
- `docs/acceptable-use-authorization-policy-draft.md` — written authorization requirements and prohibited security activity.
- `docs/early-access-support-runbook.md` — support intake, incident triage, privacy request handling, and onboarding operations.

These are explicitly marked **draft / not approved for publication**. The owner has not supplied a legal operator identity, business address, monitored support/privacy/security email, governing-law choice, or approved data-retention schedule. Those fields are intentionally left as blockers, not invented. The current application has a scan-history clearing action but no complete self-service account deletion flow was verified. The IP rate-limit retention gap also remains open; the footer now discloses the collection but no retention promise is made.

No legal page was published or linked from the app, no customer contract was activated, no support mailbox was created, and no Production setting or database was changed.

## 14. Current status after these additions

- Working branch includes internal sales-readiness report, four customer/legal/support drafts, and a corrected privacy footer disclosure.
- Vercel Preview must be rebuilt and CI rerun for the latest code commit before review.
- PR remains draft/unmerged; Production remains on the previously verified main commit.
- Remaining release gates: external customer access (SSO/deployment protection decision), owner legal identity and monitored contact details, privacy retention/deletion controls, legal review, live customer acceptance, payment-provider seller/payout verification, and separate owner approval for paid checkout and Production release.
