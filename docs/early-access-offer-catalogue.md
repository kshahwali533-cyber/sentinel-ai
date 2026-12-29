# Sentinel AI — Early Access Offer Catalogue (Internal Draft)

**Status:** Commercial packaging draft — not a live offer, not a checkout page, owner approval required.
**Positioning:** Limited Early Access / Public Beta.
**Promise:** Help website owners understand observable security posture and organize defensive follow-up. Never promise that a site is secure, fully tested, or protected against every attack.

## Launch approach

Do not try to sell all 14 modules separately. Sell outcomes using the existing modules, with one clear starting offer and two expansion paths. Keep all package limits tied to verified server-side entitlements; do not publish limits until they are checked in code and in a live account.

## Offer 1 — Website Security Snapshot

**Buyer:** A website owner who wants a clear first look at their website's publicly observable security configuration.

**Uses existing capabilities:** Security Scanner, findings and risk explanations, public vulnerability intelligence where relevant, and account-based scan history.

**Customer receives:** A limited configuration scan, a plain-language explanation of observed findings, and a prioritized list of defensive follow-up actions. Any report/export format must be confirmed in the live customer workflow before it is advertised.

**Does not include:** Full penetration testing, exploit validation, source-code review, remediation, compliance certification, uptime guarantee, or incident response.

**Commercial model to validate:** One-time fixed-fee assessment. Price is intentionally unset until scan cost, support time, report workflow, taxes, payment fees, and refund handling are measured.

## Offer 2 — Website Defense Monitoring

**Buyer:** A website owner who wants recurring visibility into a small number of verified assets.

**Uses existing capabilities:** Verified-asset Monitoring, scan history, alerts, and Analytics.

**Customer receives:** Access to the monitoring workflow and recorded results/alerts for assets the customer has verified and is authorized to monitor.

**Limits and exclusions:** Monitoring is currently beta and must not be marketed as guaranteed 24/7 detection, managed SOC, incident response, or guaranteed alert delivery. The current product snapshot documents a maximum of five verified sites; confirm the live server-side enforcement and scheduler behavior before publishing any tier limit or monitoring frequency.

**Commercial model to validate:** Monthly subscription only after monitoring reliability, entitlement enforcement, payment webhooks, cancellation, and support load are proven.

## Offer 3 — Team Defense Workspace

**Buyer:** A small web or security team that needs shared defensive records and structured collaboration.

**Uses existing capabilities:** Teams, Research, Challenge Hub, Intelligence, Analytics, and scan history.

**Customer receives:** A shared workspace for organizing authorized defensive work, public vulnerability references, and analysis records.

**Limits and exclusions:** Do not imply automated email invitations, live collaborative response, exploit execution, or managed security services. Team invitations are currently manual; Research and Challenge Hub are analysis/organization workflows.

**Commercial model to validate:** Per-workspace or per-seat subscription only after role isolation, invitation workflow, member lifecycle, and server-side entitlements are tested with external accounts.

## Sales sequence

1. Start with Offer 1 as the narrowest, easiest-to-explain customer problem.
2. Use Offer 2 as an expansion only after a customer confirms the need for recurring monitoring and the beta limitations are clear.
3. Offer 3 only to teams after a real multi-account acceptance test.
4. Do not list a price, accept payment, or promise availability until provider eligibility, payout destination, taxes, refund/cancellation terms, and server-side billing enforcement are approved and tested.

## Customer-facing copy draft

**Headline:** Know what your website is exposing. Plan your next defensive steps.

**Description:** Sentinel AI helps website owners review observable security configuration, understand findings, follow trusted vulnerability intelligence, and keep defensive activity organized in one workspace.

**Early Access note:** Sentinel AI is in Public Beta. Scans are limited checks, not full penetration tests. Findings require human review. Only scan systems you own or are explicitly authorized to assess.

**Call to action:** Request an Early Access evaluation.

## Proof required before any offer goes live

- [ ] Anonymous visitor can reach Production without a Vercel SSO prompt.
- [ ] A new external customer can sign up, sign in, recover access, and isolate their data.
- [ ] One customer-owned domain completes the documented scan workflow with understandable findings.
- [ ] Scan allowance, monitoring limits, and team roles are enforced server-side and shown accurately.
- [ ] Report export, if included, works on supported mobile and desktop browsers.
- [ ] Privacy, Terms, Acceptable Use/Authorization, support and security contacts are approved and published.
- [ ] IP rate-limit data retention/deletion is implemented and verified; privacy text matches behavior.
- [ ] A Pakistan-based payment provider approves the seller's own identity and payout route; fees, settlement, refunds, and tax handling are understood.
- [ ] Checkout, signed webhooks, idempotency, subscription state, cancellation, and refunds pass sandbox and owner-approved live tests.
- [ ] Owner approves prices, limits, public copy, and the Production release.

## Owner inputs still required

The following must come from the owner and must not be fabricated: legal seller name and address, monitored support/privacy/security email, final prices, tax/registration position, chosen provider and verified payout account, refund/cancellation policy, and final legal approval.

**Current decision:** This catalogue packages existing capabilities into three coherent offers; it does not mean any offer is currently purchasable. The fastest path is to validate Offer 1 first, then add recurring offers only when the operational and payment gates are met.
