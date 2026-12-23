/* Recompose the existing dashboard sections to match the approved electric-blue reference. */
(function () {
  "use strict";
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

    topbar.after(commandCenter);
    commandCenter.after(hero);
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