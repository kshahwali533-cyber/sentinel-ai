import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeChallengeInput,
  normalizeChallengeNote,
  normalizeChallengeEvidence,
  normalizeChallengeResult,
  normalizeChallengeSourceUrl,
  isChallengeTableMissing
} from "../api/_lib/challenge-validation.js";

test("challenge input accepts bounded analysis-only records", () => {
  const value = normalizeChallengeInput({
    title: "CTF web challenge",
    description: "Review challenge prompt and evidence.",
    challengeType: "ctf",
    sourceUrl: "https://ctf.example/challenges/1",
    sourceSnapshot: { title: "Official challenge" },
    scopeSnapshot: { mode: "analysis_only", uncertainty: [] }
  });
  assert.equal(value.title, "CTF web challenge");
  assert.equal(value.challenge_type, "ctf");
  assert.equal(value.source_status, "unknown");
  assert.equal(value.workflow_status, "open");
});

test("challenge input rejects unsupported type, oversized text, and unsafe source URL", () => {
  assert.equal(normalizeChallengeInput({ title: "x", challengeType: "other" }), null);
  assert.equal(normalizeChallengeInput({ title: "x".repeat(161), challengeType: "ctf" }), null);
  assert.equal(normalizeChallengeSourceUrl("http://example.com"), null);
  assert.equal(normalizeChallengeSourceUrl("https://user:pass@example.com"), null);
  assert.equal(normalizeChallengeSourceUrl("https://localhost/admin"), null);
  assert.equal(normalizeChallengeSourceUrl("https://example.com/path?token=abc"), null);
});

test("notes are bounded and use an allowlisted type", () => {
  assert.deepEqual(normalizeChallengeNote({ content: "Observed response", noteType: "observation" }), {
    note_type: "observation", content: "Observed response", source_reference: null
  });
  assert.equal(normalizeChallengeNote({ content: "x".repeat(10001) }), null);
});

test("evidence rejects secrets and invalid hashes", () => {
  assert.equal(normalizeChallengeEvidence({
    title: "Token", evidenceType: "text_excerpt", contentReference: "Bearer abc"
  }), null);
  assert.equal(normalizeChallengeEvidence({
    title: "Hash", evidenceType: "hash", sha256: "not-a-hash"
  }), null);
  assert.equal(normalizeChallengeEvidence({
    title: "Hash", evidenceType: "hash", sha256: "a".repeat(64)
  }).sha256, "a".repeat(64));
});

test("result adjudication requires evidence and limitations or acceptance criteria", () => {
  assert.equal(normalizeChallengeResult({ resultState: "VERIFIED" }), null);
  assert.equal(normalizeChallengeResult({
    resultState: "VERIFIED", evidenceIds: ["00000000-0000-4000-8000-000000000001"], limitations: "Reproduced twice."
  }).result_state, "VERIFIED");
  assert.equal(normalizeChallengeResult({
    resultState: "SOLVED", evidenceIds: ["00000000-0000-4000-8000-000000000001"]
  }), null);
  assert.equal(normalizeChallengeResult({
    resultState: "SOLVED", evidenceIds: ["00000000-0000-4000-8000-000000000001"], acceptanceCriteria: "Flag obtained."
  }).result_state, "SOLVED");
});

test("missing-table detection is limited to schema/table errors", () => {
  assert.equal(isChallengeTableMissing({ code: "PGRST205", message: "table not found" }), true);
  assert.equal(isChallengeTableMissing({ code: "42501", message: "permission denied" }), false);
  assert.equal(isChallengeTableMissing({ code: "42501", message: "permission denied for table research_challenges" }), false);
});

test("source and scope snapshots reject credential-like keys and values", () => {
  assert.equal(normalizeChallengeInput({
    title: "Unsafe snapshot", challengeType: "ctf",
    sourceSnapshot: { api_key: "abc" }
  }), null);
  assert.equal(normalizeChallengeInput({
    title: "Unsafe token", challengeType: "ctf",
    scopeSnapshot: { notes: "Bearer abc123" }
  }), null);
});

test("snapshot text rejects cookie, authorization and secret assignments", () => {
  for (const value of ["cookie=abc", "authorization: Bearer abc", "secret=abc", "token=abc"]) {
    assert.equal(normalizeChallengeInput({
      title: "Unsafe snapshot", challengeType: "ctf",
      sourceSnapshot: { notes: value }
    }), null);
  }
  assert.equal(normalizeChallengeSourceUrl("https://[::1]/private"), null);
});
