import test from "node:test";
import assert from "node:assert/strict";
import { hasValidFrameProtection, hasRecognizedReferrerPolicy, hasRestrictiveReferrerPolicy, hasRecognizedCrossOriginPolicy, hasProtectiveCrossOriginPolicy } from "../api/_lib/security-header-analysis.js";

test("accepts supported X-Frame-Options values", () => {
  assert.equal(hasValidFrameProtection({ xFrameOptions: "DENY" }), true);
  assert.equal(hasValidFrameProtection({ xFrameOptions: " SAMEORIGIN " }), true);
});

test("rejects unsupported or malformed X-Frame-Options values", () => {
  assert.equal(hasValidFrameProtection({ xFrameOptions: "ALLOW-FROM https://example.com" }), false);
  assert.equal(hasValidFrameProtection({ xFrameOptions: "invalid" }), false);
  assert.equal(hasValidFrameProtection({ xFrameOptions: "DENY, SAMEORIGIN" }), false);
});

test("accepts valid CSP frame-ancestors source expressions", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "default-src 'self'; frame-ancestors 'none'" }), true);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'self' https://trusted.example" }), true);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors https://trusted.example" }), true);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors https://*.trusted.example:443/app" }), true);
});

test("rejects missing, malformed, arbitrary, or out-of-range CSP sources", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors *" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors https:" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors http:" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "default-src 'self'" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'none' https://evil.example" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'unsafe-inline'" }), false);
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors https://trusted.example:99999" }), false);
});

test("CSP frame-ancestors takes precedence over X-Frame-Options", () => {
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
    contentSecurityPolicy: "frame-ancestors 'self'"
  }), true);
  assert.equal(hasValidFrameProtection({
    xFrameOptions: "DENY",
    contentSecurityPolicy: "default-src 'self'"
  }), true);
});

test("honors the first duplicate frame-ancestors directive", () => {
  assert.equal(hasValidFrameProtection({ contentSecurityPolicy: "frame-ancestors 'unsafe-inline'; frame-ancestors 'self'" }), false);
});

test("recognizes valid Referrer-Policy values and rejects arbitrary text", () => {
  assert.equal(hasRecognizedReferrerPolicy("strict-origin-when-cross-origin"), true);
  assert.equal(hasRecognizedReferrerPolicy("invalid-policy"), false);
  assert.equal(hasRecognizedReferrerPolicy("invalid-policy, origin"), true);
  assert.equal(hasRecognizedReferrerPolicy(""), false);
  assert.equal(hasRestrictiveReferrerPolicy("strict-origin-when-cross-origin"), true);
  assert.equal(hasRestrictiveReferrerPolicy("unsafe-url"), false);
  assert.equal(hasRestrictiveReferrerPolicy("strict-origin, unsafe-url"), false);
  assert.equal(hasRestrictiveReferrerPolicy("unsafe-url, strict-origin"), true);
});

test("recognizes only supported COOP, CORP, and COEP values", () => {
  assert.equal(hasRecognizedCrossOriginPolicy("same-origin", "coop"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("unknown", "coop"), false);
  assert.equal(hasRecognizedCrossOriginPolicy("same-site", "corp"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("public", "corp"), false);
  assert.equal(hasRecognizedCrossOriginPolicy("credentialless", "coep"), true);
  assert.equal(hasRecognizedCrossOriginPolicy("invalid", "coep"), false);
  assert.equal(hasProtectiveCrossOriginPolicy("same-origin", "coop"), true);
  assert.equal(hasProtectiveCrossOriginPolicy("same-origin-allow-popups", "coop"), false);
  assert.equal(hasProtectiveCrossOriginPolicy("noopener-allow-popups", "coop"), true);
  assert.equal(hasProtectiveCrossOriginPolicy("unsafe-none", "coop"), false);
  assert.equal(hasProtectiveCrossOriginPolicy("cross-origin", "corp"), false);
  assert.equal(hasProtectiveCrossOriginPolicy("same-site", "corp"), true);
  assert.equal(hasProtectiveCrossOriginPolicy("unsafe-none", "coep"), false);
  assert.equal(hasProtectiveCrossOriginPolicy("credentialless", "coep"), true);
});
