"use strict";

(() => {
  const statusNode = document.getElementById("challengeHubStatus");
  const workspace = document.getElementById("challengeHubWorkspace");
  const listNode = document.getElementById("challengeHubList");
  if (!statusNode || !workspace || !listNode) return;

  const safeMode = window.SENTINEL_RUNTIME_CONFIG?.isProduction !== true;
  const supabaseUrl = window.SENTINEL_RUNTIME_CONFIG?.supabaseUrl || "https://vceqmqwszvisvxxbgbfs.supabase.co";
  const publishableKey = window.SENTINEL_RUNTIME_CONFIG?.supabasePublishableKey || "sb_publishable_t4A5zMUDFmPY4Q7bJA0tBA_nrCfe2RC";

  function escapeHTML(value) {
    return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function humanize(value) {
    return String(value ?? "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function setStatus(message, kind = "notice") {
    statusNode.className = kind;
    statusNode.textContent = message;
  }

  function setControlsDisabled(disabled) {
    workspace.querySelectorAll("input, textarea, select, button").forEach((node) => {
      node.disabled = disabled;
      if (disabled) node.setAttribute("aria-disabled", "true");
      else node.removeAttribute("aria-disabled");
    });
  }

  if (safeMode) {
    setStatus("Preview Safe Mode: Challenge Hub account and database actions are disabled here. Production is unchanged.");
    setControlsDisabled(true);
    return;
  }

  function sameOriginSupabaseFetch(input, init) {
    const supabaseOrigin = new URL(supabaseUrl).origin;
    const proxyPrefix = window.location.origin + "/__sentinel-supabase";
    const requestUrl = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    if (requestUrl.origin !== supabaseOrigin) return window.fetch(input, init);
    const proxied = proxyPrefix + requestUrl.pathname + requestUrl.search;
    return input instanceof Request
      ? window.fetch(new Request(proxied, input), init)
      : window.fetch(proxied, init);
  }

  if (!window.supabase?.createClient) {
    setStatus("Challenge Hub could not initialize the account service. Reload the page and try again.", "error");
    setControlsDisabled(true);
    return;
  }

  const client = window.supabase.createClient(supabaseUrl, publishableKey, {
    global: { fetch: sameOriginSupabaseFetch }
  });

  let currentData = { challenges: [], notes: [], evidence: [], events: [] };
  const aiReviews = Object.create(null);
  const scopeDrafts = Object.create(null);
  const evidenceDrafts = Object.create(null);
  // Cards are re-rendered after every saved action. Keep every unsaved card
  // field in memory so mobile users do not lose notes, outcomes, or source
  // review drafts when another action refreshes the workspace.
  const challengeDraftFields = [
    "[data-note-type]",
    "[data-note-content]",
    "[data-evidence-title]",
    "[data-evidence-description]",
    "[data-evidence-type]",
    "[data-evidence-reference]",
    "[data-evidence-hash]",
    "[data-result-state]",
    "[data-result-evidence]",
    "[data-result-limitations]",
    "[data-result-acceptance]",
    "[data-result-remediation]",
    "[data-source-status]",
    "[data-source-snapshot]",
    "[data-scope-rules]"
  ];

  function rememberChallengeDraft(card) {
    const id = card?.dataset.challengeCard;
    if (!id) return;
    const draft = evidenceDrafts[id] || (evidenceDrafts[id] = {});
    challengeDraftFields.forEach((selector) => {
      const field = card.querySelector(selector);
      if (field) draft[selector] = field.value;
    });
  }

  function restoreChallengeDrafts() {
    workspace.querySelectorAll("[data-challenge-card]").forEach((card) => {
      const draft = evidenceDrafts[card.dataset.challengeCard];
      if (!draft) return;
      challengeDraftFields.forEach((selector) => {
        const field = card.querySelector(selector);
        if (field && Object.prototype.hasOwnProperty.call(draft, selector)) {
          field.value = draft[selector];
        }
      });
    });
  }

  let busy = false;

  async function getAccessToken() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data?.session?.access_token || "";
  }

  async function apiRequest(payload) {
    const token = await getAccessToken();
    if (!token) throw new Error("Please sign in to use Challenge Hub.");
    const endpoint = payload ? "/api/research" : "/api/research?workspace=challenges";
    const response = await window.fetch(endpoint, {
      method: payload ? "POST" : "GET",
      headers: {
        ...(payload ? { "Content-Type": "application/json" } : {}),
        Authorization: "Bearer " + token
      },
      body: payload ? JSON.stringify(payload) : undefined
    });
    let data = {};
    try { data = await response.json(); } catch { throw new Error("Challenge Hub returned an unreadable response."); }
    if (!response.ok) {
      const error = new Error(data.error || "Challenge Hub request failed.");
      error.code = data.code || "";
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function render(data) {
    currentData = data;
    const challenges = Array.isArray(data.challenges) ? data.challenges : [];
    if (!challenges.length) {
      listNode.innerHTML = '<div class="message">No challenges yet. Add your first CTF, bug-bounty, authorized-assessment, or code-review record above.</div>';
      return;
    }

    listNode.innerHTML = challenges.map((item) => {
      const id = escapeHTML(item.id);
      const notes = (data.notes || []).filter((note) => note.challenge_id === item.id);
      const evidence = (data.evidence || []).filter((entry) => entry.challenge_id === item.id);
      const events = (data.events || []).filter((entry) => entry.challenge_id === item.id).slice(0, 5);
      const noteHTML = notes.slice(0, 5).map((note) =>
        '<li><strong>' + escapeHTML(humanize(note.note_type)) + '</strong> · ' + escapeHTML(note.content) + '</li>'
      ).join("") || "<li>No notes recorded.</li>";
      const evidenceHTML = evidence.map((entry) =>
        '<li><strong>' + escapeHTML(entry.title) + '</strong> · ' + escapeHTML(humanize(entry.evidence_type)) +
        (entry.sha256 ? ' · SHA-256 ' + escapeHTML(entry.sha256) : "") +
        '<small>Evidence ID: ' + escapeHTML(entry.id) + '</small><small>' +
        escapeHTML(entry.description || entry.content_reference || "") + '</small></li>'
      ).join("") || "<li>No evidence recorded.</li>";
      const eventHTML = events.map((event) =>
        '<li>' + escapeHTML(humanize(event.event_type)) + ' · ' + escapeHTML(new Date(event.created_at).toLocaleString()) + '</li>'
      ).join("") || "<li>No audit events yet.</li>";
      const scopeDraft = scopeDrafts[item.id];
      const scopeDraftHTML = scopeDraft ? (
        '<details class="challenge-scope-draft" open><summary>Extracted scope draft · human review required</summary>' +
        '<p><strong>Candidate assets:</strong> ' + escapeHTML((scopeDraft.in_scope_assets || scopeDraft.candidate_assets || []).map((asset) => asset.pattern || asset.url || asset.hostname).join(", ") || "None detected") + '</p>' +
        '<p><strong>Exclusions:</strong> ' + escapeHTML((scopeDraft.excluded_assets || []).map((asset) => asset.pattern || asset.url || asset.hostname).join(", ") || (scopeDraft.exclusion_lines || []).join(" | ") || "Not detected") + '</p>' +
        '<p><strong>Method mentions:</strong> ' + escapeHTML((scopeDraft.permitted_method_mentions || []).join(", ") || "No permitted methods detected") + '</p>' +
        '<p><strong>Prohibited methods:</strong> ' + escapeHTML((scopeDraft.prohibited_method_mentions || []).join(", ") || "None detected") + '</p>' +
        '<p><strong>Dates:</strong> ' + escapeHTML((scopeDraft.date_mentions || []).join(", ") || "None detected") + '</p>' +
        '<p><strong>Invalid dates:</strong> ' + escapeHTML((scopeDraft.invalid_date_mentions || []).join(", ") || "None detected") + '</p>' +
        '<ul>' + (scopeDraft.uncertainty || []).map((item) => '<li>' + escapeHTML(item) + '</li>').join("") + '</ul>' +
        '<p><strong>Not authorization:</strong> This draft is not saved, does not verify scope, and grants no permission.</p></details>'
      ) : "";
      const aiReview = aiReviews[item.id];
      const aiSteps = Array.isArray(aiReview?.assistant?.steps) ? aiReview.assistant.steps : [];
      const aiReviewHTML = aiReview ? (
        '<details class="challenge-ai-review" open><summary>AI Mentor review · ' +
        (aiReview.aiPowered ? "AI-powered" : "built-in fallback") + '</summary>' +
        '<p><strong>Assessment:</strong> ' + escapeHTML(aiReview.assistant.explanation) + '</p>' +
        '<p><strong>Why it matters:</strong> ' + escapeHTML(aiReview.assistant.why_it_matters) + '</p>' +
        '<p><strong>Defensive action:</strong> ' + escapeHTML(aiReview.assistant.defensive_action) + '</p>' +
        (aiSteps.length ? '<ol>' + aiSteps.map((step) => '<li>' + escapeHTML(step) + '</li>').join("") + '</ol>' : "") +
        '<p><strong>Verification:</strong> ' + escapeHTML(aiReview.assistant.verification) + '</p></details>'
      ) : "";

      return '<article class="challenge-card" data-challenge-card="' + id + '">' +
        '<div class="challenge-card-head"><div><span class="challenge-type">' + escapeHTML(humanize(item.challenge_type)) + '</span>' +
        '<h3>' + escapeHTML(item.title) + '</h3></div><span class="challenge-result">' + escapeHTML(humanize(item.result_state)) + '</span></div>' +
        '<p>' + escapeHTML(item.description || "No description supplied.") + '</p>' +
        '<div class="challenge-meta"><strong>Record type:</strong> ' + escapeHTML(humanize(item.challenge_type)) +
        ' · <strong>Program / source:</strong> ' + escapeHTML(item.source_name || "Not specified") +
        ' · <strong>Workflow:</strong> ' + escapeHTML(humanize(item.workflow_status)) +
        ' · <strong>Source status:</strong> ' + escapeHTML(humanize(item.source_status)) +
        ' · Last reviewed: ' + escapeHTML(item.source_checked_at ? new Date(item.source_checked_at).toLocaleString() : "Not reviewed") + '</div>' +
        (item.limitations ? '<p><strong>Limitations:</strong> ' + escapeHTML(item.limitations) + '</p>' : "") +
        (item.acceptance_criteria ? '<p><strong>Acceptance criteria:</strong> ' + escapeHTML(item.acceptance_criteria) + '</p>' : "") +
        (item.remediation ? '<p><strong>Remediation:</strong> ' + escapeHTML(item.remediation) + '</p>' : "") +
        (Array.isArray(item.result_evidence_ids) && item.result_evidence_ids.length ? '<p class="challenge-meta">Outcome evidence: ' + item.result_evidence_ids.map(escapeHTML).join(", ") + '</p>' : "") +
        (item.source_url ? '<p class="challenge-source">Official source: ' + escapeHTML(item.source_url) + '</p>' : "") +
        '<details><summary>Research notes (' + notes.length + ')</summary><ul>' + noteHTML + '</ul></details>' +
        '<details><summary>Evidence (' + evidence.length + ')</summary><ul>' + evidenceHTML + '</ul></details>' +
        '<details><summary>Recent audit events</summary><ul>' + eventHTML + '</ul></details>' +
        aiReviewHTML + scopeDraftHTML +
        '<div class="challenge-tools">' +
        '<div class="challenge-tool"><h4>Analyze official scope text</h4>' +
        '<p class="challenge-field-help">Paste official program rules or CTF scope. Sentinel extracts draft details only; a human must verify every item.</p>' +
        '<textarea data-scope-rules aria-label="Official rules and scope text" rows="4" maxlength="12000" placeholder="Paste official rules, in-scope assets, exclusions, allowed methods, dates, and disclosure terms."></textarea>' +
        '<button type="button" data-challenge-action="analyze-scope" data-id="' + id + '">Analyze scope draft</button></div>' +
        '<div class="challenge-tool"><h4>Add research note</h4>' +
        '<select data-note-type aria-label="Research note type"><option value="observation">Observation</option><option value="hypothesis">Hypothesis</option><option value="test_plan">Test plan</option><option value="conclusion">Conclusion</option><option value="remediation">Remediation</option></select>' +
        '<textarea data-note-content aria-label="Research note content" rows="2" maxlength="10000" placeholder="Record a research note"></textarea>' +
        '<button type="button" data-challenge-action="add-note" data-id="' + id + '">Save note</button></div>' +
        '<div class="challenge-tool challenge-evidence-tool"><div class="challenge-tool-heading"><h4>Add evidence</h4><span class="challenge-field-tag">Required: 2 fields</span></div>' +
        '<p class="challenge-field-help">Document what you observed. Keep the description factual and concise. Never include passwords, access tokens, or personal data.</p>' +
        '<label>Evidence title</label>' +
        '<input data-evidence-title aria-label="Evidence title" maxlength="160" placeholder="e.g. Authentication flow screenshot">' +
        '<label>Evidence description</label>' +
        '<textarea data-evidence-description aria-label="Evidence description" rows="3" maxlength="5000" placeholder="Describe what was observed and how it relates to this challenge."></textarea>' +
        '<details class="challenge-advanced"><summary>Advanced metadata <span>(optional)</span></summary>' +
        '<label>Evidence type</label>' +
        '<select data-evidence-type aria-label="Evidence type"><option value="text_excerpt">Text excerpt</option><option value="screenshot_reference">Screenshot reference</option><option value="log_excerpt">Log excerpt</option><option value="reproduction_step">Reproduction step</option><option value="file_reference">Private file reference</option><option value="hash">Hash</option></select>' +
        '<label>Internal reference</label>' +
        '<input data-evidence-reference aria-label="Internal evidence reference" maxlength="512" placeholder="Leave blank to generate automatically">' +
        '<label>SHA-256 hash</label>' +
        '<input data-evidence-hash aria-label="Evidence SHA-256 hash" maxlength="64" placeholder="Optional; leave blank if unavailable">' +
        '</details>' +
        '<button type="button" data-challenge-action="add-evidence" data-id="' + id + '">Add evidence</button></div>' +
        '<div class="challenge-tool"><h4>Set research outcome</h4>' +
        '<select data-result-state aria-label="Research outcome"><option value="INCONCLUSIVE">INCONCLUSIVE</option><option value="VERIFIED">VERIFIED</option><option value="REFUTED">REFUTED</option><option value="SOLVED">SOLVED</option></select>' +
        '<input data-result-evidence aria-label="Outcome evidence IDs" maxlength="800" placeholder="Evidence IDs, comma-separated">' +
        '<textarea data-result-limitations aria-label="Outcome limitations" rows="2" maxlength="5000" placeholder="Limitations (required for VERIFIED / REFUTED)"></textarea>' +
        '<textarea data-result-acceptance aria-label="Challenge acceptance criteria" rows="2" maxlength="3000" placeholder="Acceptance criteria (required for SOLVED)"></textarea>' +
        '<textarea data-result-remediation aria-label="Defensive remediation" rows="2" maxlength="5000" placeholder="Defensive remediation (optional)"></textarea>' +
        '<button type="button" data-challenge-action="set-result" data-id="' + id + '">Save outcome</button></div>' +
        '<div class="challenge-tool"><h4>Human source review</h4>' +
        '<select data-source-status aria-label="Reviewed source status"><option value="active">Active</option><option value="paused">Paused</option><option value="closed">Closed</option><option value="stale">Stale</option><option value="unknown">Unknown</option></select>' +
        '<textarea data-source-snapshot aria-label="Reviewed source rules and scope snapshot" rows="2" maxlength="8000" placeholder="Reviewed rules / scope snapshot as JSON"></textarea>' +
        '<button type="button" data-challenge-action="review-source" data-id="' + id + '">Record source review</button></div>' +
        '</div><div class="challenge-card-footer">' +
        '<small>AI review is manual and uses the existing Mentor quota only when configured; otherwise built-in guidance is used.</small>' +
        '<button class="secondary-button" type="button" data-challenge-action="mentor-review" data-id="' + id + '">Ask AI Mentor</button>' +
        '<button class="secondary-button" type="button" data-challenge-action="export" data-id="' + id + '">Download redacted report</button>' +
        '<button class="secondary-button" type="button" data-challenge-action="archive" data-id="' + id + '">Archive challenge</button></div>' +
        '</article>';
    }).join("");
    restoreChallengeDrafts();
  }

  async function load() {
    if (busy) return;
    busy = true;
    setStatus("Loading your private Challenge Hub…");
    try {
      const data = await apiRequest(null);
      render(data);
      setStatus("Challenge Hub is active. Analysis-only mode: no target or source traffic is sent.", "success");
      setControlsDisabled(false);
    } catch (error) {
      if (error.code === "feature_not_activated") {
        setStatus("Challenge Hub storage is temporarily unavailable because required private tables could not be found. No records were changed. Please retry later.");
        setControlsDisabled(true);
      } else if (error.status === 401) {
        setStatus("Sign in to use your private Challenge Hub.");
        setControlsDisabled(true);
      } else {
        setStatus(error.message || "Unable to load Challenge Hub.", "error");
        setControlsDisabled(true);
      }
    } finally {
      busy = false;
    }
  }

  async function runMentorReview(challengeId) {
    if (busy) return;
    const challenge = currentData.challenges.find((item) => item.id === challengeId);
    if (!challenge) return;
    busy = true;
    setControlsDisabled(true);
    setStatus("Sending this challenge summary to the existing AI Security Mentor…");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in to use AI Mentor.");
      const notes = (currentData.notes || []).filter((item) => item.challenge_id === challengeId).slice(0, 3);
      const evidence = (currentData.evidence || []).filter((item) => item.challenge_id === challengeId).slice(0, 3);
      const payload = {
        finding: challenge.title,
        severity: "Info",
        website: challenge.source_url || "https://challenge.invalid",
        status: "INFO",
        message: [
          "Challenge type: " + challenge.challenge_type,
          "Source status: " + challenge.source_status,
          "Workflow status: " + challenge.workflow_status,
          "Current result: " + challenge.result_state,
          "Description: " + (challenge.description || "Not provided.")
        ].join("\n").slice(0, 2000),
        fix: "Keep this review analysis-only. Do not send target traffic. CTF activity must remain in the official sandbox; any external bug-bounty or assessment work requires exact current written authorization.",
        evidence: {
          source: (challenge.source_name || "User-provided challenge").slice(0, 500),
          signal: (notes.map((item) => item.content).join(" | ") || "No research notes recorded.").slice(0, 500),
          observed: (evidence.map((item) => item.title + ": " + item.description).join(" | ") || "No evidence recorded.").slice(0, 500),
          expected: (challenge.acceptance_criteria || "Use only the official sandbox or exact current written scope; do not perform unapproved testing.").slice(0, 500)
        }
      };
      const response = await window.fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(payload)
      });
      let result = {};
      try { result = await response.json(); } catch { throw new Error("AI Mentor returned an unreadable response."); }
      if (!response.ok || !result.assistant) throw new Error(result.error || "AI Mentor could not review this challenge.");
      aiReviews[challengeId] = result;
      render(currentData);
      setStatus(result.aiPowered ? "AI Mentor review complete. No target traffic was sent." : "Built-in Mentor guidance is ready. No AI service or target traffic was used.", "success");
    } catch (error) {
      setStatus(error.message || "AI Mentor review failed.", "error");
    } finally {
      busy = false;
      setControlsDisabled(false);
    }
  }

  async function runAction(payload) {
    if (busy) return;
    busy = true;
    setStatus("Saving your Challenge Hub update…");
    try {
      await apiRequest(payload);
      setStatus("Saved. Refreshing your private workspace…", "success");
      busy = false;
      await load();
    } catch (error) {
      setStatus(error.message || "Challenge Hub action failed.", "error");
    } finally {
      busy = false;
    }
  }

  workspace.addEventListener("input", (event) => {
    if (event.target.matches(challengeDraftFields.join(","))) {
      rememberChallengeDraft(event.target.closest("[data-challenge-card]"));
    }
  });

  workspace.addEventListener("change", (event) => {
    if (event.target.matches(challengeDraftFields.join(","))) {
      rememberChallengeDraft(event.target.closest("[data-challenge-card]"));
    }
  });

  workspace.addEventListener("click", (event) => {
    const button = event.target.closest("[data-challenge-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.challengeAction;
    const card = button.closest("[data-challenge-card]");
    const id = button.dataset.id || card?.dataset.challengeCard;
    if (action === "create") {
      const title = workspace.querySelector("[data-create-title]").value;
      const description = workspace.querySelector("[data-create-description]").value;
      const challengeType = workspace.querySelector("[data-create-type]").value;
      const sourceName = workspace.querySelector("[data-create-source-name]").value;
      const sourceUrl = workspace.querySelector("[data-create-source-url]").value;
      void runAction({ action: "challenge_create", title, description, challengeType, sourceName, sourceUrl, sourceSnapshot: {}, scopeSnapshot: { mode: "analysis_only", review_required: true } });
      return;
    }
    if (!card || !id) return;
    if (action === "analyze-scope") {
      void (async () => {
        if (busy) return;
        busy = true; setControlsDisabled(true);
        setStatus("Analyzing supplied text. No source or target is contacted…");
        try {
          const result = await apiRequest({ action: "challenge_analyze_scope", challengeId: id, rulesText: card.querySelector("[data-scope-rules]").value });
          scopeDrafts[id] = result.analysis;
          render(currentData);
          setStatus("Scope draft extracted. Nothing was saved or authorized; review every item against the live official rules.", "success");
        } catch (error) { setStatus(error.message || "Scope draft analysis failed.", "error"); }
        finally { busy = false; setControlsDisabled(false); }
      })();
    } else if (action === "mentor-review") {
      void runMentorReview(id);
    } else if (action === "export") {
      void (async () => {
        try {
          const result = await apiRequest({ action: "challenge_export", challengeId: id });
          const blob = new Blob([JSON.stringify(result.report, null, 2)], { type: "application/json;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "sentinel-challenge-" + id.slice(0, 8) + ".json";
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1200);
          setStatus("Redacted report prepared. Private notes and raw evidence were excluded.", "success");
        } catch (error) {
          setStatus(error.message || "Unable to export the report.", "error");
        }
      })();
    } else if (action === "add-note") {
      void runAction({ action: "challenge_add_note", challengeId: id, noteType: card.querySelector("[data-note-type]").value, content: card.querySelector("[data-note-content]").value });
    } else if (action === "add-evidence") {
      void runAction({
        action: "challenge_add_evidence", challengeId: id,
        title: card.querySelector("[data-evidence-title]").value,
        evidenceType: card.querySelector("[data-evidence-type]").value,
        description: card.querySelector("[data-evidence-description]").value,
        contentReference: card.querySelector("[data-evidence-reference]").value.trim() ||
          ("Sentinel AI Challenge Hub · " + id.slice(0, 8) + " · Evidence " + new Date().toISOString()),
        sha256: card.querySelector("[data-evidence-hash]").value
      });
    } else if (action === "set-result") {
      const ids = card.querySelector("[data-result-evidence]").value.split(",").map((value) => value.trim()).filter(Boolean);
      void runAction({
        action: "challenge_set_result", challengeId: id,
        resultState: card.querySelector("[data-result-state]").value,
        evidenceIds: ids,
        limitations: card.querySelector("[data-result-limitations]").value,
        acceptanceCriteria: card.querySelector("[data-result-acceptance]").value,
        remediation: card.querySelector("[data-result-remediation]").value
      });
    } else if (action === "review-source") {
      let snapshot;
      try { snapshot = JSON.parse(card.querySelector("[data-source-snapshot]").value); }
      catch { setStatus("Source review snapshot must be valid JSON.", "error"); return; }
      void runAction({ action: "challenge_review_source", challengeId: id, sourceStatus: card.querySelector("[data-source-status]").value, sourceSnapshot: snapshot });
    } else if (action === "archive") {
      if (window.confirm("Archive this challenge? Its records will remain in your private audit history.")) {
        void runAction({ action: "challenge_archive", challengeId: id });
      }
    }
  });

  client.auth.onAuthStateChange((_event, session) => {
    if (session?.access_token) void load();
    else {
      listNode.textContent = "Sign in to load your private challenges.";
      setStatus("Sign in to use your private Challenge Hub.");
      setControlsDisabled(true);
    }
  });

  void client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (data?.session?.access_token) void load();
    else {
      setStatus("Sign in to use your private Challenge Hub.");
      setControlsDisabled(true);
    }
  }).catch(() => {
    setStatus("Unable to check your account session. Reload the page and try again.", "error");
    setControlsDisabled(true);
  });
})();
