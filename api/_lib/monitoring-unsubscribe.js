import { createHmac, timingSafeEqual } from "node:crypto";

const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_TOKEN_TTL_SECONDS = 366 * 24 * 60 * 60;

function assertSecret(secret) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("MONITORING_UNSUBSCRIBE_SECRET_INVALID");
  }
  return secret;
}

function encodePayload(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signPayload(payload, secret) {
  return createHmac("sha256", assertSecret(secret)).update(payload).digest("base64url");
}

export function createMonitoringUnsubscribeToken(userId, secret, expiresAt = Date.now() + TOKEN_TTL_MS) {
  if (typeof userId !== "string" || !USER_ID_PATTERN.test(userId)) {
    throw new Error("MONITORING_UNSUBSCRIBE_USER_INVALID");
  }
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("MONITORING_UNSUBSCRIBE_EXPIRY_INVALID");
  }
  const payload = encodePayload({
    v: 1,
    sub: userId,
    exp: Math.floor(expiresAt / 1000)
  });
  return payload + "." + signPayload(payload, secret);
}

export function verifyMonitoringUnsubscribeToken(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 2048 || !Number.isSafeInteger(now)) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
      !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;

  let expected;
  try { expected = Buffer.from(signPayload(parts[0], secret), "base64url"); }
  catch { return null; }
  const supplied = Buffer.from(parts[1], "base64url");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;

  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch { return null; }
  const nowSeconds = Math.floor(now / 1000);
  if (payload?.v !== 1 || typeof payload.sub !== "string" ||
      !USER_ID_PATTERN.test(payload.sub) || !Number.isSafeInteger(payload.exp) ||
      payload.exp <= nowSeconds || payload.exp > nowSeconds + MAX_TOKEN_TTL_SECONDS) {
    return null;
  }
  return payload.sub;
}

export function createMonitoringUnsubscribeUrl(
  userId,
  { secret, publicUrl = "https://project-3jyda.vercel.app", now = Date.now } = {}
) {
  if (typeof publicUrl !== "string") throw new Error("MONITORING_UNSUBSCRIBE_PUBLIC_URL_INVALID");
  let base;
  try { base = new URL(publicUrl); }
  catch { throw new Error("MONITORING_UNSUBSCRIBE_PUBLIC_URL_INVALID"); }
  if (base.protocol !== "https:" || base.username || base.password ||
      base.pathname !== "/" || base.search || base.hash) {
    throw new Error("MONITORING_UNSUBSCRIBE_PUBLIC_URL_INVALID");
  }
  const token = createMonitoringUnsubscribeToken(userId, secret, now() + TOKEN_TTL_MS);
  const url = new URL("/api/monitoring", base.origin);
  url.searchParams.set("action", "unsubscribe_email");
  url.searchParams.set("token", token);
  return url.toString();
}
