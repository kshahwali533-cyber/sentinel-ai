import { createSupabaseAdmin } from "./_lib/supabase-admin.js";
import { getUsageMonthStart } from "./_lib/usage-metering.js";

function reply(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function summarizePlatformActivity({ users = [], usageEvents = [], scanRows = [], now = new Date() } = {}) {
  const currentTime = new Date(now).getTime();
  const thirtyDaysAgo = currentTime - 30 * DAY_MS;
  const isRecent = (value) => {
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp) && timestamp >= thirtyDaysAgo && timestamp <= currentTime;
  };
  const events = Array.isArray(usageEvents) ? usageEvents : [];
  const accounts = Array.isArray(users) ? users : [];
  const savedScans = Array.isArray(scanRows) ? scanRows : [];
  const unique = (rows) => new Set(rows.map((row) => row?.user_id).filter(Boolean)).size;
  const countType = (rows, type, recent = false) => rows.filter((row) =>
    row?.event_type === type && (!recent || isRecent(row?.occurred_at))
  ).length;
  const uniqueType = (rows, type) => unique(rows.filter((row) => row?.event_type === type));
  const recentEvents = events.filter((row) => isRecent(row?.occurred_at));

  return {
    generated_at: new Date(currentTime).toISOString(),
    registered_accounts: accounts.length,
    signups_last_30_days: accounts.filter((user) => isRecent(user?.created_at)).length,
    accounts_with_recorded_usage: unique(events),
    active_accounts_last_30_days: unique(recentEvents),
    accounts_with_scans: uniqueType(events, "scan.completed"),
    accounts_using_mentor: uniqueType(events, "mentor.used"),
    accounts_generating_reports: uniqueType(events, "report.generated"),
    activity_events: {
      scans: countType(events, "scan.completed"),
      mentor_sessions: countType(events, "mentor.used"),
      reports: countType(events, "report.generated"),
      total: events.length
    },
    activity_last_30_days: {
      scans: countType(events, "scan.completed", true),
      mentor_sessions: countType(events, "mentor.used", true),
      reports: countType(events, "report.generated", true),
      total: recentEvents.length
    },
    saved_scan_records: savedScans.length,
    accounts_with_saved_scans: unique(savedScans),
    visitor_metrics: "Website visitors and pageviews are measured separately in Vercel Analytics."
  };
}

export function createUsageHandler({
  admin = createSupabaseAdmin(),
  now = () => new Date(),
  platformOwnerUserId = process.env.SENTINEL_PLATFORM_OWNER_USER_ID
} = {}) {
  return async function handler(req, res) {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return reply(res, 405, { error: "Method not allowed." });
    }
    if (!admin) return reply(res, 503, { error: "Usage service is not configured." });
    const header = req.headers?.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return reply(res, 401, { error: "Please sign in to view account usage." });
    try {
      const { data: auth, error: authError } = await admin.auth.getUser(token);
      if (authError || !auth?.user?.id) return reply(res, 401, { error: "Your session is invalid. Please sign in again." });
      const userId = auth.user.id;

      if (req.query?.view === "platform") {
        if (!platformOwnerUserId || userId !== platformOwnerUserId) {
          return reply(res, 404, { error: "Not found." });
        }
        if (typeof admin.auth.admin?.listUsers !== "function") {
          return reply(res, 503, { error: "Platform activity service is not configured." });
        }
        const [usersResult, eventsResult, scansResult] = await Promise.all([
          admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
          admin.from("usage_events")
            .select("user_id,event_type,occurred_at")
            .order("occurred_at", { ascending: false })
            .limit(10000),
          admin.from("scan_history")
            .select("user_id,created_at")
            .order("created_at", { ascending: false })
            .limit(10000)
        ]);
        const failure = usersResult?.error || eventsResult?.error || scansResult?.error;
        if (failure) throw failure;
        const users = usersResult?.data?.users || [];
        return reply(res, 200, {
          success: true,
          scope: "platform_owner",
          activity: summarizePlatformActivity({
            users,
            usageEvents: eventsResult?.data || [],
            scanRows: scansResult?.data || [],
            now: now()
          })
        });
      }

      const monthStart = getUsageMonthStart(now());
      const [entitlement, scans, reports, mentor] = await Promise.all([
        admin.from("account_entitlements").select("plan_code,status,monthly_scan_limit,created_at,updated_at").eq("user_id", userId).maybeSingle(),
        admin.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("event_type", "scan.completed").gte("occurred_at", monthStart),
        admin.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("event_type", "report.generated").gte("occurred_at", monthStart),
        admin.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("event_type", "mentor.used").gte("occurred_at", monthStart)
      ]);
      const failure = [entitlement.error, scans.error, reports.error, mentor.error].find(Boolean);
      if (failure) throw failure;
      const plan = entitlement.data || { plan_code: "beta", status: "active", monthly_scan_limit: 100 };
      return reply(res, 200, {
        period_start: monthStart, plan: plan.plan_code, status: plan.status,
        monthly_scan_limit: plan.monthly_scan_limit,
        usage: { scans: scans.count || 0, reports: reports.count || 0, mentor_sessions: mentor.count || 0 },
        billing: { connected: false, message: "Beta usage metering only. No subscription or payment is active." }
      });
    } catch (error) {
      console.error("Sentinel usage API error:", error);
      return reply(res, 500, { error: "Unable to load account usage safely." });
    }
  };
}
export default createUsageHandler();
