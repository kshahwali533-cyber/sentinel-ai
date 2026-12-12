import { readTextLimited } from "./read-limited.js";
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const REQUEST_TIMEOUT_MS = 10000;
const MAX_SUBJECT_BYTES = 45;
const MAX_PROVIDER_RESPONSE_BYTES = 16 * 1024;

async function readProviderJson(response, errorCode) {
  let text;
  try {
    text = await readTextLimited(response, MAX_PROVIDER_RESPONSE_BYTES, REQUEST_TIMEOUT_MS);
  } catch {
    throw new Error(errorCode);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(errorCode);
  }
}

async function cancelProviderResponse(response) {
  try { await response.body?.cancel(); } catch {
    // Provider error details are intentionally discarded.
  }
}

function assertHeaderValue(value, code, maxBytes = 998) {
  if (typeof value !== "string" || !value.trim() || /[\r\n]/.test(value)) {
    throw new Error(code);
  }
  const normalized = value.trim();
  if (Buffer.byteLength(normalized, "utf8") > maxBytes) throw new Error(code);
  return normalized;
}

function encodeHeader(value) {
  return "=?UTF-8?B?" + Buffer.from(value, "utf8").toString("base64") + "?=";
}

function assertUnsubscribeUrl(value, expectedOrigin) {
  const normalized = assertHeaderValue(value, "GMAIL_UNSUBSCRIBE_URL_INVALID", 2048);
  let url;
  try { url = new URL(normalized); }
  catch { throw new Error("GMAIL_UNSUBSCRIBE_URL_INVALID"); }
  if (url.protocol !== "https:" || url.origin !== expectedOrigin || url.username || url.password ||
      url.pathname !== "/api/monitoring" ||
      url.searchParams.get("action") !== "unsubscribe_email" ||
      !url.searchParams.get("token")) {
    throw new Error("GMAIL_UNSUBSCRIBE_URL_INVALID");
  }
  return url.toString();
}

function encodeBase64Url(value) {
  return Buffer.from(value, "utf8").toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join("\r\n") || "";
}

function buildRawMessage({ from, to, subject, text, unsubscribeUrl, expectedOrigin }) {
  const sender = assertHeaderValue(from, "GMAIL_FROM_INVALID");
  const recipient = assertHeaderValue(to, "GMAIL_TO_INVALID");
  const title = assertHeaderValue(subject, "GMAIL_SUBJECT_INVALID", MAX_SUBJECT_BYTES);
  if (!EMAIL_PATTERN.test(sender) || !EMAIL_PATTERN.test(recipient)) {
    throw new Error("GMAIL_ADDRESS_INVALID");
  }
  if (typeof text !== "string" || !text.trim() || text.length > 100000) {
    throw new Error("GMAIL_BODY_INVALID");
  }
  const unsubscribe = assertUnsubscribeUrl(unsubscribeUrl, expectedOrigin);
  const messageText = text.trim() + "\r\n\r\nUnsubscribe: " + unsubscribe;
  const body = wrapBase64(Buffer.from(messageText.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64"));
  const mime = [
    "From: " + sender,
    "To: " + recipient,
    "Subject: " + encodeHeader(title),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "List-Unsubscribe: <" + unsubscribe + ">",
    "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    "",
    body
  ].join("\r\n");
  return encodeBase64Url(mime);
}

export function createGmailOAuthSender({
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now(),
  timeoutMs = REQUEST_TIMEOUT_MS
} = {}) {
  let cachedAccessToken = "";
  let tokenExpiresAt = 0;

  function expectedPublicOrigin() {
    const configured = env.SENTINEL_PUBLIC_URL ||
      (env.VERCEL_PROJECT_PRODUCTION_URL
        ? "https://" + env.VERCEL_PROJECT_PRODUCTION_URL
        : "https://project-3jyda.vercel.app");
    let url;
    try { url = new URL(configured); }
    catch { throw new Error("GMAIL_UNSUBSCRIBE_URL_INVALID"); }
    if (url.protocol !== "https:" || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) {
      throw new Error("GMAIL_UNSUBSCRIBE_URL_INVALID");
    }
    return url.origin;
  }

  function configuration() {
    const clientId = env.GOOGLE_OAUTH_CLIENT_ID;
    const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET;
    const refreshToken = env.GOOGLE_OAUTH_REFRESH_TOKEN;
    const from = env.SENTINEL_GMAIL_FROM;
    if (![clientId, clientSecret, refreshToken, from].every(
      value => typeof value === "string" && value.trim()
    )) {
      throw new Error("GMAIL_OAUTH_NOT_CONFIGURED");
    }
    if (!EMAIL_PATTERN.test(from)) throw new Error("GMAIL_FROM_INVALID");
    return { clientId, clientSecret, refreshToken, from };
  }

  async function request(url, options) {
    return fetchImpl(url, { ...options, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  }

  async function accessToken(config) {
    if (cachedAccessToken && tokenExpiresAt > now() + 60000) return cachedAccessToken;

    const response = await request("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
        grant_type: "refresh_token"
      })
    });
    if (!response.ok) {
      await cancelProviderResponse(response);
      throw new Error("GMAIL_OAUTH_TOKEN_REFRESH_FAILED");
    }

    const token = await readProviderJson(response, "GMAIL_OAUTH_TOKEN_RESPONSE_INVALID");
    const expiresIn = Number(token.expires_in);
    if (typeof token.access_token !== "string" ||
        !/^[\x21-\x7e]{1,8192}$/.test(token.access_token) ||
        !Number.isFinite(expiresIn) || expiresIn <= 0 || expiresIn > 86400) {
      throw new Error("GMAIL_OAUTH_TOKEN_RESPONSE_INVALID");
    }
    cachedAccessToken = token.access_token;
    tokenExpiresAt = now() + expiresIn * 1000;
    return cachedAccessToken;
  }

  return {
    async send({ to, subject, text, unsubscribeUrl }) {
      const config = configuration();
      const raw = buildRawMessage({ from: config.from, to, subject, text, unsubscribeUrl, expectedOrigin: expectedPublicOrigin() });
      const token = await accessToken(config);
      const response = await request("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json"
        },
        body: JSON.stringify({ raw })
      });
      if (!response.ok) {
        await cancelProviderResponse(response);
        throw new Error("GMAIL_MESSAGE_SEND_FAILED");
      }
      const result = await readProviderJson(response, "GMAIL_MESSAGE_RESPONSE_INVALID");
      if (typeof result.id !== "string" || !result.id) {
        throw new Error("GMAIL_MESSAGE_RESPONSE_INVALID");
      }
      return { sent: true, messageId: result.id };
    }
  };
}
