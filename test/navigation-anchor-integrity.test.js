import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
const internalLinks = [...html.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);

test("every static internal navigation anchor resolves to a unique section ID", () => {
  const idSet = new Set(ids);
  assert.equal(idSet.size, ids.length, "HTML section IDs must be unique");

  const missingTargets = [...new Set(internalLinks.filter(target => !idSet.has(target)))];
  assert.deepEqual(missingTargets, [], "Every internal anchor must resolve to an existing section");
});

test("all primary Sentinel AI modules and account entry point have section targets", () => {
  const requiredTargets = [
    "home",
    "command-center",
    "features",
    "scanner",
    "agent-security",
    "analytics",
    "history",
    "monitoring",
    "intelligence",
    "research",
    "challenge-hub",
    "teams",
    "usage",
    "mission",
    "auth"
  ];
  for (const target of requiredTargets) {
    assert.ok(ids.includes(target), `Missing primary module/account section: ${target}`);
  }
});
