import assert from "node:assert/strict";
import test from "node:test";
import {
  createMonitoringUnsubscribeToken,
  createMonitoringUnsubscribeUrl,
  verifyMonitoringUnsubscribeToken
} from "../api/_lib/monitoring-unsubscribe.js";

const USER_ID = "2b4b8bc7-d006-4bea-b521-b54f52d49669";
const SECRET = "sentinel-test-unsubscribe-secret-which-is-long-enough";

test("creates and verifies an expiring signed unsubscribe token", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const token = createMonitoringUnsubscribeToken(USER_ID, SECRET, now + 86400000);
  assert.equal(verifyMonitoringUnsubscribeToken(token, SECRET, now), USER_ID);
  assert.equal(verifyMonitoringUnsubscribeToken(token, SECRET, now + 86400001), null);
});

test("rejects tampered, malformed, expired, and wrongly signed unsubscribe tokens", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const token = createMonitoringUnsubscribeToken(USER_ID, SECRET, now + 86400000);
  const [payload, signature] = token.split(".");
  const tampered = payload + "." + (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  assert.equal(verifyMonitoringUnsubscribeToken(tampered, SECRET, now), null);
  assert.equal(verifyMonitoringUnsubscribeToken(token, SECRET + "-wrong", now), null);
  assert.equal(verifyMonitoringUnsubscribeToken("not-a-token", SECRET, now), null);
  assert.equal(verifyMonitoringUnsubscribeToken(token, SECRET, now + 86400001), null);
});

test("requires a strong secret and a valid user UUID", () => {
  assert.throws(() => createMonitoringUnsubscribeToken(USER_ID, "short"), /MONITORING_UNSUBSCRIBE_SECRET_INVALID/);
  assert.throws(() => createMonitoringUnsubscribeToken("not-a-user-id", SECRET), /MONITORING_UNSUBSCRIBE_USER_INVALID/);
});

test("creates only HTTPS one-click unsubscribe URLs on the configured Sentinel origin", () => {
  const url = new URL(createMonitoringUnsubscribeUrl(USER_ID, {
    secret: SECRET,
    publicUrl: "https://project-3jyda.vercel.app",
    now: () => Date.parse("2026-12-09T12:00:00.000Z")
  }));
  assert.equal(url.origin, "https://project-3jyda.vercel.app");
  assert.equal(url.pathname, "/api/monitoring");
  assert.equal(url.searchParams.get("action"), "unsubscribe_email");
  assert.equal(verifyMonitoringUnsubscribeToken(url.searchParams.get("token"), SECRET), USER_ID);
  assert.throws(() => createMonitoringUnsubscribeUrl(USER_ID, {
    secret: SECRET,
    publicUrl: "http://project-3jyda.vercel.app"
  }), /MONITORING_UNSUBSCRIBE_PUBLIC_URL_INVALID/);
});
