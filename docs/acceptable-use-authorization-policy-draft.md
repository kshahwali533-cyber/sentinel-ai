# Sentinel AI — Acceptable Use & Scan Authorization Policy (Draft)

> **DRAFT — OWNER APPROVAL REQUIRED BEFORE PUBLICATION.** This is a product-safety policy draft, not a substitute for written authorization from an asset owner, program rules, or legal advice.

## 1. Core rule

Use Sentinel AI only for defensive work on:
1. Websites and systems you own; or
2. Assets for which you hold current, explicit written authorization.

A public URL, a domain in a bug-bounty directory, a public vulnerability listing, or a successful ownership check does not itself authorize security testing.

## 2. Required authorization record

Before scanning or monitoring a third-party asset, retain written permission that identifies:
- The asset owner and authorized point of contact.
- Exact domains, subdomains, IP ranges, applications, and paths in scope.
- Permitted methods and test categories.
- Start and expiry dates/time zone.
- Excluded systems, paths, accounts, and data.
- Rate limits, testing windows, stop conditions, and disclosure instructions.

Do not proceed if scope is ambiguous, expired, withdrawn, or inconsistent with the target's current program rules.

## 3. Permitted defensive use

Subject to the target owner's permission and product limits:
- Review public HTTP(S) security headers and configuration signals.
- Monitor domains after the required ownership verification.
- Review scan history and findings for remediation planning.
- Organize authorized assessment notes and evidence.
- Review AI-agent configuration as static text/configuration where supported.
- Consult public vulnerability intelligence with source attribution.

## 4. Prohibited activity

Do not use Sentinel AI to:
- Denial-of-service, load/stress testing, resource exhaustion, or traffic flooding.
- Exploit vulnerabilities, gain persistence, deploy malware, or execute arbitrary code.
- Steal credentials, tokens, cookies, private keys, or personal data.
- Phish, impersonate, socially engineer, or target individuals.
- Exfiltrate data, access another tenant, or test out-of-scope assets.
- Modify, delete, encrypt, or disrupt production data or services.
- Circumvent authentication, authorization, rate limits, or monitoring controls.
- Continue after a stop request, unexpected sensitive-data exposure, or out-of-scope redirect.
- Treat a CTF or bug-bounty listing as permission beyond the exact current scope and rules.

## 5. Safe handling of findings and evidence

Collect the minimum evidence necessary. Redact personal information, credentials, session tokens, secrets, and customer data. Do not upload raw secrets or large datasets to research notes. Store only evidence you are authorized to retain. Share reports privately with the authorized owner using their approved disclosure channel.

## 6. Stop and report

Stop activity immediately if:
- The target owner withdraws permission.
- The system redirects outside the authorized scope.
- You encounter real user data, credentials, or sensitive records.
- The service behaves unexpectedly or the activity could affect availability.
- You discover that the authorization has expired or does not cover the planned method.

Notify the target owner's named contact through the agreed channel. Report a suspected Sentinel AI vulnerability to: [VERIFIED SECURITY CONTACT REQUIRED].

## 7. Enforcement

The operator may limit or suspend service access to protect users, third parties, or the platform, subject to applicable law and the final Terms of Service.

## 8. Publication checklist

- [ ] Confirm final policy wording with qualified counsel.
- [ ] Add a monitored security reporting address and escalation owner.
- [ ] Ensure product UI accurately describes the scope of each scan/review.
- [ ] Ensure monitoring onboarding requires domain ownership verification.
- [ ] Ensure support staff can receive and action abuse reports.
- [ ] Obtain owner approval before publishing.
