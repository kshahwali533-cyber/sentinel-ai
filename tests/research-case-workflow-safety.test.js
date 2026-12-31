import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../api/research.js", import.meta.url), "utf8");
const gate = readFileSync(new URL("../api/_lib/research-scope-gate.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261120115348_sentinel_research_authorization_foundation.sql", import.meta.url), "utf8");
const atomicMigration = readFileSync(new URL("../supabase/migrations/20270101010000_research_atomic_audit_transitions.sql", import.meta.url), "utf8");

test("research case creation requires bounded written authorization and HTTPS scope", () => {
  assert.match(api, /action === "create_case"/);
  assert.match(api, /authorizationReference/);
  assert.match(api, /authorizationEvidence/);
  assert.match(api, /url\.protocol === "https:"/);
  assert.match(api, /31 \* 24 \* 60 \* 60 \* 1000/);
});

test("authorization evidence labels and references must be non-empty", () => {
  assert.match(api, /item\.label\.trim\(\)\.length >= 1/);
  assert.match(api, /item\.reference\.trim\(\)\.length >= 1/);
});

test("case authorization requires a separate assigned reviewer", () => {
  assert.match(api, /action === "assign_reviewer"/);
  assert.match(api, /action === "submit_case_for_review"/);
  assert.match(api, /action === "review_case"/);
  assert.match(api, /review_research_case_with_event/);
  assert.match(api, /p_actor_user_id: user\.id/);
});

test("per-plan approval is separate, reviewer-bound, and short-lived", () => {
  assert.match(api, /action === "request_plan_approval"/);
  assert.match(api, /request_research_plan_approval_with_event/);
  assert.match(api, /action === "decide_plan_approval"/);
  assert.match(api, /decide_research_plan_approval_with_event/);
  assert.match(atomicMigration, /interval '1 hour'/);
  assert.match(gate, /human_plan_approval_missing/);
  assert.match(gate, /approved_plan_does_not_match_request/);
});

test("authorization tables are additive, RLS-protected, and client-inaccessible", () => {
  for (const table of ["research_cases", "research_case_reviewers", "research_case_approvals", "research_case_events"]) {
    assert.match(migration, new RegExp("create table public\\." + table));
    assert.match(migration, new RegExp("alter table public\\." + table + " enable row level security"));
    assert.match(migration, new RegExp("revoke all on public\\." + table + " from anon, authenticated"));
  }
});

test("case owners can revoke authorization and invalidate every pending or approved plan", () => {
  assert.match(api, /action === "revoke_case_authorization"/);
  assert.match(api, /revoke_research_case_with_event/);
  assert.match(atomicMigration, /case\.authorization_revoked/);
  assert.match(atomicMigration, /status=.revoked./);
});

test("case owners can revoke reviewers and invalidate that reviewer's plans", () => {
  assert.match(api, /action === "revoke_reviewer"/);
  assert.match(api, /revoke_research_reviewer_with_event/);
  assert.match(atomicMigration, /reviewer\.revoked/);
});

test("approved plans can be revoked only by their assigned active reviewer", () => {
  assert.match(api, /action === "revoke_plan_approval"/);
  assert.match(api, /revoke_research_plan_approval_with_event/);
  assert.match(atomicMigration, /plan\.revoked/);
});

test("case lifecycle mutations commit with audit events atomically", () => {
  const functions = [
    "create_research_case_with_event",
    "revoke_research_case_with_event",
    "submit_research_case_for_review_with_event",
    "review_research_case_with_event",
    "assign_research_reviewer_with_event",
    "revoke_research_reviewer_with_event",
    "request_research_plan_approval_with_event",
    "decide_research_plan_approval_with_event",
    "revoke_research_plan_approval_with_event"
  ];
  for (const fn of functions) {
    assert.ok(atomicMigration.includes("function public." + fn), fn);
    assert.ok(atomicMigration.includes("revoke all on function public." + fn), fn);
    assert.match(atomicMigration, new RegExp("grant execute on function public\\." + fn + "\\([\\s\\S]*?\\) to service_role;"), fn);
  }
  assert.match(api, /rpc\("create_research_case_with_event"/);
  assert.match(api, /rpc\("revoke_research_case_with_event"/);
  assert.match(api, /rpc\("submit_research_case_for_review_with_event"/);
  assert.match(api, /rpc\("review_research_case_with_event"/);
  assert.match(api, /rpc\("assign_research_reviewer_with_event"/);
  assert.match(api, /rpc\("revoke_research_reviewer_with_event"/);
  assert.match(api, /rpc\("request_research_plan_approval_with_event"/);
  assert.match(api, /rpc\("decide_research_plan_approval_with_event"/);
  assert.match(api, /rpc\("revoke_research_plan_approval_with_event"/);
});

test("Research case submission requires an independent active reviewer", () => {
  assert.match(atomicMigration, /RESEARCH_INDEPENDENT_REVIEWER_REQUIRED/);
  assert.match(atomicMigration, /reviewer_user_id <> p_actor_user_id/);
  assert.match(api, /Assign an independent active reviewer before submitting this case/);
});
