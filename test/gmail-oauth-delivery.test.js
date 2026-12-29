import assert from "node:assert/strict";
import test from "node:test";
import { createGmailOAuthSender } from "../api/_lib/gmail-oauth-delivery.js";

const UNSUBSCRIBE_URL = "https://project-3jyda.vercel.app/api/monitoring?action=unsubscribe_email&token=test.payload";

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
        return new Response(JSON.stringify({ access_token: "access-token", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ id: "gmail-message-id" }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });

  const result = await sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL,
    to: "owner@example.com",
    subject: "Sentinel alert: security posture changed",
    text: "A monitoring alert needs your attention.\nReview it in Sentinel AI."
  });

  assert.deepEqual(result, { sent: true, messageId: "gmail-message-id" });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.method, "POST");
  assert.match(String(requests[0].options.body), /grant_type=refresh_token/);
  assert.ok(requests[0].options.signal instanceof AbortSignal);
  assert.equal(requests[0].options.redirect, "error");
  assert.equal(requests[1].url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(requests[1].options.headers.authorization, "Bearer access-token");
  assert.ok(requests[1].options.signal instanceof AbortSignal);
  assert.equal(requests[1].options.redirect, "error");
  const raw = JSON.parse(requests[1].options.body).raw;
  assert.match(raw, /^[A-Za-z0-9_-]+$/);
  const mime = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  assert.match(mime, /From: kshahwali533@gmail\.com/);
  assert.match(mime, /To: owner@example\.com/);
  assert.match(mime, /List-Unsubscribe: <https:\/\/project-3jyda\.vercel\.app\/api\/monitoring\?action=unsubscribe_email&token=test\.payload>/);
  assert.match(mime, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
  const decodedBody = Buffer.from(mime.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8");
  assert.ok(decodedBody.includes("Unsubscribe: " + UNSUBSCRIBE_URL));
  assert.ok(mime.includes("=?UTF-8?B?" + Buffer.from("Sentinel alert: security posture changed", "utf8").toString("base64") + "?="));
});

test("wraps MIME base64 body lines to the RFC-compatible 76-character limit", async () => {
  let rawMessage = "";
  const captureSender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async (url, options) => {
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      rawMessage = JSON.parse(options.body).raw;
      return new Response(JSON.stringify({ id: "wrapped-message" }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  await captureSender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "x".repeat(200) });
  const mime = Buffer.from(rawMessage.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  const body = mime.split("\r\n\r\n")[1];
  assert.ok(body.split("\r\n").every(line => line.length <= 76));
  const expectedText = "x".repeat(200) + "\r\n\r\nUnsubscribe: " + UNSUBSCRIBE_URL;
  assert.equal(body.replace(/\r\n/g, ""), Buffer.from(expectedText).toString("base64"));
});

test("reuses a valid access token for subsequent messages", async () => {
  let refreshCount = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    now: () => 1000,
    fetchImpl: async url => {
      if (url === "https://oauth2.googleapis.com/token") {
        refreshCount += 1;
        return new Response(JSON.stringify({ access_token: "cached-token", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ id: "message-" + refreshCount }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  await sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert one", text: "First alert" });
  await sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert two", text: "Second alert" });
  assert.equal(refreshCount, 1);
});

test("fails closed when OAuth settings are incomplete", async () => {
  const sender = createGmailOAuthSender({
    env: { ...baseEnv, GOOGLE_OAUTH_REFRESH_TOKEN: "" },
    fetchImpl: async () => { throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" }),
    /GMAIL_OAUTH_NOT_CONFIGURED/
  );
});

test("rejects header injection, invalid recipient addresses, and oversized subjects before network access", async () => {
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => { calls += 1; throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com\r\nBcc: attacker@example.net", subject: "Alert", text: "Body" }),
    /GMAIL_TO_INVALID/
  );
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "S".repeat(100), text: "Body" }),
    /GMAIL_SUBJECT_INVALID/
  );
  assert.equal(calls, 0);
});

test("does not expose provider response bodies when token refresh fails", async () => {
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => ({ ok: false, status: 401, text: async () => "sensitive provider details" })
  });
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" }),
    error => error.message === "GMAIL_OAUTH_TOKEN_REFRESH_FAILED" &&
      !error.message.includes("sensitive")
  );
});


test("rejects redirects for both OAuth token and Gmail API requests", async () => {
  const requests = [];
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "redirect-test-token", expires_in: 3600 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ id: "redirect-test-message" }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });

  await sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ options }) => options.redirect === "error"));
});


test("rejects malformed or implausible OAuth token lifetimes before Gmail delivery", async () => {
  for (const expiresIn of [0, -1, 86401, "not-a-number"]) {
    let gmailCalls = 0;
    const sender = createGmailOAuthSender({
      env: baseEnv,
      fetchImpl: async url => {
        if (url === "https://oauth2.googleapis.com/token") {
          return new Response(JSON.stringify({ access_token: "access-token", expires_in: expiresIn }), { status: 200, headers: { "content-type": "application/json" } });
        }
        gmailCalls += 1;
        return new Response(JSON.stringify({ id: "must-not-send" }), { status: 200, headers: { "content-type": "application/json" } });
      }
    });
    await assert.rejects(
      sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" }),
      /GMAIL_OAUTH_TOKEN_RESPONSE_INVALID/
    );
    assert.equal(gmailCalls, 0);
  }
});


test("requires an HTTPS one-click unsubscribe URL before contacting Google", async () => {
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => { calls += 1; throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({ to: "owner@example.com", subject: "Alert", text: "Body" }),
    /GMAIL_UNSUBSCRIBE_URL_INVALID/
  );
  await assert.rejects(
    sender.send({ to: "owner@example.com", subject: "Alert", text: "Body", unsubscribeUrl: "http://example.com/unsubscribe" }),
    /GMAIL_UNSUBSCRIBE_URL_INVALID/
  );
  assert.equal(calls, 0);
});

test("rejects an HTTPS unsubscribe URL on an origin other than the configured Sentinel origin", async () => {
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async () => { calls += 1; throw new Error("network must not be called"); }
  });
  await assert.rejects(
    sender.send({
      to: "owner@example.com",
      subject: "Alert",
      text: "Body",
      unsubscribeUrl: "https://attacker.example/api/monitoring?action=unsubscribe_email&token=opaque"
    }),
    /GMAIL_UNSUBSCRIBE_URL_INVALID/
  );
  assert.equal(calls, 0);
});

test("accepts the exact configured HTTPS origin for a custom Sentinel domain", async () => {
  const customEnv = { ...baseEnv, SENTINEL_PUBLIC_URL: "https://security.example" };
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: customEnv,
    fetchImpl: async url => {
      calls += 1;
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "custom-domain-message" }), { status: 200 });
    }
  });
  const result = await sender.send({
    to: "owner@example.com",
    subject: "Alert",
    text: "Body",
    unsubscribeUrl: "https://security.example/api/monitoring?action=unsubscribe_email&token=opaque"
  });
  assert.deepEqual(result, { sent: true, messageId: "custom-domain-message" });
  assert.equal(calls, 2);
});

test("rejects oversized OAuth token responses before Gmail delivery", async () => {
  let gmailCalls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async url => {
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "token", expires_in: 3600, padding: "x".repeat(20 * 1024) }), { status: 200 });
      }
      gmailCalls += 1;
      return new Response(JSON.stringify({ id: "must-not-send" }), { status: 200 });
    }
  });
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" }),
    error => error.message === "GMAIL_OAUTH_TOKEN_RESPONSE_INVALID"
  );
  assert.equal(gmailCalls, 0);
});

test("rejects oversized Gmail send responses without exposing provider content", async () => {
  let calls = 0;
  const sender = createGmailOAuthSender({
    env: baseEnv,
    fetchImpl: async url => {
      calls += 1;
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "message-id", provider_detail: "x".repeat(20 * 1024) }), { status: 200 });
    }
  });
  await assert.rejects(
    sender.send({ unsubscribeUrl: UNSUBSCRIBE_URL, to: "owner@example.com", subject: "Alert", text: "Body" }),
    error => error.message === "GMAIL_MESSAGE_RESPONSE_INVALID" && !error.message.includes("provider_detail")
  );
  assert.equal(calls, 2);
});
