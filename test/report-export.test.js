import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";

test("professional report CSV export downloads valid escaped data safely", async () => {
  const actions = fs.readFileSync("sentinel-actions.js", "utf8");
  let clickHandler;
  let createdBlob = null;
  let downloadName = "";

  class FakeElement {
    constructor(dataset = {}) {
      this.dataset = dataset;
      this.style = {};
      this.download = "";
      this.href = "";
    }
    closest() { return this; }
    click() { downloadName = this.download; }
    remove() {}
  }

  const reportData = {
    report: {
      website: "https://example.com",
      scanId: "scan-001",
      generatedAt: "2026-11-17T12:00:00.000Z",
      securityScore: 80,
      riskLevel: "Medium"
    },
    checks: [{
      name: "Injected formula",
      status: "WARNING",
      message: "=1+1, should be treated as text",
      fix: "Use a safe configuration",
      evidence: { source: "HTTP header", observed: "line one\nline two", expected: "present" }
    }]
  };

  const dataNode = { textContent: JSON.stringify(reportData) };
  const document = {
    addEventListener(type, handler) {
      if (type === "click") clickHandler = handler;
    },
    getElementById(id) {
      return id === "sentinelReportData" ? dataNode : null;
    },
    createElement() { return new FakeElement(); },
    body: { appendChild() {} }
  };
  const urlApi = {
    createObjectURL(blob) {
      createdBlob = blob;
      return "blob:sentinel-report";
    },
    revokeObjectURL() {}
  };
  const window = {
    alert(message) { throw new Error(message); },
    setTimeout(callback) { callback(); }
  };

  vm.runInNewContext(actions, {
    document,
    window,
    Element: FakeElement,
    Blob,
    URL: urlApi,
    console
  });

  clickHandler({ target: new FakeElement({ action: "export-security-report-csv" }) });

  assert.equal(downloadName, "sentinel-security-report.csv");
  assert.ok(createdBlob);
  const csv = await createdBlob.text();
  const bytes = new Uint8Array(await createdBlob.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(csv, /Website/);
  assert.match(csv, /https:\/\/example\.com/);
  assert.match(csv, /'=1\+1, should be treated as text/);
  assert.match(csv, /"line one line two"/);
  assert.ok(csv.includes("\r\n"));
});

test("professional reports navigate to a same-origin page instead of a Blob URL", () => {
  const app = fs.readFileSync("sentinel-app.js", "utf8");
  assert.match(app, /sessionStorage\\.setItem\\("sentinelProfessionalReport"/);
  assert.match(app, /window\\.location\\.assign\\("\\/report\\.html"\\)/);
  assert.doesNotMatch(app, /URL\\.createObjectURL\\(reportBlob\\)/);
});

test("report page loads same-origin delegated actions and renderer", () => {
  const page = fs.readFileSync("report.html", "utf8");
  const renderer = fs.readFileSync("sentinel-report.js", "utf8");
  assert.match(page, /src="\\/sentinel-actions\\.js"/);
  assert.match(page, /src="\\/sentinel-report\\.js"/);
  assert.match(page, /href="\\/sentinel-report\\.css"/);
  assert.match(renderer, /function escapeHTML/);
  assert.match(renderer, /data-action="print-report"/);
  assert.match(renderer, /data-action="export-security-report-csv"/);
  assert.match(renderer, /dataNode\\.textContent = JSON\\.stringify\\(\\{ report, checks \\}\\)/);
  assert.doesNotThrow(() => new vm.Script(renderer));
});

test("mobile report actions show export feedback and defer Blob URL cleanup", () => {
  const actions = fs.readFileSync("sentinel-actions.js", "utf8");
  assert.match(actions, /CSV export started/);
  assert.match(actions, /window\\.setTimeout\\(\\(\\) => URL\\.revokeObjectURL\\(url\\), 60000\\)/);
  assert.match(actions, /Opening your browser print options/);
});
