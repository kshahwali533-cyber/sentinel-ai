import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const page = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const read = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

const navigation = page.match(/<nav id="main-navigation"[\s\S]*?<\/nav>/)?.[0] || "";
const expectedSections = [
  "home", "command-center", "features", "scanner", "agent-security",
  "analytics", "history", "monitoring", "intelligence", "research",
  "challenge-hub", "teams", "usage", "mission"
];

test("all 14 primary navigation sections have exactly one working in-page target", () => {
  assert.ok(navigation, "primary navigation must exist");
  const links = [...navigation.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  const sectionLinks = links.filter(target => expectedSections.includes(target));

  assert.deepEqual(
    [...new Set(sectionLinks)].sort(),
    [...expectedSections].sort(),
    "navigation must expose every documented product section"
  );

  for (const target of expectedSections) {
    assert.equal(
      sectionLinks.filter(value => value === target).length,
      1,
      "navigation target must appear exactly once: #" + target
    );
    assert.match(
      page,
      new RegExp('\\bid="' + target.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&") + '"'),
      "navigation target must resolve to an element: #" + target
    );
  }
});

test("operational modules retain their expected server route entry points", () => {
  const expectedRoutes = [
    "api/scan.js",
    "api/assistant.js",
    "api/report.js",
    "api/monitoring.js",
    "api/monitoring-run.js",
    "api/intelligence.js",
    "api/research.js",
    "api/organizations.js",
    "api/organization-admin.js",
    "api/organization-assets.js",
    "api/usage.js"
  ];

  for (const route of expectedRoutes) {
    assert.doesNotThrow(() => read(route), "missing API route: " + route);
  }
});

test("Command Center map is labelled illustrative, not a live attack map", () => {
  assert.match(page, /Illustrative global intelligence globe, not a live attack map/i);
});

test("AI Agent Security remains a declared-configuration assessment, not runtime execution", () => {
  const app = read("sentinel-app.js");
  const assessment = read("api/_lib/agent-security-assessment.js");
  assert.match(page, /<section id="agent-security">/);
  assert.match(app, /action: "agent_security_assessment"/);
  assert.match(assessment, /never executes tools, contacts targets, or interprets prompts/i);
});

test("Research and Challenge Hub retain their analysis-only boundary", () => {
  const researchStatus = read("docs/AI-RESEARCH-LAB-IMPLEMENTATION-STATUS.md");
  const challengeHandler = read("api/_lib/challenge-api.js");
  assert.match(researchStatus, /Active external testing and global program discovery are not implemented/i);
  assert.match(challengeHandler, /mode: "analysis_only"/);
});

test("AI Mentor distinguishes validated AI responses from fallback guidance", () => {
  const assistant = read("api/assistant.js");
  const app = read("sentinel-app.js");
  assert.match(assistant, /AI_RESPONSE_VALIDATED/);
  assert.match(assistant, /AI_FAILED_FALLBACK_USED/);
  assert.match(app, /factual claims are not independently verified/i);
});
