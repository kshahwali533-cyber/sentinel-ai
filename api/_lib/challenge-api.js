import {
  normalizeChallengeInput,
  normalizeChallengeNote,
  normalizeChallengeEvidence,
  normalizeChallengeResult,
  isChallengeTableMissing
} from "./challenge-validation.js";
import { isWithinJsonBodyLimit } from "./request-size.js";
import { analyzeChallengeScopeText } from "./challenge-scope-draft.js";

function send(res, status, body) {
  return res.status(status).json(body);
}

function isValidId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function ensureOwnedChallenge(supabaseAdmin, id, userId) {
  return supabaseAdmin.from("research_challenges")
    .select("id,owner_user_id,workflow_status,source_url")
    .eq("id", id).eq("owner_user_id", userId).maybeSingle();
}

async function recordEvent(supabaseAdmin, { challengeId, userId, eventType, details = {} }) {
  const { error } = await supabaseAdmin.from("research_challenge_events").insert({
    challenge_id: challengeId,
    owner_user_id: userId,
    actor_user_id: userId,
    event_type: eventType,
    details
  });
  if (error) {
    const failure = new Error("Challenge Hub action could not be fully audited.");
    failure.code = "CHALLENGE_AUDIT_WRITE_FAILED";
    throw failure;
  }
}

function unavailable(res) {
  return send(res, 503, {
    code: "feature_not_activated",
    error: "Challenge Hub storage is unavailable because required private tables could not be found. No data was changed."
  });
}

export async function handleChallengeRequest(req, res, user, supabaseAdmin, bodyOverride) {
  if (!supabaseAdmin) return send(res, 503, { error: "Research workspace is not configured." });
  if (!user) return send(res, 401, { error: "Please sign in to use the research workspace." });
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }
  if (req.method === "POST" && req.body != null && !isWithinJsonBodyLimit(req.body, 32768)) {
    return send(res, 413, { error: "Challenge request is too large." });
  }

  try {
    if (req.method === "GET") {
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .select("id,title,description,challenge_type,source_name,source_url,source_status,source_checked_at,authorization_case_id,workflow_status,result_state,confidence,limitations,remediation,acceptance_criteria,result_evidence_ids,created_at,updated_at,archived_at")
        .eq("owner_user_id", user.id)
        .neq("workflow_status", "archived")
        .order("updated_at", { ascending: false }).limit(100);
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      const challengeIds = (data || []).map((item) => item.id);
      if (!challengeIds.length) return send(res, 200, { challenges: [], notes: [], evidence: [], events: [], mode: "analysis_only" });
      const [notes, evidence, events] = await Promise.all([
        supabaseAdmin.from("research_challenge_notes")
          .select("id,challenge_id,note_type,content,source_reference,created_at")
          .eq("owner_user_id", user.id).in("challenge_id", challengeIds)
          .order("created_at", { ascending: false }).limit(500),
        supabaseAdmin.from("research_challenge_evidence")
          .select("id,challenge_id,evidence_type,title,description,content_reference,sha256,created_at")
          .eq("owner_user_id", user.id).in("challenge_id", challengeIds)
          .order("created_at", { ascending: false }).limit(500),
        supabaseAdmin.from("research_challenge_events")
          .select("id,challenge_id,event_type,details,created_at")
          .eq("owner_user_id", user.id).in("challenge_id", challengeIds)
          .order("created_at", { ascending: false }).limit(1000)
      ]);
      const childFailure = [notes.error, evidence.error, events.error].find(Boolean);
      if (isChallengeTableMissing(childFailure)) return unavailable(res);
      if (childFailure) throw childFailure;
      return send(res, 200, {
        challenges: data || [], notes: notes.data || [],
        evidence: evidence.data || [], events: events.data || [],
        mode: "analysis_only"
      });
    }

    const body = bodyOverride || (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {});
    const action = body.action;

    if (action === "challenge_create") {
      const record = normalizeChallengeInput(body);
      if (!record) return send(res, 400, { error: "Check the challenge title, type, source URL, and bounded source/scope notes." });
      let authorizationCaseId = null;
      if (body.authorizationCaseId != null && body.authorizationCaseId !== "") {
        if (!isValidId(body.authorizationCaseId)) return send(res, 400, { error: "Choose a valid authorization case." });
        const { data: linkedCase, error: linkedCaseError } = await supabaseAdmin.from("research_cases")
          .select("id").eq("id", body.authorizationCaseId).eq("owner_user_id", user.id).maybeSingle();
        if (linkedCaseError) throw linkedCaseError;
        if (!linkedCase) return send(res, 404, { error: "The linked authorization case was not found in your account." });
        authorizationCaseId = linkedCase.id;
      }
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .insert({
          ...record,
          authorization_case_id: authorizationCaseId,
          owner_user_id: user.id,
          source_status: "unknown",
          workflow_status: "open",
          result_state: "INCONCLUSIVE",
          confidence: "low"
        })
        .select("id,title,challenge_type,source_name,source_url,source_status,workflow_status,result_state,confidence,created_at")
        .single();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      await recordEvent(supabaseAdmin, { challengeId: data.id, userId: user.id, eventType: "challenge.created", details: { challenge_type: data.challenge_type } });
      return send(res, 201, { challenge: data, mode: "analysis_only" });
    }

    if (!isValidId(body.challengeId)) return send(res, 400, { error: "Choose a valid challenge." });
    const { data: owned, error: ownerError } = await ensureOwnedChallenge(supabaseAdmin, body.challengeId, user.id);
    if (isChallengeTableMissing(ownerError)) return unavailable(res);
    if (ownerError) throw ownerError;
    if (!owned) return send(res, 404, { error: "Challenge not found." });
    if (owned.workflow_status === "archived" && action !== "challenge_archive") return send(res, 409, { error: "Archived challenges are read-only." });

    if (action === "challenge_analyze_scope") {
      const analysis = analyzeChallengeScopeText(body.rulesText);
      if (!analysis) return send(res, 400, { error: "Paste up to 12,000 characters of official rules or scope text." });
      return send(res, 200, { analysis, persisted: false, target_traffic_sent: false });
    }

    if (action === "challenge_export") {
      const { data: challenge, error } = await supabaseAdmin.from("research_challenges")
        .select("id,title,description,challenge_type,source_name,source_url,source_status,source_checked_at,source_snapshot,scope_snapshot,workflow_status,result_state,confidence,limitations,remediation,acceptance_criteria,result_evidence_ids,created_at,updated_at")
        .eq("id", owned.id).eq("owner_user_id", user.id).maybeSingle();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      if (!challenge) return send(res, 404, { error: "Challenge not found." });
      const report = {
        format: "sentinel-ai-challenge-report-v1",
        generated_at: new Date().toISOString(),
        challenge,
        privacy: {
          private_notes_included: false,
          raw_evidence_included: false,
          audit_events_included: false,
          evidence_reference_ids_included: true
        }
      };
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.report_exported" });
      return send(res, 200, { report });
    }

    if (action === "challenge_update") {
      const record = normalizeChallengeInput({
        title: body.title,
        description: body.description,
        challengeType: body.challengeType,
        sourceName: body.sourceName,
        sourceUrl: body.sourceUrl,
        sourceStatus: body.sourceStatus,
        workflowStatus: body.workflowStatus,
        sourceSnapshot: body.sourceSnapshot,
        scopeSnapshot: body.scopeSnapshot,
        confidence: body.confidence
      });
      if (!record) return send(res, 400, { error: "Check the updated challenge fields." });
      if (body.workflowStatus === "archived") return send(res, 400, { error: "Use the archive action to archive a challenge." });
      const patch = {
        title: record.title, description: record.description, challenge_type: record.challenge_type,
        source_name: record.source_name, source_url: record.source_url,
        workflow_status: record.workflow_status, scope_snapshot: record.scope_snapshot,
        confidence: record.confidence, updated_at: new Date().toISOString()
      };
      if (record.source_url !== (owned.source_url || "")) {
        patch.source_status = "unknown";
        patch.source_snapshot = {};
        patch.source_checked_at = null;
      }
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .update(patch).eq("id", owned.id).eq("owner_user_id", user.id)
        .select("id,title,workflow_status,source_status,result_state,updated_at").maybeSingle();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Challenge not found." });
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.updated" });
      return send(res, 200, { challenge: data });
    }

    if (action === "challenge_add_note") {
      const note = normalizeChallengeNote(body);
      if (!note) return send(res, 400, { error: "Enter a valid note under 10,000 characters." });
      const { data, error } = await supabaseAdmin.from("research_challenge_notes")
        .insert({ ...note, challenge_id: owned.id, owner_user_id: user.id })
        .select("id,challenge_id,note_type,content,source_reference,created_at").single();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.note_added", details: { note_type: note.note_type } });
      return send(res, 201, { note: data });
    }

    if (action === "challenge_add_evidence") {
      const evidence = normalizeChallengeEvidence(body);
      if (!evidence) return send(res, 400, { error: "Evidence is invalid or contains a prohibited secret-like reference." });
      const { data, error } = await supabaseAdmin.from("research_challenge_evidence")
        .insert({ ...evidence, challenge_id: owned.id, owner_user_id: user.id })
        .select("id,challenge_id,evidence_type,title,description,content_reference,sha256,created_at").single();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.evidence_added", details: { evidence_type: evidence.evidence_type } });
      return send(res, 201, { evidence: data });
    }

    if (action === "challenge_set_result") {
      const result = normalizeChallengeResult(body);
      if (!result) return send(res, 400, { error: "The selected result needs valid evidence and the required limitations or acceptance criteria." });
      if (result.evidence_ids.length) {
        const { data: evidence, error } = await supabaseAdmin.from("research_challenge_evidence")
          .select("id").eq("challenge_id", owned.id).eq("owner_user_id", user.id).in("id", result.evidence_ids);
        if (isChallengeTableMissing(error)) return unavailable(res);
        if (error) throw error;
        if ((evidence || []).length !== result.evidence_ids.length) {
          return send(res, 400, { error: "Every result evidence reference must belong to this challenge." });
        }
      }
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .update({
          result_state: result.result_state,
          limitations: result.limitations,
          remediation: result.remediation,
          acceptance_criteria: result.acceptance_criteria,
          result_evidence_ids: result.evidence_ids,
          updated_at: new Date().toISOString()
        })
        .eq("id", owned.id).eq("owner_user_id", user.id)
        .select("id,result_state,limitations,remediation,acceptance_criteria,updated_at").maybeSingle();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Challenge not found." });
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.result_set", details: { result_state: result.result_state, evidence_count: result.evidence_ids.length } });
      return send(res, 200, { challenge: data });
    }

    if (action === "challenge_review_source") {
      const sourceStatus = ["active", "paused", "closed", "stale", "unknown"].includes(body.sourceStatus) ? body.sourceStatus : null;
      const snapshot = body.sourceSnapshot;
      if (!owned.source_url) return send(res, 400, { error: "Add an official HTTPS source URL before recording a source review." });
      if (!sourceStatus || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || JSON.stringify(snapshot).length > 8000 || !normalizeChallengeInput({ title: "Source review", challengeType: "ctf", sourceSnapshot: snapshot })) {
        return send(res, 400, { error: "Provide a bounded, human-reviewed source snapshot and valid source status." });
      }
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .update({
          source_status: sourceStatus,
          source_snapshot: snapshot,
          source_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", owned.id).eq("owner_user_id", user.id)
        .select("id,source_status,source_checked_at").maybeSingle();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Challenge not found." });
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.source_reviewed", details: { source_status: sourceStatus } });
      return send(res, 200, { challenge: data, source_fetch_performed: false });
    }

    if (action === "challenge_archive") {
      const { data, error } = await supabaseAdmin.from("research_challenges")
        .update({ workflow_status: "archived", archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", owned.id).eq("owner_user_id", user.id)
        .select("id,workflow_status,archived_at").maybeSingle();
      if (isChallengeTableMissing(error)) return unavailable(res);
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Challenge not found." });
      await recordEvent(supabaseAdmin, { challengeId: owned.id, userId: user.id, eventType: "challenge.archived" });
      return send(res, 200, { challenge: data });
    }

    return send(res, 400, { error: "Unsupported Challenge Hub action." });
  } catch (error) {
    console.error("Sentinel Challenge Hub API error:", error);
    if (error?.code === "CHALLENGE_AUDIT_WRITE_FAILED") {
      return send(res, 503, { error: "The challenge action may have been saved, but its audit event could not be recorded. Reload before retrying." });
    }
    if (isChallengeTableMissing(error)) return unavailable(res);
    return send(res, 500, { error: "Unable to process this Challenge Hub request safely." });
  }
}
