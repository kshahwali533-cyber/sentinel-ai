import assert from "node:assert/strict";
import test from "node:test";
import { createUsageHandler } from "../api/usage.js";

const USER_ID = "11111111-2222-4333-8444-555555555555";
const FIXED_NOW = new Date("2026-12-04T12:30:00.000Z");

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

function createAdmin({ user = { id: USER_ID }, queryError = null, counts = {} } = {}) {
  const queries = [];
  const admin = {
    queries,
    auth: {
      async getUser(token) {
        return token === "valid-session"
          ? { data: { user }, error: null }
          : { data: { user: null }, error: new Error("invalid token") };
      }
    },
    from(table) {
      const query = { table, filters: [], selection: null };
      queries.push(query);
      const builder = {
        select(columns, options) { query.selection = { columns, options }; return builder; },
        eq(column, value) { query.filters.push(["eq", column, value]); return builder; },
        gte(column, value) { query.filters.push(["gte", column, value]); return builder; },
        maybeSingle() {
          return Promise.resolve({
            data: table === "account_entitlements"
              ? { plan_code: "beta", status: "active", monthly_scan_limit: 100 }
              : null,
            error: queryError
          });
        },
        then(resolve, reject) {
          const type = query.filters.find((filter) => filter[1] === "event_type")?.[2];
          return Promise.resolve({
            count: counts[type] ?? 0,
            error: queryError
          }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
  return admin;
}

test("usage API returns only the authenticated account's monthly usage", async () => {
  const admin = createAdmin({ counts: {
    "scan.completed": 7,
    "report.generated": 3,
    "mentor.used": 11
  }});
  const handler = createUsageHandler({ admin, now: () => FIXED_NOW });
  const res = responseRecorder();
  await handler({ method: "GET", headers: { authorization: "Bearer valid-session" } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(res.body.period_start, "2026-12-01T00:00:00.000Z");
  assert.deepEqual(res.body.usage, { scans: 7, reports: 3, mentor_sessions: 11 });
  assert.equal(res.body.plan, "beta");
  assert.equal(res.body.billing.connected, false);
  assert.equal(admin.queries.length, 4);
  for (const query of admin.queries) {
    assert.ok(query.filters.some(([op, column, value]) => op === "eq" && column === "user_id" && value === USER_ID));
  }
  for (const type of ["scan.completed", "report.generated", "mentor.used"]) {
    const query = admin.queries.find((item) => item.filters.some(([, column, value]) => column === "event_type" && value === type));
    assert.ok(query, "query exists for " + type);
    assert.ok(query.filters.some(([op, column, value]) => op === "gte" && column === "occurred_at" && value === "2026-12-01T00:00:00.000Z"));
  }
});

test("usage API rejects missing and invalid sessions before querying account data", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, now: () => FIXED_NOW });
  for (const headers of [{}, { authorization: "Bearer expired-session" }]) {
    const res = responseRecorder();
    await handler({ method: "GET", headers }, res);
    assert.equal(res.statusCode, 401);
  }
  assert.equal(admin.queries.length, 0);
});

test("usage API denies unsupported methods and fails closed when database is unavailable", async () => {
  const methodRes = responseRecorder();
  await createUsageHandler({ admin: createAdmin() })({ method: "PATCH", headers: {} }, methodRes);
  assert.equal(methodRes.statusCode, 405);
  assert.equal(methodRes.headers.Allow, "GET, POST");

  const unavailableRes = responseRecorder();
  await createUsageHandler({ admin: null })({ method: "GET", headers: { authorization: "Bearer valid-session" } }, unavailableRes);
  assert.equal(unavailableRes.statusCode, 503);
});

test("usage API returns a safe error when any account usage query fails", async () => {
  const handler = createUsageHandler({
    admin: createAdmin({ queryError: new Error("database detail must not leak") }),
    now: () => FIXED_NOW
  });
  const res = responseRecorder();
  await handler({ method: "GET", headers: { authorization: "Bearer valid-session" } }, res);
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: "Unable to load account usage safely." });
  assert.doesNotMatch(JSON.stringify(res.body), /database detail/);
});
