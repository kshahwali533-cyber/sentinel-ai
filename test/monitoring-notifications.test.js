import assert from "node:assert/strict";
import test from "node:test";
import { deliverMonitoringWebhook } from "../api/_lib/monitoring-notifications.js";

const publicLookup = async (host, options) => {
  assert.equal(host, "alerts.example.net");
  assert.deepEqual(options, { all: true, verbatim: true });
  return [{ address: "93.184.216.34", family: 4 }];
};
const publicIp = address => address === "93.184.216.34";

test("monitoring webhook sends a minimal authenticated payload over pinned HTTPS", async () => {
  let request;
  const result = await deliverMonitoringWebhook({
    webhookUrl: "https://alerts.example.net/hook",
    webhookSecret: "test-secret",
    payload: { event: "monitoring.alert", severity: "high" },
    lookup: publicLookup,
    isPublicIPAddress: publicIp,
    requestPinned: async (...args) => {
      request = args;
      return { status: 204, body: null };
    }
  });
  assert.deepEqual(result, { delivered: true, status: 204 });
  assert.equal(request[0].href, "https://alerts.example.net/hook");
  assert.deepEqual(request[1], [{ address: "93.184.216.34", family: 4 }]);
  assert.equal(request[2].method, "POST");
  assert.equal(request[2].headers.authorization, "Bearer test-secret");
  assert.deepEqual(JSON.parse(request[2].body), { event: "monitoring.alert", severity: "high" });
});

test("monitoring webhook rejects non-HTTPS, credentialed, IP and local destinations", async () => {
  for (const webhookUrl of [
    "http://alerts.example.net/hook",
    "https://user:pass@alerts.example.net/hook",
    "https://127.0.0.1/hook",
    "https://alerts.local/hook"
  ]) {
    await assert.rejects(() => deliverMonitoringWebhook({
      webhookUrl,
      payload: {},
      lookup: publicLookup,
      isPublicIPAddress: publicIp,
      requestPinned: async () => { throw new Error("must not connect"); }
    }), /MONITORING_WEBHOOK_URL_INVALID/);
  }
});

test("monitoring webhook blocks a hostname resolving to any private address", async () => {
  await assert.rejects(() => deliverMonitoringWebhook({
    webhookUrl: "https://alerts.example.net/hook",
    payload: {},
    lookup: async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 }
    ],
    isPublicIPAddress: publicIp,
    requestPinned: async () => { throw new Error("must not connect"); }
  }), /MONITORING_WEBHOOK_DESTINATION_BLOCKED/);
});

test("monitoring webhook treats non-2xx provider responses as delivery failures", async () => {
  await assert.rejects(() => deliverMonitoringWebhook({
    webhookUrl: "https://alerts.example.net/hook",
    payload: {},
    lookup: publicLookup,
    isPublicIPAddress: publicIp,
    requestPinned: async () => ({ status: 503, body: null })
  }), /MONITORING_WEBHOOK_HTTP_503/);
});
