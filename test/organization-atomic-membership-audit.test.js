import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../api/organizations.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20270101030000_organization_atomic_membership_audit.sql", import.meta.url), "utf8");
const e2e = readFileSync(new URL("./organizations-supabase-e2e.test.js", import.meta.url), "utf8");

function functionBody(name) {
  const start = migration.indexOf(`create or replace function public.${name}`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const end = migration.indexOf("$function$;", start);
  assert.notEqual(end, -1, `unterminated function ${name}`);
  return migration.slice(start, end);
}

test("audit events are inaccessible to browser roles and have no member-readable policy", () => {
  assert.ok(migration.includes('drop policy if exists "Members can view organization audit events" on public.organization_audit_events;'));
  assert.ok(migration.includes("revoke all on public.organization_audit_events from anon, authenticated;"));
  assert.ok(migration.includes("grant all on public.organization_audit_events to service_role;"));
  assert.ok(!migration.includes('create policy "Members can view organization audit events"'));
});
test("membership mutations use one server-only transactional RPC", () => {
  for (const action of ["invite", "change_role", "remove_member", "revoke_invitation"]) {
    assert.match(api, new RegExp(`p_action: "${action}"`));
  }
  const fn = functionBody("mutate_organization_with_event");
  assert.match(fn, /security invoker/i);
  assert.match(fn, /from public\.organizations[\s\S]*for update/i);
  assert.match(fn, /insert into public\.organization_audit_events/i);
  assert.match(migration, /revoke all on function public\.mutate_organization_with_event\(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz\)[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.mutate_organization_with_event\(text,uuid,uuid,uuid,text,text,uuid,text,timestamptz\)[\s\S]*to service_role/i);
});

test("null actions and roles are rejected rather than falling through SQL three-valued logic", () => {
  const fn = functionBody("mutate_organization_with_event");
  assert.match(fn, /p_action is null/);
  assert.match(fn, /p_role is null/);
});

test("invitation acceptance locks workspace before invitation and writes membership plus audit atomically", () => {
  const fn = functionBody("accept_organization_invitation");
  assert.match(fn, /perform 1 from public\.organizations where id = invite_org_id for update/i);
  assert.match(fn, /from public\.organization_invitations[\s\S]*for update/i);
  assert.match(fn, /user_id = p_user_id[\s\S]*raise exception 'USER_ALREADY_IN_ORGANIZATION'/i);
  assert.match(fn, /insert into public\.organization_members/i);
  assert.match(fn, /update public\.organization_invitations/i);
  assert.match(fn, /insert into public\.organization_audit_events/i);
  assert.match(migration, /revoke all on function public\.accept_organization_invitation\(uuid,text,text\)[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.accept_organization_invitation\(uuid,text,text\)[\s\S]*to service_role/i);
});

test("concurrent duplicate invitations are covered by isolated Supabase E2E", () => {
  assert.match(e2e, /concurrent duplicate invitations must serialize/);
  assert.match(e2e, /rejected duplicate must not create a second audit event/);
  assert.match(e2e, /concurrent invitation acceptance must serialize at the three-workspace account cap/);
});


test("invitation acceptance enforces the account workspace cap under the creation lock", () => {
  const fn = functionBody("accept_organization_invitation");
  assert.match(fn, /pg_advisory_xact_lock/);
  assert.match(fn, /user_workspace_count >= 3/);
  assert.ok(
    fn.indexOf("pg_advisory_xact_lock") < fn.indexOf("from public.organizations where id = invite_org_id for update"),
    "user lock must be acquired before the organization lock"
  );
  assert.match(api, /USER_WORKSPACE_LIMIT_REACHED/);
  assert.match(api, /ORGANIZATION_MEMBER_LIMIT_REACHED/);
});
