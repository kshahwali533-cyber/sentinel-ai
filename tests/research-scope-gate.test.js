import test from "node:test";
import assert from "node:assert/strict";
import { evaluateResearchScope } from "../api/_lib/research-scope-gate.js";

const NOW = Date.parse("2026-11-20T12:00:00.000Z");
const baseCase = {
  case_id: "case-123",
  authorization_status: "authorized",
  scope_starts_at: "2026-11-20T11:00:00.000Z",
  scope_expires_at: "2026-11-20T13:00:00.000Z",
  authorized_assets: [{
    origin: "https://example.com:443",
    paths: ["/security/"],
    excluded_paths: ["/security/admin/"]
  }],
  allowed_methods: ["GET"],
  allowed_test_categories: ["passive_header_review"],
  excluded_methods: ["POST"]
};
const approval = {
  status: "approved",
  case_id: "case-123",
  reviewer_user_id: "reviewer-1",
  approved_at: "2026-11-20T11:30:00.000Z",
  expires_at: "2026-11-20T12:30:00.000Z",
  target_origin: "https://example.com:443",
  target_path: "/security/report",
  method: "GET",
  test_category: "passive_header_review",
  plan_hash: "a".repeat(64)
};
const request = {
  authorizationRecord: baseCase,
  planApproval: approval,
  targetUrl: "https://example.com/security/report",
  method: "GET",
  testCategory: "passive_header_review",
  trustedPlanHash: "a".repeat(64),
  now: NOW
};

test("allows an exact, current, human-approved in-scope plan", () => {
  assert.equal(evaluateResearchScope(request).allowed, true);
});

test("accepts the database case shape where the primary key is id", () => {
  const databaseCase = { ...baseCase, id: baseCase.case_id };
  delete databaseCase.case_id;
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: databaseCase
  }).allowed, true);
});

test("denies an approval linked to a different database case id", () => {
  const databaseCase = { ...baseCase, id: baseCase.case_id };
  delete databaseCase.case_id;
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: databaseCase,
    planApproval: { ...approval, case_id: "different-case-id" }
  }).reason, "human_plan_approval_missing");
});

test("denies when authorization is absent or not approved", () => {
  assert.equal(evaluateResearchScope({ ...request, authorizationRecord: null }).allowed, false);
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: { ...baseCase, authorization_status: "pending_review" }
  }).reason, "authorization_not_approved");
});

test("denies an out-of-scope origin and path", () => {
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "https://other.com/security/report" }).reason, "target_origin_out_of_scope");
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "https://example.com/private" }).reason, "target_path_out_of_scope");
});

test("denies excluded paths and unsafe methods", () => {
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "https://example.com/security/admin/panel" }).reason, "target_path_excluded");
  assert.equal(evaluateResearchScope({ ...request, method: "POST" }).reason, "method_not_permitted_by_safe_mvp");
});

test("denies expired scope and future scope", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: { ...baseCase, scope_expires_at: "2026-11-20T11:59:00.000Z" }
  }).reason, "scope_expired");
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: { ...baseCase, scope_starts_at: "2026-11-20T12:01:00.000Z" }
  }).reason, "scope_not_started");
});

test("normalizes an HTTPS origin with or without an explicit default port", () => {
  const withoutPort = { ...baseCase, authorized_assets: [{ origin: "https://example.com", paths: ["/security/"] }] };
  assert.equal(evaluateResearchScope({ ...request, authorizationRecord: withoutPort }).allowed, true);
});

test("denies a category not explicitly listed in the authorization scope", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    testCategory: "unlisted_test"
  }).reason, "test_category_not_in_scope");
});

test("denies when the trusted server plan hash differs from the approval", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    trustedPlanHash: "b".repeat(64)
  }).reason, "human_plan_approval_missing");
});

test("denies an approval timestamp that is in the future", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    planApproval: { ...approval, approved_at: "2026-11-20T12:01:00.000Z" }
  }).reason, "human_plan_approval_invalid");
});

test("denies missing or mismatched human approval", () => {
  assert.equal(evaluateResearchScope({ ...request, planApproval: null }).reason, "human_plan_approval_missing");
  assert.equal(evaluateResearchScope({
    ...request,
    planApproval: { ...approval, target_path: "/security/other" }
  }).reason, "approved_plan_does_not_match_request");
});

test("denies query strings and fragments in exact-scope URLs", () => {
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "https://example.com/security/report?x=1" }).reason, "target_url_invalid");
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "https://example.com/security/report#part" }).reason, "target_url_invalid");
});

test("denies insecure URLs and dangerous test categories", () => {
  assert.equal(evaluateResearchScope({ ...request, targetUrl: "http://example.com/security/report" }).reason, "target_url_invalid");
  assert.equal(evaluateResearchScope({ ...request, testCategory: "denial_of_service" }).reason, "test_category_blocked");
});

test("fails closed when the scope schema is incomplete", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    authorizationRecord: { ...baseCase, authorized_assets: null }
  }).reason, "scope_definition_invalid");
});

test("denies localhost, private IPv4, link-local metadata, and IPv6 literal targets", () => {
  for (const targetUrl of [
    "https://localhost/security/report",
    "https://service.localhost/security/report",
    "https://127.0.0.1/security/report",
    "https://10.1.2.3/security/report",
    "https://172.16.0.1/security/report",
    "https://192.168.1.1/security/report",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::1]/security/report",
    "https://[fd00::1]/security/report"
  ]) {
    assert.equal(evaluateResearchScope({ ...request, targetUrl }).reason, "target_url_invalid", targetUrl);
  }
});



test("denies trailing-dot aliases of loopback, private, and internal hosts", () => {
  for (const targetUrl of [
    "https://localhost./security/report",
    "https://service.localhost./security/report",
    "https://127.0.0.1./security/report",
    "https://10.1.2.3./security/report",
    "https://metadata./security/report",
    "https://service.internal./security/report"
  ]) {
    assert.equal(evaluateResearchScope({ ...request, targetUrl }).reason, "target_url_invalid", targetUrl);
  }
});


test("denies reserved-use DNS suffixes and home.arpa", () => {
  for (const targetUrl of [
    "https://service.home.arpa/security/report",
    "https://printer.test/security/report",
    "https://service.example/security/report",
    "https://service.invalid/security/report"
  ]) {
    assert.equal(evaluateResearchScope({ ...request, targetUrl }).reason, "target_url_invalid", targetUrl);
  }
});

test("normalizes a public DNS trailing dot consistently for scope matching", () => {
  assert.equal(evaluateResearchScope({
    ...request,
    targetUrl: "https://example.com./security/report"
  }).allowed, true);
});


test("denies additional special-use onion and alt DNS suffixes", () => {
  for (const targetUrl of [
    "https://service.onion/security/report",
    "https://service.alt/security/report"
  ]) {
    assert.equal(evaluateResearchScope({ ...request, targetUrl }).reason, "target_url_invalid", targetUrl);
  }
});
