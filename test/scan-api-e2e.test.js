import assert from "node:assert/strict";
import test from "node:test";
import { createScanHandler } from "../api/scan.js";

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; }
  };
}

function createSupabase({ rateAllowed = true } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === "check_scan_rate_limit") return { data: rateAllowed, error: null };
      throw new Error("Unexpected RPC: " + name);
    }
  };
}

function createHandler({ rateAllowed = true, addresses = [{ address: "93.184.216.34", family: 4 }], dnsError = null, coop = "unsafe-none", corp = "cross-origin", coep = "unsafe-none" } = {}) {
  const supabaseAdmin = createSupabase({ rateAllowed });
  const requests = [];
  const handler = createScanHandler({
    supabaseAdmin,
    env: { CRON_SECRET: "test-cron-secret", VERCEL_ENV: "test" },
    now: () => 1790000000000,
    dnsLookup: async (hostname, options) => {
      if (dnsError) throw dnsError;
      assert.equal(hostname, "scanner-test.example");
      assert.deepEqual(options, { all: true, verbatim: true });
      return addresses;
    },
    createPinnedRequestImpl: () => async (url, validatedAddresses, options) => {
      requests.push({ url: url.href, validatedAddresses, options });
      if (url.pathname === "/") {
        const html = "<!doctype html><html><head><title>Scanner fixture</title></head><body><h1>Authorized test fixture</h1></body></html>";
        return new Response(html, {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-length": String(Buffer.byteLength(html)),
            "strict-transport-security": "max-age=31536000; includeSubDomains",
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "strict-origin-when-cross-origin",
            "content-security-policy": "default-src 'self'",
            "permissions-policy": "camera=(), microphone=(), geolocation=()",
            "cross-origin-opener-policy": coop,
            "cross-origin-resource-policy": corp,
            "cross-origin-embedder-policy": coep
          }
        });
      }
      return new Response("Not found", {
        status: 404,
        headers: { "content-type": "text/plain", "content-length": "9" }
      });
    }
  });
  return { handler, supabaseAdmin, requests };
}

test("scanner API completes a full isolated public-target scan without external network access", async () => {
  const { handler, supabaseAdmin, requests } = createHandler();
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost", "content-type": "application/json" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.finalUrl, "https://scanner-test.example/");
  assert.ok(Number.isInteger(res.body.score));
  assert.ok(Array.isArray(res.body.checks));
  assert.ok(res.body.checks.length >= 15);
  assert.equal(res.body.summary.totalChecks, res.body.checks.length);
  assert.equal(supabaseAdmin.calls[0].name, "check_scan_rate_limit");
  assert.ok(requests.length > 1, "scanner should exercise its secondary resource checks");
  assert.ok(requests.every(item => item.validatedAddresses[0].address === "93.184.216.34"));
});

test("scanner API blocks a hostname resolving to a private address before any HTTP request", async () => {
  const { handler, requests } = createHandler({
    addresses: [{ address: "127.0.0.1", family: 4 }]
  });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /private|local/i);
  assert.equal(requests.length, 0);
});

test("scanner API stops at the rate limit without resolving or requesting the target", async () => {
  const { handler, supabaseAdmin, requests } = createHandler({ rateAllowed: false });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 429);
  assert.equal(supabaseAdmin.calls.length, 1);
  assert.equal(requests.length, 0);
});

test("scanner API rejects unsupported methods", async () => {
  const { handler } = createHandler();
  const res = responseRecorder();
  await handler({ method: "GET", headers: {}, query: {} }, res);
  assert.equal(res.statusCode, 405);
});


test("scanner API rejects mixed public and private DNS answers before any HTTP request", async () => {
  for (const addresses of [
    [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.7", family: 4 }],
    [{ address: "2606:4700:4700::1111", family: 6 }, { address: "fe80::1", family: 6 }]
  ]) {
    const { handler, requests } = createHandler({ addresses });
    const res = responseRecorder();
    await handler({
      method: "POST",
      headers: { host: "localhost" },
      socket: { remoteAddress: "203.0.113.10" },
      body: { url: "https://scanner-test.example" },
      query: {}
    }, res);

    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /private|local/i);
    assert.equal(requests.length, 0);
  }
});

test("scanner API fails closed when DNS returns no addresses", async () => {
  const { handler, requests } = createHandler({ addresses: [] });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /resolved/i);
  assert.equal(requests.length, 0);
});

test("scanner API rejects direct private IPv6 targets before opening a request", async () => {
  const { handler, requests } = createHandler();
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://[fd00::1]/" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /private|local/i);
  assert.equal(requests.length, 0);
});


test("scanner API fails closed when DNS resolution throws", async () => {
  const { handler, requests } = createHandler({ dnsError: new Error("temporary resolver failure") });
  const res = responseRecorder();
  await handler({
    method: "POST",
    headers: { host: "localhost" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /resolved/i);
  assert.equal(requests.length, 0);
});


test("scanner distinguishes recognized default cross-origin policies from restrictive ones", async () => {
  const weak = createHandler();
  const weakResponse = responseRecorder();
  await weak.handler({
    method: "POST",
    headers: { host: "localhost", "content-type": "application/json" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, weakResponse);
  assert.equal(weakResponse.statusCode, 200);
  for (const name of [
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Resource-Policy",
    "Cross-Origin-Embedder-Policy"
  ]) {
    assert.equal(weakResponse.body.checks.find(check => check.name === name).status, "INFO", name);
  }

  const strong = createHandler({ coop: "same-origin", corp: "same-site", coep: "credentialless" });
  const strongResponse = responseRecorder();
  await strong.handler({
    method: "POST",
    headers: { host: "localhost", "content-type": "application/json" },
    socket: { remoteAddress: "203.0.113.10" },
    body: { url: "https://scanner-test.example" },
    query: {}
  }, strongResponse);
  assert.equal(strongResponse.statusCode, 200);
  for (const name of [
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Resource-Policy",
    "Cross-Origin-Embedder-Policy"
  ]) {
    assert.equal(strongResponse.body.checks.find(check => check.name === name).status, "PASS", name);
  }
});
