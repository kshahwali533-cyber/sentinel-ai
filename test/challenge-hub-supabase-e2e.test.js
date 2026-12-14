import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import researchHandler from "../api/research.js";

const enabled = Boolean(
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_PUBLISHABLE_KEY &&
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

async function invoke(method, token, body) {
  const res = responseRecorder();
  await researchHandler({
    method,
    headers: token ? { authorization: "Bearer " + token } : {},
    query: method === "GET" ? { workspace: "challenges" } : {},
    body
  }, res);
  return res;
}

test("Challenge Hub API persists private owner-scoped challenges, notes, evidence and outcomes in local Supabase", {
  skip: !enabled && "Runs only inside the disposable local Supabase E2E workflow",
  timeout: 60000
}, async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const ownerClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const otherClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const anonymousClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const createdUsers = [];
  const password = "Sentinel-Challenge-E2E-" + randomUUID() + "!";

  const createAccount = async (client) => {
    const email = "sentinel-challenge-" + randomUUID() + "@example.test";
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true
    });
    if (error) throw error;
    createdUsers.push(data.user.id);
    const { data: sessionData, error: signInError } = await client.auth.signInWithPassword({ email, password });
    if (signInError) throw signInError;
    assert.ok(sessionData.session?.access_token);
    return { user: data.user, token: sessionData.session.access_token };
  };

  try {
    const [owner, other] = await Promise.all([
      createAccount(ownerClient),
      createAccount(otherClient)
    ]);

    const created = await invoke("POST", owner.token, {
      action: "challenge_create",
      title: "Private CTF challenge",
      description: "Review a provided CTF prompt and record reproducible evidence.",
      challengeType: "ctf",
      sourceName: "Local CTF",
      sourceUrl: "https://ctf.example.test/challenges/one",
      sourceSnapshot: {},
      scopeSnapshot: { mode: "analysis_only", review_required: true }
    });
    assert.equal(created.statusCode, 201, JSON.stringify(created.body));
    const challengeId = created.body.challenge.id;
    assert.equal(created.body.challenge.source_status, "unknown");
    assert.equal(created.body.challenge.workflow_status, "open");
    assert.equal(created.body.challenge.result_state, "INCONCLUSIVE");

    const note = await invoke("POST", owner.token, {
      action: "challenge_add_note",
      challengeId,
      noteType: "hypothesis",
      content: "The provided prompt may imply an authorization boundary issue."
    });
    assert.equal(note.statusCode, 201, JSON.stringify(note.body));

    const evidence = await invoke("POST", owner.token, {
      action: "challenge_add_evidence",
      challengeId,
      evidenceType: "hash",
      title: "Sanitized fixture evidence",
      description: "Hash of the local fixture artifact.",
      sha256: "a".repeat(64)
    });
    assert.equal(evidence.statusCode, 201, JSON.stringify(evidence.body));
    const evidenceId = evidence.body.evidence.id;

    const result = await invoke("POST", owner.token, {
      action: "challenge_set_result",
      challengeId,
      resultState: "VERIFIED",
      evidenceIds: [evidenceId],
      limitations: "Reproduced only inside the local CTF fixture.",
      remediation: "Validate authorization at the server boundary."
    });
    assert.equal(result.statusCode, 200, JSON.stringify(result.body));
    assert.equal(result.body.challenge.result_state, "VERIFIED");

    const sourceReview = await invoke("POST", owner.token, {
      action: "challenge_review_source",
      challengeId,
      sourceStatus: "active",
      sourceSnapshot: { reviewed_by: "owner", rules_version: "local-fixture-v1" }
    });
    assert.equal(sourceReview.statusCode, 200, JSON.stringify(sourceReview.body));
    assert.equal(sourceReview.body.source_fetch_performed, false);

    const ownerList = await invoke("GET", owner.token);
    assert.equal(ownerList.statusCode, 200, JSON.stringify(ownerList.body));
    assert.equal(ownerList.body.challenges.length, 1);
    assert.equal(ownerList.body.notes.length, 1);
    assert.equal(ownerList.body.evidence.length, 1);
    assert.ok(ownerList.body.events.length >= 4);
    assert.equal(ownerList.body.challenges[0].result_state, "VERIFIED");
    assert.deepEqual(ownerList.body.challenges[0].result_evidence_ids, [evidenceId]);

    const exported = await invoke("POST", owner.token, { action: "challenge_export", challengeId });
    assert.equal(exported.statusCode, 200, JSON.stringify(exported.body));
    assert.equal(exported.body.report.privacy.private_notes_included, false);
    assert.equal(exported.body.report.privacy.raw_evidence_included, false);
    assert.equal(exported.body.report.privacy.audit_events_included, false);
    assert.deepEqual(exported.body.report.challenge.result_evidence_ids, [evidenceId]);
    assert.equal(JSON.stringify(exported.body.report).includes("Tenant A private observation"), false);
    assert.equal(JSON.stringify(exported.body.report).includes("Sanitized fixture evidence"), false);

    const otherList = await invoke("GET", other.token);
    assert.equal(otherList.statusCode, 200, JSON.stringify(otherList.body));
    assert.equal(otherList.body.challenges.length, 0);
    assert.equal(otherList.body.notes.length, 0);
    assert.equal(otherList.body.evidence.length, 0);
    assert.equal(otherList.body.events.length, 0);

    const crossOwnerUpdate = await invoke("POST", other.token, {
      action: "challenge_update",
      challengeId,
      title: "Attempted cross-owner update",
      challengeType: "ctf"
    });
    assert.equal(crossOwnerUpdate.statusCode, 404);

    const anonymous = await invoke("GET", "");
    assert.equal(anonymous.statusCode, 401);

    const directOwnerRead = await ownerClient.from("research_challenges").select("id");
    assert.ok(directOwnerRead.error, "authenticated browser role must not read tables directly");
    const directAnonymousRead = await anonymousClient.from("research_challenges").select("id");
    assert.ok(directAnonymousRead.error, "anon role must not read tables directly");

    const archived = await invoke("POST", owner.token, { action: "challenge_archive", challengeId });
    assert.equal(archived.statusCode, 200, JSON.stringify(archived.body));
    const afterArchive = await invoke("GET", owner.token);
    assert.equal(afterArchive.statusCode, 200);
    assert.equal(afterArchive.body.challenges.length, 0);
  } finally {
    await Promise.all(createdUsers.map((id) => admin.auth.admin.deleteUser(id)));
    await Promise.all([ownerClient.auth.signOut(), otherClient.auth.signOut(), anonymousClient.auth.signOut()]);
  }
});
