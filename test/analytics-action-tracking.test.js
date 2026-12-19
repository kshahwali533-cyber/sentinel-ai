import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../sentinel-analytics.js", import.meta.url), "utf8");

test("feature analytics records explicit safe action labels without user-entered values", () => {
  assert.ok(source.includes("control.dataset?.action?.trim().toLowerCase()"));
  assert.ok(source.includes("/^[a-z0-9][a-z0-9_-]{0,39}$/.test(explicitAction)"));
  assert.ok(source.includes('trackSentinelEvent("feature_action", { feature, action })'));
  assert.ok(source.includes('"sign-in-user", "sign-up-user", "sign-out-user"'));
  assert.ok(source.includes('"toggle-password", "reset-password", "update-password"'));
  assert.doesNotMatch(source, /feature === "home"/);
});
