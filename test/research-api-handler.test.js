import assert from "node:assert/strict";
import test from "node:test";
import { createResearchHandler } from "../api/research.js";

const USER = { id: "11111111-1111-4111-8111-111111111111" };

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

function createAdmin({ user = USER, authError = null } = {}) {
  const calls = [];
  return {
    calls,
    auth: {
      async getUser(token) {
        calls.push({ authToken: token });
        return { data: { user }, error: authError };
      }
    },
    from(table) {
      calls.push({ table });
      throw new Error("Unexpected database query: " + table);
    }
  };
}

function request({ method = "POST", token = "valid-test-token", body = {}, query = {} } = {}) {
  return {
    method,
    headers: token ? { authorization: "Bearer " + token } : {},
    body,
    query
  };
}

test("Research API fails closed when server storage is unavailable", async () => {
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: null })(request(), res);
  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /not configured/i);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
});

test("Research API rejects unsupported methods before authenticating", async () => {
  const admin = createAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(request({ method: "PUT" }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET, POST");
  assert.equal(admin.calls.length, 0);
});

test("Research API rejects missing bearer tokens without database access", async () => {
  const admin = createAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(request({ token: "" }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(admin.calls.length, 0);
});

test("Research API rejects invalid bearer tokens", async () => {
  const admin = createAdmin({ user: null, authError: new Error("invalid token") });
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(request(), res);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(admin.calls, [{ authToken: "valid-test-token" }]);
});

test("Research API rejects oversized request bodies before token verification", async () => {
  const admin = createAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ body: { description: "x".repeat(66000) } }),
    res
  );
  assert.equal(res.statusCode, 413);
  assert.equal(admin.calls.length, 0);
});

test("Research API rejects invalid scope plans before reading authorization records", async () => {
  const admin = createAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ body: { action: "check_scope", caseId: "not-an-id", targetUrl: "http://example.com", method: "POST", testCategory: "unknown" } }),
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /invalid/i);
  assert.deepEqual(admin.calls, [{ authToken: "valid-test-token" }]);
});

test("Research API rejects unknown actions without querying private tables", async () => {
  const admin = createAdmin();
  const res = responseRecorder();
  await createResearchHandler({ supabaseAdmin: admin })(
    request({ body: { action: "not_a_supported_action" } }),
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /unsupported/i);
  assert.deepEqual(admin.calls, [{ authToken: "valid-test-token" }]);
});
