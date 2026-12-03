import assert from "node:assert/strict";
import test from "node:test";
import { createUsageHandler } from "../api/usage.js";

const USER_ID = "11111111-2222-4333-8444-555555555555";
const NOW = new Date("2026-12-04T12:30:00.000Z");

function response() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k] = v; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
}

function adminStub({ queryError = null, counts = {} } = {}) {
  const queries = [];
  return {
    queries,
    auth: { async getUser(token) {
      return token === "valid-session"
        ? { data: { user: { id: USER_ID } }, error: null }
        : { data: { user: null }, error: new Error("invalid") };
    }},
    from(table) {
      const q = { table, filters: [] }; queries.push(q);
      const builder = {
        select() { return builder; },
        eq(column, value) { q.filters.push(["eq", column, value]); return builder; },
        gte(column, value) { q.filters.push(["gte", column, value]); return builder; },
        maybeSingle() { return Promise.resolve({ data: { plan_code: "beta", status: "active", monthly_scan_limit: 100 }, error: queryError }); },
        then(resolve, reject) {
          const type = q.filters.find((f) => f[1] === "event_type")?.[2];
          return Promise.resolve({ count: counts[type] ?? 0, error: queryError }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

test("returns only authenticated user's monthly usage", async () => {
  const admin = adminStub({ counts: { "scan.completed": 7, "report.generated": 3, "mentor.used": 11 } });
  const res = response();
  await createUsageHandler({ admin, now: () => NOW })({ method: "GET", headers: { authorization: "Bearer valid-session" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(res.body.period_start, "2026-12-01T00:00:00.000Z");
  assert.deepEqual(res.body.usage, { scans: 7, reports: 3, mentor_sessions: 11 });
  assert.equal(res.body.billing.connected, false);
  assert.equal(admin.queries.length, 4);
  for (const q of admin.queries) assert.ok(q.filters.some(([op, col, val]) => op === "eq" && col === "user_id" && val === USER_ID));
  for (const type of ["scan.completed", "report.generated", "mentor.used"]) {
    const q = admin.queries.find((item) => item.filters.some(([, col, val]) => col === "event_type" && val === type));
    assert.ok(q.filters.some(([op, col, val]) => op === "gte" && col === "occurred_at" && val === "2026-12-01T00:00:00.000Z"));
  }
});

test("rejects missing and invalid sessions before database queries", async () => {
  const admin = adminStub();
  const handler = createUsageHandler({ admin, now: () => NOW });
  for (const headers of [{}, { authorization: "Bearer expired" }]) {
    const res = response();
    await handler({ method: "GET", headers }, res);
    assert.equal(res.statusCode, 401);
  }
  assert.equal(admin.queries.length, 0);
});

test("rejects unsupported methods and unavailable database", async () => {
  const method = response();
  await createUsageHandler({ admin: adminStub() })({ method: "POST", headers: {} }, method);
  assert.equal(method.statusCode, 405);
  assert.equal(method.headers.Allow, "GET");
  const unavailable = response();
  await createUsageHandler({ admin: null })({ method: "GET", headers: { authorization: "Bearer valid-session" } }, unavailable);
  assert.equal(unavailable.statusCode, 503);
});

test("does not expose database errors", async () => {
  const res = response();
  await createUsageHandler({ admin: adminStub({ queryError: new Error("private database detail") }), now: () => NOW })(
    { method: "GET", headers: { authorization: "Bearer valid-session" } }, res
  );
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: "Unable to load account usage safely." });
  assert.doesNotMatch(JSON.stringify(res.body), /private database detail/);
});
