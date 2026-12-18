import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import monitoringHandler, { buildMonitoringUnsubscribeUrl } from "../api/monitoring.js";
import { processMonitoringQueue } from "../api/_lib/monitoring-worker.js";
import { getMonitoringDashboardData } from "../api/_lib/monitoring-dashboard.js";
import {
  saveMonitoringEmailPreference,
  resolveMonitoringEmailRecipient
} from "../api/monitoring.js";

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; }
  };
}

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


test("isolated Supabase Auth persists verified email consent per owner and enforces disable", {
  skip: !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY
}, async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const suffix = randomUUID();
  const users = [];
  try {
    for (const label of ["email-owner-a", "email-owner-b"]) {
      const created = await admin.auth.admin.createUser({
        email: "sentinel-email-" + label + "-" + suffix + "@example.test",
        password: "Local-E2E-Only-Password-123!",
        email_confirm: true
      });
      assert.ifError(created.error);
      users.push(created.data.user);
    }

    const owner = users[0];
    const otherOwner = users[1];
    const saved = await saveMonitoringEmailPreference(
      admin,
      owner,
      true,
      () => new Date("2026-12-09T12:00:00.000Z")
    );
    assert.equal(saved.enabled, true);
    assert.equal(saved.email_verified, true);
    assert.equal(saved.email, owner.email);

    const ownerRecipient = await resolveMonitoringEmailRecipient(admin, owner.id);
    assert.deepEqual(ownerRecipient, {
      user_id: owner.id,
      email: owner.email,
      consented_at: "2026-12-09T12:00:00.000Z",
      consent_version: 1
    });
    assert.equal(await resolveMonitoringEmailRecipient(admin, otherOwner.id), null);

    const attemptedUserMetadataOptIn = await admin.auth.admin.updateUserById(otherOwner.id, {
      user_metadata: {
        sentinel_monitoring_email_notifications: {
          enabled: true,
          consented_at: "2026-12-09T12:00:00.000Z",
          consent_version: 1
        }
      }
    });
    assert.ifError(attemptedUserMetadataOptIn.error);
    assert.equal(await resolveMonitoringEmailRecipient(admin, otherOwner.id), null);

    const priorSecret = process.env.SENTINEL_UNSUBSCRIBE_SECRET;
    const unsubscribeSecret = "local-e2e-unsubscribe-secret-long-enough-for-hmac";
    process.env.SENTINEL_UNSUBSCRIBE_SECRET = unsubscribeSecret;
    try {
      const unsubscribeUrl = new URL(buildMonitoringUnsubscribeUrl(
        owner.id,
        {
          SENTINEL_UNSUBSCRIBE_SECRET: unsubscribeSecret,
          SENTINEL_PUBLIC_URL: "https://project-3jyda.vercel.app"
        },
        () => Date.parse("2026-12-09T14:00:00.000Z")
      ));
      const confirmation = createResponse();
      await monitoringHandler({
        method: "GET",
        headers: {},
        query: {
          action: "unsubscribe_email",
          token: unsubscribeUrl.searchParams.get("token")
        },
        body: null
      }, confirmation);
      assert.equal(confirmation.statusCode, 200);
      assert.match(confirmation.body, /Confirm below to stop future monitoring email notifications/);
      assert.equal((await resolveMonitoringEmailRecipient(admin, owner.id)).email, owner.email);

      const response = createResponse();
      await monitoringHandler({
        method: "POST",
        headers: {},
        query: {
          action: "unsubscribe_email",
          token: unsubscribeUrl.searchParams.get("token")
        },
        body: { "List-Unsubscribe": "One-Click" }
      }, response);
      assert.equal(response.statusCode, 200);
      assert.equal(response.body.success, true);
      assert.equal(await resolveMonitoringEmailRecipient(admin, owner.id), null);
      const refreshedOwner = await admin.auth.admin.getUserById(owner.id);
      assert.ifError(refreshedOwner.error);
      const preference = refreshedOwner.data.user.app_metadata.sentinel_monitoring_email_notifications;
      assert.equal(preference.enabled, false);
      assert.equal(preference.consented_at, "2026-12-09T12:00:00.000Z");
      assert.ok(preference.disabled_at);
    } finally {
      if (priorSecret === undefined) delete process.env.SENTINEL_UNSUBSCRIBE_SECRET;
      else process.env.SENTINEL_UNSUBSCRIBE_SECRET = priorSecret;
    }
  } finally {
    for (const user of users) {
      const removed = await admin.auth.admin.deleteUser(user.id);
      if (removed.error) throw removed.error;
    }
  }
});
