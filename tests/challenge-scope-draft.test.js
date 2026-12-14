import test from "node:test";
import assert from "node:assert/strict";
import { analyzeChallengeScopeText } from "../api/_lib/challenge-scope-draft.js";
test("extracts explicit HTTPS hosts but never authorizes them", () => {
 const r=analyzeChallengeScopeText("In scope: https://app.example.com/login\nGET and HEAD only.");
 assert.deepEqual(r.candidate_assets,[{hostname:"app.example.com",verified:false,authorization:"not_established"}]);
 assert.equal(r.authorization_granted,false); assert.deepEqual(r.safe_method_mentions,["GET","HEAD"]);
});
test("preserves exclusions and flags potentially intrusive methods", () => {
 const r=analyzeChallengeScopeText("Excluded: admin.example.com\nPOST and DELETE are not permitted.");
 assert.equal(r.exclusion_lines.length,1); assert.deepEqual(r.blocked_method_mentions,["POST","DELETE"]);
});
test("extracts dates and disclosure wording without inferring validity", () => {
 const r=analyzeChallengeScopeText("Coordinated vulnerability disclosure. Deadline 2026-12-31.");
 assert.deepEqual(r.date_mentions,["2026-12-31"]); assert.equal(r.disclosure_lines.length,1);
});
test("rejects empty, non-string, and oversized input", () => {
 assert.equal(analyzeChallengeScopeText(" "),null); assert.equal(analyzeChallengeScopeText({}),null);
 assert.equal(analyzeChallengeScopeText("x".repeat(12001)),null);
});
test("ignores credential-bearing URLs and non-HTTPS targets", () => {
 const r=analyzeChallengeScopeText("https://user:pass@app.example.com https://app.example.com https://127.0.0.1 http://insecure.example.com");
 assert.deepEqual(r.candidate_urls,["https://app.example.com"]);
});
