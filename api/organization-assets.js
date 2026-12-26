import { createSupabaseAdmin } from "./_lib/supabase-admin.js";
import { getAvailableTeamAssets, isVerifiedMemberAsset } from "./_lib/team-assets.js";
import { isWithinJsonBodyLimit } from "./_lib/request-size.js";

// Bound incoming JSON before route-specific work.
export const config = { api: { bodyParser: { sizeLimit: "32kb" } } };

const admin = createSupabaseAdmin();

function reply(res, status, body) { return res.status(status).json(body); }

async function getUser(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !admin) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error ? null : data?.user || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!admin) return reply(res, 503, { error: "Team asset service is not configured." });
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return reply(res, 405, { error: "Method not allowed." });
  }

  if (req.method === "POST" && req.body != null && !isWithinJsonBodyLimit(req.body, 16384)) {
    return reply(res, 413, { error: "Workspace asset request is too large." });
  }
  try {
    const user = await getUser(req);
    if (!user) return reply(res, 401, { error: "Please sign in." });
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const orgId = typeof (req.method === "GET" ? req.query?.organizationId : body.organizationId) === "string"
      ? (req.method === "GET" ? req.query.organizationId : body.organizationId) : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orgId)) {
      return reply(res, 400, { error: "A valid workspace ID is required." });
    }
    const { data: membership, error: membershipError } = await admin.from("organization_members")
      .select("role").eq("organization_id", orgId).eq("user_id", user.id).maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return reply(res, 404, { error: "Workspace not found." });
    const { data: workspacePolicy, error: workspacePolicyError } = await admin.from("organization_policies")
      .select("allow_asset_sharing").eq("organization_id", orgId).maybeSingle();
    if (workspacePolicyError) throw workspacePolicyError;
    const assetSharingEnabled = workspacePolicy?.allow_asset_sharing !== false;

    if (req.method === "GET") {
      const [shared, available] = await Promise.all([
        admin.from("organization_assets")
          .select("id,created_at,monitoring_site:monitoring_sites(id,url,hostname,status,last_scan_at,last_score,last_risk_level,verified_at)")
          .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(50),
        admin.from("monitoring_sites")
          .select("id,user_id,url,hostname,status,last_scan_at,last_score,last_risk_level,verified_at")
          .eq("user_id", user.id).not("verified_at", "is", null)
          .order("created_at", { ascending: false }).limit(50)
      ]);
      const failure = shared.error || available.error;
      if (failure) throw failure;
      const sharedIds = new Set((shared.data || []).map((item) => item.monitoring_site?.id));
      return reply(res, 200, {
        assets: shared.data || [],
        available_assets: getAvailableTeamAssets(available.data || [], sharedIds, assetSharingEnabled, user.id),
        can_manage: ["owner", "admin"].includes(membership.role),
        sharing_enabled: assetSharingEnabled
      });
    }

    if (!["owner", "admin"].includes(membership.role)) {
      return reply(res, 403, { error: "Only workspace owners and admins can manage shared assets." });
    }
    if (body.action === "share") {
      if (!assetSharingEnabled) return reply(res, 403, { error: "Asset sharing is disabled by the workspace owner." });
      const siteId = typeof body.monitoringSiteId === "string" ? body.monitoringSiteId : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(siteId)) {
        return reply(res, 400, { error: "A valid verified monitoring site is required." });
      }
      const { data: site, error: siteError } = await admin.from("monitoring_sites")
        .select("id,user_id,hostname,verified_at").eq("id", siteId)
        .not("verified_at", "is", null).maybeSingle();
      if (siteError) throw siteError;
      if (!site) return reply(res, 404, { error: "Verified monitoring asset not found." });
      if (!isVerifiedMemberAsset(site, [user.id])) {
        return reply(res, 403, { error: "You can only share your own verified monitoring assets. Ask the asset owner to share it from their account." });
      }
      // The database function writes the asset and its audit event in one transaction.
      // If audit persistence fails, PostgreSQL rolls back the asset share as well.
      const { data, error } = await admin.rpc("share_organization_asset", {
        p_organization_id: orgId,
        p_monitoring_site_id: site.id,
        p_actor_user_id: user.id
      });
      if (error?.code === "23505") return reply(res, 409, { error: "This asset is already shared with the workspace." });
      if (error?.code === "42501") return reply(res, 403, { error: "Only workspace owners and admins can manage shared assets." });
      if (error?.message?.includes("WORKSPACE_ASSET_SHARING_DISABLED")) {
        return reply(res, 403, { error: "Asset sharing is disabled by the workspace owner." });
      }
      if (error?.message?.includes("VERIFIED_MEMBER_ASSET_REQUIRED")) {
        return reply(res, 403, { error: "Only your own verified monitoring assets can be shared." });
      }
      if (error) throw error;
      return reply(res, 201, { asset: data });
    }

    if (body.action === "remove") {
      const assetId = typeof body.assetId === "string" ? body.assetId : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
        return reply(res, 400, { error: "A valid shared asset ID is required." });
      }
      // Deletion and its audit event are atomic; an audit failure rolls back deletion.
      const { data: removed, error } = await admin.rpc("remove_organization_asset", {
        p_organization_id: orgId,
        p_asset_id: assetId,
        p_actor_user_id: user.id
      });
      if (error?.code === "42501") return reply(res, 403, { error: "Only workspace owners and admins can manage shared assets." });
      if (error?.message?.includes("WORKSPACE_ASSET_SHARING_DISABLED")) {
        return reply(res, 403, { error: "Asset sharing is disabled by the workspace owner." });
      }
      if (error) throw error;
      if (removed !== true) return reply(res, 404, { error: "Shared asset not found." });
      return reply(res, 200, { removed: true });
    }
    return reply(res, 400, { error: "Unsupported asset action." });
  } catch (error) {
    console.error("Sentinel team asset API error:", error);
    return reply(res, 500, { error: "Unable to process the team asset request safely." });
  }
}
