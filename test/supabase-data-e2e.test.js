import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { processMonitoringQueue } from "../api/_lib/monitoring-worker.js";

const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLocalCredentials = Boolean(url && publishableKey && serviceRoleKey);

const admin = hasLocalCredentials ? createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
}) : null;
const publicClient = () => createClient(url, publishableKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
});

async function createTestUser(label) {
  const client = publicClient();
  const email = `sentinel-data-e2e-${label}-${randomUUID()}@example.test`;
  const password = "Sentinel-Data-E2E-Password-2026!";
  const { data, error } = await client.auth.signUp({ email, password });
  assert.ifError(error);
  assert.ok(data.user?.id, "local Supabase should create the test user");
  let session = data.session;
  if (!session) {
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signedIn.error);
    session = signedIn.data.session;
  }
  assert.ok(session?.access_token, "test user should receive an access token");
  return { client, user: data.user, token: session.access_token };
}

async function invokeMonitoring(handler, method, token, body) {
  let statusCode = 0;
  let payload = null;
  const response = {
    setHeader() {},
    status(code) { statusCode = code; return this; },
    json(value) { payload = value; return this; }
  };
  await handler({
    method,
    headers: { authorization: `Bearer ${token}` },
    body
  }, response);
  return { statusCode, payload };
}

test("isolated Supabase persists scan history and enforces account ownership for data and alerts", { skip: !hasLocalCredentials }, async () => {
  const first = await createTestUser("owner");
  const second = await createTestUser("other");
  let siteId = null;
  let alertId = null;

  try {
    const scanPayload = {
      user_id: first.user.id,
      website: "https://owned-e2e.example",
      security_score: 88,
      risk_level: "Low",
      scan_id: "isolated-e2e-scan-1",
      checks: [{ name: "HSTS", status: "PASS" }]
    };
    const inserted = await first.client.from("scan_history")
      .insert(scanPayload)
      .select("id,user_id,website,security_score,risk_level,scan_id,checks,created_at")
      .single();
    assert.ifError(inserted.error);
    assert.equal(inserted.data.user_id, first.user.id);
    assert.equal(inserted.data.website, scanPayload.website);
    assert.equal(typeof inserted.data.id, "number", "scan history should use the live bigint identity key");
    assert.ok(inserted.data.created_at, "scan history should default created_at");

    const nullableColumns = await first.client.from("scan_history")
      .insert({ user_id: first.user.id, website: "https://nullable-fields-e2e.example" })
      .select("id,security_score,risk_level,scan_id,checks")
      .single();
    assert.ifError(nullableColumns.error);
    assert.equal(nullableColumns.data.security_score, null);
    assert.equal(nullableColumns.data.risk_level, null);
    assert.equal(nullableColumns.data.scan_id, null);
    assert.equal(nullableColumns.data.checks, null);

    const ownerHistory = await first.client.from("scan_history")
      .select("id,website,scan_id").eq("user_id", first.user.id);
    assert.ifError(ownerHistory.error);
    assert.equal(ownerHistory.data.length, 2);
    assert.equal(ownerHistory.data[0].scan_id, scanPayload.scan_id);

    const otherHistory = await second.client.from("scan_history")
      .select("id,website").eq("user_id", first.user.id);
    assert.ifError(otherHistory.error);
    assert.equal(otherHistory.data.length, 0, "another account must not read the owner's scan history");

    const crossAccountInsert = await second.client.from("scan_history").insert({
      ...scanPayload,
      website: "https://forbidden-e2e.example"
    });
    assert.ok(crossAccountInsert.error, "RLS must reject inserting scan history for another user");

    const site = await admin.from("monitoring_sites").insert({
      user_id: first.user.id,
      url: "https://owned-e2e.example",
      hostname: "owned-e2e.example",
      verification_token: "e2e-" + randomUUID().replace(/-/g, "").padEnd(48, "x"),
      verified_at: new Date().toISOString(),
      status: "active",
      scan_interval_minutes: 15,
      last_score: 90,
      last_risk_level: "Low",
      last_result: {
        score: 90,
        securityScore: 90,
        riskLevel: "Low",
        checks: [{ name: "HSTS", status: "PASS" }]
      },
      next_scan_at: "2020-01-01T00:00:00.000Z"
    }).select("id").single();
    assert.ifError(site.error);
    siteId = site.data.id;

    const workerSummary = await processMonitoringQueue({
      supabaseAdmin: admin,
      origin: "https://sentinel-preview.example",
      secret: "isolated-worker-secret",
      now: () => new Date("2026-12-03T12:00:00.000Z"),
      fetchImpl: async (scanUrl, options) => {
        assert.equal(scanUrl, "https://sentinel-preview.example/api/scan");
        assert.equal(options.method, "POST");
        assert.equal(options.headers["x-sentinel-monitor-worker"], "isolated-worker-secret");
        assert.deepEqual(JSON.parse(options.body), { url: "https://owned-e2e.example" });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            website: "https://owned-e2e.example",
            score: 90,
            riskLevel: "Medium",
            checks: [{ name: "HSTS", status: "PASS" }]
          })
        };
      }
    });
    assert.deepEqual(workerSummary, {
      claimed: 1,
      succeeded: 1,
      failed: 0,
      alerts: 1,
      notificationsSent: 0,
      notificationFailures: 0,
      retries: 0,
      persistenceFailures: 0
    });

    const savedRun = await admin.from("monitoring_runs")
      .select("id,status,score,risk_level,result")
      .eq("site_id", siteId).single();
    assert.ifError(savedRun.error);
    assert.equal(savedRun.data.status, "succeeded");
    assert.equal(savedRun.data.score, 90);
    assert.equal(savedRun.data.risk_level, "Medium");

    const savedSite = await admin.from("monitoring_sites")
      .select("last_score,last_risk_level,last_result,next_scan_at")
      .eq("id", siteId).single();
    assert.ifError(savedSite.error);
    assert.equal(savedSite.data.last_score, 90);
    assert.equal(savedSite.data.last_risk_level, "Medium");
    assert.equal(savedSite.data.last_result.riskLevel, "Medium");
    assert.ok(Date.parse(savedSite.data.next_scan_at) > Date.parse("2026-12-03T12:00:00.000Z"));

    const alert = await admin.from("monitoring_alerts")
      .select("id,severity,title,message,details,is_read")
      .eq("site_id", siteId).single();
    assert.ifError(alert.error);
    alertId = alert.data.id;
    assert.equal(alert.data.severity, "medium");
    assert.match(alert.data.message, /risk level worsened from Low to Medium/);
    assert.equal(alert.data.is_read, false);

    const { default: monitoringHandler } = await import("../api/monitoring.js");
    const ownerDashboard = await invokeMonitoring(monitoringHandler, "GET", first.token);
    assert.equal(ownerDashboard.statusCode, 200);
    assert.equal(ownerDashboard.payload.alerts.length, 1);
    assert.equal(ownerDashboard.payload.alerts[0].id, alertId);
    assert.equal(ownerDashboard.payload.alerts[0].is_read, false);
    assert.equal(ownerDashboard.payload.sites.length, 1);
    assert.equal(ownerDashboard.payload.runs.length, 1);

    const otherDashboard = await invokeMonitoring(monitoringHandler, "GET", second.token);
    assert.equal(otherDashboard.statusCode, 200);
    assert.equal(otherDashboard.payload.alerts.length, 0, "another account must not see the owner's alerts");
    assert.equal(otherDashboard.payload.sites.length, 0);
    assert.equal(otherDashboard.payload.runs.length, 0);

    const forbiddenMarkRead = await invokeMonitoring(monitoringHandler, "POST", second.token, {
      action: "mark_read",
      alertId
    });
    assert.equal(forbiddenMarkRead.statusCode, 404, "another account must not mark the owner's alert as read");

    const unchangedAlert = await admin.from("monitoring_alerts")
      .select("is_read").eq("id", alertId).single();
    assert.ifError(unchangedAlert.error);
    assert.equal(unchangedAlert.data.is_read, false, "cross-account mark_read must not mutate the alert");

    const ownerMarkRead = await invokeMonitoring(monitoringHandler, "POST", first.token, {
      action: "mark_read",
      alertId
    });
    assert.equal(ownerMarkRead.statusCode, 200);
    assert.equal(ownerMarkRead.payload.alert.is_read, true);

    const persistedRead = await admin.from("monitoring_alerts")
      .select("is_read").eq("id", alertId).single();
    assert.ifError(persistedRead.error);
    assert.equal(persistedRead.data.is_read, true, "mark_read must persist in the isolated database");

    // Exercise report generation and the built-in AI Mentor fallback against
    // the disposable local Supabase instance; never call an external AI provider.
    const { default: reportHandler } = await import("../api/report.js");
    const reportResult = await invokeMonitoring(reportHandler, "POST", first.token, {
      website: "https://owned-e2e.example",
      securityScore: 88,
      riskLevel: "Low",
      scanId: "isolated-e2e-report-1",
      checks: [{ name: "HSTS", status: "PASS", message: "HSTS is present." }]
    });
    assert.equal(reportResult.statusCode, 200);
    assert.equal(reportResult.payload.success, true);
    assert.equal(reportResult.payload.report.website, "https://owned-e2e.example");

    const originalOpenAIKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "";
    let mentorResult;
    try {
      const { default: assistantHandler } = await import("../api/assistant.js");
      mentorResult = await invokeMonitoring(assistantHandler, "POST", first.token, {
        finding: "HSTS",
        severity: "Medium",
        website: "https://owned-e2e.example",
        status: "WARNING",
        message: "HSTS header is missing.",
        fix: "Configure Strict-Transport-Security."
      });
    } finally {
      if (originalOpenAIKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = originalOpenAIKey;
    }
    assert.equal(mentorResult.statusCode, 200);
    assert.equal(mentorResult.payload.aiPowered, false, "E2E must use the built-in fallback and never external AI");
    assert.ok(mentorResult.payload.assistant?.explanation);

    const usageEvents = await admin.from("usage_events")
      .select("event_type,resource_host,metadata")
      .eq("user_id", first.user.id)
      .in("event_type", ["report.generated", "mentor.used"]);
    assert.ifError(usageEvents.error);
    assert.deepEqual(new Set(usageEvents.data.map((event) => event.event_type)), new Set(["report.generated", "mentor.used"]));
    assert.ok(usageEvents.data.every((event) => event.resource_host === "owned-e2e.example"));

    const otherUsageEvents = await second.client.from("usage_events")
      .select("id").eq("user_id", first.user.id);
    assert.ifError(otherUsageEvents.error);
    assert.equal(otherUsageEvents.data.length, 0, "another account must not read the owner's usage events");

  } finally {
    if (siteId) await admin.from("monitoring_sites").delete().eq("id", siteId);
    await admin.auth.admin.deleteUser(first.user.id);
    await admin.auth.admin.deleteUser(second.user.id);
  }
});


test("shared intelligence rate-limit RPC serializes concurrent product-event requests", { skip: !hasLocalCredentials }, async () => {
  const scopeKey = "product-events-e2e:" + randomUUID();
  const windowStart = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
  const args = {
    p_scope_key: scopeKey,
    p_window_start: windowStart,
    p_rate_limit: 1
  };
  const results = await Promise.all([
    admin.rpc("check_intelligence_rate_limit", args),
    admin.rpc("check_intelligence_rate_limit", args)
  ]);
  assert.ok(results.every(result => !result.error));
  assert.equal(results.filter(result => result.data === true).length, 1);
  assert.equal(results.filter(result => result.data === false).length, 1);
});
