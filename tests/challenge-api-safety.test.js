import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../api/_lib/challenge-api.js", import.meta.url), "utf8");
const researchRoute = readFileSync(new URL("../api/research.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20270101010000_research_atomic_audit_transitions.sql", import.meta.url), "utf8");

test("Challenge Hub uses the existing authenticated Research API route", () => {
  assert.match(researchRoute, /supabaseAdmin\.auth\.getUser\(token\)/);
  assert.match(researchRoute, /handleChallengeRequest\(req, res, user, supabaseAdmin\)/);
  assert.match(researchRoute, /action\.startsWith\("challenge_"\)/);
});

test("Challenge Hub API filters owner records and child evidence by the authenticated user", () => {
  assert.match(api, /eq\("owner_user_id", user\.id\)/);
  assert.match(api, /eq\("owner_user_id", user\.id\)\.in\("id", result\.evidence_ids\)/);
});

test("Challenge Hub API never fetches a source or sends target traffic", () => {
  assert.doesNotMatch(api, /\bfetch\s*\(/);
  assert.doesNotMatch(api, /https?:\/\//);
  assert.match(api, /source_fetch_performed: false/);
});

test("Challenge Hub API is fail-closed until the private schema is activated", () => {
  assert.match(api, /feature_not_activated/);
  assert.match(api, /isChallengeTableMissing\(error\)/);
});

test("Challenge Hub API does not expose destructive child-record deletion", () => {
  assert.doesNotMatch(api, /\.delete\s*\(/);
  assert.match(api, /challenge_archive/);
});

test("result updates verify evidence ownership inside the atomic database mutation", () => {
  assert.match(api, /p_action: "set_result"/);
  assert.match(migration, /CHALLENGE_EVIDENCE_NOT_OWNED/);
  assert.match(migration, /research_challenge_evidence e[\s\S]*e\.challenge_id=p_challenge_id[\s\S]*e\.owner_user_id=p_owner_user_id/);
});

test("new challenges start unreviewed and archive only through the archive action", () => {
  assert.match(api, /source_status: "unknown"/);
  assert.match(api, /workflow_status: "open"/);
  assert.match(api, /Use the archive action to archive a challenge/);
});

test("Challenge Hub report export excludes private notes, raw evidence and audit events", () => {
  assert.match(api, /challenge_export/);
  assert.match(api, /private_notes_included: false/);
  assert.match(api, /raw_evidence_included: false/);
  assert.match(api, /audit_events_included: false/);
});

test("Challenge Hub state changes and audit events commit atomically through server-only RPCs", () => {
  assert.match(api, /rpc\("create_research_challenge_with_event"/);
  assert.match(api, /rpc\("mutate_research_challenge_with_event"/);
  const functions = ["create_research_challenge_with_event", "mutate_research_challenge_with_event"];
  for (const fn of functions) {
    assert.ok(migration.includes("function public." + fn), fn);
    assert.ok(migration.includes("revoke all on function public." + fn), fn);
    assert.match(migration, new RegExp("grant execute on function public\\." + fn + "\\([\\s\\S]*?\\) to service_role;"), fn);
  }
  assert.doesNotMatch(api, /from\("research_challenges"\)\s*\.insert/);
  assert.doesNotMatch(api, /from\("research_challenges"\)\s*\.update/);
  assert.doesNotMatch(api, /from\("research_challenge_notes"\)\s*\.insert/);
  assert.doesNotMatch(api, /from\("research_challenge_evidence"\)\s*\.insert/);
});
