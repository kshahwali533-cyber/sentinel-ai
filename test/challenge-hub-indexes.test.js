import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261219230000_challenge_hub_fk_indexes.sql", import.meta.url),
  "utf8"
);

const expected = [
  ["research_challenge_events_actor_user_id_fk_idx", "research_challenge_events", "actor_user_id"],
  ["research_challenge_events_challenge_owner_fk_idx", "research_challenge_events", "challenge_id, owner_user_id"],
  ["research_challenge_evidence_challenge_owner_fk_idx", "research_challenge_evidence", "challenge_id, owner_user_id"],
  ["research_challenge_evidence_owner_user_id_fk_idx", "research_challenge_evidence", "owner_user_id"],
  ["research_challenge_notes_challenge_owner_fk_idx", "research_challenge_notes", "challenge_id, owner_user_id"],
  ["research_challenge_notes_owner_user_id_fk_idx", "research_challenge_notes", "owner_user_id"],
  ["research_challenges_authorization_case_owner_fk_idx", "research_challenges", "authorization_case_id, owner_user_id"]
];

test("Challenge Hub foreign keys have additive covering indexes", () => {
  const normalized = migration.toLowerCase().replace(/\\s+/g, " ");
  for (const [name, table, columns] of expected) {
    const expectedStatement = `create index if not exists ${name} on public.${table} (${columns})`.toLowerCase();
    assert.ok(normalized.includes(expectedStatement), `missing covering index ${name}`);
  }
  assert.doesNotMatch(migration, /drop\s+index|drop\s+table|alter\s+table/i);
});
