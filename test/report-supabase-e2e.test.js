import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import reportHandler from "../api/report.js";

const enabled = Boolean(
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_PUBLISHABLE_KEY &&
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

test("report API records a real authenticated report event and recalculates the submitted score", {
  skip: !enabled && "Runs only inside the disposable local Supabase E2E workflow"
}, async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const publicClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = "sentinel-report-" + randomUUID() + "@example.test";
  const password = "Sentinel-Report-E2E-" + randomUUID() + "!";
  let userId = null;

  try {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });
    if (createError) throw createError;
    userId = created.user.id;

    const { data: session, error: signInError } = await publicClient.auth.signInWithPassword({
      email,
      password
    });
    if (signInError) throw signInError;
    assert.ok(session.session?.access_token);

    const req = {
      method: "POST",
      headers: { authorization: "Bearer " + session.session.access_token },
      body: {
        website: "https://reports.example.test",
        securityScore: 100,
        riskLevel: "Low",
        checks: [
          { name: "HTTPS", status: "PASS", message: "HTTPS enabled" },
          { name: "HSTS", status: "WARNING", message: "HSTS missing", fix: "Configure HSTS" }
        ],
        scanId: "local-report-e2e"
      }
    };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };

    await reportHandler(req, res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.body.report.securityScore, 50);
    assert.equal(res.body.report.riskLevel, "Medium");
    assert.equal(res.body.report.executiveSummary.totalChecks, 2);

    const { data: events, error: eventError } = await admin
      .from("usage_events")
      .select("event_type, resource_host, metadata")
      .eq("user_id", userId)
      .eq("event_type", "report.generated");
    if (eventError) throw eventError;
    assert.equal(events.length, 1);
    assert.equal(events[0].resource_host, "reports.example.test");
    assert.equal(events[0].metadata.security_score, 50);
  } finally {
    if (userId) {
      await admin.from("usage_events").delete().eq("user_id", userId);
      await admin.auth.admin.deleteUser(userId);
    }
    await publicClient.auth.signOut();
  }
});
