import assert from "node:assert/strict";
import test from "node:test";
import { createGmailOAuthSender } from "../api/_lib/gmail-oauth-delivery.js";

const baseEnv = {
  GOOGLE_OAUTH_CLIENT_ID: "client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "client-secret",
  GOOGLE_OAUTH_REFRESH_TOKEN: "refresh-token",
  SENTINEL_GMAIL_FROM: "kshahwali533@gmail.com"
};

test("sends a plain-text message through Gmail API using a refreshed OAuth token", async () => {
  const requests = [];
  const sender = createGmailOAuthSender({
    env: baseEnv,
    now: () => 1000,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url === "https://oauth2.googleapis.com/token") {
        return { ok: true, json: async () => ({ access_token: "access-token", expires_in: 3600 }) };
      }
      return { ok: true, json: async () => ({ id: "gmail-message-id" }) };
    }
  });

  const result = await sender.send({
    to: "owner@example.com",
    subject: "Sentinel alert: security posture changed",
    text: "A monitoring alert needs your attention.\nReview it in Sentinel AI."
  });

  assert.deepEqual(result, { sent: true, messageId: "gmail-message-id" });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.method, "POST");
  assert.match(String(requests[0].options.body), /grant_type=refresh_token/);
  assert.equal(requests[1].url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(requests[1].options.headers.authorization, "Bearer access-token");
  const raw = JSON.parse(requests[1].options.body).raw;
  assert.match(raw, /^[A-Za-z0-9_-]+$/);
  const mime = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  assert.match(mime, /From: kshahwali533@gmail\.com/);
  assert.match(mime, /To: owner@example\.com/);
  assert.ok(mime.includes("=?UTF-8?B?" + Buffer.from("Sentinel alert: security posture changed", "utf8").toString("base64") + "?="));
});

test("reuses a valid access token for subsequent messages", async () => {
  let refreshCount = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    now: () => 1000,
    fetchImpl: async url => {
      if (url === "https://oauth2.googleapis.com/token") {
        refreshCount += 1;
        return { ok: true, json: async () => ({ access_token: "cached-token", expires_in: 3600 }) };
      }
      return { ok: true, json: async () => ({ id: "message-" + refreshCount }) };
    }
  });
  await sender.send({ to: "owner@example.com", subject: "Alert one", text: "First alert" });
  await sender.send({ to: "owner@example.com", subject: "Alert two", text: "Second alert" });
  assert.equal(refreshCount, 1);
});

test("fails closed when OAuth settings are incomplete", async () => {
  const sender = createGmailOAuthSender({
    env: { ...baseEnv, GOOGLE_OAUTH_REFRESH_TOKEN: "" },
    fetchImpl: async () => { throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({ to: "owner@example.com", subject: "Alert", text: "Body" }),
    /GMAIL_OAUTH_NOT_CONFIGURED/
  );
});

test("rejects header injection and invalid recipient addresses before network access", async () => {
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => { calls += 1; throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({ to: "owner@example.com\r\nBcc: attacker@example.net", subject: "Alert", text: "Body" }),
    /GMAIL_TO_INVALID/
  );
  assert.equal(calls, 0);
});

test("does not expose provider response bodies when token refresh fails", async () => {
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => ({ ok: false, status: 401, text: async () => "sensitive provider details" })
  });
  await assert.rejects(
    sender.send({ to: "owner@example.com", subject: "Alert", text: "Body" }),
    error => error.message === "GMAIL_OAUTH_TOKEN_REFRESH_FAILED" &&
      !error.message.includes("sensitive")
  );
});
