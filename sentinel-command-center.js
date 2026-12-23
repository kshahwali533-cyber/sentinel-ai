(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);

  function setText(id, value) {
    const node = byId(id);
    if (node) node.textContent = value;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function formatDate(value) {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : "Unavailable";
  }

  function formatTimestamp(value) {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleString()
      : "Timestamp unavailable";
  }

  function setStatus(message, state = "neutral") {
    const node = byId("commandCenterStatus");
    if (!node) return;
    node.dataset.state = state;
    const label = node.querySelector("span");
    if (label) label.textContent = message;
  }

  function renderIntelligence(data) {
    const available = data?.available === true;
    const entries = Array.isArray(data?.entries) ? data.entries : [];

    setText("commandKevTotal", available ? Number(data.total).toLocaleString() : "—");
    setText("commandKevRecent", available ? Number(data.recent_30_days).toLocaleString() : "—");
    setText("commandKevRelease", available ? formatDate(data.date_released) : "Unavailable");
    setText("commandKevFreshness", data?.fetched_at
      ? new Date(data.fetched_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "—");
    setText("commandKevFreshnessNote", data?.stale
      ? "Cached snapshot · refresh delayed"
      : available ? "Last successful source fetch" : "Source unavailable");
    setText("commandKevSourceTime", data?.fetched_at
      ? "Fetched " + formatTimestamp(data.fetched_at)
      : "Timestamp unavailable");

    setStatus(
      available
        ? (data.stale ? "CISA feed · cached data" : "CISA intelligence connected")
        : "CISA feed unavailable",
      data?.stale || !available ? "warning" : "success"
    );

    const feed = byId("commandKevFeed");
    if (!feed) return;

    if (!available || entries.length === 0) {
      feed.innerHTML = "<p>No current catalog entries available. Check the CISA source directly.</p>";
      return;
    }

    feed.innerHTML = entries.map((entry) => {
      const cveId = escapeHtml(entry.cve_id);
      const detailsUrl = "https://nvd.nist.gov/vuln/detail/" + encodeURIComponent(String(entry.cve_id || ""));
      return `
        <article class="command-feed-item">
          <div>
            <strong>${cveId}</strong>
            <small>${escapeHtml(entry.vendor || "Vendor not specified")} · ${escapeHtml(entry.product || "Product not specified")}</small>
            <p>${escapeHtml(entry.name || "Known exploited vulnerability")}</p>
          </div>
          <aside>
            <b>KNOWN EXPLOITED</b>
            <time>${escapeHtml(formatDate(entry.date_added))}</time>
            <a href="${detailsUrl}" target="_blank" rel="noopener noreferrer">Details ↗</a>
          </aside>
        </article>`;
    }).join("");
  }

  async function loadIntelligence() {
    if (window.SENTINEL_RUNTIME_CONFIG?.isProduction !== true) {
      setStatus("Preview Safe Mode · live account data disabled");
      setText("commandKevFreshnessNote", "Live data disabled in protected Preview");
      const feed = byId("commandKevFeed");
      if (feed) {
        feed.innerHTML = "<p>Protected Preview uses safe mode. The live CISA feed is available in Production.</p>";
      }
      return;
    }

    try {
      const sessionResult = await window.supabaseClient?.auth?.getSession();
      const token = sessionResult?.data?.session?.access_token;
      if (!token) {
        setStatus("Sign in to load the intelligence feed");
        return;
      }

      const response = await fetch("/api/intelligence?view=dashboard", {
        headers: { Authorization: "Bearer " + token, Accept: "application/json" },
        cache: "no-store",
        credentials: "same-origin"
      });
      const payload = await response.json();

      if (!response.ok || payload?.success !== true || !payload?.result) {
        throw new Error(payload?.error || "Feed unavailable");
      }

      renderIntelligence(payload.result);
    } catch (error) {
      setStatus("Intelligence unavailable · retry scheduled", "warning");
      const feed = byId("commandKevFeed");
      if (feed) {
        feed.innerHTML = "<p>Trusted intelligence could not be loaded. No estimated threat data is displayed.</p>";
      }
      console.warn("Command Center feed:", error);
    }
  }

  function syncWorkspaceSummaries() {
    const analyticsTotal = byId("analyticsTotal")?.textContent?.trim();
    const averageScore = byId("analyticsAverage")?.textContent?.trim();
    const highRisk = byId("analyticsHighRisk")?.textContent?.trim();
    const monitoringStatus = byId("monitorStatus")?.textContent?.trim() || "";
    const monitorSites = byId("monitorSites");
    const history = byId("historyList");
    const alerts = byId("monitorAlerts");
    const runs = byId("monitorRuns");
    const siteCount = monitorSites?.querySelectorAll(".monitoring-site").length ?? 0;
    const alertCount = alerts?.querySelectorAll(".monitoring-alert").length ?? 0;
    const runCount = runs?.querySelectorAll(".monitoring-run").length ?? 0;

    setText("commandScanCount", analyticsTotal && analyticsTotal !== "—" ? analyticsTotal : "—");
    setText("commandAverageScore", averageScore && averageScore !== "—" ? averageScore : "—");
    setText("commandHighRisk", highRisk && highRisk !== "—" ? highRisk : "—");
    setText("commandMonitoredAssets", monitoringStatus ? String(siteCount) : "—");

    setText("commandMonitoringSummary", monitoringStatus
      ? monitoringStatus.replace(/\s+/g, " ").slice(0, 140)
      : "Monitoring account data has not loaded.");
    setText("commandAlertsSummary", monitoringStatus
      ? (alertCount ? alertCount + " recent security-change alerts" : "No recent security-change alerts.")
      : "Alert data is unavailable until monitoring loads.");
    setText("commandRunsSummary", monitoringStatus
      ? (runCount ? runCount + " monitoring runs available" : "No monitoring runs currently available.")
      : "Monitoring run data has not loaded.");
    setText("commandAnalyticsSummary", analyticsTotal && analyticsTotal !== "—"
      ? analyticsTotal + " cloud scans · average score " + (averageScore || "—")
      : "Sign in and complete scans to populate analytics.");

    const isProtectedPreview = window.SENTINEL_RUNTIME_CONFIG?.isProduction !== true;
    setText("commandHistorySummary", isProtectedPreview
      ? "Scan history is unavailable in protected Preview."
      : (history?.innerText?.trim()
        ? "Recent scan records are available in your history."
        : "No recent scan records are available."));
  }

  function initialize() {
    syncWorkspaceSummaries();
    loadIntelligence();

    if ("MutationObserver" in window) {
      const observer = new MutationObserver(syncWorkspaceSummaries);
      [
        "analyticsTotal",
        "analyticsAverage",
        "analyticsHighRisk",
        "monitorSites",
        "monitorStatus",
        "monitorAlerts",
        "monitorRuns",
        "historyList"
      ].forEach((id) => {
        const node = byId(id);
        if (node) observer.observe(node, { childList: true, subtree: true, characterData: true });
      });
    }

    window.setInterval(loadIntelligence, 15 * 60 * 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
