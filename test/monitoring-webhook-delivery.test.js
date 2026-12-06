import test from "node:test";
import assert from "node:assert/strict";
import { deliverMonitoringWebhook } from "../api/_lib/monitoring-notifications.js";

const payload = {
  event: "monitoring.alert",
  alert_type: "security_posture_changed",
  severity: "medium",
  title: "Website security posture changed"
};

test("sends the bearer-authenticated webhook payload through the pinned HTTPS transport", async () => {
  let request;
  const result = await deliverMonitoringWebhook({
    webhookUrl: "https://hooks.customer.example.com/sentinel",
    webhookSecret: "local-test-secret",
    payload,
    lookup: async (hostname, options) => {
      assert.equal(hostname, "hooks.customer.example.com");
      assert.deepEqual(options, { all: true, verbatim: true });
      return [{ address: "93.184.216.34", family: 4 }];
    },
    isPublicIPAddress: address => address === "93.184.216.34",
    requestPinned: async (...args) => {
      request = args;
      return { status: 204, body: { cancel: async () => {} } };
    }
  });

  assert.deepEqual(result, { delivered: true, status: 204 });
  assert.equal(request[0].href, "https://hooks.customer.example.com/sentinel");
  assert.deepEqual(request[1], [{ address: "93.184.216.34", family: 4 }]);
  assert.equal(request[2].method, "POST");
  assert.equal(request[2].headers.authorization, "Bearer local-test-secret");
  assert.equal(request[2].headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(request[2].body), payload);
});

test("blocks a webhook hostname resolving to a private address before connecting", async () => {
  let connected = false;
  await assert.rejects(
    deliverMonitoringWebhook({
      webhookUrl: "https://hooks.customer.example.com/sentinel",
      payload,
      lookup: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "127.0.0.1", family: 4 }
      ],
      isPublicIPAddress: address => address === "93.184.216.34",
      requestPinned: async () => {
        connected = true;
        return { status: 204 };
      }
    }),
    /MONITORING_WEBHOOK_DESTINATION_BLOCKED/
  );
  assert.equal(connected, false);
});

test("rejects insecure or credential-bearing webhook URLs", async () => {
  for (const webhookUrl of [
    "http://hooks.customer.example.com/sentinel",
    "https://user:password@hooks.customer.example.com/sentinel",
    "https://127.0.0.1/sentinel",
    "https://hooks.customer.example.com:8443/sentinel"
  ]) {
    await assert.rejects(
      deliverMonitoringWebhook({
        webhookUrl,
        payload,
        lookup: async () => { throw new Error("DNS must not run for invalid URLs"); },
        requestPinned: async () => { throw new Error("Request must not run for invalid URLs"); }
      }),
      /MONITORING_WEBHOOK_URL_INVALID/
    );
  }
});

test("treats non-2xx provider responses as failed webhook delivery", async () => {
  await assert.rejects(
    deliverMonitoringWebhook({
      webhookUrl: "https://hooks.customer.example.com/sentinel",
      payload,
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
      isPublicIPAddress: () => true,
      requestPinned: async () => ({ status: 503, body: { cancel: async () => {} } })
    }),
    /MONITORING_WEBHOOK_HTTP_503/
  );
});
