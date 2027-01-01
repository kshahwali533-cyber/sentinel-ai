import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createUsageHandler, summarizePlatformActivity } from "../api/usage.js";

const OWNER_ID = "4c7ed13f-4b75-4ac1-b10b-c001abe480e4";
const OTHER_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const NOW = new Date("2026-12-14T12:00:00.000Z");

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

function makeAdmin(userId = OWNER_ID) {
  const calls = [];
  const admin = {
    calls,
    auth: {
      async getUser(token) {
        return token === "valid-session"
          ? { data: { user: { id: userId } }, error: null }
          : { data: { user: null }, error: new Error("invalid") };
      },
      admin: {
        async listUsers(options) {
          calls.push({ type: "listUsers", options });
          return { data: { users: [
            { id: OWNER_ID, email: "private-owner@example.test", created_at: "2026-10-20T00:00:00.000Z" },
            { id: OTHER_ID, email: "private-user@example.test", created_at: "2026-12-10T00:00:00.000Z" }
          ] }, error: null };
        }
      }
    },
    from(table) {
      const query = { table, columns: "", filters: [] };
      calls.push(query);
      const builder = {
        select(columns) { query.columns = columns; return builder; },
        order(column, options) { query.order = [column, options]; return builder; },
        limit(value) { query.limit = value; return builder; },
        then(resolve, reject) {
          const data = table === "usage_events" ? [
            { user_id: OWNER_ID, event_type: "scan.completed", occurred_at: "2026-12-13T00:00:00.000Z" },
            { user_id: OWNER_ID, event_type: "mentor.used", occurred_at: "2026-12-12T00:00:00.000Z" },
            { user_id: OTHER_ID, event_type: "report.generated", occurred_at: "2026-12-11T00:00:00.000Z" },
            { user_id: OWNER_ID, event_type: "scan.completed", occurred_at: "2026-10-01T00:00:00.000Z" }
          ] : [
            { user_id: OWNER_ID, created_at: "2026-12-13T00:00:00.000Z" }
          ];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
  return admin;
}

test("platform activity summary separates accounts, feature events, and 30-day activity", () => {
  const summary = summarizePlatformActivity({
    users: [
      { id: OWNER_ID, created_at: "2026-10-20T00:00:00.000Z" },
      { id: OTHER_ID, created_at: "2026-12-10T00:00:00.000Z" }
    ],
    usageEvents: [
      { user_id: OWNER_ID, event_type: "scan.completed", occurred_at: "2026-12-13T00:00:00.000Z" },
      { user_id: OWNER_ID, event_type: "mentor.used", occurred_at: "2026-12-12T00:00:00.000Z" },
      { user_id: OTHER_ID, event_type: "report.generated", occurred_at: "2026-12-11T00:00:00.000Z" },
      { user_id: OWNER_ID, event_type: "scan.completed", occurred_at: "2026-10-01T00:00:00.000Z" }
    ],
    scanRows: [{ user_id: OWNER_ID }],
    now: NOW
  });
  assert.equal(summary.registered_accounts, 2);
  assert.equal(summary.signups_last_30_days, 1);
  assert.equal(summary.accounts_with_recorded_usage, 2);
  assert.equal(summary.active_accounts_last_30_days, 2);
  assert.deepEqual(summary.activity_events, { scans: 2, mentor_sessions: 1, reports: 1, total: 4 });
  assert.deepEqual(summary.activity_last_30_days, { scans: 1, mentor_sessions: 1, reports: 1, total: 3 });
  assert.equal(summary.saved_scan_records, 1);
});

test("platform activity endpoint is owner-only and does not disclose account identifiers", async () => {
  const admin = makeAdmin();
  const handler = createUsageHandler({ admin, now: () => NOW, platformOwnerUserId: OWNER_ID });
  const res = responseRecorder();
  await handler({
    method: "GET",
    query: { view: "platform" },
    headers: { authorization: "Bearer valid-session" }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(res.body.scope, "platform_owner");
  assert.equal(res.body.activity.registered_accounts, 2);
  assert.equal(res.body.activity.activity_events.scans, 2);
  assert.doesNotMatch(JSON.stringify(res.body), /private-owner|private-user|4c7ed13f|aaaaaaaa/);
  assert.ok(admin.calls.some((call) => call.type === "listUsers" && call.options.perPage === 1000));
});

test("platform activity endpoint hides the route from non-owners and when owner is unconfigured", async () => {
  const nonOwner = makeAdmin(OTHER_ID);
  const handler = createUsageHandler({ admin: nonOwner, now: () => NOW, platformOwnerUserId: OWNER_ID });
  const res = responseRecorder();
  await handler({
    method: "GET",
    query: { view: "platform" },
    headers: { authorization: "Bearer valid-session" }
  }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(nonOwner.calls.length, 0);

  const unconfigured = responseRecorder();
  await createUsageHandler({ admin: makeAdmin(), now: () => NOW, platformOwnerUserId: "" })({
    method: "GET",
    query: { view: "platform" },
    headers: { authorization: "Bearer valid-session" }
  }, unconfigured);
  assert.equal(unconfigured.statusCode, 404);
});


test("owner activity dashboard renders escaped feature action summaries", () => {
  const app = readFileSync(new URL("../sentinel-app.js", import.meta.url), "utf8");
  assert.ok(app.includes("product.top_actions"));
  assert.ok(app.includes("Most used actions"));
  assert.ok(app.includes("escapeHTML(item.action)"));
  assert.ok(app.includes("escapeHTML(item.feature)"));
});


test("platform activity labels distinguish scan events from saved cloud scan records", () => {
  const app = readFileSync(new URL("../sentinel-app.js", import.meta.url), "utf8");
  assert.match(app, /Scan completion events · all time/);
  assert.match(app, /Scan completion events count recorded scan activity/);
  assert.match(app, /Saved cloud scan records count scan results retained in account history/);
});


test("platform activity paginates beyond the first 1,000 Auth accounts", async () => {
  const admin = makeAdmin();
  const requestedPages = [];
  admin.auth.admin.listUsers = async options => {
    requestedPages.push(options.page);
    const users = options.page === 1
      ? Array.from({ length: 1000 }, (_, index) => ({
          id: "first-page-" + index,
          created_at: "2026-10-01T00:00:00.000Z"
        }))
      : [
          { id: "second-page-a", created_at: "2026-12-10T00:00:00.000Z" },
          { id: "second-page-b", created_at: "2026-12-11T00:00:00.000Z" },
          { id: "second-page-c", created_at: "2026-12-12T00:00:00.000Z" }
        ];
    return { data: { users }, error: null };
  };
  const handler = createUsageHandler({ admin, now: () => NOW, platformOwnerUserId: OWNER_ID });
  const res = responseRecorder();
  await handler({
    method: "GET",
    query: { view: "platform" },
    headers: { authorization: "Bearer valid-session" }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(requestedPages, [1, 2]);
  assert.equal(res.body.activity.registered_accounts, 1003);
  assert.equal(res.body.activity.signups_last_30_days, 3);
});
