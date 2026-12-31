import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const client = readFileSync(new URL("../challenge-hub.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const design = readFileSync(new URL("../docs/CHALLENGE-HUB-MVP-DESIGN.md", import.meta.url), "utf8");

test("Challenge Hub client preserves Preview Safe Mode before creating its auth client", () => {
  const safeGuard = client.indexOf("if (safeMode)");
  const clientCreation = client.indexOf("window.supabase.createClient");
  assert.ok(safeGuard >= 0 && clientCreation > safeGuard);
  assert.match(client, /setControlsDisabled\(true\)/);
});

test("Challenge Hub client sends application requests only to its same-origin API", () => {
  assert.match(client, /payload \? "\/api\/research" : "\/api\/research\?workspace=challenges"/);
  assert.match(client, /\/__sentinel-supabase/);
  assert.doesNotMatch(client, /window\.open\s*\(/);
});

test("Challenge Hub dynamically rendered records are HTML escaped", () => {
  assert.match(client, /function escapeHTML/);
  assert.match(client, /escapeHTML\(item\.title\)/);
  assert.match(client, /escapeHTML\(note\.content\)/);
  assert.match(client, /escapeHTML\(entry\.description/);
});

test("Challenge Hub UI has accessible navigation, status, and labelled dynamic controls", () => {
  assert.match(index, /href="#challenge-hub"/);
  assert.match(index, /id="challengeHubStatus"[^>]*aria-live="polite"/);
  assert.match(client, /aria-label="Research note content"/);
  assert.match(client, /aria-label="Evidence title"/);
  assert.ok(client.includes('aria-label="Research outcome (self-reported)"'));
});

test("AI Mentor review is an explicit user action and reuses the existing assistant API", () => {
  assert.match(client, /data-challenge-action="mentor-review"/);
  assert.match(client, /if \(action === "mentor-review"\)/);
  assert.match(client, /window\.fetch\("\/api\/assistant"/);
  assert.match(client, /No target traffic was sent/);
});

test("Challenge Hub exposes redacted export and archive actions", () => {
  assert.match(client, /data-challenge-action="export"/);
  assert.match(client, /Download redacted report/);
  assert.match(client, /data-challenge-action="archive"/);
});
test("Challenge Hub preserves every unsaved note, evidence, outcome, and source-review field across rerenders", () => {
  assert.match(client, /const challengeDraftFields = \[/);
  for (const field of [
    "data-note-content", "data-evidence-description", "data-result-evidence",
    "data-result-limitations", "data-result-acceptance", "data-result-remediation",
    "data-source-status", "data-source-snapshot"
  ]) assert.match(client, new RegExp(field));
  assert.match(client, /rememberChallengeDraft/);
  assert.match(client, /restoreChallengeDrafts/);
  assert.match(client, /event\.target\.matches\(challengeDraftFields\.join\(","\)\)/);
});

test("Challenge Hub missing-storage fallback does not claim the production migration is pending", () => {
  const api = readFileSync(new URL("../api/_lib/challenge-api.js", import.meta.url), "utf8");
  assert.match(api, /required private tables could not be found/);
  assert.match(client, /No records were changed/);
  assert.doesNotMatch(client, /migration and isolated security checks must finish/);
});

test("Challenge Hub provides curated official program, CTF, and safe-lab source links with authorization warnings", () => {
  const start = index.indexOf('id="challengeSourceDirectoryTitle"');
  const end = index.indexOf('<h3>New challenge</h3>', start);
  assert.ok(start >= 0 && end > start, "source directory must appear before challenge intake");
  const section = index.slice(start, end);
  for (const host of [
    "hackerone.com/directory/programs",
    "docs.bugcrowd.com/researchers/participating-in-program/discovering-programs/",
    "intigriti.com/researchers/bug-bounty-programs",
    "yeswehack.com/programs",
    "ctftime.org/event/list/upcoming",
    "picoctf.org",
    "portswigger.net/web-security"
  ]) assert.ok(section.includes(host), "missing curated source: " + host);
  assert.match(section, /target="_blank" rel="noopener noreferrer"/);
  assert.match(section, /A directory listing is not authorization/);
  assert.match(section, /does not crawl, scrape, or import program data/);
});

test("Challenge Hub scope draft analysis is explicit, bounded, and analysis-only", () => {
  assert.match(client, /data-challenge-action="analyze-scope"/);
  assert.match(client, /data-scope-rules/);
  assert.match(client, /challenge_analyze_scope/);
  assert.match(client, /human review required/);
  const api = readFileSync(new URL("../api/_lib/challenge-api.js", import.meta.url), "utf8");
  assert.match(api, /analyzeChallengeScopeText/);
  assert.match(api, /target_traffic_sent: false/);
  assert.match(api, /persisted: false/);
});

test("Challenge Hub renders separate in-scope, excluded, permitted, prohibited, and invalid-date draft fields", () => {
  assert.match(client, /scopeDraft\.in_scope_assets/);
  assert.match(client, /scopeDraft\.excluded_assets/);
  assert.match(client, /scopeDraft\.permitted_method_mentions/);
  assert.match(client, /scopeDraft\.prohibited_method_mentions/);
  assert.match(client, /scopeDraft\.invalid_date_mentions/);
});


test("Challenge Hub clearly labels outcomes as user-reported rather than independently verified", () => {
  assert.match(index, /documented outcomes/);
  assert.doesNotMatch(index, /verified outcomes/);
  assert.match(index, /Outcome labels are self-reported and linked to evidence IDs/);
  assert.match(client, /Record research outcome/);
  assert.ok(client.includes('aria-label="Research outcome (self-reported)"'));
  assert.match(design, /does not independently adjudicate the finding or determine bounty acceptance/);
});
