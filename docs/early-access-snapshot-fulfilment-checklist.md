# Website Security Snapshot — Internal Fulfilment Checklist

**Purpose:** Make the first Sentinel AI Early Access offer repeatable and honest. This is an internal operating procedure, not a promise that the service is currently available.

## 1. Intake — before scanning

- [ ] Record customer name and a verified reply channel.
- [ ] Record the exact hostname(s) requested.
- [ ] Obtain and retain explicit written authorization from the asset owner or their authorized representative.
- [ ] Record scope, exclusions, permitted methods, and authorization expiry.
- [ ] Confirm that the requested work is limited to the current public website scanner.
- [ ] Explain that this is a limited configuration review, not a penetration test.
- [ ] Agree price, delivery format, turnaround, refund terms, and support contact in writing before accepting payment.

**Reject or pause** if ownership/authorization is unclear, the requested scope exceeds current capabilities, or the customer asks for exploit activity, credential access, destructive testing, or access to private systems.

## 2. Run the evaluation

- [ ] Use only the authorized hostname and the normal Sentinel AI scanner workflow.
- [ ] Do not bypass scanner safeguards, rate limits, or scope restrictions.
- [ ] Record the scan date/time, target hostname, scan identifier, and tool version/release where available.
- [ ] Preserve the scanner's actual observations; do not invent missing checks or convert informational signals into vulnerabilities.
- [ ] If a result is inconclusive, label it inconclusive and explain what could not be verified.

## 3. Human review

For each finding, record:
- Observed condition and evidence available from the scanner.
- Severity/risk label exactly as supported by the product, with uncertainty noted.
- Why the condition may matter.
- A practical defensive recommendation.
- Any limitation or validation step the customer should perform.

Do not claim exploitation, compromise, attacker activity, compliance failure, or complete security coverage unless independently established through an authorized and appropriate process.

## 4. Customer hand-off

- [ ] Provide only the delivery format that has actually been tested and agreed.
- [ ] Explain the most important findings first.
- [ ] Separate observations, interpretations, and recommendations.
- [ ] State the scan's limitations and the date it was performed.
- [ ] Do not include secrets, credentials, raw private evidence, or another customer's information.
- [ ] Provide one agreed clarification/follow-up channel.
- [ ] Record delivery and customer acknowledgement.

If a tested downloadable report is not available, provide a manually reviewed written summary only if that format has been approved and can be delivered securely. Never advertise an automated PDF/CSV report unless the actual customer workflow has been verified.

## 5. Close-out and data handling

- [ ] Record completion status and any agreed follow-up.
- [ ] Explain what account scan history stores and how the customer can manage it.
- [ ] Apply the approved retention/deletion policy once implemented and verified.
- [ ] Escalate privacy, security, billing, or scope concerns; do not improvise legal or incident-response advice.

## Stop conditions

Stop work immediately if the target does not match the authorized scope, authorization is withdrawn or expires, unexpected private data or secrets appear, the scanner behaves outside its documented limits, or the customer requests prohibited activity.

## Current readiness blockers

This checklist must not be treated as evidence that paid fulfilment is operational. Before first sale, verify: customer request intake, support contact, report delivery, IP rate-limit retention/deletion, approved legal notices, payment-provider seller approval and payout, refund handling, and owner approval of price and terms.
