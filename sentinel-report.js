/* Same-origin report renderer: keeps print and CSV actions compatible with mobile browsers and CSP. */
(function () {
  "use strict";

  const root = document.getElementById("sentinelReport");
  const dataNode = document.getElementById("sentinelReportData");

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function render() {
    if (!root || !dataNode) return;
    let data;
    try {
      data = JSON.parse(sessionStorage.getItem("sentinelProfessionalReport") || "null");
    } catch {
      data = null;
    }
    if (!data || !data.report || !Array.isArray(data.checks)) {
      root.innerHTML = '<section><h1>Report unavailable</h1><p>This report session has expired. Return to Scanner and generate a new report.</p><a href="/">Back to Sentinel AI</a></section>';
      return;
    }

    const report = data.report;
    const checks = data.checks;
    const summary = report.executiveSummary || {};
    dataNode.textContent = JSON.stringify({ report, checks });

    const findings = checks.map(check => {
      const evidence = check.evidence && typeof check.evidence === "object"
        ? '<p><strong>Evidence source:</strong> ' + escapeHTML(check.evidence.source || "Not supplied") + '</p>' +
          '<p><strong>Observed:</strong> ' + escapeHTML(check.evidence.observed || "Not supplied") + '</p>' +
          '<p><strong>Expected:</strong> ' + escapeHTML(check.evidence.expected || "Not supplied") + '</p>'
        : "";
      return '<article class="finding"><h3>' + escapeHTML(check.name || check.title || "Security Check") +
        '</h3><p><strong>Status:</strong> ' + escapeHTML(check.status || "INFO") +
        '</p><p>' + escapeHTML(check.message || check.description || "") + '</p>' +
        (check.fix || check.recommendation
          ? '<p><strong>Recommended fix:</strong> ' + escapeHTML(check.fix || check.recommendation) + '</p>'
          : "") + evidence + '</article>';
    }).join("");

    const priority = Array.isArray(report.priorityFindings) ? report.priorityFindings : [];
    const nextSteps = Array.isArray(report.nextSteps) ? report.nextSteps : [];
    root.innerHTML =
      '<button class="print" type="button" data-action="print-report">Print / Save as PDF</button>' +
      '<button class="print" type="button" data-action="export-security-report-csv">Download CSV</button>' +
      '<p id="reportActionStatus" role="status" aria-live="polite">Report ready. Choose an export option above.</p>' +
      '<header><h1>🛡️ Sentinel AI</h1><h2>Professional Website Security Report</h2>' +
      '<p><strong>Website:</strong> ' + escapeHTML(report.website) + '</p>' +
      '<p><strong>Scan ID:</strong> ' + escapeHTML(report.scanId || "N/A") + '</p>' +
      '<p><strong>Generated:</strong> ' + escapeHTML(report.generatedAt) + '</p>' +
      '<div class="score">' + escapeHTML(report.securityScore) + '/100</div>' +
      '<p><strong>Risk level:</strong> ' + escapeHTML(report.riskLevel) + '</p></header>' +
      '<section><h2>Executive Summary</h2><div class="stats">' +
      '<div class="stat"><strong>Total checks</strong><br>' + escapeHTML(summary.totalChecks ?? 0) + '</div>' +
      '<div class="stat"><strong>Passed</strong><br>' + escapeHTML(summary.passed ?? 0) + '</div>' +
      '<div class="stat"><strong>Warnings</strong><br>' + escapeHTML(summary.warnings ?? 0) + '</div>' +
      '<div class="stat"><strong>Informational</strong><br>' + escapeHTML(summary.informational ?? 0) + '</div>' +
      '<div class="stat"><strong>Evidence-backed checks</strong><br>' + escapeHTML(summary.evidenceBackedFindings ?? 0) + '</div>' +
      '<div class="stat"><strong>Priority issues</strong><br>' + escapeHTML(summary.priorityIssues ?? 0) + '</div>' +
      '</div></section>' +
      '<section><h2>Priority Recommendations</h2>' +
      (priority.length ? '<ol>' + priority.map(item => '<li><strong>' + escapeHTML(item.title) +
        '</strong> — ' + escapeHTML(item.message) + '<p><strong>Recommended fix:</strong> ' +
        escapeHTML(item.fix) + '</p></li>').join("") + '</ol>' : '<p>No priority warnings were returned by the report service.</p>') +
      '</section><section><h2>Detailed Security Checks</h2>' +
      (findings || '<p>No scan checks were available.</p>') + '</section>' +
      '<section><h2>Next Steps</h2><ol>' +
      nextSteps.map(step => '<li>' + escapeHTML(step) + '</li>').join("") +
      '</ol></section><section><h2>Limitations and Disclaimer</h2><p>' +
      escapeHTML(report.disclaimer) + '</p></section>' +
      '<p>Sentinel AI · Global Cyber Defense Platform</p>';
  }

  render();
})();
