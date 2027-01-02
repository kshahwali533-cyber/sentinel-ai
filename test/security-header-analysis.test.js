import test from "node:test";
import assert from "node:assert/strict";
import { hasValidFrameProtection, hasRecognizedReferrerPolicy, hasRecognizedCrossOriginPolicy, hasRestrictiveContentSecurityPolicy } from "../api/_lib/security-header-analysis.js";

test("accepts supported X-Frame-Options values", () => {
  assert.equal(hasValidFrameProtection({ xFrameOptions: "DENY" }), true);
  assert.equal(hasValidFrameProtection({ xFrameOptions: " SAMEORIGIN " }), true);
});

test("rejects unsupported or malformed X-Frame-Options values", () => {
  assert.equal(hasValidFrameProtection({ xFrameOptions: "ALLOW-FROM https://example.com" }), false);
  assert.equal(hasValidFrameProtection({ xFrameOptions: "invalid" }), false);
  assert.equal(hasValidFrameProtection({ xFrameOptions: "DENY, SAMEORIGIN" }), false);
});

test("accepts only same-origin or deny CSP frame-ancestors baselines", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "default-src 'self'; frame-ancestors 'none'" }), true);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'self'" }), true);
});

test("rejects missing, malformed, arbitrary, or out-of-range CSP sources", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "default-src 'self'" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'none' https://evil.example" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'unsafe-inline'" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors https://trusted.example:99999" }), false);
});

test("honors the first duplicate frame-ancestors directive", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'unsafe-inline'; frame-ancestors 'self'" }), false);
});

test("recognizes valid Referrer-Policy values and rejects arbitrary text", () => {
  assert.equal(hasRecognizedReferrerPolicy("strict-origin-when-cross-origin"), true);
  assert.equal(hasRecognizedReferrerPolicy("invalid-policy"), false);
  assert.equal(hasRecognizedReferrerPolicy("invalid-policy, origin"), true);
  assert.equal(hasRecognizedReferrerPolicy(""), false);
});

test("recognizes only supported COOP, CORP, and COEP values", () => {
  assert.equal(hasRecognizedCrossOriginPolicy("same-origin", "coop"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("unknown", "coop"), false);
  assert.equal(hasRecognizedCrossOriginPolicy("same-site", "corp"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("public", "corp"), false);
  assert.equal(hasRecognizedCrossOriginPolicy("credentialless", "coep"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("invalid", "coep"), false);
});


test("recognizes only a conservative, explicit CSP baseline as restrictive", () => {
  assert.equal(hasRestrictiveContentSecurityPolicy(
    "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'"
  ), true);
  assert.equal(hasRestrictiveContentSecurityPolicy(
    "default-src 'none'; object-src 'none'; base-uri 'none'"
  ), true);
});

test("does not treat permissive or incomplete CSP headers as restrictive", () => {
  assert.equal(hasRestrictiveContentSecurityPolicy("default-src *; object-src 'none'; base-uri 'self'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy("default-src 'self'; script-src 'unsafe-inline'; object-src 'none'; base-uri 'self'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy("default-src 'self'; script-src 'self'; base-uri 'self'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy("default-src 'self'; script-src 'self'; object-src 'none'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy("default-src *; default-src 'self'; object-src 'none'; base-uri 'self'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy("x".repeat(16001)), false);
});


test("rejects CSP script element, attribute, and worker directive bypasses", () => {
  const base = "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'";
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; script-src-elem https://cdn.attacker.example"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; script-src-elem *"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; script-src-attr 'unsafe-inline'"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; worker-src https://workers.attacker.example"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; child-src https://workers.attacker.example"), false);
  assert.equal(hasRestrictiveContentSecurityPolicy(base.replace("script-src 'self'", "script-src 'none'") + "; worker-src 'self'"), true);
  assert.equal(hasRestrictiveContentSecurityPolicy(base.replace("script-src 'self'", "script-src 'none'")), true);
  assert.equal(hasRestrictiveContentSecurityPolicy(base.replace("default-src 'self'", "default-src 'none'")), true);
  assert.equal(hasRestrictiveContentSecurityPolicy(base + "; script-src-elem 'self'; script-src-attr 'none'; worker-src 'self'"), true);
});


test("does not report wildcard, scheme-wide, or external framing allowlists as clickjacking protection", () => {
  for (const policy of [
    "frame-ancestors *",
    "frame-ancestors https:",
    "frame-ancestors https://trusted.example",
    "frame-ancestors 'self' https://trusted.example",
    "frame-ancestors https://*.trusted.example:443/app"
  ]) {
    assert.equal(hasValidFrameProtection({ contentSecurityPolicy: policy }), false, policy);
  }
});


test("CSP frame-ancestors overrides X-Frame-Options when present", () => {
  assert.equal(hasValidFrameProtection({
    xFrameOptions: "DENY",
    contentSecurityPolicy: "frame-ancestors *"
  }), false);
  assert.equal(hasValidFrameProtection({
    xFrameOptions: "SAMEORIGIN",
    contentSecurityPolicy: "frame-ancestors https:"
  }), false);
  assert.equal(hasValidFrameProtection({
    xFrameOptions: "DENY",
    contentSecurityPolicy: "frame-ancestors"
  }), false);
  assert.equal(hasValidFrameProtection({
    xFrameOptions: "DENY",
    contentSecurityPolicy: "default-src 'self'"
  }), true);
});
