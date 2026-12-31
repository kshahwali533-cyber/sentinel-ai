import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createUsageHandler, summarizePlatformActivity } from "../api/usage.js";

const USER_ID = "11111111-2222-4333-8444-555555555555";
const NOW = new Date("2026-12-17T12:00:00.000Z");
const TEST_ENV = { SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key-for-product-event-limits" };
const rateLimitMigration = readFileSync(new URL("../supabase/migrations/20261231160000_product_event_rate_limit_cleanup.sql", import.meta.url), "utf8");
const privacyNotice = readFileSync(new URL("../index.html", import.meta.url), "utf8");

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

function createAdmin() {
  const inserts = [];
  const rateLimitCalls = [];
  return {
    inserts,
    rateLimitCalls,
    async rpc(name, args) {
      rateLimitCalls.push({ name, args });
      return { data: true, error: null };
    },
    auth: {
      async getUser(token) {
        return token === "valid-session"
          ? { data: { user: { id: USER_ID } }, error: null }
          : { data: { user: null }, error: new Error("invalid session") };
      }
    },
    from(table) {
      return {
        async insert(row) {
          inserts.push({ table, row });
          return { error: null };
        }
      };
    }
  };
}

test("platform analytics summarizes product sessions, page views and feature interest", () => {
  const activity = summarizePlatformActivity({
    now: NOW,
    users: [{ id: USER_ID, created_at: "2026-12-10T00:00:00.000Z" }],
    usageEvents: [{ user_id: USER_ID, event_type: "scan.completed", occurred_at: "2026-12-16T00:00:00.000Z" }],
    scanRows: [{ user_id: USER_ID }],
    productEvents: [
      { session_id: "session-00000000001", event_name: "page_view", event_data: { path: "/", country: "PK", device: "mobile", referrer: "direct" }, created_at: "2026-12-16T10:00:00.000Z" },
      { session_id: "session-00000000001", event_name: "section_view", event_data: { feature: "scanner" }, created_at: "2026-12-16T10:01:00.000Z" },
      { session_id: "session-00000000002", event_name: "section_view", event_data: { feature: "scanner" }, created_at: "2026-12-16T11:00:00.000Z" },
      { session_id: "session-00000000002", event_name: "feature_action", event_data: { feature: "scanner", action: "button" }, created_at: "2026-12-16T11:01:00.000Z" },
      { session_id: "bot-session-00000000001", event_name: "page_view", event_data: { path: "/", country: "US", device: "bot", referrer: "search.example" }, created_at: "2026-12-16T11:02:00.000Z" }
    ]
  });

  assert.equal(activity.product_analytics.tracked_sessions, 2);
  assert.equal(activity.product_analytics.page_views, 1);
  assert.equal(activity.product_analytics.section_views, 2);
  assert.equal(activity.product_analytics.feature_actions, 1);
  assert.equal(activity.product_analytics.events_last_30_days, 4);
  assert.equal(activity.product_analytics.bot_page_views, 1);
  assert.deepEqual(activity.product_analytics.top_countries, [{ value: "PK", sessions: 1, views: 1 }]);
  assert.deepEqual(activity.product_analytics.top_devices, [{ value: "mobile", sessions: 1, views: 1 }]);
  assert.deepEqual(activity.product_analytics.top_referrers, [{ value: "direct", sessions: 1, views: 1 }]);
  assert.deepEqual(activity.product_analytics.top_features, [
    { feature: "scanner", views: 2, sessions: 2 }
  ]);
  assert.deepEqual(activity.product_analytics.top_pages, [{ path: "/", views: 1 }]);
  assert.match(activity.visitor_metrics, /not verified unique people/i);
});

test("product event endpoint stores anonymous, allowlisted, minimized events", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", origin: "https://sentinel.example" },
    body: {
      event_name: "section_view",
      session_id: "session-00000000001",
      path: "/#scanner?token=must-not-be-stored",
      feature: "scanner",
      email: "must-not-be-stored"
    }
  }, res);

  assert.equal(res.statusCode, 202);
  assert.deepEqual(admin.inserts[0], {
    table: "product_events",
    row: {
      user_id: null,
      session_id: "session-00000000001",
      event_name: "section_view",
      event_data: { path: "/", country: "unknown", device: "unknown", feature: "scanner" }
    }
  });
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("page views store only coarse country, device and referring domain metadata", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: {
      host: "sentinel.example",
      origin: "https://sentinel.example",
      "x-vercel-ip-country": "US",
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      referer: "https://search.example/results?q=private-query"
    },
    body: {
      event_name: "page_view",
      session_id: "session-00000000006",
      path: "/"
    }
  }, res);
  assert.equal(res.statusCode, 202);
  assert.deepEqual(admin.inserts[0].row.event_data, {
    path: "/",
    country: "US",
    device: "mobile",
    referrer: "search.example"
  });
});

test("page views normalize www referrer domains without retaining query data", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: {
      host: "sentinel.example",
      origin: "https://sentinel.example",
      referer: "https://www.google.com/search?q=private-query"
    },
    body: {
      event_name: "page_view",
      session_id: "session-00000000007",
      path: "/"
    }
  }, res);
  assert.equal(res.statusCode, 202);
  assert.equal(admin.inserts[0].row.event_data.referrer, "google.com");
});

test("product event endpoint validates event, session and same-origin requests", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const cases = [
    {
      headers: { host: "sentinel.example", origin: "https://attacker.example" },
      body: { event_name: "page_view", session_id: "session-00000000001" },
      expected: 403
    },
    {
      headers: { host: "sentinel.example" },
      body: { event_name: "raw_sql", session_id: "session-00000000002" },
      expected: 400
    },
    {
      headers: { host: "sentinel.example" },
      body: { event_name: "page_view", session_id: "short" },
      expected: 400
    },
    {
      headers: { host: "sentinel.example", "content-length": "9000" },
      body: { event_name: "page_view", session_id: "session-00000000003" },
      expected: 413
    }
  ];
  for (const item of cases) {
    const res = responseRecorder();
    await handler({ method: "POST", ...item }, res);
    assert.equal(res.statusCode, item.expected);
  }
  assert.equal(admin.inserts.length, 0);
});

test("product event endpoint associates a valid optional account token only after verification", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", authorization: "Bearer valid-session" },
    body: {
      event_name: "login_success",
      session_id: "session-00000000004",
      path: "/",
      feature: "home"
    }
  }, res);
  assert.equal(res.statusCode, 202);
  assert.equal(admin.inserts[0].row.user_id, USER_ID);
});

test("product event endpoint rejects invalid optional account tokens", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", authorization: "Bearer expired" },
    body: {
      event_name: "login_success",
      session_id: "session-00000000005"
    }
  }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(admin.inserts.length, 0);
});


test("platform analytics reports specific feature actions and omits generic, auth, and bot actions", () => {
  const activity = summarizePlatformActivity({
    now: NOW,
    productEvents: [
      { session_id: "action-session-0001", event_name: "feature_action", event_data: { feature: "scanner", action: "run-security-scan", device: "mobile" } },
      { session_id: "action-session-0002", event_name: "feature_action", event_data: { feature: "scanner", action: "run-security-scan", device: "mobile" } },
      { session_id: "action-session-0003", event_name: "feature_action", event_data: { feature: "scanner", action: "button", device: "mobile" } },
      { session_id: "action-session-0004", event_name: "feature_action", event_data: { feature: "home", action: "sign-in-user", device: "mobile" } },
      { session_id: "action-session-0005", event_name: "feature_action", event_data: { feature: "home", action: "toggle-password", device: "mobile" } },
      { session_id: "action-session-0006", event_name: "feature_action", event_data: { feature: "unknown", action: "run-security-scan", device: "mobile" } },
      { session_id: "action-session-0007", event_name: "feature_action", event_data: { feature: "scanner", action: "toggle-navigation", device: "mobile" } },
      { session_id: "bot-session-0001", event_name: "feature_action", event_data: { feature: "scanner", action: "run-security-scan", device: "bot" } }
    ]
  });

  assert.deepEqual(activity.product_analytics.top_actions, [
    { feature: "scanner", action: "run-security-scan", events: 2, sessions: 2 }
  ]);
});

test("feature action endpoint stores safe labels and excludes authentication actions", async () => {
  const admin = createAdmin();
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const safe = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", origin: "https://sentinel.example" },
    body: {
      event_name: "feature_action",
      session_id: "session-00000000008",
      path: "/#scanner",
      feature: "scanner",
      action: "run-security-scan",
      value: "must-not-be-stored"
    }
  }, safe);
  assert.equal(safe.statusCode, 202);
  assert.deepEqual(admin.inserts[0].row.event_data, {
    path: "/",
    country: "unknown",
    device: "unknown",
    feature: "scanner",
    action: "run-security-scan"
  });

  const auth = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", origin: "https://sentinel.example" },
    body: {
      event_name: "feature_action",
      session_id: "session-00000000009",
      feature: "home",
      action: "sign-in-user"
    }
  }, auth);
  assert.equal(auth.statusCode, 202);
  assert.deepEqual(admin.inserts[1].row.event_data, {
    path: "/",
    country: "unknown",
    device: "unknown",
    feature: "home"
  });

  const navigation = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", origin: "https://sentinel.example" },
    body: {
      event_name: "feature_action",
      session_id: "session-00000000010",
      feature: "home",
      action: "toggle-navigation"
    }
  }, navigation);
  assert.equal(navigation.statusCode, 202);
  assert.deepEqual(admin.inserts[2].row.event_data, {
    path: "/",
    country: "unknown",
    device: "unknown",
    feature: "home"
  });
});


test("product event endpoint enforces a shared network rate limit when session IDs rotate", async () => {
  const admin = createAdmin();
  let networkCount = 0;
  admin.rpc = async (name, args) => {
    admin.rateLimitCalls.push({ name, args });
    assert.equal(name, "check_intelligence_rate_limit");
    assert.equal(args.p_scope_key, "product-events:" + createHmac("sha256", TEST_ENV.SUPABASE_SERVICE_ROLE_KEY).update("203.0.113.222").digest("hex"));
    assert.equal(args.p_rate_limit, 600);
    networkCount += 1;
    return { data: networkCount <= args.p_rate_limit, error: null };
  };
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const headers = {
    host: "sentinel.example",
    origin: "https://sentinel.example",
    "x-real-ip": "203.0.113.222"
  };
  for (let index = 0; index < 600; index += 1) {
    const res = responseRecorder();
    await handler({
      method: "POST",
      headers,
      body: {
        event_name: "section_view",
        session_id: "rotating-session-" + String(index).padStart(8, "0"),
        feature: "scanner"
      }
    }, res);
    assert.equal(res.statusCode, 202);
  }
  const blocked = responseRecorder();
  await handler({
    method: "POST",
    headers,
    body: {
      event_name: "section_view",
      session_id: "rotating-session-00000600",
      feature: "scanner"
    }
  }, blocked);
  assert.equal(blocked.statusCode, 429);
  assert.equal(admin.inserts.length, 600);
  assert.equal(admin.rateLimitCalls.length, 601);
  assert.equal(admin.rateLimitCalls[0].args.p_window_start, "2026-12-17T12:00:00.000Z");
});

test("product event endpoint fails closed when the shared network rate limiter is unavailable", async () => {
  const admin = createAdmin();
  admin.rpc = async () => ({ data: null, error: new Error("rate limiter unavailable") });
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: {
      host: "sentinel.example",
      origin: "https://sentinel.example",
      "x-real-ip": "203.0.113.223"
    },
    body: { event_name: "section_view", session_id: "session-ratelimit-failure", feature: "scanner" }
  }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(admin.inserts.length, 0);
});


test("shared product-event rate-limit rows have indexed 15-minute cleanup", () => {
  assert.match(rateLimitMigration, /intelligence_rate_limits_updated_at_idx/);
  assert.match(rateLimitMigration, /sentinel-intelligence-rate-limit-cleanup/);
  assert.match(rateLimitMigration, /\*\/15 \* \* \* \*/);
  assert.match(rateLimitMigration, /23 hours 45 minutes/);
});


test("product event endpoint fails closed when the shared rate limiter throws", async () => {
  const admin = createAdmin();
  admin.rpc = async () => { throw new Error("rate limiter transport failed"); };
  const handler = createUsageHandler({ admin, env: TEST_ENV, now: () => NOW });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "sentinel.example", origin: "https://sentinel.example", "x-real-ip": "203.0.113.224" },
    body: { event_name: "section_view", session_id: "session-ratelimit-throw", feature: "scanner" }
  }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(admin.inserts.length, 0);
});


test("privacy notice discloses short-lived keyed IP rate limiting", () => {
  assert.match(privacyNotice, /Our analytics database does not store raw IP addresses/);
  assert.match(privacyNotice, /keyed client-IP hash/);
  assert.match(privacyNotice, /scheduled for deletion within 24 hours/);
});
