import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { processMonitoringQueue } from "../api/_lib/monitoring-worker.js";
import { getMonitoringDashboardData } from "../api/_lib/monitoring-dashboard.js";

function createMemorySupabase(site) {
  const tables = {
    monitoring_sites: [structuredClone(site)],
    monitoring_runs: [],
    monitoring_alerts: []
  };
  let runSequence = 0;

  const client = {
    tables,
    async rpc(name, args) {
      assert.equal(name, "claim_due_monitoring_sites");
      assert.equal(args.p_limit, 3);
      const current = tables.monitoring_sites[0];
      return {
        data: current.status === "active" ? [{
          site_id: current.id,
          owner_id: current.user_id,
          target_url: current.url,
          prior_result: structuredClone(current.last_result)
        }] : [],
        error: null
      };
    },
    from(table) {
      return {
        select() {
          let rows = tables[table];
          const query = {
            eq(column, value) {
              rows = rows.filter((row) => row[column] === value);
              return query;
            },
            order() {
              return query;
            },
            async limit(count) {
              return { data: rows.slice(0, count), error: null };
            }
          };
          return query;
        },
        insert(payload) {
          const row = structuredClone(payload);
          if (table === "monitoring_runs") {
            row.id = "run-" + (++runSequence);
            tables[table].push(row);
            return {
              select() {
                return {
                  single: async () => ({ data: { id: row.id }, error: null })
                };
              }
            };
          }
          tables[table].push(row);
          return Promise.resolve({ data: row, error: null });
        },
        update(patch) {
          return {
            eq: async (column, value) => {
              const row = tables[table].find((item) => item[column] === value);
              if (!row) return { data: null, error: new Error("row not found") };
              Object.assign(row, structuredClone(patch));
              return { data: row, error: null };
            }
          };
        }
      };
    }
  };
  return client;
}

const baseline = {
  score: 90,
  securityScore: 90,
  riskLevel: "Low",
  checks: [{ name: "HSTS", status: "PASS" }]
};

test("monitoring worker persists a risk-only alert and updates the dashboard source data", async () => {
  const db = createMemorySupabase({
    id: "site-1",
    user_id: "user-1",
    url: "https://owned.example",
    status: "active",
    last_result: baseline
  });
  const fixedNow = () => new Date("2026-11-26T12:00:00.000Z");
  const delivered = [];
  const fakeFetch = async (url, options) => {
    assert.equal(url, "https://sentinel.example/api/scan");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-sentinel-monitor-worker"], "test-secret");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        website: "https://owned.example",
        score: 90,
        riskLevel: "Medium",
        checks: [{ name: "HSTS", status: "PASS" }]
      })
    };
  };

  const summary = await processMonitoringQueue({
    supabaseAdmin: db,
    fetchImpl: fakeFetch,
    origin: "https://sentinel.example",
    secret: "test-secret",
    webhookUrl: "https://alerts.example.net/hook",
    webhookSecret: "webhook-test-secret",
    deliverWebhook: async input => { delivered.push(input); return { delivered: true, status: 204 }; },
    now: fixedNow
  });

  assert.deepEqual(summary, {
    claimed: 1,
    succeeded: 1,
    failed: 0,
    alerts: 1,
    notificationsSent: 1,
    notificationFailures: 0,
    retries: 0,
    persistenceFailures: 0
  });
  assert.equal(db.tables.monitoring_alerts.length, 1);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].webhookUrl, "https://alerts.example.net/hook");
  assert.equal(delivered[0].webhookSecret, "webhook-test-secret");
  assert.equal(delivered[0].payload.event, "monitoring.alert");
  assert.equal(db.tables.monitoring_alerts[0].severity, "medium");
  assert.match(db.tables.monitoring_alerts[0].message, /risk level worsened from Low to Medium/);
  assert.equal(db.tables.monitoring_runs[0].status, "succeeded");
  assert.equal(db.tables.monitoring_sites[0].last_risk_level, "Medium");
  assert.equal(db.tables.monitoring_sites[0].last_result.riskLevel, "Medium");

  db.tables.monitoring_alerts.push({
    id: "other-user-alert",
    user_id: "user-2",
    title: "Private alert",
    severity: "high",
    message: "Must not leak",
    is_read: false
  });
  const dashboardData = await getMonitoringDashboardData(db, "user-1");
  assert.equal(dashboardData.alerts.length, 1);
  assert.equal(dashboardData.alerts[0].title, "Website security posture changed");
  assert.equal(dashboardData.runs[0].status, "succeeded");
  assert.equal(dashboardData.sites[0].last_risk_level, "Medium");
  assert.equal("verification_token" in dashboardData.sites[0], false);
});

test("unchanged follow-up scan does not create a duplicate alert", async () => {
  const db = createMemorySupabase({
    id: "site-1",
    user_id: "user-1",
    url: "https://owned.example",
    status: "active",
    last_result: { ...baseline, riskLevel: "Medium" }
  });
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      website: "https://owned.example",
      score: 90,
      riskLevel: "Medium",
      checks: [{ name: "HSTS", status: "PASS" }]
    })
  });

  const summary = await processMonitoringQueue({
    supabaseAdmin: db,
    fetchImpl: fakeFetch,
    origin: "https://sentinel.example",
    secret: "test-secret",
    now: () => new Date("2026-11-26T12:15:00.000Z")
  });

  assert.equal(summary.succeeded, 1);
  assert.equal(summary.alerts, 0);
  assert.equal(db.tables.monitoring_alerts.length, 0);
});

test("the real dashboard renderer displays saved alerts and safely escapes untrusted text", async () => {
  const source = await readFile(new URL("../sentinel-app.js", import.meta.url), "utf8");
  const start = source.indexOf("function renderMonitoringDashboard(data) {");
  const end = source.indexOf("\nasync function loadMonitoringDashboard()", start);
  assert.notEqual(start, -1, "dashboard renderer exists");
  assert.notEqual(end, -1, "dashboard renderer boundary exists");
  const rendererSource = source.slice(start, end);
  const nodes = {
    monitorSites: { innerHTML: "" },
    monitorAlerts: { innerHTML: "" },
    monitorRuns: { innerHTML: "" }
  };
  const document = { getElementById: (id) => nodes[id] || null };
  const escapeHTML = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
  const monitoringDate = () => "Test date";
  const renderMonitoringDashboard = new Function(
    "document",
    "escapeHTML",
    "monitoringDate",
    "ensureMonitoringEmailPreferencePanel",
    rendererSource + "\nreturn renderMonitoringDashboard;"
  )(document, escapeHTML, monitoringDate, () => null);
  renderMonitoringDashboard({
    sites: [{ id: "site-1", hostname: "owned.example", status: "active", verified_at: "2026-11-20T00:00:00.000Z" }],
    runs: [{ id: "run-later", site_id: "site-1", status: "succeeded", score: 100, risk_level: "Low", started_at: "2026-11-26T12:15:00.000Z" }],
    alerts: [{
      id: "alert-1",
      site_id: "site-1",
      title: "Website security posture changed",
      severity: "medium",
      message: "<script>alert(1)</script> risk increased",
      is_read: false,
      created_at: "2026-11-26T12:00:00.000Z"
    }]
  });

  assert.match(nodes.monitorAlerts.innerHTML, /Website security posture changed/);
  assert.match(nodes.monitorAlerts.innerHTML, /medium/);
  assert.match(nodes.monitorAlerts.innerHTML, /Historical alert/);
  assert.match(nodes.monitorAlerts.innerHTML, /100\/100 · Low/);
  assert.match(nodes.monitorAlerts.innerHTML, /data-action="mark-monitoring-alert-read"/);
  assert.match(nodes.monitorAlerts.innerHTML, /&lt;script&gt;/);
  assert.doesNotMatch(nodes.monitorAlerts.innerHTML, /<script>/i);
});


import {
  readMonitoringEmailPreference,
  saveMonitoringEmailPreference,
  resolveMonitoringEmailRecipient
} from "../api/monitoring.js";

const verifiedEmailUser = (id, email, app_metadata = {}) => ({
  id,
  email,
  email_confirmed_at: "2026-12-01T10:00:00.000Z",
  app_metadata
});

test("monitoring email preference defaults off and ignores user-editable metadata", () => {
  const user = {
    ...verifiedEmailUser("user-a", "a@example.com"),
    user_metadata: {
      sentinel_monitoring_email_notifications: {
        enabled: true,
        consented_at: "2026-12-01T10:00:00.000Z",
        consent_version: 1
      }
    }
  };
  const preference = readMonitoringEmailPreference(user);
  assert.equal(preference.enabled, false);
  assert.equal(preference.email_verified, true);
  assert.equal(preference.email, "a@example.com");
  assert.equal(preference.consented_at, null);
});

test("monitoring email opt-in requires a verified account email before any Auth update", async () => {
  let updateCalls = 0;
  const admin = {
    auth: {
      admin: {
        async updateUserById() {
          updateCalls += 1;
          return { data: { user: null }, error: null };
        }
      }
    }
  };
  const user = {
    id: "user-unverified",
    email: "pending@example.com",
    email_confirmed_at: null,
    app_metadata: {}
  };
  await assert.rejects(
    saveMonitoringEmailPreference(admin, user, true),
    error => error.code === "MONITORING_EMAIL_REQUIRES_VERIFIED_EMAIL"
  );
  assert.equal(updateCalls, 0);
});

test("monitoring email opt-in is server-managed, versioned, timestamped, and preserves other app metadata", async () => {
  const user = verifiedEmailUser("user-a", "a@example.com", {
    provider: "email",
    providers: ["email"],
    plan: "beta"
  });
  let updatedId = null;
  let updatedMetadata = null;
  const admin = {
    auth: {
      admin: {
        async updateUserById(id, attributes) {
          updatedId = id;
          updatedMetadata = attributes.app_metadata;
          return {
            data: { user: { ...user, app_metadata: attributes.app_metadata } },
            error: null
          };
        }
      }
    }
  };
  const preference = await saveMonitoringEmailPreference(
    admin,
    user,
    true,
    () => new Date("2026-12-09T12:00:00.000Z")
  );

  assert.equal(updatedId, "user-a");
  assert.equal(updatedMetadata.provider, "email");
  assert.deepEqual(updatedMetadata.providers, ["email"]);
  assert.equal(updatedMetadata.plan, "beta");
  assert.deepEqual(updatedMetadata.sentinel_monitoring_email_notifications, {
    enabled: true,
    consented_at: "2026-12-09T12:00:00.000Z",
    disabled_at: null,
    consent_version: 1
  });
  assert.equal(preference.enabled, true);
  assert.equal(preference.email, "a@example.com");
  assert.equal(preference.email_verified, true);
  assert.equal(preference.consent_version, 1);
});

test("monitoring email disable is immediate and retains the original consent timestamp", async () => {
  const user = verifiedEmailUser("user-a", "a@example.com", {
    sentinel_monitoring_email_notifications: {
      enabled: true,
      consented_at: "2026-12-01T10:00:00.000Z",
      disabled_at: null,
      consent_version: 1
    }
  });
  let updatedUser;
  const admin = {
    auth: {
      admin: {
        async updateUserById(id, attributes) {
          updatedUser = { ...user, id, app_metadata: attributes.app_metadata };
          return { data: { user: updatedUser }, error: null };
        }
      }
    }
  };
  const preference = await saveMonitoringEmailPreference(
    admin,
    user,
    false,
    () => new Date("2026-12-09T13:00:00.000Z")
  );

  assert.equal(preference.enabled, false);
  assert.equal(preference.consented_at, "2026-12-01T10:00:00.000Z");
  assert.equal(preference.disabled_at, "2026-12-09T13:00:00.000Z");
  assert.equal(updatedUser.app_metadata.sentinel_monitoring_email_notifications.enabled, false);
});

test("recipient resolution uses only the exact monitoring owner and refuses unverified or opted-out accounts", async () => {
  const owner = verifiedEmailUser("owner-a", "owner-a@example.com", {
    sentinel_monitoring_email_notifications: {
      enabled: true,
      consented_at: "2026-12-09T12:00:00.000Z",
      disabled_at: null,
      consent_version: 1
    }
  });
  const other = verifiedEmailUser("owner-b", "owner-b@example.com", {});
  const users = new Map([[owner.id, owner], [other.id, other]]);
  const lookups = [];
  const admin = {
    auth: {
      admin: {
        async getUserById(id) {
          lookups.push(id);
          return { data: { user: users.get(id) || null }, error: null };
        }
      }
    }
  };

  const recipient = await resolveMonitoringEmailRecipient(admin, "owner-a");
  assert.deepEqual(recipient, {
    user_id: "owner-a",
    email: "owner-a@example.com",
    consented_at: "2026-12-09T12:00:00.000Z",
    consent_version: 1
  });
  assert.deepEqual(lookups, ["owner-a"]);
  assert.equal(await resolveMonitoringEmailRecipient(admin, "owner-b"), null);
  assert.equal(await resolveMonitoringEmailRecipient(admin, "missing-user"), null);
  assert.deepEqual(lookups, ["owner-a", "owner-b", "missing-user"]);
});


test("monitoring email preference is exposed only through the signed-in monitoring route and never a global recipient", async () => {
  const apiSource = await readFile(new URL("../api/monitoring.js", import.meta.url), "utf8");
  const workerSource = await readFile(new URL("../api/_lib/monitoring-worker.js", import.meta.url), "utf8");
  assert.match(apiSource, /action === "email_preferences"/);
  assert.match(apiSource, /saveMonitoringEmailPreference\(supabaseAdmin, user, body\.enabled\)/);
  assert.match(apiSource, /updateUserById\(user\.id/);
  assert.doesNotMatch(apiSource, /SENTINEL_ALERT_EMAIL_TO/);
  assert.doesNotMatch(workerSource, /gmail-oauth-delivery/);
  assert.doesNotMatch(workerSource, /SENTINEL_ALERT_EMAIL_TO/);
});

test("monitoring email preference UI explains verification, consent, and inactive delivery", async () => {
  const source = await readFile(new URL("../sentinel-app.js", import.meta.url), "utf8");
  assert.match(source, /I consent to future monitoring alerts by email/);
  assert.match(source, /Save email preference/);
  assert.match(source, /Email delivery is not active in this release candidate/);
  assert.match(source, /emailCheckbox\.disabled = !preference\.email_verified && !preference\.enabled/);
});
