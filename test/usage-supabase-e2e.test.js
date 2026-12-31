import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createUsageHandler } from "../api/usage.js";

const enabled = Boolean(
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_PUBLISHABLE_KEY &&
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

test("usage API reads real authenticated account data and isolates users in local Supabase", {
  skip: !enabled && "Runs only inside the disposable local Supabase E2E workflow"
}, async () => {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const publicClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const createdUsers = [];
  const password = "Sentinel-Usage-E2E-" + randomUUID() + "!";

  const createAccount = async () => {
    const email = "sentinel-usage-" + randomUUID() + "@example.test";
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });
    if (error) throw error;
    createdUsers.push(data.user.id);
    const { data: sessionData, error: signInError } = await publicClient.auth.signInWithPassword({
      email,
      password
    });
    if (signInError) throw signInError;
    assert.ok(sessionData.session?.access_token);
    return { user: data.user, token: sessionData.session.access_token };
  };

  const server = http.createServer(async (request, response) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) {
        response.writeHead(this.statusCode, {
          "content-type": "application/json; charset=utf-8",
          ...this.headers
        });
        response.end(JSON.stringify(body));
        return this;
      }
    };
    await handler(request, res);
  });

  const handler = createUsageHandler({ admin });
  try {
    const [owner, other] = await Promise.all([createAccount(), createAccount()]);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const occurredAt = new Date(monthStart.getTime() + 60_000).toISOString();

    const events = [
      ...["scan.completed", "scan.completed", "report.generated", "mentor.used", "mentor.used", "mentor.used"]
        .map((event_type) => ({ user_id: owner.user.id, event_type, occurred_at: occurredAt })),
      ...Array.from({ length: 5 }, () => ({
        user_id: other.user.id,
        event_type: "scan.completed",
        occurred_at: occurredAt
      }))
    ];
    const { error: insertError } = await admin.from("usage_events").insert(events);
    if (insertError) throw insertError;

    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const endpoint = "http://127.0.0.1:" + address.port + "/api/usage";

    const ownerResponse = await fetch(endpoint, {
      headers: { authorization: "Bearer " + owner.token }
    });
    assert.equal(ownerResponse.status, 200);
    assert.equal(ownerResponse.headers.get("cache-control"), "no-store");
    const ownerBody = await ownerResponse.json();
    assert.deepEqual(ownerBody.usage, { scans: 2, reports: 1, mentor_sessions: 3 });
    assert.equal(ownerBody.plan, "beta");
    assert.equal(ownerBody.billing.connected, false);

    const otherResponse = await fetch(endpoint, {
      headers: { authorization: "Bearer " + other.token }
    });
    assert.equal(otherResponse.status, 200);
    const otherBody = await otherResponse.json();
    assert.deepEqual(otherBody.usage, { scans: 5, reports: 0, mentor_sessions: 0 });

    const anonymousResponse = await fetch(endpoint);
    assert.equal(anonymousResponse.status, 401);
  } finally {
    if (server.listening) {
      server.close();
      await once(server, "close");
    }
    await Promise.all(createdUsers.map((id) => admin.auth.admin.deleteUser(id)));
  }
});


test("shared intelligence rate-limit RPC serializes concurrent product-event requests", {
  skip: !enabled && "Runs only inside the disposable local Supabase E2E workflow"
}, async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const scopeKey = "product-events-e2e:" + randomUUID();
  const windowStart = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
  const args = { p_scope_key: scopeKey, p_window_start: windowStart, p_rate_limit: 1 };
  const results = await Promise.all([
    admin.rpc("check_intelligence_rate_limit", args),
    admin.rpc("check_intelligence_rate_limit", args)
  ]);
  assert.ok(results.every(result => !result.error));
  assert.equal(results.filter(result => result.data === true).length, 1);
  assert.equal(results.filter(result => result.data === false).length, 1);
});
