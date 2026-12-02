import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.ok(url && publishableKey && serviceRoleKey, "local Supabase credentials must be present");

const admin = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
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

test("isolated Supabase persists scan history and enforces account ownership for data and alerts", async () => {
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
      last_score: 88,
      last_risk_level: "Low"
    }).select("id").single();
    assert.ifError(site.error);
    siteId = site.data.id;

    const run = await admin.from("monitoring_runs").insert({
      site_id: siteId,
      user_id: first.user.id,
      status: "succeeded",
      score: 88,
      risk_level: "Low",
      finished_at: new Date().toISOString()
    }).select("id").single();
    assert.ifError(run.error);

    const alert = await admin.from("monitoring_alerts").insert({
      site_id: siteId,
      run_id: run.data.id,
      user_id: first.user.id,
      alert_type: "security_posture_changed",
      severity: "medium",
      title: "Website security posture changed",
      message: "Isolated E2E alert: risk level worsened.",
      details: { source: "isolated-e2e" }
    }).select("id").single();
    assert.ifError(alert.error);
    alertId = alert.data.id;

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
  } finally {
    if (siteId) await admin.from("monitoring_sites").delete().eq("id", siteId);
    await admin.auth.admin.deleteUser(first.user.id);
    await admin.auth.admin.deleteUser(second.user.id);
  }
});
