import dns from "node:dns/promises";
import net from "node:net";
import { isPublicIP } from "./public-ip.js";
import { createPinnedRequest } from "./pinned-request.js";

function parseWebhookUrl(value) {
  if (typeof value !== "string" || value.length > 2048) {
    throw new Error("MONITORING_WEBHOOK_URL_INVALID");
  }
  let url;
  try { url = new URL(value); } catch {
    throw new Error("MONITORING_WEBHOOK_URL_INVALID");
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password ||
      url.port || !hostname || net.isIP(hostname) ||
      !hostname.includes(".") ||
      /(^|\.)(localhost|local|internal|test|invalid|example)$/.test(hostname)) {
    throw new Error("MONITORING_WEBHOOK_URL_INVALID");
  }
  url.hash = "";
  return { url, hostname };
}

export async function deliverMonitoringWebhook({
  webhookUrl,
  webhookSecret,
  payload,
  lookup = dns.lookup,
  requestPinned = createPinnedRequest(),
  isPublicIPAddress = isPublicIP
}) {
  const { url, hostname } = parseWebhookUrl(webhookUrl);
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!Array.isArray(addresses) || addresses.length === 0 ||
      addresses.some(entry => !isPublicIPAddress(entry.address))) {
    throw new Error("MONITORING_WEBHOOK_DESTINATION_BLOCKED");
  }

  const headers = {
    "content-type": "application/json",
    "user-agent": "Sentinel-AI-Monitoring/1.0"
  };
  if (typeof webhookSecret === "string" && webhookSecret.length > 0) {
    headers.authorization = "Bearer " + webhookSecret;
  }
  const response = await requestPinned(url, addresses.map(entry => ({
    address: entry.address,
    family: entry.family || net.isIP(entry.address)
  })), {
    method: "POST",
    timeout: 10000,
    headers,
    body: JSON.stringify(payload)
  });
  try { await response.body?.cancel(); } catch {}
  if (response.status < 200 || response.status >= 300) {
    throw new Error("MONITORING_WEBHOOK_HTTP_" + response.status);
  }
  return { delivered: true, status: response.status };
}
