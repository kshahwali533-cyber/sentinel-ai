import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/report.js";

async function invoke(body, method = "POST") {
  let statusCode = null;
  let payload = null;
  const responseHeaders = {};
  const res = {
    setHeader(name, value) {
      responseHeaders[name] = value;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      payload = value;
      return this;
    }
  };

  await handler({ method, body }, res);
  return { statusCode, payload, responseHeaders };
}

test("report API rejects non-POST requests", async () => {
  const result = await invoke({}, "GET");
  assert.equal(result.statusCode, 405);
  assert.match(result.payload.error, /POST/);
  assert.equal(result.responseHeaders["Cache-Control"], "no-store");
});

test("report API rejects malformed request bodies", async () => {
  const result = await invoke([]);
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /Invalid request body/);
});

test("report API accepts only HTTP and HTTPS website URLs", async () => {
  for (const website of ["javascript:alert(1)", "https://user:pass@example.com"]) {
    const result = await invoke({ website, securityScore: 80, checks: [] });
    assert.equal(result.statusCode, 400);
    assert.match(result.payload.error, /HTTP or HTTPS/);
  }
});

test("report API rejects invalid scores and oversized check arrays", async () => {
  const invalidScore = await invoke({
    website: "https://example.com",
    securityScore: 101,
    checks: []
  });
  assert.equal(invalidScore.statusCode, 400);

  const tooManyChecks = await invoke({
    website: "https://example.com",
    securityScore: 80,
    checks: Array(201).fill({ status: "INFO" })
  });
  assert.equal(tooManyChecks.statusCode, 400);
});

test("report API rejects oversized finding text and malformed evidence", async () => {
  const oversized = await invoke({
    website: "https://example.com",
    securityScore: 80,
    checks: [{ status: "WARN", message: "x".repeat(2001) }]
  });
  assert.equal(oversized.statusCode, 400);

  const malformedEvidence = await invoke({
    website: "https://example.com",
    securityScore: 80,
    checks: [{ status: "WARN", evidence: [] }]
  });
  assert.equal(malformedEvidence.statusCode, 400);
});

test("report API creates accurate summaries and normalized evidence", async () => {
  const result = await invoke({
    website: "https://example.com",
    securityScore: 100,
    riskLevel: "Low",
    scanId: "scan-test-001",
    checks: [
      {
        name: "Content Security Policy",
        status: "WARN",
        message: "CSP header is missing.",
        fix: "Configure a site-specific CSP.",
        evidence: {
          source: "HTTP response header",
          signal: "content-security-policy",
          observed: "missing",
          expected: "A site-specific CSP",
          ignored: "<script>alert(1)</script>"
        }
      },
      { name: "HTTPS", status: "PASS" },
      { name: "Technology information", status: "INFO" }
    ]
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.success, true);
  assert.equal(result.payload.report.website, "https://example.com");
  assert.equal(result.payload.report.scanId, "scan-test-001");
  assert.equal(result.payload.report.securityScore, 50);
  assert.equal(result.payload.report.riskLevel, "Medium");
  assert.deepEqual(result.payload.report.executiveSummary, {
    totalChecks: 3,
    passed: 1,
    warnings: 1,
    failed: 0,
    informational: 1,
    priorityIssues: 1,
    evidenceBackedFindings: 1
  });
  assert.deepEqual(result.payload.report.priorityFindings[0].evidence, {
    source: "HTTP response header",
    signal: "content-security-policy",
    observed: "missing",
    expected: "A site-specific CSP"
  });
});

test("report API limits prioritized findings to five", async () => {
  const checks = Array.from({ length: 8 }, (_, index) => ({
    name: `Finding ${index + 1}`,
    status: "WARN",
    message: `Issue ${index + 1}`,
    fix: `Fix ${index + 1}`
  }));
  const result = await invoke({
    website: "https://example.com",
    securityScore: 80,
    checks
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.report.executiveSummary.warnings, 8);
  assert.equal(result.payload.report.priorityFindings.length, 5);
  assert.equal(result.payload.report.priorityFindings[0].title, "Finding 1");
});


test("report API rejects a payload above the 512 KiB application byte limit", async () => {
  const result = await invoke({
    website: "https://example.com",
    securityScore: 80,
    checks: [],
    extraEvidence: "x".repeat(512 * 1024)
  });

  assert.equal(result.statusCode, 413);
  assert.match(result.payload.error, /too large/i);
});


test("report API rejects unknown check statuses instead of excluding them from the score", async () => {
  const result = await invoke({
    website: "https://example.com",
    securityScore: 100,
    checks: [
      { name: "HTTPS", status: "PASS" },
      { name: "Unrecognized check", status: "UNVERIFIED" }
    ]
  });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /recognized PASS, WARNING, FAIL, or INFO status/);

  const paddedStatus = await invoke({
    website: "https://example.com",
    securityScore: 100,
    checks: [{ name: "HTTPS", status: " PASS " }]
  });
  assert.equal(paddedStatus.statusCode, 400);
});


test("report API accepts explicit FAIL and FAILED scanner statuses", async () => {
  for (const status of ["FAIL", "FAILED"]) {
    const result = await invoke({
      website: "https://example.com",
      securityScore: 0,
      checks: [{ name: "Failed security control", status }]
    });
    assert.equal(result.statusCode, 200, status);
  }
});


test("report API counts FAIL and FAILED checks and prioritizes them above warnings", async () => {
  const result = await invoke({
    website: "https://example.com",
    securityScore: 100,
    checks: [
      { name: "Missing CSP", status: "WARN", message: "CSP is missing.", fix: "Add CSP." },
      { name: "Exposed admin route", status: "FAIL", message: "Route is exposed.", fix: "Restrict access." },
      { name: "Weak TLS setting", status: "FAILED", message: "TLS setting failed.", fix: "Harden TLS." },
      { name: "HTTPS", status: "PASS" }
    ]
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.payload.report.executiveSummary, {
    totalChecks: 4,
    passed: 1,
    warnings: 1,
    failed: 2,
    informational: 0,
    priorityIssues: 3,
    evidenceBackedFindings: 0
  });
  assert.deepEqual(
    result.payload.report.priorityFindings.map((finding) => finding.status),
    ["FAIL", "FAILED", "WARN"]
  );
  assert.equal(result.payload.report.priorityFindings[0].title, "Exposed admin route");
});
