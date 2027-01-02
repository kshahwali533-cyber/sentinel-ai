import test from "node:test";
import assert from "node:assert/strict";
import { analyzeChallengeScopeText } from "../api/_lib/challenge-scope-draft.js";

test("separates explicitly in-scope and excluded assets without granting authorization", () => {
  const result = analyzeChallengeScopeText("In scope: https://app.example.com/login\nExcluded: https://admin.example.com\nAllowed methods: GET and HEAD.");
  assert.deepEqual(result.in_scope_assets.map((asset) => asset.hostname), ["app.example.com"]);
  assert.deepEqual(result.excluded_assets.map((asset) => asset.hostname), ["admin.example.com"]);
  assert.equal(result.authorization_granted, false);
  assert.equal(result.human_review_required, true);
  assert.deepEqual(result.permitted_method_mentions, ["GET", "HEAD"]);
});

test("does not classify method restrictions as asset exclusions", () => {
  const result = analyzeChallengeScopeText("In scope: https://app.example.com\nPOST and DELETE are not permitted.");
  assert.deepEqual(result.exclusion_lines, []);
  assert.deepEqual(result.prohibited_method_mentions, ["POST", "DELETE"]);
});

test("extracts wildcard scope patterns as unverified candidates", () => {
  const result = analyzeChallengeScopeText("In-scope assets: https://*.example.com");
  assert.equal(result.in_scope_assets[0].pattern, "*.example.com");
  assert.equal(result.in_scope_assets[0].verified, false);
});

test("validates real calendar dates and reports invalid dates separately", () => {
  const result = analyzeChallengeScopeText("In scope: https://app.example.com\nDeadline 2026-12-31; invalid date 2026-02-31.");
  assert.deepEqual(result.date_mentions, ["2026-12-31"]);
  assert.deepEqual(result.invalid_date_mentions, ["2026-02-31"]);
});

test("does not extract credentials, IP literals, or non-HTTPS assets", () => {
  const result = analyzeChallengeScopeText("In scope: https://user:pass@app.example.com https://127.0.0.1 http://insecure.example.com");
  assert.deepEqual(result.in_scope_assets, []);
});

test("requires explicit labels before treating HTTPS hosts as in scope", () => {
  const result = analyzeChallengeScopeText("Read more at https://app.example.com");
  assert.deepEqual(result.in_scope_assets, []);
  assert.ok(result.uncertainty.some((item) => item.includes("No explicitly labelled in-scope")));
});

test("rejects empty, non-string, and oversized input", () => {
  assert.equal(analyzeChallengeScopeText(" "), null);
  assert.equal(analyzeChallengeScopeText({}), null);
  assert.equal(analyzeChallengeScopeText("x".repeat(12001)), null);
});


test("parses multiline labelled asset and method sections", () => {
  const result = analyzeChallengeScopeText(`Program: Sentinel Demo

In-scope assets:
- https://demo.example.com

Excluded assets:
- https://admin.example.com

Permitted methods:
- GET
- HEAD

Prohibited methods:
- POST
- DELETE

Testing window:
2026-12-15 to 2026-12-31

Disclosure:
Submit findings privately to the program owner.`);
  assert.deepEqual(result.in_scope_assets.map((asset) => asset.hostname), ["demo.example.com"]);
  assert.deepEqual(result.excluded_assets.map((asset) => asset.hostname), ["admin.example.com"]);
  assert.deepEqual(result.permitted_method_mentions, ["GET", "HEAD"]);
  assert.deepEqual(result.prohibited_method_mentions, ["POST", "DELETE"]);
  assert.deepEqual(result.date_mentions, ["2026-12-15", "2026-12-31"]);
  assert.equal(result.authorization_granted, false);
});


test("rejects IPv6 literals and local or internal DNS names from scope candidates", () => {
  const result = analyzeChallengeScopeText(
    "In scope: https://[::1] https://localhost https://service.internal https://router.local https://printer.home.arpa"
  );
  assert.deepEqual(result.in_scope_assets, []);
});

test("rejects wildcard patterns for local and internal DNS suffixes", () => {
  const result = analyzeChallengeScopeText(
    "In-scope assets: https://*.localhost https://*.internal https://*.local"
  );
  assert.deepEqual(result.in_scope_assets, []);
});


test("rejects reserved-use DNS suffixes and normalizes trailing-dot public hosts", () => {
  const reserved = analyzeChallengeScopeText(
    "In scope: https://printer.test https://service.example https://host.invalid https://hidden.onion https://alt.alt"
  );
  assert.deepEqual(reserved.in_scope_assets, []);

  const publicHost = analyzeChallengeScopeText(
    "In scope: https://app.example.com./security"
  );
  assert.deepEqual(publicHost.in_scope_assets.map((asset) => asset.hostname), ["app.example.com"]);
  assert.deepEqual(publicHost.in_scope_assets.map((asset) => asset.url), ["https://app.example.com/security"]);
});

test("rejects wildcard reserved-use DNS suffixes", () => {
  const result = analyzeChallengeScopeText(
    "In-scope assets: https://*.test https://*.example https://*.invalid https://*.onion https://*.alt"
  );
  assert.deepEqual(result.in_scope_assets, []);
});
