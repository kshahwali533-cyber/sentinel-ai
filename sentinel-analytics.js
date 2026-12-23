(() => {
  "use strict";

  const INTERNAL_STORAGE_KEY = "sentinel-analytics-internal";

  function applyInternalTrafficPreference() {
    try {
      const url = new URL(window.location.href);
      const preference = url.searchParams.get("sentinel_internal");
      if (preference === "1") {
        window.localStorage.setItem(INTERNAL_STORAGE_KEY, "1");
      } else if (preference === "0") {
        window.localStorage.removeItem(INTERNAL_STORAGE_KEY);
      }
      if (preference === "1" || preference === "0") {
        url.searchParams.delete("sentinel_internal");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    } catch {}
  }

  applyInternalTrafficPreference();

  function isInternalTraffic() {
    try {
      return window.localStorage.getItem(INTERNAL_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  // Register the filter before Vercel's deferred insights script loads.
  if (typeof window.va !== "function") {
    window.va = function (...args) {
      (window.vaq = window.vaq || []).push(args);
    };
  }
  window.va("beforeSend", (event) => isInternalTraffic() ? null : event);

  const FEATURE_IDS = new Set([
    "home", "command-center", "features", "agent-security", "scanner", "analytics", "history",
    "monitoring", "intelligence", "research", "challenge-hub", "teams", "usage"
  ]);
  const IGNORED_ACTIONS = new Set([
    "sign-in-user", "sign-up-user", "sign-out-user",
    "toggle-password", "reset-password", "update-password", "toggle-navigation"
  ]);
  let sessionId = "";
  let fallbackSessionCounter = 0;

  function createSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return "s-" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    // Analytics identifier only (not an authentication token); keep a per-tab fallback
    // without using insecure pseudo-randomness when Web Crypto is unavailable.
    fallbackSessionCounter += 1;
    return "s-" + Date.now().toString(36) + "-" + fallbackSessionCounter.toString(36).padStart(8, "0");
  }

  function getSessionId() {
    if (sessionId) return sessionId;
    try {
      const stored = window.sessionStorage.getItem("sentinel-analytics-session");
      if (stored && /^[A-Za-z0-9_-]{16,64}$/.test(stored)) {
        sessionId = stored;
        return sessionId;
      }
    } catch {}
    sessionId = createSessionId();
    try { window.sessionStorage.setItem("sentinel-analytics-session", sessionId); } catch {}
    return sessionId;
  }

  function activeFeature() {
    const hash = window.location.hash.replace(/^#/, "");
    return FEATURE_IDS.has(hash) ? hash : "home";
  }

  function trackSentinelEvent(eventName, details = {}) {
    try {
      if (window.SENTINEL_RUNTIME_CONFIG?.isProduction !== true || isInternalTraffic()) return;
      const payload = {
        event_name: eventName,
        session_id: getSessionId(),
        path: window.location.pathname,
        feature: details.feature || activeFeature(),
        ...(details.action ? { action: details.action } : {})
      };
      const body = JSON.stringify(payload);
      fetch("/api/usage?view=event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
        credentials: "same-origin"
      }).catch(() => {});
    } catch (error) {
      console.warn("Sentinel product analytics unavailable:", error);
    }
  }

  window.trackSentinelEvent = trackSentinelEvent;

  const viewedFeatures = new Set();

  function recordSectionView(feature = activeFeature()) {
    if (!FEATURE_IDS.has(feature) || viewedFeatures.has(feature)) return;
    viewedFeatures.add(feature);
    trackSentinelEvent("section_view", { feature });
  }

  document.addEventListener("DOMContentLoaded", () => {
    trackSentinelEvent("page_view", { feature: activeFeature() });
    recordSectionView(activeFeature());

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            const feature = entry.target?.id;
            if (FEATURE_IDS.has(feature)) recordSectionView(feature);
          }
        }
      }, { threshold: [0.5] });
      document.querySelectorAll("section[id]").forEach((section) => observer.observe(section));
    }
  }, { once: true });

  window.addEventListener("hashchange", () => recordSectionView());

  document.addEventListener("click", (event) => {
    const control = event.target?.closest?.("button, a[href], [role='button']");
    if (!control) return;

    // Main navigation sits outside feature sections. Resolve its destination from
    // the hash so navigation clicks are attributed to the feature being opened,
    // not the previously active section (often "home").
    let linkedFeature = "";
    if (control.tagName === "A") {
      const href = control.getAttribute?.("href") || "";
      if (href.startsWith("#") && FEATURE_IDS.has(href.slice(1))) {
        linkedFeature = href.slice(1);
      }
    }

    const section = control.closest?.("section[id]");
    const sectionFeature = section && FEATURE_IDS.has(section.id) ? section.id : "";
    const feature = linkedFeature || sectionFeature || activeFeature();
    if (!FEATURE_IDS.has(feature)) return;

    // Prefer explicit, code-authored action labels. When a control has no
    // data-action, use its static DOM id; never collect visible text, input
    // values, URLs, or other user-provided content as an analytics label.
    const explicitAction = control.dataset?.action?.trim().toLowerCase();
    const staticControlId = control.id?.trim().toLowerCase();
    const candidateAction = explicitAction || staticControlId;
    if (IGNORED_ACTIONS.has(candidateAction)) return;
    const action = candidateAction && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(candidateAction)
      ? candidateAction
      : linkedFeature ? "navigation" : control.tagName === "A" ? "link" : "button";
    trackSentinelEvent("feature_action", { feature, action });
  }, true);
})();
