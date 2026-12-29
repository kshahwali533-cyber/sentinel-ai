# Sentinel AI — Privacy Notice (Draft for Owner + Legal Review)

> **DRAFT — NOT APPROVED FOR PUBLICATION.** This document contains unresolved owner, legal, retention, and vendor-verification items. Do not link it from the live product or treat it as a final privacy notice until every item in the publication checklist is completed.

**Service:** Sentinel AI — Understand Risk. Strengthen Defense.  
**Effective date:** [OWNER TO SET AFTER APPROVAL]  
**Legal operator / data controller:** [LEGAL NAME AND BUSINESS ADDRESS REQUIRED]  
**Privacy contact:** [MONITORED PRIVACY EMAIL REQUIRED]  
**Applicable jurisdiction:** [LEGAL REVIEW REQUIRED]

## 1. Scope

This notice describes the information currently handled by the Sentinel AI application as observed in the repository source on 29 December 2026. It is a technical inventory and drafting aid, not a claim that all hosting-provider processing has been independently verified.

Sentinel AI is an early-access defensive security workspace. It is not a managed security service or a guarantee that a website is secure.

## 2. Information we handle

### Account and authentication
- Email address and account identifiers used by Supabase Auth.
- Authentication and recovery requests are sent to Supabase Auth. Sentinel AI's own application tables do not intentionally store users' plaintext passwords.
- Account-related records are associated with the authenticated account ID.

### Scan and security workspace information
- Website URL/hostname submitted for a scan.
- Scan score, risk level, scan identifier, and structured check results saved to the account's scan history when the user is signed in.
- Verified monitoring domains, ownership-verification token, verification status, scan schedule/state, monitoring results, and alerts.
- Research workspace information users enter, such as project names, findings, notes, authorization references, scope details, reviewer assignments, and evidence descriptions.
- Team/workspace names, membership, role, invitation and audit information.
- AI-agent configuration is reviewed as static input in the browser; the product notice says it is not stored by that review feature. Users should still avoid entering secrets or confidential production data.

### Product analytics
The production application records limited product events, including page views, feature/section views, and static feature-action labels. The event data can include:
- A browser-session identifier (stored in session storage for the tab/session).
- The page path and product feature.
- A coarse country code supplied by the hosting platform.
- A broad device category (mobile, tablet, desktop, bot, or unknown).
- For page views, the referring domain (not the full referring URL).
- A code-authored action label; form contents, typed values, passwords, and arbitrary user-entered text are not used as analytics labels.

When a user is signed in, the analytics event may be associated with that account ID. When not signed in, the event may be recorded without an account ID.

### IP address used for scan rate limiting — important
The scan API reads the client IP address from the trusted Vercel request header (or socket fallback) and sends it to the `scan_rate_limits` database table to enforce a request limit. The IP address is stored as the table key and the request counter/window is updated on subsequent requests. The reviewed implementation does **not** define an automatic expiry or deletion schedule for these rows. Therefore, Sentinel AI must not claim that it never stores IP addresses or promise a fixed IP retention period until this is changed and verified.

### Browser storage
The application uses browser storage for appearance preferences, an internal-traffic analytics preference, a per-session analytics identifier, and local scan history for signed-out use. Supabase's authentication client also manages its session state in the browser. The exact browser persistence behavior can vary by browser and provider configuration.

## 3. Why we use information

Subject to final owner/legal review, the current purposes are:
- Create and authenticate accounts, recover access, and protect account sessions.
- Perform a user-requested website security configuration scan.
- Save and display the user's scan history, monitoring, analytics, research, and workspace records.
- Verify control of a domain before monitoring it.
- Enforce request limits and reduce abuse.
- Understand aggregate product usage and improve the product.
- Protect the service, investigate failures, and maintain security.

## 4. Service providers and external sources

The application source integrates with:
- **Supabase** for authentication and database services.
- **Vercel** for hosting, server execution, deployment, and web analytics.
- **jsDelivr** to deliver the pinned Supabase JavaScript client library.
- **CISA KEV and other public vulnerability sources** for vulnerability-intelligence features.
- A website selected by a user may receive HTTP(S) requests when the user starts a scan or verifies ownership for monitoring.

The legal operator must verify current provider terms, data-processing agreements, hosting regions, subprocessors, log retention, and international transfer terms before publication. Do not infer a data residency location from the user's location.

## 5. Sharing

Sentinel AI does not currently advertise selling personal information. Information may be processed by the service providers above to operate the application, or disclosed where legally required or necessary to protect the service and users. Team/workspace information may be visible to authorized members according to the workspace's roles and permissions. Users control what they export or share outside their account.

Do not upload passwords, API keys, authentication tokens, private keys, payment card data, or unnecessary personal information into scan notes, evidence, research records, or team workspaces.

## 6. Retention and deletion — unresolved publication blocker

- Scan history can be cleared through the in-app history control.
- The reviewed application does not expose a complete self-service account deletion flow.
- The reviewed rate-limit table has no verified automatic expiry schedule.
- The retention periods for monitoring records, research/workspace records, product analytics, authentication records, and provider logs have not yet been established in a published policy.

**Before publication:** the owner must approve and implement a data-retention schedule, verify actual deletion/cascade behavior for each table, create a monitored privacy-request contact, and test account/data deletion in an isolated environment. Until then, do not promise deletion within a particular number of days or claim that all account data is automatically deleted.

## 7. Security

The code includes account-scoped access controls and server-side protections, but no online service can promise absolute security. Do not send secrets or unnecessary sensitive information. Report suspected security issues using the verified security contact listed here: [SECURITY CONTACT REQUIRED BEFORE PUBLICATION].

## 8. Your choices and requests

A future public notice should explain how users can request access, correction, export, deletion, or raise a privacy concern. The current product has a scan-history clearing control, but no complete account-deletion workflow was verified. Add the real, monitored privacy contact here before publication: [PRIVACY EMAIL REQUIRED].

## 9. Children and eligibility

The service is not designed for children. The operator must obtain legal advice and define a minimum age and eligibility rules appropriate to the markets served before public launch.

## 10. Changes

The operator should date and publish material changes to this notice and explain how users will be notified.

## 11. Publication checklist — must be completed

- [ ] Confirm the legal operator's full name, business address, and applicable jurisdiction.
- [ ] Create and test a monitored privacy/support email address.
- [ ] Verify Supabase and Vercel processing terms, regions, subprocessors, and log retention.
- [ ] Fix the rate-limit IP retention gap or approve a truthful retention statement supported by implementation.
- [ ] Define retention and deletion periods for every account, scan, monitoring, research, workspace, and analytics data set.
- [ ] Implement and test complete account deletion and request handling.
- [ ] Review cookie/local-storage disclosures and any consent requirements for target markets.
- [ ] Obtain qualified privacy/legal review and owner approval.
- [ ] Only then create a public HTML page and link it from the app footer.
