import assert from "node:assert/strict";
import test from "node:test";
import { handleChallengeRequest } from "../api/_lib/challenge-api.js";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const CHALLENGE = "22222222-2222-4222-8222-222222222222";

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
}

function createSupabase({ owned = { id: CHALLENGE, owner_user_id: USER.id, workflow_status: "open", source_url: "https://example.com" } } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push({ table });
      const query = {
        select(columns) { calls.push({ select: columns }); return query; },
        eq(column, value) { calls.push({ eq: [column, value] }); return query; },
        maybeSingle: async () => ({ data: owned, error: null })
      };
      return query;
    }
  };
}

test("Challenge API fails closed when server storage is not configured", async () => {
  const res = responseRecorder();
  await handleChallengeRequest({ method: "GET", headers: {} }, res, USER, null);
  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /not configured/i);
});

test("Challenge API requires an authenticated user before accessing storage", async () => {
  const supabase = createSupabase();
  const res = responseRecorder();
  await handleChallengeRequest({ method: "GET", headers: {} }, res, null, supabase);
  assert.equal(res.statusCode, 401);
  assert.equal(supabase.calls.length, 0);
});

test("Challenge API rejects unsupported methods and advertises the allowed methods", async () => {
  const res = responseRecorder();
  await handleChallengeRequest({ method: "PUT", headers: {} }, res, USER, createSupabase());
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET, POST");
});

test("Challenge API rejects oversized JSON before querying private tables", async () => {
  const supabase = createSupabase();
  const res = responseRecorder();
  await handleChallengeRequest({
    method: "POST",
    headers: {},
    body: { payload: "x".repeat(33000) }
  }, res, USER, supabase);
  assert.equal(res.statusCode, 413);
  assert.equal(supabase.calls.length, 0);
});

test("Challenge API requires a valid challenge ID before loading a record", async () => {
  const supabase = createSupabase();
  const res = responseRecorder();
  await handleChallengeRequest({
    method: "POST",
    headers: {},
    body: { action: "challenge_analyze_scope", challengeId: "not-an-id", rulesText: "In-scope assets:\nhttps://example.com" }
  }, res, USER, supabase);
  assert.equal(res.statusCode, 400);
  assert.equal(supabase.calls.length, 0);
});

test("Challenge scope analysis is owner-bound, decision-only and never persists the supplied rules", async () => {
  const supabase = createSupabase();
  const res = responseRecorder();
  await handleChallengeRequest({
    method: "POST",
    headers: {},
    body: {
      action: "challenge_analyze_scope",
      challengeId: CHALLENGE,
      rulesText: "In-scope assets:\nhttps://example.com\nPermitted methods:\nGET\nValid until 2026-12-31"
    }
  }, res, USER, supabase);

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.persisted, false);
  assert.equal(res.body.target_traffic_sent, false);
  assert.equal(res.body.analysis.authorization_granted, false);
  assert.equal(supabase.calls[0].table, "research_challenges");
  assert.ok(supabase.calls.some((call) => call.eq?.[0] === "owner_user_id" && call.eq[1] === USER.id));
});

test("Challenge API does not allow a user to operate on another owner's challenge", async () => {
  const supabase = createSupabase({ owned: null });
  const res = responseRecorder();
  await handleChallengeRequest({
    method: "POST",
    headers: {},
    body: { action: "challenge_archive", challengeId: CHALLENGE }
  }, res, USER, supabase);
  assert.equal(res.statusCode, 404);
  assert.match(res.body.error, /not found/i);
  assert.ok(supabase.calls.some((call) => call.eq?.[0] === "owner_user_id" && call.eq[1] === USER.id));
});

test("Challenge API rejects unsupported actions after verifying record ownership", async () => {
  const res = responseRecorder();
  await handleChallengeRequest({
    method: "POST",
    headers: {},
    body: { action: "challenge_unknown", challengeId: CHALLENGE }
  }, res, USER, createSupabase());
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /unsupported/i);
});


test("Challenge API rejects malformed UUID-shaped identifiers before querying storage", async () => {
  for (const challengeId of ["-".repeat(36), "11111111-1111-1111-1111-111111111111"]) {
    const supabase = createSupabase();
    const res = responseRecorder();
    await handleChallengeRequest({
      method: "POST",
      headers: {},
      body: { action: "challenge_archive", challengeId }
    }, res, USER, supabase);
    assert.equal(res.statusCode, 400);
    assert.equal(supabase.calls.length, 0);
  }
});
