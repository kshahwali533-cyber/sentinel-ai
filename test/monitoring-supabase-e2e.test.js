import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { processMonitoringQueue } from "../api/_lib/monitoring-worker.js";
import { getMonitoringDashboardData } from "../api/_lib/monitoring-dashboard.js";

test("isolated Supabase persists monitoring alerts and keeps dashboards owner-scoped", {
  skip: !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY
}, async () => {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.ok(url, "local Supabase URL is required");
  assert.ok(serviceKey, "local Supabase service-role key is required");

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const suffix = randomUUID();
  const users = [];
  try {
    for (const label of ["owner-a", "owner-b"]) {
      const created = await admin.auth.admin.createUser({
        email: "sentinel-monitor-" + label + "-" + suffix + "@example.test",
        password: "Local-E2E-Only-Password-123!",
        email_confirm: true
      });
      assert.ifError(created.error);
      users.push(created.data.user);
    }

    const baseline = {
      score: 92,
      securityScore: 92,
      riskLevel: "Low",
      checks: [{ name: "HSTS", status: "PASS" }]
    };
    const siteIds = [];
    for (const [index, user] of users.entries()) {
      const inserted = await admin.from("monitoring_sites").insert({
        user_id: user.id,
        url: "https://owner-" + index + ".example.org",
        hostname: "owner-" + index + ".example.org",
        verification_token: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
        verified_at: new Date().toISOString(),
        status: "active",
        next_scan_at: new Date(Date.now() - 60000).toISOString(),
        last_result: baseline,
        last_score: baseline.score,
        last_risk_level: baseline.riskLevel
      }).select("id").single();
      assert.ifError(inserted.error);
      siteIds.push(inserted.data.id);
    }

    const webhookDeliveries = [];
    const summary = await processMonitoringQueue({
      supabaseAdmin: admin,
      origin: "https://sentinel.local",
      secret: "local-worker-secret",
      webhookUrl: "https://webhook.invalid.test/never-contacted",
      webhookSecret: "local-webhook-secret",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          website: "https://monitored.example.org",
          score: 90,
          riskLevel: "Medium",
          checks: [{ name: "HSTS", status: "PASS" }]
        })
      }),
      deliverWebhook: async input => {
        webhookDeliveries.push(input);
        return { delivered: true, status: 204 };
      }
    });

    assert.deepEqual(summary, {
      claimed: 2,
      succeeded: 2,
      failed: 0,
      alerts: 2,
      notificationsSent: 2,
      notificationFailures: 0,
      retries: 0,
      persistenceFailures: 0
    });
    assert.equal(webhookDeliveries.length, 2);
    assert.ok(webhookDeliveries.every(item => item.payload.event === "monitoring.alert"));

    for (const [index, user] of users.entries()) {
      const dashboard = await getMonitoringDashboardData(admin, user.id);
      assert.equal(dashboard.sites.length, 1);
      assert.equal(dashboard.alerts.length, 1);
      assert.equal(dashboard.runs.length, 1);
      assert.equal(dashboard.alerts[0].severity, "medium");
      assert.equal(dashboard.alerts[0].site_id, siteIds[index]);
      assert.equal(dashboard.runs[0].status, "succeeded");
      assert.equal(dashboard.sites[0].last_risk_level, "Medium");
      assert.equal("verification_token" in dashboard.sites[0], false);
    }
  } finally {
    for (const user of users) {
      const removed = await admin.auth.admin.deleteUser(user.id);
      if (removed.error) throw removed.error;
    }
  }
});


test("monitoring site entitlement is atomic under concurrent create requests", {
  skip: !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY
}, async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const suffix = randomUUID();
  let user = null;
  try {
    const created = await admin.auth.admin.createUser({
      email: "sentinel-monitor-limit-" + suffix + "@example.test",
      password: "Local-E2E-Only-Password-123!",
      email_confirm: true
    });
    assert.ifError(created.error);
    user = created.data.user;

    const attempts = await Promise.all(Array.from({ length: 9 }, (_, index) =>
      admin.rpc("create_monitoring_site_with_limit", {
        p_user_id: user.id,
        p_url: "https://limit-" + index + "-" + suffix + ".example.org",
        p_hostname: "limit-" + index + "-" + suffix + ".example.org",
        p_verification_token: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
        p_limit: 5
      })
    ));

    for (const result of attempts) assert.ifError(result.error);
    const createdRows = attempts.flatMap(result => Array.isArray(result.data) ? result.data : []);
    assert.equal(createdRows.length, 5, "concurrent requests must never exceed five sites");

    const stored = await admin.from("monitoring_sites")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    assert.ifError(stored.error);
    assert.equal(stored.count, 5);
  } finally {
    if (user) {
      const removed = await admin.auth.admin.deleteUser(user.id);
      if (removed.error) throw removed.error;
    }
  }
});
