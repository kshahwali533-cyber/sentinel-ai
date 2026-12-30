import assert from "node:assert/strict";
import test from "node:test";
import { handleChallengeRequest } from "../api/_lib/challenge-api.js";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const CHALLENGE_ID = "22222222-2222-4222-8222-222222222222";
const EVIDENCE_ID = "33333333-3333-4333-8333-333333333333";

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

function createQuerySupabase(resultsByTable = {}) {
  const calls = [];
  const filters = [];
  const writes = [];
  const queues = new Map(
    Object.entries(resultsByTable).map(([table, results]) => [table, [...results]])
  );
  function next(table, operation) {
    const queue = queues.get(table) || [];
    const result = queue.length ? queue.shift() : { data: null, error: null };
    calls.push({ table, operation });
    return result;
  }
  return {
    calls,
    filters,
    writes,
    from(table) {
      let operation = "select";
      const query = {
        select() { return this; },
        eq(column, value) { filters.push({ table, column, value }); return this; },
        neq() { return this; },
        in() { return this; },
        order() { return this; },
        limit() { return this; },
        insert(value) { operation = "insert"; writes.push({ table, operation, value }); return this; },
        update(value) { operation = "update"; writes.push({ table, operation, value }); return this; },
        delete() { operation = "delete"; writes.push({ table, operation }); return this; },
        maybeSingle() { return Promise.resolve(next(table, operation)); },
        single() { return Promise.resolve(next(table, operation)); },
        then(resolve, reject) {
          return Promise.resolve(next(table, operation)).then(resolve, reject);
        }
      };
      return query;
    }
  };
}

function request(body = {}, method = "POST") {
  return { method, headers: {}, body };
}

const owned = {
  id: CHALLENGE_ID,
  owner_user_id: USER.id,
  workflow_status: "open",
  source_url: "https://example.com"
};

test("Challenge Hub GET returns an honest analysis-only empty state", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{ data: [], error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({}, "GET"), res, USER, supabase);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    challenges: [], notes: [], evidence: [], events: [], mode: "analysis_only"
  });
});

test("Challenge Hub creates an owner-scoped record and writes its audit event", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{
      data: { id: CHALLENGE_ID, title: "Authorized CTF review", challenge_type: "ctf", workflow_status: "open" },
      error: null
    }],
    research_challenge_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_create",
    title: "Authorized CTF review",
    description: "Analysis notes only",
    challengeType: "ctf",
    sourceName: "Official program",
    sourceUrl: "https://example.com",
    scopeSnapshot: { allowed: ["https://example.com"] }
  }), res, USER, supabase);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.challenge.id, CHALLENGE_ID);
  assert.equal(res.body.mode, "analysis_only");
  assert.deepEqual(supabase.calls, [
    { table: "research_challenges", operation: "insert" },
    { table: "research_challenge_events", operation: "insert" }
  ]);
  assert.equal(supabase.writes[0].value.owner_user_id, USER.id);
  assert.equal(supabase.writes[1].value.owner_user_id, USER.id);
});

test("Challenge Hub adds a bounded note only after confirming challenge ownership", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{ data: owned, error: null }],
    research_challenge_notes: [{
      data: { id: "note-1", challenge_id: CHALLENGE_ID, note_type: "observation", content: "Observed response header." },
      error: null
    }],
    research_challenge_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_add_note",
    challengeId: CHALLENGE_ID,
    content: "Observed response header.",
    noteType: "observation"
  }), res, USER, supabase);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.note.challenge_id, CHALLENGE_ID);
  assert.equal(supabase.calls[0].table, "research_challenges");
  assert.deepEqual(supabase.filters.slice(0, 2), [
    { table: "research_challenges", column: "id", value: CHALLENGE_ID },
    { table: "research_challenges", column: "owner_user_id", value: USER.id }
  ]);
  assert.equal(supabase.writes.find(item => item.table === "research_challenge_notes").value.owner_user_id, USER.id);
  assert.equal(supabase.calls[1].table, "research_challenge_notes");
  assert.equal(supabase.calls[2].table, "research_challenge_events");
});

test("Challenge Hub adds evidence while rejecting secret-like references", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{ data: owned, error: null }],
    research_challenge_evidence: [{
      data: { id: EVIDENCE_ID, challenge_id: CHALLENGE_ID, evidence_type: "text_excerpt", title: "Header excerpt" },
      error: null
    }],
    research_challenge_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_add_evidence",
    challengeId: CHALLENGE_ID,
    evidenceType: "text_excerpt",
    title: "Header excerpt",
    description: "A sanitized response header excerpt.",
    contentReference: "evidence/header-excerpt.txt"
  }), res, USER, supabase);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.evidence.id, EVIDENCE_ID);
  assert.deepEqual(supabase.filters.slice(0, 2), [
    { table: "research_challenges", column: "id", value: CHALLENGE_ID },
    { table: "research_challenges", column: "owner_user_id", value: USER.id }
  ]);
  assert.equal(supabase.writes.find(item => item.table === "research_challenge_evidence").value.owner_user_id, USER.id);

  const unsafe = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_add_evidence",
    challengeId: CHALLENGE_ID,
    evidenceType: "text_excerpt",
    title: "Unsafe",
    description: "Contains secret",
    contentReference: "api_key=secret-value"
  }), unsafe, USER, createQuerySupabase({
    research_challenges: [{ data: owned, error: null }]
  }));
  assert.equal(unsafe.statusCode, 400);
});

test("Challenge Hub rejects result evidence that does not belong to the challenge", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{ data: owned, error: null }],
    research_challenge_evidence: [{ data: [], error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_set_result",
    challengeId: CHALLENGE_ID,
    resultState: "VERIFIED",
    limitations: "Tested only the supplied fixture.",
    evidenceIds: [EVIDENCE_ID]
  }), res, USER, supabase);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /evidence reference/i);
  assert.equal(supabase.calls.length, 2);
});

test("Challenge Hub archives an owned challenge and records the audit event", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [
      { data: owned, error: null },
      { data: { id: CHALLENGE_ID, workflow_status: "archived", archived_at: "2026-12-28T12:00:00.000Z" }, error: null }
    ],
    research_challenge_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_archive",
    challengeId: CHALLENGE_ID
  }), res, USER, supabase);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.challenge.workflow_status, "archived");
  assert.deepEqual(supabase.calls, [
    { table: "research_challenges", operation: "select" },
    { table: "research_challenges", operation: "update" },
    { table: "research_challenge_events", operation: "insert" }
  ]);
});

test("Challenge Hub export excludes private notes, raw evidence, and audit events", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [
      { data: owned, error: null },
      { data: { ...owned, title: "Exportable challenge" }, error: null }
    ],
    research_challenge_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_export",
    challengeId: CHALLENGE_ID
  }), res, USER, supabase);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.report.privacy.private_notes_included, false);
  assert.equal(res.body.report.privacy.raw_evidence_included, false);
  assert.equal(res.body.report.privacy.audit_events_included, false);
});


test("Challenge Hub does not report success when the create audit event fails", async () => {
  const supabase = createQuerySupabase({
    research_challenges: [{
      data: { id: CHALLENGE_ID, title: "Authorized CTF review", challenge_type: "ctf" },
      error: null
    }],
    research_challenge_events: [{ data: null, error: { code: "AUDIT_WRITE_FAILED" } }]
  });
  const res = responseRecorder();
  await handleChallengeRequest(request({
    action: "challenge_create",
    title: "Authorized CTF review",
    description: "Analysis notes only",
    challengeType: "ctf",
    sourceName: "Official program",
    sourceUrl: "https://example.com",
    scopeSnapshot: { allowed: ["https://example.com"] }
  }), res, USER, supabase);

  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /audit event could not be recorded/i);
  assert.ok(supabase.writes.some((item) => item.table === "research_challenges"));
  assert.ok(supabase.writes.some((item) => item.table === "research_challenge_events"));
});
