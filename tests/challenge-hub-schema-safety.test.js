import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../docs/CHALLENGE-HUB-SCHEMA-DRAFT.sql", import.meta.url), "utf8");
const tables = [
  "research_challenges",
  "research_challenge_notes",
  "research_challenge_evidence",
  "research_challenge_events"
];

test("Challenge Hub SQL is review-only and transaction wrapped", () => {
  assert.match(sql, /STATUS: REVIEW ONLY — NOT APPLIED/);
  assert.match(sql, /^begin;/m);
  assert.match(sql, /^commit;/m);
});

test("the existing authorization table receives the composite owner key needed by the foreign key", () => {
  assert.match(sql, /alter table public\.research_cases\s+add constraint research_cases_id_owner_unique unique \(id, owner_user_id\)/i);
});

test("each proposed Challenge Hub table is created exactly once", () => {
  for (const table of tables) {
    assert.equal(sql.split("create table public." + table + " (").length - 1, 1, table);
  }
});

test("every Challenge Hub table has RLS enabled", () => {
  for (const table of tables) {
    assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security;"));
  }
});

test("browser roles receive no direct table grants and server grants are least privilege", () => {
  assert.match(sql, /revoke all on table[\s\S]*from public, anon, authenticated;/i);
  assert.doesNotMatch(sql, /grant[^;]*to authenticated/i);
  assert.match(sql, /grant select, insert, update on public\.research_challenges to service_role;/i);
  assert.doesNotMatch(sql, /grant[^;]*delete/i);
});

test("child records use composite challenge-owner foreign keys", () => {
  for (const table of ["research_challenge_notes", "research_challenge_evidence", "research_challenge_events"]) {
    assert.match(sql, new RegExp("foreign key \\(challenge_id, owner_user_id\\)[\\s\\S]*references public\\.research_challenges\\(id, owner_user_id\\)"));
  }
});

test("result states and private analysis-only boundary are explicit", () => {
  assert.match(sql, /'VERIFIED','REFUTED','INCONCLUSIVE','SOLVED'/);
  assert.match(sql, /authorization_case_id uuid/);
  assert.match(sql, /references public\.research_cases\(id, owner_user_id\)/);
  assert.match(sql, /Source URL is never fetched/);
  assert.match(sql, /no client update\/delete access/i);
});
