import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("index.html", "utf8");
const actions = fs.readFileSync("sentinel-actions.js", "utf8");
const app = fs.readFileSync("sentinel-app.js", "utf8");
const styles = fs.readFileSync("sentinel.css", "utf8");
const dashboardStyles = fs.readFileSync("sentinel-dashboard.css", "utf8");
const reportStyles = fs.readFileSync("sentinel-report.css", "utf8");
const reportPage = fs.readFileSync("report.html", "utf8");
const supabaseVersion = JSON.parse(fs.readFileSync("package.json", "utf8")).dependencies["@supabase/supabase-js"];

test("all former inline click and change handlers are removed", () => {
  assert.equal((html.match(/\son(?:click|change)\s*=/gi) || []).length, 0);
  assert.equal(((html + app).match(/data-action="/g) || []).length, 56);
  assert.ok(html.includes('<script defer src="/sentinel-actions.js?v=20261218-menu-cache-2"></script>'));
  assert.match(actions, /document\.addEventListener\("click"/);
  assert.match(actions, /document\.addEventListener\("change"/);
});

test("all delegated UI actions are represented", () => {
  const declared = new Set([...(html + app).matchAll(/data-action="([^"]+)"/g)].map((match) => match[1]).filter((action) => action !== "${action}"));
  const clickCases = new Set([...actions.matchAll(/case "([^"]+)"/g)].map((match) => match[1]));
  for (const action of declared) {
    assert.ok(clickCases.has(action) || action === "update-research-finding-status",
      "Missing delegated handler: " + action);
  }
  assert.equal(declared.size, 51);
  assert.ok(declared.has("verify-monitoring-file"));
  assert.ok(declared.has("verify-monitoring-meta"));
  assert.ok(declared.has("verify-monitoring-auto"));
  assert.ok(declared.has("assess-agent-security"));
  assert.ok(declared.has("toggle-theme"));
  assert.match(actions, /case "toggle-theme": window\.toggleSentinelTheme\(\); break;/);
});

test("professional report includes safe CSV export and report data payload", () => {
  assert.match(reportPage, /id="sentinelReportData"/);
  assert.ok(reportPage.includes('src="/sentinel-actions.js"'));
  assert.ok(reportPage.includes('src="/sentinel-report.js"'));
  assert.match(fs.readFileSync("sentinel-report.js", "utf8"), /data-action="export-security-report-csv"/);
  assert.match(actions, /function exportSecurityReportCsv/);
  assert.match(actions, /if \(\/\^\\s\*\[=\+@\\-\]\/\.test\(text\)\)/);
});

test("Supabase SDK is deferred so it does not block initial HTML parsing", () => {
  assert.match(html, new RegExp('<script defer src="https://cdn\\.jsdelivr\\.net/npm/@supabase/supabase-js@' + supabaseVersion + '" integrity="sha384-[A-Za-z0-9+/]{64}" crossorigin="anonymous"><\\/script>'));
});

test("delegated action script parses", () => {
  assert.doesNotThrow(() => new vm.Script(actions));
});

test("main application script parses after Research Lab workflow integration", () => {
  assert.doesNotThrow(() => new vm.Script(app));
  for (const name of [
    "renderResearchCaseWorkflow",
    "createResearchCase",
    "assignResearchReviewer",
    "submitResearchCase",
    "reviewResearchCase",
    "revokeResearchCase",
    "revokeResearchReviewer",
    "requestResearchPlanApproval",
    "decideResearchPlanApproval",
    "revokeResearchPlanApproval",
    "checkResearchScope"
  ]) {
    assert.match(app, new RegExp("function " + name + "\\("), name);
  }
});

test("all application scripts and styles are external", () => {
  assert.equal([...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/gi)].length, 0);
  assert.equal([...html.matchAll(/<style\b/gi)].length, 0);
  assert.equal([...html.matchAll(/\sstyle\s*=/gi)].length, 0);
  assert.match(html, /href="\/sentinel\.css(?:\?[^"]*)?"/);
  assert.ok(html.includes('src="/sentinel-app.js?v=20261224-status-fix-1"'));
  assert.match(html, /src="\/sentinel-analytics\.js"/);
  assert.doesNotMatch(cspPolicy(), /'unsafe-inline'/);
  assert.doesNotMatch(app, /\.style\.display\s*=/);
  assert.match(styles, /\.is-hidden\s*\{/);
  assert.ok(reportPage.includes('href="/sentinel-report.css"'));
  assert.match(reportStyles, /@media print/);
});

function cspPolicy() {
  const config = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  return config.headers.find((item) => item.source === "/(.*)").headers
    .find((item) => item.key.toLowerCase() === "content-security-policy").value;
}

test("professional report loads the external delegated print handler", () => {
  assert.ok(reportPage.includes('src="/sentinel-actions.js"'));
  assert.match(fs.readFileSync("sentinel-report.js", "utf8"), /data-action="print-report"/);
});


test("appearance preference is persistent and works in protected Preview", () => {
  assert.match(app, /const SENTINEL_THEME_KEY = "sentinel-ai-theme"/);
  assert.match(app, /localStorage\.setItem\(SENTINEL_THEME_KEY, nextTheme\)/);
  assert.match(app, /localStorage\.getItem\(SENTINEL_THEME_KEY\)/);
  assert.match(app, /button\.dataset\.action === "toggle-theme"/);
  assert.match(styles, /body\[data-theme="light"\]/);
  assert.match(html, /id="themeToggle"[\s\S]*?data-action="toggle-theme"/);
});

test("mobile navigation is independent from the main app and Supabase startup", () => {
  assert.match(actions, /window\.toggleNavigation = function toggleNavigation/);
  assert.match(actions, /Navigation must not depend on sentinel-app\.js or the Supabase SDK/);
  assert.doesNotMatch(app.slice(app.indexOf("PAGE LOAD")), /window\.toggleNavigation/);
  assert.ok(html.includes('/sentinel-actions.js?v=20261218-menu-cache-2'));
  assert.ok(html.includes('/sentinel-app.js?v=20261224-status-fix-1'));
  assert.match(fs.readFileSync("sw.js", "utf8"), /sentinel-ai-shell-v10-workspace-clarity/);
});


test("light theme covers Challenge Hub and every workspace after it", () => {
  for (const selector of [
    ".challenge-card", ".challenge-tool", ".challenge-source-item",
    ".organization-card", ".team-card", ".usage-card",
    ".platform-activity-card", "#challengeHubWorkspace > .analytics-panel",
    "#organizationList", "#usageSummary", "#platformActivitySummary"
  ]) {
    assert.ok(styles.includes('body[data-theme="light"] ' + selector) ||
      styles.includes('body[data-theme="light"]' + selector),
      "Missing light-theme coverage for " + selector);
  }
  assert.match(html, /sentinel\.css\?v=20261220-pwa-csp-1/);
  assert.match(fs.readFileSync("sw.js", "utf8"), /sentinel-ai-shell-v10-workspace-clarity/);
});

test("sidebar highlights the current section instead of permanently highlighting Home", () => {
  assert.match(actions, /function syncActiveNavigationLink\(\)/);
  assert.match(actions, /window\.addEventListener\("hashchange", syncActiveNavigationLink\)/);
  assert.match(actions, /setAttribute\("aria-current", "page"\)/);
  assert.doesNotMatch(dashboardStyles, /#main-navigation > a:first-of-type/);
  assert.match(dashboardStyles, /#main-navigation > a\[aria-current="page"\]/);
  assert.doesNotMatch(dashboardStyles, /a\[aria-current="page"\],\s*#main-navigation > a\[aria-current="page"\]/);
});
