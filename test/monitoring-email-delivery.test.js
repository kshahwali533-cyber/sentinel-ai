import assert from "node:assert/strict";
import test from "node:test";
import { processMonitoringQueue } from "../api/_lib/monitoring-worker.js";

function createSuccessfulSupabase() {
  const events = [];
  return {
    events,
    async rpc(name) {
      assert.equal(name, "claim_due_monitoring_sites");
      return {
        data: [{
          site_id: "site-owned-1",
          owner_id: "owner-1",
          target_url: "https://owned.example",
          prior_result: { score: 95, riskLevel: "Low", checks: [] }
        }],
        error: null
      };
    },
    from(table) {
      return {
        insert(payload) {
          events.push({ type: "insert", table, payload });
          if (table === "monitoring_runs") {
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: "run-1" }, error: null };
                  }
                };
              }
            };
          }
          return Promise.resolve({ error: null });
        },
        update(payload) {
          return {
            async eq(column, value) {
              events.push({ type: "update", table, payload, column, value });
              return { error: null };
            }
          };
        }
      };
    }
  };
}

function scanFetch() {
  return async () => ({
    ok: true,
    async json() {
      return { score: 70, riskLevel: "High", website: "https://owned.example", checks: [] };
    }
  });
}

test("sends opted-in monitoring email only after alert and scan state are persisted", async () => {
  const supabaseAdmin = createSuccessfulSupabase();
  const sent = [];
  const result = await processMonitoringQueue({
    supabaseAdmin,
    origin: "https://sentinel.example",
    secret: "local-cron-secret",
    fetchImpl: scanFetch(),
    emailEnabled: true,
    emailTo: "kshahwali533@gmail.com",
    emailSender: {
      async send(message) {
        assert.ok(supabaseAdmin.events.some(event => event.table === "monitoring_alerts" && event.type === "insert"));
        assert.ok(supabaseAdmin.events.some(event => event.table === "monitoring_sites" && event.type === "update"));
        assert.ok(supabaseAdmin.events.some(event => event.table === "monitoring_runs" && event.type === "update" && event.payload.status === "succeeded"));
        sent.push(message);
        return { sent: true, messageId: "mock-message-id" };
      }
    },
    now: () => new Date("2026-12-07T10:00:00.000Z")
  });

  assert.equal(result.alerts, 1);
  assert.equal(result.succeeded, 1);
  assert.equal(result.emailsSent, 1);
  assert.equal(result.emailFailures, 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "kshahwali533@gmail.com");
  assert.equal(sent[0].subject, "Sentinel AI security alert");
  assert.match(sent[0].text, /https:\/\/owned\.example/);
});

test("does not send email unless the explicit opt-in flag is enabled", async () => {
  const supabaseAdmin = createSuccessfulSupabase();
  let sendCalls = 0;
  const result = await processMonitoringQueue({
    supabaseAdmin,
    origin: "https://sentinel.example",
    secret: "local-cron-secret",
    fetchImpl: scanFetch(),
    emailEnabled: false,
    emailTo: "kshahwali533@gmail.com",
    emailSender: { async send() { sendCalls += 1; } },
    now: () => new Date("2026-12-07T10:00:00.000Z")
  });

  assert.equal(result.succeeded, 1);
  assert.equal(result.emailsSent, undefined);
  assert.equal(result.emailFailures, undefined);
  assert.equal(sendCalls, 0);
});

test("keeps the persisted in-app alert successful when email delivery fails", async () => {
  const supabaseAdmin = createSuccessfulSupabase();
  const result = await processMonitoringQueue({
    supabaseAdmin,
    origin: "https://sentinel.example",
    secret: "local-cron-secret",
    fetchImpl: scanFetch(),
    emailEnabled: true,
    emailTo: "kshahwali533@gmail.com",
    emailSender: { async send() { throw new Error("GMAIL_MESSAGE_SEND_FAILED"); } },
    now: () => new Date("2026-12-07T10:00:00.000Z")
  });

  assert.equal(result.succeeded, 1);
  assert.equal(result.alerts, 1);
  assert.equal(result.emailsSent, 0);
  assert.equal(result.emailFailures, 1);
});
