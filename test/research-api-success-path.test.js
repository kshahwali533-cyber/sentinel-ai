import assert from "node:assert/strict";
import test from "node:test";
import { createResearchHandler } from "../api/research.js";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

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

function createQueryAdmin(resultsByTable = {}) {
  const calls = [];
  const filters = [];
  const writes = [];
  const queues = new Map(
    Object.entries(resultsByTable).map(([table, results]) => [table, [...results]])
  );
  function next(table, operation) {
    const queue = queues.get(table) || [];
    const result = queue.length ? queue.shift() : { data: null, count: 0, error: null };
    calls.push({ table, operation });
    return result;
  }
  return {
    calls,
    filters,
    writes,
    auth: {
      async getUser(token) {
        assert.equal(token, "valid-test-token");
        return { data: { user: USER }, error: null };
      }
    },
    from(table) {
      let operation = "select";
      const builder = {
        select() { return this; },
        eq(column, value) { filters.push({ table, column, value }); return this; },
        neq() { return this; },
        not() { return this; },
        in() { return this; },
        order() { return this; },
        limit() { return this; },
        insert(value) { operation = "insert"; writes.push({ table, operation, value }); return this; },
        update(value) { operation = "update"; writes.push({ table, operation, value }); return this; },
        delete() { operation = "delete"; writes.push({ table, operation }); return this; },
        upsert(value) { operation = "upsert"; writes.push({ table, operation, value }); return this; },
        single() { return Promise.resolve(next(table, operation)); },
        maybeSingle() { return Promise.resolve(next(table, operation)); },
        then(resolve, reject) {
          return Promise.resolve(next(table, operation)).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

function request(body) {
  return {
    method: "POST",
    headers: { authorization: "Bearer valid-test-token" },
    body,
    query: {}
  };
}

test("Research API creates an owner-scoped project after enforcing the beta count", async () => {
  const admin = createQueryAdmin({
    research_projects: [
      { count: 0, error: null },
      { data: { id: PROJECT_ID, name: "Security Review", description: "Authorized review", status: "active" }, error: null }
    ]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "create_project", name: "Security Review", description: "Authorized review" }),
    res
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.project.id, PROJECT_ID);
  assert.deepEqual(admin.calls, [
    { table: "research_projects", operation: "select" },
    { table: "research_projects", operation: "insert" }
  ]);
  assert.deepEqual(admin.filters, [{ table: "research_projects", column: "user_id", value: USER.id }]);
  assert.equal(admin.writes[0].value.user_id, USER.id);
});

test("Research API enforces the 20-project beta limit without inserting", async () => {
  const admin = createQueryAdmin({
    research_projects: [{ count: 20, error: null }]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "create_project", name: "One too many", description: "" }),
    res
  );

  assert.equal(res.statusCode, 429);
  assert.match(res.body.error, /20 research projects/i);
  assert.deepEqual(admin.calls, [{ table: "research_projects", operation: "select" }]);
});

test("Research API returns conflict when a duplicate project name is rejected by the database", async () => {
  const admin = createQueryAdmin({
    research_projects: [
      { count: 0, error: null },
      { data: null, error: { code: "23505" } }
    ]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "create_project", name: "Duplicate", description: "" }),
    res
  );

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /already exists/i);
});

test("Research API updates only an owner-scoped project", async () => {
  const admin = createQueryAdmin({
    research_projects: [
      { data: { id: PROJECT_ID, name: "Security Review", status: "archived" }, error: null }
    ]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "set_project_status", projectId: PROJECT_ID, status: "archived" }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.project.status, "archived");
  assert.deepEqual(admin.calls, [{ table: "research_projects", operation: "update" }]);
  assert.deepEqual(admin.filters, [
    { table: "research_projects", column: "id", value: PROJECT_ID },
    { table: "research_projects", column: "user_id", value: USER.id }
  ]);
});

test("Research API returns not found when an owner-scoped project update matches no row", async () => {
  const admin = createQueryAdmin({
    research_projects: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "set_project_status", projectId: PROJECT_ID, status: "archived" }),
    res
  );

  assert.equal(res.statusCode, 404);
  assert.match(res.body.error, /not found/i);
});

test("Research API deletes only an owner-scoped project and confirms the deletion", async () => {
  const admin = createQueryAdmin({
    research_projects: [{ data: { id: PROJECT_ID }, error: null }]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ action: "delete_project", projectId: PROJECT_ID }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.deleted, true);
  assert.deepEqual(admin.calls, [{ table: "research_projects", operation: "delete" }]);
  assert.deepEqual(admin.filters, [
    { table: "research_projects", column: "id", value: PROJECT_ID },
    { table: "research_projects", column: "user_id", value: USER.id }
  ]);
});

test("Research API rejects incomplete written-authorization cases before database writes", async () => {
  const admin = createQueryAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({
      action: "create_case",
      title: "Authorized test",
      authorizationReference: "written permission",
      authorizationEvidence: [],
      authorizedAssets: [{ origin: "http://example.com", paths: ["/"] }],
      allowedMethods: ["GET"],
      allowedTestCategories: ["configuration"],
      scopeStartsAt: "2026-12-28T00:00:00.000Z",
      scopeExpiresAt: "2026-12-29T00:00:00.000Z"
    }),
    res
  );

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /written authorization evidence/i);
  assert.equal(admin.calls.length, 0);
});

test("Research API creates a written-authorization case under the authenticated owner and audits it", async () => {
  const CASE_ID = "44444444-4444-4444-8444-444444444444";
  const admin = createQueryAdmin({
    research_cases: [{
      data: { id: CASE_ID, title: "Authorized review", authorization_status: "draft", created_at: "2026-12-31T00:00:00.000Z" },
      error: null
    }],
    research_case_events: [{ data: null, error: null }]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({
      action: "create_case",
      title: "Authorized review",
      description: "A bounded review with written permission.",
      authorizationReference: "Permission letter REF-2026-01",
      authorizationEvidence: [{ label: "Permission letter", reference: "evidence/permission-letter.pdf" }],
      authorizedAssets: [{ origin: "https://example.com", paths: ["/"], excluded_paths: [] }],
      allowedMethods: ["GET", "HEAD"],
      allowedTestCategories: ["security_headers"],
      scopeStartsAt: "2026-12-31T00:00:00.000Z",
      scopeExpiresAt: "2027-01-07T00:00:00.000Z"
    }),
    res
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.case.id, CASE_ID);
  const caseWrite = admin.writes.find((item) => item.table === "research_cases");
  assert.equal(caseWrite.value.owner_user_id, USER.id);
  const auditWrite = admin.writes.find((item) => item.table === "research_case_events");
  assert.equal(auditWrite.value.actor_user_id, USER.id);
  assert.equal(auditWrite.value.case_id, CASE_ID);
});


test("Research API fails closed when a created authorization case cannot be audited", async () => {
  const CASE_ID = "55555555-5555-4555-8555-555555555555";
  const admin = createQueryAdmin({
    research_cases: [{
      data: { id: CASE_ID, title: "Authorized review", authorization_status: "draft" },
      error: null
    }],
    research_case_events: [{ data: null, error: { code: "AUDIT_WRITE_FAILED" } }]
  });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({
      action: "create_case",
      title: "Authorized review",
      description: "Bounded review.",
      authorizationReference: "Permission REF-2",
      authorizationEvidence: [{ label: "Permission letter", reference: "evidence/permission.pdf" }],
      authorizedAssets: [{ origin: "https://example.com", paths: ["/"], excluded_paths: [] }],
      allowedMethods: ["GET"],
      allowedTestCategories: ["security_headers"],
      scopeStartsAt: "2026-12-31T00:00:00.000Z",
      scopeExpiresAt: "2027-01-07T00:00:00.000Z"
    }),
    res
  );

  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /audit event could not be recorded/i);
  assert.ok(admin.writes.some((item) => item.table === "research_cases"));
  assert.ok(admin.writes.some((item) => item.table === "research_case_events"));
});
