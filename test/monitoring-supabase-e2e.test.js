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
      fetchImpl: async () => new Response(JSON.stringify({
        website: "https://monitored.example.org",
        score: 90,
        riskLevel: "Medium",
        checks: [{ name: "HSTS", status: "PASS" }]
      }), { status: 200, headers: { "content-type": "application/json" } }),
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
