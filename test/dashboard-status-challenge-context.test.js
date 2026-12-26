import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dashboard = fs.readFileSync("sentinel-dashboard.js", "utf8");
const app = fs.readFileSync("sentinel-app.js", "utf8");
const challenge = fs.readFileSync("challenge-hub.js", "utf8");

test("dashboard security status renders only a validated saved or live scan score", () => {
  assert.match(dashboard, /window\.renderDashboardSecurityStatus = renderDashboardSecurityStatus/);
  assert.match(dashboard, /score >= 0 && score <= 100/);
  assert.match(dashboard, /Latest scan/);
  assert.match(app, /window\.renderDashboardSecurityStatus\(data\[0\]\)/);
  assert.match(app, /window\.renderDashboardSecurityStatus\(latestScan\)/);
  assert.match(app, /window\.renderDashboardSecurityStatus\(null\)/);
});

test("Challenge Hub cards distinguish same-title records by type and source", () => {
  assert.match(challenge, /class="challenge-type"[\s\S]*humanize\(item\.challenge_type\)/);
  assert.match(challenge, /<strong>Program \/ source:<\/strong>/);
  assert.match(challenge, /item\.source_name \|\| "Not specified"/);
  assert.match(challenge, /data-challenge-card=/);
});

test("dashboard account-specific status is cleared on sign-out and guest state", () => {
  assert.match(app, /window\.renderDashboardSecurityStatus\(null\);[\s\S]{0,180}trackSentinelEvent\("logout_success"\)/);
  assert.match(app, /} else \{[\s\S]{0,180}window\.renderDashboardSecurityStatus\(null\);[\s\S]{0,180}authStatus\.className = "notice"/);
});


test("PWA cache is invalidated when dashboard status scripts change", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const worker = fs.readFileSync("sw.js", "utf8");
  const appScript = '/sentinel-app.js?v=20261224-status-fix-1';
  const dashboardScript = '/sentinel-dashboard.js?v=20261226-hero-order-2';
  assert.ok(html.includes('src="' + appScript + '"'), "index.html must version the app script");
  assert.ok(worker.includes('"' + appScript + '"'), "service worker must cache the exact app script URL served by index.html");
  assert.ok(html.includes('src="' + dashboardScript + '"'), "index.html must bust the dashboard script URL");
  assert.ok(worker.includes("sentinel-ai-shell-v10-workspace-clarity"));
  assert.ok(worker.includes("\"" + dashboardScript + "\""), "service worker must precache the exact dashboard script URL");
});


test("Challenge Hub preserves the CTF acronym in visible type labels", () => {
  assert.match(challenge, /label\.toLowerCase\(\) === "ctf" \? "CTF" : label/);
});


test("public entry point declares a canonical URL and share metadata", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /rel="canonical" href="https:\/\/project-3jyda\.vercel\.app\//);
  assert.match(html, /property="og:url" content="https:\/\/project-3jyda\.vercel\.app\//);
  assert.match(html, /name="twitter:card" content="summary"/);
  const sitemap = fs.readFileSync("sitemap.xml", "utf8");
  assert.match(sitemap, /<lastmod>2026-12-25<\/lastmod>/);
});


test("Zero Multiplier remains an internal principle and is not rendered on the public homepage", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.doesNotMatch(html, /zero-multiplier-preview|zeroMultiplierTitle|INTERNAL OPTIMIZATION LAYER/);
  assert.doesNotMatch(fs.readFileSync("sentinel-dashboard.css", "utf8"), /zero-multiplier-preview|zero-multiplier-grid/);
  assert.match(fs.readFileSync("docs/ZERO-MULTIPLIER-INTERNAL.md", "utf8"), /Reuse what exists\. Improve what is weak/);
});

test("monitoring copy does not claim that verified domains still need verification", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const appSource = fs.readFileSync("sentinel-app.js", "utf8");
  assert.match(html, /The 15-minute scheduler checks verified websites/);
  assert.match(appSource, /Complete one of the available ownership verification methods/);
  assert.doesNotMatch(html, /scheduled scans begin after a domain is verified/i);
});
