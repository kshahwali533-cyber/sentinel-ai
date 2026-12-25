/* Recompose the existing dashboard sections to match the approved electric-blue reference. */
(function () {
  "use strict";
  function renderDashboardSecurityStatus(scan) {
    const panel = document.querySelector(".dashboard-security-status");
    if (!panel) return;
    const gauge = panel.querySelector(".status-gauge");
    const heading = panel.querySelector("strong");
    const detail = panel.querySelector("p:last-child");
    if (!gauge || !heading || !detail) return;

    const rawScore = scan && (scan.security_score ?? scan.score ?? scan.securityScore);
    const score = Number(rawScore);
    const hasScore = Number.isFinite(score) && score >= 0 && score <= 100;
    if (!scan || !hasScore) {
      gauge.textContent = "—";
      gauge.setAttribute("aria-label", "No saved scan available");
      heading.textContent = "Awaiting verified scan";
      detail.textContent = "Run a security scan while signed in to save a result and populate your security posture.";
      panel.removeAttribute("data-risk-level");
      return;
    }

    const risk = String(scan.risk_level || scan.riskLevel || "Unknown");
    const website = String(scan.website || scan.finalUrl || "your monitored website");
    const createdAt = scan.created_at || scan.createdAt;
    const timestamp = createdAt && Number.isFinite(Date.parse(createdAt))
      ? new Date(createdAt).toLocaleString()
      : "Just completed";
    gauge.textContent = Math.round(score) + "/100";
    gauge.setAttribute("aria-label", "Security score " + Math.round(score) + " out of 100");
    heading.textContent = risk + " risk · Latest scan";
    detail.textContent = website + " · " + timestamp;
    panel.dataset.riskLevel = risk.toLowerCase();
  }

  window.renderDashboardSecurityStatus = renderDashboardSecurityStatus;

  function composeDashboard() {
    const main = document.getElementById("main-content");
    const topbar = document.querySelector(".workspace-topbar");
    const commandCenter = document.getElementById("command-center");
    const hero = document.getElementById("home");
    const overview = document.getElementById("dashboard-overview");
    const scanner = document.getElementById("scanner");
    const analytics = document.getElementById("analytics");
    const history = document.getElementById("history");
    const mentor = document.querySelector(".dashboard-mentor");
    const recent = document.querySelector(".dashboard-recent");
    const actions = document.querySelector(".dashboard-actions");
    if (!main || !topbar || !commandCenter || !hero || !overview || !scanner || !analytics || !history || !mentor || !recent || !actions) return;
    if (main.dataset.electricDashboardReady === "true") return;
    main.dataset.electricDashboardReady = "true";

    // Keep the public-facing hero first; runtime composition must not push it below the command center.
    topbar.after(hero);
    hero.after(commandCenter);
    const center = document.createElement("div");
    center.className = "dashboard-center-grid";
    center.setAttribute("aria-label", "Primary security tools");
    const bottom = document.createElement("div");
    bottom.className = "dashboard-bottom-grid";
    bottom.setAttribute("aria-label", "Security activity and status");

    const status = document.createElement("article");
    status.className = "dashboard-panel dashboard-security-status";
    status.innerHTML = '<p class="dashboard-kicker">SECURITY STATUS</p><div class="status-gauge" aria-label="Awaiting scan">—</div><strong>Awaiting verified scan</strong><p>Run a security scan to populate your current security posture. No score is assumed.</p>';

    center.append(scanner, analytics, mentor);
    bottom.append(recent, status, actions);
    overview.append(center, bottom);

    // Keep the full History page reachable while preserving its existing section ID.
    history.classList.add("dashboard-history-destination");
    const historyLink = document.querySelector('#main-navigation a[href="#history"]');
    if (historyLink) historyLink.setAttribute("aria-label", "Open full scan history");
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", composeDashboard, { once: true });
  } else {
    composeDashboard();
  }
})();