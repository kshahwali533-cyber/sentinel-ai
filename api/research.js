import { createSupabaseAdmin } from "./_lib/supabase-admin.js";
import { createResearchPlanFingerprint } from "./_lib/research-plan-hash.js";
import { evaluateResearchScope } from "./_lib/research-scope-gate.js";
import { recordResearchCaseEvent } from "./_lib/research-case-events.js";
import { loadResearchCaseWorkspace } from "./_lib/research-access.js";
import {
  normalizeResearchText as textField,
  isValidResearchId as validId,
  sanitizeResearchAssetUrl,
  normalizeResearchEndpointPath as normalizeEndpointPath,
  normalizeResearchEvidence as normalizeEvidence
} from "./_lib/research-validation.js";
import { isWithinJsonBodyLimit } from "./_lib/request-size.js";
import { handleChallengeRequest } from "./_lib/challenge-api.js";

// Bound incoming JSON before route-specific work.
export const config = { api: { bodyParser: { sizeLimit: "128kb" } } };

const supabaseAdmin = createSupabaseAdmin();

const FINDING_SELECT =
  "id,project_id,site_id,asset_hostname,asset_url,title,severity,status,endpoint_path,description,impact,remediation,evidence,discovered_at,created_at,updated_at";

function send(res, status, body) {
  return res.status(status).json(body);
}

async function getUser(req, admin = supabaseAdmin) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token || !admin) return null;
  const supabaseAdmin = admin;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return data.user;
}

export function createResearchHandler({ supabaseAdmin = createSupabaseAdmin() } = {}) {
  return async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!supabaseAdmin) return send(res, 503, { error: "Research workspace is not configured." });
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }


  if (req.method === "POST" && req.body != null && !isWithinJsonBodyLimit(req.body, 65536)) {
    return send(res, 413, { error: "Research request is too large. Reduce the supplied description or evidence." });
  }
  try {
    const user = await getUser(req, supabaseAdmin);
    if (!user) return send(res, 401, { error: "Please sign in to use the research workspace." });

    if (req.method === "GET" && req.query?.workspace === "challenges") {
      return handleChallengeRequest(req, res, user, supabaseAdmin);
    }

    if (req.method === "GET") {
      const [projects, assets, findings, notes, caseWorkspace] = await Promise.all([
        supabaseAdmin.from("research_projects")
          .select("id,name,description,status,created_at,updated_at")
          .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
        supabaseAdmin.from("monitoring_sites")
          .select("id,url,hostname,status,verified_at")
          .eq("user_id", user.id).not("verified_at", "is", null)
          .order("created_at", { ascending: false }).limit(50),
        supabaseAdmin.from("research_findings")
          .select(FINDING_SELECT)
          .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
        supabaseAdmin.from("research_notes")
          .select("id,finding_id,project_id,content,created_at")
          .eq("user_id", user.id).order("created_at", { ascending: false }).limit(200),
        loadResearchCaseWorkspace(supabaseAdmin, user.id)
      ]);
      const failure = [projects.error, assets.error, findings.error, notes.error].find(Boolean);
      if (failure) throw failure;
      const verifiedAssets = (assets.data || []).map((asset) => ({
        id: asset.id,
        hostname: asset.hostname,
        url: sanitizeResearchAssetUrl(asset.url),
        status: asset.status,
        verified_at: asset.verified_at
      })).filter((asset) => asset.url);
      return send(res, 200, {
        projects: projects.data || [],
        verified_assets: verifiedAssets,
        findings: findings.data || [],
        notes: notes.data || [],
        ...caseWorkspace
      });
    }

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const action = req.query?.__action === "check_scope" ? "check_scope" : body.action;

    if (typeof action === "string" && action.startsWith("challenge_")) {
      return handleChallengeRequest(req, res, user, supabaseAdmin, body);
    }

    if (action === "check_scope") {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return send(res, 405, { error: "Method not allowed." });
      }
      const plan = createResearchPlanFingerprint({
        caseId: body.caseId,
        targetUrl: body.targetUrl,
        method: body.method,
        testCategory: body.testCategory
      });
      if (!plan) return send(res, 400, { error: "The proposed plan is invalid. Use an exact HTTPS URL without query strings or fragments." });

      const { data: authorizationRecord, error: caseError } = await supabaseAdmin
        .from("research_cases")
        .select("id,owner_user_id,authorization_status,authorized_assets,allowed_methods,allowed_test_categories,excluded_methods,scope_starts_at,scope_expires_at")
        .eq("id", plan.case_id)
        .eq("owner_user_id", user.id)
        .maybeSingle();
      if (caseError) return send(res, 503, { error: "Unable to verify the case authorization record." });
      if (!authorizationRecord) return send(res, 404, { error: "Research case not found." });

      const { data: planApproval, error: approvalError } = await supabaseAdmin
        .from("research_case_approvals")
        .select("case_id,plan_hash,target_origin,target_path,method,test_category,status,reviewer_user_id,approved_at,expires_at")
        .eq("case_id", plan.case_id)
        .eq("plan_hash", plan.plan_hash)
        .maybeSingle();
      if (approvalError) return send(res, 503, { error: "Unable to verify the human approval record." });

      // A plan approval is valid only while its assigned reviewer remains active.
      // If the reviewer assignment is revoked, fail closed before returning a scope decision.
      if (planApproval) {
        const { data: activeReviewer, error: reviewerError } = await supabaseAdmin
          .from("research_case_reviewers")
          .select("case_id")
          .eq("case_id", plan.case_id)
          .eq("reviewer_user_id", planApproval.reviewer_user_id)
          .eq("status", "active")
          .maybeSingle();
        if (reviewerError) return send(res, 503, { error: "Unable to verify the assigned reviewer." });
        if (!activeReviewer) {
          return send(res, 403, {
            allowed: false,
            reason: "reviewer_assignment_inactive",
            decision_only: true
          });
        }
      }

      const decision = evaluateResearchScope({
        authorizationRecord,
        planApproval,
        targetUrl: body.targetUrl,
        method: body.method,
        testCategory: body.testCategory,
        trustedPlanHash: plan.plan_hash,
        now: Date.now()
      });
      // Decision only: this action never sends traffic to the target.
      return send(res, decision.allowed ? 200 : 403, {
        allowed: decision.allowed,
        reason: decision.reason,
        decision_only: true
      });
    }

    if (action === "create_case") {
      const title = textField(body.title, 160, true);
      const description = textField(body.description, 5000);
      const authorizationReference = textField(body.authorizationReference, 500, true);
      const assets = Array.isArray(body.authorizedAssets) ? body.authorizedAssets : [];
      const evidence = Array.isArray(body.authorizationEvidence) ? body.authorizationEvidence : [];
      const methods = Array.isArray(body.allowedMethods) ? body.allowedMethods : [];
      const categories = Array.isArray(body.allowedTestCategories) ? body.allowedTestCategories : [];
      const starts = Date.parse(body.scopeStartsAt);
      const expires = Date.parse(body.scopeExpiresAt);
      const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
      const validAssets = assets.length > 0 && assets.length <= 10 && assets.every((asset) => {
        if (!asset || typeof asset !== "object" || typeof asset.origin !== "string" ||
            !Array.isArray(asset.paths) || asset.paths.length < 1 || asset.paths.length > 30 ||
            !Array.isArray(asset.excluded_paths ?? [])) return false;
        try {
          const url = new URL(asset.origin);
          return url.protocol === "https:" && !url.username && !url.password &&
            !url.search && !url.hash && url.pathname === "/" &&
            asset.paths.every((path) => typeof path === "string" && path.startsWith("/") &&
              !path.startsWith("//") && !path.includes("..") && path.length <= 1024) &&
            (asset.excluded_paths ?? []).every((path) => typeof path === "string" &&
              path.startsWith("/") && !path.startsWith("//") && !path.includes("..") && path.length <= 1024);
        } catch { return false; }
      });
      if (!title || description === null || !authorizationReference ||
          evidence.length < 1 || evidence.length > 10 ||
          !evidence.every((item) => item && typeof item === "object" &&
            typeof item.label === "string" && item.label.trim().length >= 1 && item.label.trim().length <= 120 &&
            typeof item.reference === "string" && item.reference.trim().length >= 1 && item.reference.trim().length <= 500) ||
          !validAssets || methods.length < 1 || methods.some((m) => !safeMethods.has(m)) ||
          categories.length < 1 || categories.length > 10 ||
          categories.some((x) => typeof x !== "string" || !x.trim() || x.length > 80) ||
          !Number.isFinite(starts) || !Number.isFinite(expires) || expires <= starts ||
          expires - starts > 31 * 24 * 60 * 60 * 1000) {
        return send(res, 400, { error: "Provide written authorization evidence, HTTPS assets, safe methods, categories, and a scope window of no more than 31 days." });
      }
      const { data, error } = await supabaseAdmin.rpc("create_research_case_with_event", {
        p_actor_user_id: user.id,
        p_case: {
          title, description, authorization_reference: authorizationReference,
          authorization_evidence: evidence, authorized_assets: assets,
          allowed_methods: [...new Set(methods)],
          allowed_test_categories: [...new Set(categories)],
          excluded_methods: [], scope_starts_at: new Date(starts).toISOString(),
          scope_expires_at: new Date(expires).toISOString()
        }
      });
      if (error) throw error;
      return send(res, 201, { case: data });
    }

    if (action === "revoke_case_authorization") {
      if (!validId(body.caseId)) return send(res, 400, { error: "Choose a valid authorization case." });
      const { data, error } = await supabaseAdmin.rpc("revoke_research_case_with_event", {
        p_case_id: body.caseId, p_actor_user_id: user.id
      });
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Active authorization case not found." });
      return send(res, 200, data);
    }

    if (action === "assign_reviewer") {
      if (!validId(body.caseId) || !validId(body.reviewerUserId) || body.reviewerUserId === user.id) {
        return send(res, 400, { error: "Choose a valid case and a different reviewer account." });
      }
      const reviewer = await supabaseAdmin.auth.admin.getUserById(body.reviewerUserId);
      if (reviewer.error || !reviewer.data?.user?.id) return send(res, 404, { error: "Reviewer account not found." });
      const { data, error } = await supabaseAdmin.rpc("assign_research_reviewer_with_event", {
        p_case_id: body.caseId, p_actor_user_id: user.id, p_reviewer_user_id: body.reviewerUserId
      });
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Research case not found." });
      return send(res, 200, { assigned: true, assignment: data });
    }

    if (action === "revoke_reviewer") {
      if (!validId(body.caseId) || !validId(body.reviewerUserId)) {
        return send(res, 400, { error: "Choose a valid case and reviewer account." });
      }
      const { data, error } = await supabaseAdmin.rpc("revoke_research_reviewer_with_event", {
        p_case_id: body.caseId, p_actor_user_id: user.id, p_reviewer_user_id: body.reviewerUserId
      });
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Active reviewer assignment not found." });
      return send(res, 200, { assignment: data, revoked_approvals: data.revoked_approvals });
    }

    if (action === "submit_case_for_review") {
      if (!validId(body.caseId)) return send(res, 400, { error: "Choose a valid research case." });
      const { data, error } = await supabaseAdmin.rpc("submit_research_case_for_review_with_event", {
        p_case_id: body.caseId, p_actor_user_id: user.id
      });
      if (error?.code === "42501") return send(res, 403, { error: "Assign an independent active reviewer before submitting this case." });
      if (error) throw error;
      if (!data) return send(res, 409, { error: "Case cannot be submitted in its current state." });
      return send(res, 200, { case: data });
    }

    if (action === "review_case") {
      if (!validId(body.caseId) || !["authorized", "rejected"].includes(body.decision)) {
        return send(res, 400, { error: "Choose a case and an authorized/rejected decision." });
      }
      const { data, error } = await supabaseAdmin.rpc("review_research_case_with_event", {
        p_case_id: body.caseId, p_actor_user_id: user.id, p_decision: body.decision
      });
      if (error?.code === "42501") return send(res, 403, { error: "Only an assigned independent reviewer can review this case." });
      if (error?.message?.includes("RESEARCH_AUTHORIZATION_EVIDENCE_INCOMPLETE")) {
        return send(res, 400, { error: "Authorization evidence and a valid future scope window are required." });
      }
      if (error) throw error;
      if (!data) return send(res, 409, { error: "Case is not awaiting review or its state changed." });
      return send(res, 200, { case: data });
    }

    if (action === "request_plan_approval") {
      const plan = createResearchPlanFingerprint({
        caseId: body.caseId, targetUrl: body.targetUrl, method: body.method, testCategory: body.testCategory
      });
      if (!plan) return send(res, 400, { error: "The proposed plan is invalid." });
      if (!["GET", "HEAD", "OPTIONS"].includes(plan.method)) {
        return send(res, 403, { error: "Only safe read-only methods are supported." });
      }
      const { data, error } = await supabaseAdmin.rpc("request_research_plan_approval_with_event", {
        p_case_id: plan.case_id, p_actor_user_id: user.id, p_plan_hash: plan.plan_hash,
        p_target_origin: plan.target_origin, p_target_path: plan.target_path,
        p_method: plan.method, p_test_category: plan.test_category
      });
      if (error?.code === "42501") return send(res, 403, { error: "Only a currently authorized case with an independent active reviewer can request approval." });
      if (error) throw error;
      return send(res, 201, { approval: data });
    }

    if (action === "decide_plan_approval") {
      if (!validId(body.approvalId) || !["approved", "rejected"].includes(body.decision)) {
        return send(res, 400, { error: "Choose a valid approval and decision." });
      }
      const notes = textField(body.notes, 3000);
      if (notes === null) return send(res, 400, { error: "Reviewer notes must be under 3,000 characters." });
      const { data, error } = await supabaseAdmin.rpc("decide_research_plan_approval_with_event", {
        p_approval_id: body.approvalId, p_actor_user_id: user.id,
        p_decision: body.decision, p_notes: notes || ""
      });
      if (error?.code === "42501") return send(res, 403, { error: "Only the assigned active reviewer for a currently authorized case can decide this plan." });
      if (error) throw error;
      if (!data) return send(res, 409, { error: "Pending approval not found or already processed." });
      return send(res, 200, { approval: data });
    }

    if (action === "revoke_plan_approval") {
      if (!validId(body.approvalId)) return send(res, 400, { error: "Choose a valid plan approval." });
      const notes = body.notes === undefined
        ? "Approval revoked by the assigned reviewer."
        : textField(body.notes, 3000);
      if (notes === null) return send(res, 400, { error: "Reviewer notes must be under 3,000 characters." });
      const { data, error } = await supabaseAdmin.rpc("revoke_research_plan_approval_with_event", {
        p_approval_id: body.approvalId, p_actor_user_id: user.id, p_notes: notes
      });
      if (error?.code === "42501") return send(res, 403, { error: "Only the assigned active reviewer can revoke this plan approval." });
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Active approved plan not found for this reviewer." });
      return send(res, 200, { approval: data });
    }

    if (action === "create_project") {
      const name = textField(body.name, 120, true);
      const description = textField(body.description, 1000);
      if (name === null || description === null) return send(res, 400, { error: "Enter a project name and a description under 1,000 characters." });

      const { count, error: countError } = await supabaseAdmin.from("research_projects")
        .select("id", { count: "exact", head: true }).eq("user_id", user.id);
      if (countError) throw countError;
      if ((count || 0) >= 20) return send(res, 429, { error: "The beta limit is 20 research projects per account." });

      const { data, error } = await supabaseAdmin.from("research_projects")
        .insert({ user_id: user.id, name, description })
        .select("id,name,description,status,created_at,updated_at").single();
      if (error?.code === "23505") return send(res, 409, { error: "A project with this name already exists." });
      if (error) throw error;
      return send(res, 201, { project: data });
    }

    if (action === "set_project_status") {
      if (!validId(body.projectId) || !["active", "archived"].includes(body.status)) {
        return send(res, 400, { error: "Choose a valid project and status." });
      }
      const { data, error } = await supabaseAdmin.from("research_projects")
        .update({ status: body.status, updated_at: new Date().toISOString() })
        .eq("id", body.projectId).eq("user_id", user.id)
        .select("id,name,status").maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Research project not found." });
      return send(res, 200, { project: data });
    }

    if (action === "delete_project") {
      if (!validId(body.projectId)) return send(res, 400, { error: "Choose a valid project." });
      const { data, error } = await supabaseAdmin.from("research_projects")
        .delete().eq("id", body.projectId).eq("user_id", user.id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Research project not found." });
      return send(res, 200, { deleted: true });
    }

    if (action === "create_finding") {
      if (!validId(body.projectId) || !validId(body.assetId)) {
        return send(res, 400, { error: "Select a research project and a verified website asset." });
      }
      const title = textField(body.title, 160, true);
      const description = textField(body.description, 5000, true);
      const impact = textField(body.impact, 3000);
      const remediation = textField(body.remediation, 3000);
      const severity = ["critical", "high", "medium", "low", "info"].includes(body.severity) ? body.severity : null;
      const evidence = normalizeEvidence(body.evidence);
      if (title === null || description === null || impact === null || remediation === null || !severity || evidence === null) {
        return send(res, 400, { error: "Check the finding title, description, severity, impact, remediation, and evidence fields." });
      }

      const [{ data: project, error: projectError }, { data: asset, error: assetError }] = await Promise.all([
        supabaseAdmin.from("research_projects").select("id")
          .eq("id", body.projectId).eq("user_id", user.id).eq("status", "active").maybeSingle(),
        supabaseAdmin.from("monitoring_sites").select("id,url,hostname,verified_at")
          .eq("id", body.assetId).eq("user_id", user.id).not("verified_at", "is", null).maybeSingle()
      ]);
      if (projectError || assetError) throw projectError || assetError;
      if (!project) return send(res, 404, { error: "Active research project not found." });
      if (!asset) return send(res, 403, { error: "Only a domain verified in your Monitoring workspace can be used as a research asset." });

      const endpointPath = normalizeEndpointPath(body.endpointPath, asset.url);
      const assetUrl = sanitizeResearchAssetUrl(asset.url);
      if (!endpointPath || !assetUrl) return send(res, 400, { error: "Endpoint must be a path on the verified HTTPS domain, such as /account/profile." });

      const { count: findingCount, error: findingCountError } = await supabaseAdmin.from("research_findings")
        .select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("user_id", user.id);
      if (findingCountError) throw findingCountError;
      if ((findingCount || 0) >= 500) return send(res, 429, { error: "The beta limit is 500 findings per project." });

      const { data, error } = await supabaseAdmin.from("research_findings")
        .insert({
          project_id: project.id,
          site_id: asset.id,
          user_id: user.id,
          asset_hostname: asset.hostname,
          asset_url: assetUrl,
          title,
          severity,
          status: "new",
          endpoint_path: endpointPath,
          description,
          impact,
          remediation,
          evidence
        })
        .select(FINDING_SELECT).single();
      if (error) throw error;
      return send(res, 201, { finding: data });
    }

    if (action === "update_finding") {
      if (!validId(body.findingId)) return send(res, 400, { error: "Choose a valid finding." });
      const patch = { updated_at: new Date().toISOString() };
      if (body.title !== undefined) {
        patch.title = textField(body.title, 160, true);
        if (patch.title === null) return send(res, 400, { error: "Finding title is required and must be under 160 characters." });
      }
      if (body.description !== undefined) {
        patch.description = textField(body.description, 5000, true);
        if (patch.description === null) return send(res, 400, { error: "Finding description is required and must be under 5,000 characters." });
      }
      if (body.impact !== undefined) {
        patch.impact = textField(body.impact, 3000);
        if (patch.impact === null) return send(res, 400, { error: "Impact must be under 3,000 characters." });
      }
      if (body.remediation !== undefined) {
        patch.remediation = textField(body.remediation, 3000);
        if (patch.remediation === null) return send(res, 400, { error: "Remediation must be under 3,000 characters." });
      }
      if (body.severity !== undefined) {
        if (!["critical", "high", "medium", "low", "info"].includes(body.severity)) return send(res, 400, { error: "Invalid finding severity." });
        patch.severity = body.severity;
      }
      if (body.status !== undefined) {
        if (!["new", "triaged", "accepted", "remediating", "resolved", "false_positive"].includes(body.status)) return send(res, 400, { error: "Invalid finding status." });
        patch.status = body.status;
      }
      if (body.evidence !== undefined) {
        patch.evidence = normalizeEvidence(body.evidence);
        if (patch.evidence === null) return send(res, 400, { error: "Evidence must contain up to ten valid evidence items." });
      }

      const { data, error } = await supabaseAdmin.from("research_findings")
        .update(patch).eq("id", body.findingId).eq("user_id", user.id)
        .select(FINDING_SELECT).maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Research finding not found." });
      return send(res, 200, { finding: data });
    }

    if (action === "delete_finding") {
      if (!validId(body.findingId)) return send(res, 400, { error: "Choose a valid finding." });
      const { data, error } = await supabaseAdmin.from("research_findings")
        .delete().eq("id", body.findingId).eq("user_id", user.id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: "Research finding not found." });
      return send(res, 200, { deleted: true });
    }

    if (action === "add_note") {
      if (!validId(body.findingId)) return send(res, 400, { error: "Choose a valid finding." });
      const content = textField(body.content, 5000, true);
      if (content === null) return send(res, 400, { error: "Enter a note under 5,000 characters." });
      const { data: finding, error: findingError } = await supabaseAdmin.from("research_findings")
        .select("id,project_id").eq("id", body.findingId).eq("user_id", user.id).maybeSingle();
      if (findingError) throw findingError;
      if (!finding) return send(res, 404, { error: "Research finding not found." });
      const { count: noteCount, error: noteCountError } = await supabaseAdmin.from("research_notes")
        .select("id", { count: "exact", head: true }).eq("finding_id", finding.id).eq("user_id", user.id);
      if (noteCountError) throw noteCountError;
      if ((noteCount || 0) >= 100) return send(res, 429, { error: "The beta limit is 100 notes per finding." });
      const { data, error } = await supabaseAdmin.from("research_notes")
        .insert({ finding_id: finding.id, project_id: finding.project_id, user_id: user.id, content })
        .select("id,finding_id,project_id,content,created_at").single();
      if (error) throw error;
      return send(res, 201, { note: data });
    }

    return send(res, 400, { error: "Unsupported research workspace action." });
  } catch (error) {
    console.error("Sentinel research API error:", error);
    if (error?.code === "RESEARCH_AUDIT_WRITE_FAILED") {
      return send(res, 503, {
        error: "The action may have been saved, but its audit event could not be recorded. Reload the workspace before retrying."
      });
    }
    return send(res, 500, { error: "Unable to process the research workspace request safely." });
  }
  };
}

export default createResearchHandler();
