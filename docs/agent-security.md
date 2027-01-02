# AI Agent Security — first implementation slice

Status: **Static assessment engine, API, and browser UI implemented on PR #116; full runtime/source inspection and production verification remain out of scope.**

## Scope

The first slice provides a deterministic, defensive review of a user-supplied AI-agent capability and control inventory.

Endpoint: `POST /api/assistant` with `action: "agent_security_assessment"`

The endpoint:
- accepts a JSON configuration only through the existing AI Mentor serverless function, preserving the Vercel Hobby function-count limit;
- enforces a 16 KiB serialized request limit after platform parsing;
- evaluates declared tool capabilities against explicit safeguards;
- returns prioritized findings, remediation guidance, and an incomplete-assessment state when declarations are missing;
- sends no request to an external AI provider;
- does not execute tools, scan third-party systems, or persist submitted configuration;
- returns `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`;
- returns only recognized boolean fields and never echoes arbitrary extra input fields.

## Capability inventory

- Network access
- Shell execution
- File writes
- Secret access
- Database writes
- External messaging
- Browser automation

## Control inventory

- Human approval
- Tool allowlist
- Sandboxed execution
- Scoped secrets
- Output validation
- Audit logging
- Prompt-injection testing
- Data-exfiltration controls

Missing or non-boolean declarations are treated as **unknown**, never as a disabled capability or a working safeguard. An incomplete assessment does not receive a Low/Medium/High/Critical final risk label.

## Important limitations

This is a static configuration review, not a runtime agent monitor, source-code audit, penetration test, or guarantee of security. The UI submits an explicit capability/control inventory and displays findings without storing the submitted configuration. The feature is stateless and works in protected Preview. It does not enforce agent policies or monitor runtime behavior; these require separate integrations and authorization.

## Tests

- deterministic risk rules and severity ordering;
- critical/high-risk capability-control combinations;
- unknown and malformed declarations;
- refusal of non-object payloads;
- HTTP method, payload-size, cache, and response-header behavior;
- no interpretation or execution of untrusted prompt text.

## Current implementation on PR #116

- The browser UI has seven capability declarations and eight safeguard declarations.
- Every field starts as **Not assessed**. Unknown values remain unknown and do not produce a Low risk result.
- The browser calls the existing `POST /api/assistant` route with `action: "agent_security_assessment"`; no extra serverless function is added.
- The endpoint is deterministic, does not call the AI provider, does not execute tools, and does not persist the submitted configuration.
- Output is no-store and escapes all displayed assessment text.
- The assessment is a first-pass inventory, not a guarantee or replacement for code review, runtime testing, or policy enforcement.


## Additional destination control

Browser automation is treated as a network-capable feature even if a configuration separately declares `networkAccess: false`. Network-capable and browser agents must supply a non-empty `destinationAllowlist` containing up to 20 exact HTTPS origins. Each entry must be an origin only (no paths, credentials, query strings, fragments, wildcards, IP literals, or local/reserved hostnames). Invalid entries make the assessment incomplete; a missing list produces a high-severity finding. This is still a user-supplied static declaration: Sentinel AI does not verify that the deployed agent enforces the list or revalidates redirects and resolved IPs at runtime.
