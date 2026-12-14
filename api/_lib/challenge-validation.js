import { isIP } from "node:net";

const TYPES = new Set(["ctf", "bug_bounty", "authorized_assessment", "code_review"]);
const SOURCE_STATUSES = new Set(["unknown", "active", "paused", "closed", "stale"]);
const WORKFLOW_STATUSES = new Set(["open", "researching", "report_ready", "submitted", "closed", "archived"]);
const RESULT_STATES = new Set(["VERIFIED", "REFUTED", "INCONCLUSIVE", "SOLVED"]);
const CONFIDENCE = new Set(["low", "medium", "high"]);
const NOTE_TYPES = new Set(["observation", "hypothesis", "test_plan", "conclusion", "remediation"]);
const EVIDENCE_TYPES = new Set(["text_excerpt", "file_reference", "hash", "screenshot_reference", "log_excerpt", "reproduction_step"]);

export function isSafeSnapshot(value, depth = 0) {
  if (depth > 5) return false;
  if (typeof value === "string") {
    return value.length <= 2000 &&
      !/(bearer\s|-----BEGIN[^-]*PRIVATE KEY-----|password\s*[:=]|api[_-]?key\s*[:=]|access_token|refresh_token|cookie\s*[:=]|authorization\s*[:=]|secret\s*[:=]|token\s*[:=])/i.test(value);
  }
  if (Array.isArray(value)) return value.length <= 100 && value.every((item) => isSafeSnapshot(item, depth + 1));
  if (!value || typeof value !== "object") return value == null || ["number", "boolean"].includes(typeof value);
  return Object.entries(value).length <= 100 && Object.entries(value).every(([key, item]) =>
    !/(password|secret|token|cookie|authorization|api[_-]?key|private[_-]?key)/i.test(key) &&
    isSafeSnapshot(item, depth + 1)
  );
}

export function boundedText(value, max, required = false) {
  if (typeof value !== "string") return required ? null : "";
  const text = value.trim();
  if (text.length > max || (required && !text)) return null;
  return text;
}

export function normalizeChallengeSourceUrl(value) {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password || url.hash ||
        url.search || isIP(hostname) || url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
        url.hostname.endsWith(".local") || url.hostname.endsWith(".internal")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeChallengeInput(body = {}) {
  const title = boundedText(body.title, 160, true);
  const description = boundedText(body.description, 10000);
  const sourceName = boundedText(body.sourceName, 120);
  const sourceUrl = normalizeChallengeSourceUrl(body.sourceUrl);
  const challengeType = TYPES.has(body.challengeType) ? body.challengeType : null;
  const sourceStatus = SOURCE_STATUSES.has(body.sourceStatus) ? body.sourceStatus : "unknown";
  const workflowStatus = WORKFLOW_STATUSES.has(body.workflowStatus) ? body.workflowStatus : "open";
  const confidence = CONFIDENCE.has(body.confidence) ? body.confidence : "low";

  if (!title || description === null || sourceName === null || sourceUrl === null || !challengeType || !isSafeSnapshot({ title, description })) return null;

  const sourceSnapshot = body.sourceSnapshot ?? {};
  const scopeSnapshot = body.scopeSnapshot ?? {};
  if (!sourceSnapshot || typeof sourceSnapshot !== "object" || Array.isArray(sourceSnapshot) ||
      !scopeSnapshot || typeof scopeSnapshot !== "object" || Array.isArray(scopeSnapshot) ||
      JSON.stringify(sourceSnapshot).length > 8000 || JSON.stringify(scopeSnapshot).length > 8000 ||
      !isSafeSnapshot(sourceSnapshot) || !isSafeSnapshot(scopeSnapshot)) return null;

  return {
    title, description, challenge_type: challengeType,
    source_name: sourceName, source_url: sourceUrl,
    source_status: sourceStatus, workflow_status: workflowStatus,
    confidence, source_snapshot: sourceSnapshot, scope_snapshot: scopeSnapshot
  };
}

export function normalizeChallengeNote(body = {}) {
  const content = boundedText(body.content, 10000, true);
  const noteType = NOTE_TYPES.has(body.noteType) ? body.noteType : "observation";
  const sourceReference = boundedText(body.sourceReference, 2048);
  if (!content || sourceReference === null || !isSafeSnapshot({ content, sourceReference })) return null;
  return { note_type: noteType, content, source_reference: sourceReference || null };
}

export function normalizeChallengeEvidence(body = {}) {
  const title = boundedText(body.title, 160, true);
  const description = boundedText(body.description, 5000);
  const contentReference = boundedText(body.contentReference, 512);
  const sha256 = body.sha256 == null || body.sha256 === "" ? null : String(body.sha256).trim();
  if (!title || description === null || contentReference === null ||
      !EVIDENCE_TYPES.has(body.evidenceType) ||
      !isSafeSnapshot({ title, description }) ||
      (sha256 !== null && !/^[a-f0-9]{64}$/i.test(sha256))) return null;
  const safeReference = contentReference || null;
  if (safeReference && (/^https?:\/\//i.test(safeReference) || !isSafeSnapshot({ reference: safeReference }))) return null;
  return {
    evidence_type: body.evidenceType,
    title, description,
    content_reference: safeReference,
    sha256: sha256 ? sha256.toLowerCase() : null
  };
}

export function normalizeChallengeResult(body = {}) {
  const resultState = RESULT_STATES.has(body.resultState) ? body.resultState : null;
  const limitations = boundedText(body.limitations, 5000);
  const remediation = boundedText(body.remediation, 5000);
  const acceptanceCriteria = boundedText(body.acceptanceCriteria, 3000);
  const evidenceIds = Array.isArray(body.evidenceIds) ? [...new Set(body.evidenceIds)] : [];
  if (!resultState || limitations === null || remediation === null || acceptanceCriteria === null || !isSafeSnapshot({ limitations, remediation, acceptanceCriteria }) ||
      evidenceIds.length > 20 || evidenceIds.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))) return null;
  if (["VERIFIED", "REFUTED"].includes(resultState) && (!evidenceIds.length || !limitations.trim())) return null;
  if (resultState === "SOLVED" && (!evidenceIds.length || !acceptanceCriteria.trim())) return null;
  return {
    result_state: resultState,
    limitations,
    remediation,
    acceptance_criteria: acceptanceCriteria,
    evidence_ids: evidenceIds
  };
}

export function isChallengeTableMissing(error) {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const message = error.message || "";
  return /research_challenges|research_challenge_notes|research_challenge_evidence|research_challenge_events/i.test(message) &&
    /(does not exist|not found|schema cache|could not find)/i.test(message);
}

export const challengeEnums = Object.freeze({
  types: [...TYPES],
  sourceStatuses: [...SOURCE_STATUSES],
  workflowStatuses: [...WORKFLOW_STATUSES],
  resultStates: [...RESULT_STATES],
  noteTypes: [...NOTE_TYPES],
  evidenceTypes: [...EVIDENCE_TYPES]
});
