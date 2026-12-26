/* Sentinel AI delegated actions. Keeps behavior out of HTML attributes. */
(function () {
  "use strict";

  // Navigation must not depend on sentinel-app.js or the Supabase SDK.
  // This controller is available as soon as the deferred action script runs.
  function setNavigationOpen(isOpen) {
    const menuButton = document.querySelector(".menu-toggle");
    const mainNavigation = document.getElementById("main-navigation");
    if (!menuButton || !mainNavigation) return;
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
    mainNavigation.classList.toggle("is-open", isOpen);
    const isMobile = typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 820px)").matches;
    document.body.classList.toggle("navigation-open", isOpen && isMobile);
  }

  window.toggleNavigation = function toggleNavigation() {
    const menuButton = document.querySelector(".menu-toggle");
    if (!menuButton) return;
    setNavigationOpen(menuButton.getAttribute("aria-expanded") !== "true");
  };

  function initializeNavigation() {
    if (typeof document.querySelector !== "function") return;
    const menuButton = document.querySelector(".menu-toggle");
    const mainNavigation = document.getElementById("main-navigation");
    if (!menuButton || !mainNavigation || mainNavigation.dataset.navigationInitialized === "true") return;
    mainNavigation.dataset.navigationInitialized = "true";
    function syncActiveNavigationLink() {
      const currentHash = window.location.hash || "#home";
      mainNavigation.querySelectorAll('a[href^="#"]').forEach((link) => {
        if (link.getAttribute("href") === currentHash) {
          link.setAttribute("aria-current", "page");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }
    syncActiveNavigationLink();
    window.addEventListener("hashchange", syncActiveNavigationLink);
    mainNavigation.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      setNavigationOpen(false);
      window.setTimeout(syncActiveNavigationLink, 0);
      if (link.dataset.authIntent === "login" || link.dataset.authIntent === "signup") {
        const action = link.dataset.authIntent === "signup" ? "sign-up-user" : "sign-in-user";
        window.setTimeout(() => document.querySelector(`[data-action="${action}"]`)?.focus(), 0);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
        setNavigationOpen(false);
        menuButton.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (typeof window.matchMedia === "function" && window.matchMedia("(min-width: 821px)").matches) {
        setNavigationOpen(false);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeNavigation, { once: true });
  } else {
    initializeNavigation();
  }

  function closestAction(event, action) {
    const target = event.target instanceof Element
      ? event.target.closest("[data-action]")
      : null;
    return target && (!action || target.dataset.action === action) ? target : null;
  }

  function exportSecurityReportCsv() {
    const dataNode = document.getElementById("sentinelReportData");
    if (!dataNode) {
      window.alert("Report data is unavailable. Generate the report again.");
      return;
    }

    let data;
    try {
      data = JSON.parse(dataNode.textContent || "{}");
    } catch {
      window.alert("The report data could not be read.");
      return;
    }

    const report = data.report && typeof data.report === "object" ? data.report : {};
    const checks = Array.isArray(data.checks) ? data.checks : [];
    const cell = value => {
      let text = value == null ? "" : String(value);
      if (/^\s*[=+@\-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""').replace(/\r?\n/g, " ") + '"';
    };

    const rows = [
      ["Website", report.website],
      ["Scan ID", report.scanId],
      ["Generated", report.generatedAt],
      ["Security score", report.securityScore],
      ["Risk level", report.riskLevel],
      [],
      ["Check", "Status", "Message", "Recommended fix", "Evidence source", "Observed", "Expected"]
    ];

    for (const check of checks) {
      const evidence = check && check.evidence && typeof check.evidence === "object" ? check.evidence : {};
      rows.push([
        check?.name || check?.title || "Security Check",
        check?.status || "INFO",
        check?.message || check?.description || "",
        check?.fix || check?.recommendation || "",
        evidence.source || "",
        evidence.observed || "",
        evidence.expected || ""
      ]);
    }

    const csv = "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sentinel-security-report.csv";
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    const status = document.getElementById("reportActionStatus");
    if (status) status.textContent = "CSV export started. Check your browser downloads for sentinel-security-report.csv.";
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  document.addEventListener("click", function (event) {
    const target = closestAction(event);
    if (!target) return;

    const data = target.dataset;
    switch (data.action) {
      case "toggle-navigation": window.toggleNavigation(); break;
      case "toggle-theme": window.toggleSentinelTheme(); break;
      case "toggle-password": window.togglePassword(); break;
      case "reset-password": window.resetPassword(); break;
      case "sign-up-user": window.signUpUser(); break;
      case "sign-in-user": window.signInUser(); break;
      case "update-password": window.updatePassword(); break;
      case "sign-out-user": window.signOutUser(); break;
      case "assess-agent-security": window.assessAgentSecurityFromForm(); break;
      case "run-security-scan": {
        const result = document.getElementById("result");
        if (typeof window.runSecurityScan !== "function") {
          if (result) {
            result.classList.remove("is-hidden");
            result.textContent = "❌ Scanner could not start because its script did not load. Please refresh and try again.";
          }
          console.error("Sentinel scanner handler is unavailable.");
          break;
        }
        Promise.resolve().then(() => window.runSecurityScan(data.rescan === "true")).catch((error) => {
          if (result) {
            result.classList.remove("is-hidden");
            result.textContent = "❌ Scanner could not start: " + (error?.message || "Unexpected error.");
          }
          console.error("Sentinel scanner launch error:", error);
        });
        break;
      }
      case "clear-scan-history": window.clearScanHistory(); break;
      case "add-monitoring-site": window.addMonitoringSite(); break;
      case "lookup-vulnerability": window.lookupVulnerability(); break;
      case "create-research-project": window.createResearchProject(); break;
      case "create-research-case": window.createResearchCase(); break;
      case "assign-research-reviewer": window.assignResearchReviewer(); break;
      case "submit-research-case": window.submitResearchCase(data.caseId); break;
      case "review-research-case": window.reviewResearchCase(data.caseId, data.decision); break;
      case "revoke-research-case": window.revokeResearchCase(data.caseId); break;
      case "revoke-research-reviewer": window.revokeResearchReviewer(data.caseId, data.reviewerId); break;
      case "request-research-plan-approval": window.requestResearchPlanApproval(); break;
      case "decide-research-plan-approval": window.decideResearchPlanApproval(data.approvalId, data.decision); break;
      case "revoke-research-plan-approval": window.revokeResearchPlanApproval(data.approvalId); break;
      case "check-research-scope": window.checkResearchScope(); break;
      case "create-research-finding": window.createResearchFinding(); break;
      case "create-organization": window.createOrganization(); break;
      case "accept-organization-invitation": window.acceptOrganizationInvitation(); break;
      case "ask-security-mentor": window.askSecurityMentor(Number(data.index)); break;
      case "generate-professional-report": window.generateProfessionalReport(target); break;
      case "print-report": {
        const status = document.getElementById("reportActionStatus");
        if (status) status.textContent = "Opening your browser print options. Choose Save as PDF to save the report.";
        window.print();
        break;
      }
      case "export-security-report-csv": exportSecurityReportCsv(); break;
      case "export-research-project": window.exportResearchProject(data.projectId); break;
      case "set-research-project-status": window.setResearchProjectStatus(data.projectId, data.status); break;
      case "delete-research-project": window.deleteResearchProject(data.projectId); break;
      case "add-research-note": window.addResearchNote(data.findingId); break;
      case "delete-research-finding": window.deleteResearchFinding(data.findingId); break;
      case "verify-monitoring-site": window.verifyMonitoringSite(data.siteId); break;
      case "verify-monitoring-file": window.verifyMonitoringFile(data.siteId); break;
      case "verify-monitoring-auto": window.verifyMonitoringAuto(data.siteId); break;
      case "verify-monitoring-meta": window.verifyMonitoringMeta(data.siteId); break;
      case "change-monitoring-site": window.changeMonitoringSite(data.siteId, data.siteAction); break;
      case "remove-monitoring-site": window.removeMonitoringSite(data.siteId); break;
      case "mark-monitoring-alert-read": window.markMonitoringAlertRead(data.alertId); break;
      case "change-organization-role": window.changeOrganizationRole(data.organizationId, data.userId); break;
      case "remove-organization-member": window.removeOrganizationMember(data.organizationId, data.userId); break;
      case "revoke-organization-invitation": window.revokeOrganizationInvitation(data.organizationId, data.invitationId); break;
      case "invite-organization-member": window.inviteOrganizationMember(data.organizationId); break;
      case "save-organization-policy": window.saveOrganizationPolicy(data.organizationId); break;
      case "export-organization-audit": window.exportOrganizationAudit(data.organizationId); break;
      case "remove-organization-asset": window.removeOrganizationAsset(data.organizationId, data.assetId); break;
      case "share-organization-asset": window.shareOrganizationAsset(data.organizationId); break;
      case "copy-organization-invite": window.copyOrganizationInvite(data.inviteUrl); break;
      default: return;
    }
  });


  // Workspace search: route users to the closest matching existing section.
  function initializeWorkspaceSearch() {
    const input = document.getElementById("workspaceSearch");
    if (!input || input.dataset.searchInitialized === "true") return;
    input.dataset.searchInitialized = "true";
    function goToMatch() {
      const query = input.value.trim().toLowerCase();
      if (!query) return;
      const links = Array.from(document.querySelectorAll("#main-navigation a[href^='#']"));
      const match = links.find((link) => link.textContent.trim().toLowerCase() === query) ||
        links.find((link) => link.textContent.trim().toLowerCase().includes(query)) ||
        links.find((link) => {
          const target = document.querySelector(link.getAttribute("href"));
          return target && target.textContent.toLowerCase().includes(query);
        });
      if (match) {
        window.location.hash = match.getAttribute("href");
        input.value = "";
        input.blur();
      } else {
        input.setCustomValidity("No matching workspace section found.");
        input.reportValidity();
      }
    }
    input.addEventListener("input", () => input.setCustomValidity(""));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); goToMatch(); }
      if (event.key === "Escape") { input.value = ""; input.setCustomValidity(""); input.blur(); }
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeWorkspaceSearch, { once: true });
  } else {
    initializeWorkspaceSearch();
  }

  document.addEventListener("change", function (event) {
    const target = closestAction(event, "update-research-finding-status");
    if (target) window.updateResearchFindingStatus(target.dataset.findingId, target.value);
  });
})();
