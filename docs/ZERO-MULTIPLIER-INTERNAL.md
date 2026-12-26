# Zero Multiplier — Internal Engineering Principle

**Status:** Internal coordination principle only. Not a public product module, feature, service, or automation engine.

## Core rule

Reuse what exists. Improve what is weak. Build something new only when a real gap is proven.

## Application across the existing Sentinel AI platform

- **Security intelligence:** connect and improve evidence already produced by Scanner and Vulnerability Intelligence.
- **Performance:** measure an actual bottleneck before changing architecture or adding dependencies.
- **User experience:** use existing product feedback and analytics to remove friction in current journeys.
- **Business intelligence:** rely on existing Product Analytics and owner-only activity reporting.
- **Continuous improvement:** route each proven gap to its existing module owner; avoid duplicate modules and duplicated data.

## Guardrails

- No public navigation item, dashboard card, or visitor-facing claim for Zero Multiplier.
- No background automation or account-data mutation is implied by this principle.
- No new dependency, database table, paid service, or platform module without a demonstrated need.
- Preserve user records and audit history; investigate provenance before any cleanup.
- All production changes follow review, automated tests, and release verification.
