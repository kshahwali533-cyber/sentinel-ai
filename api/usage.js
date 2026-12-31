import { createHmac } from "node:crypto";
import { createSupabaseAdmin } from "./_lib/supabase-admin.js";
import { getTrustedClientIp } from "./_lib/client-ip.js";
import { getUsageMonthStart } from "./_lib/usage-metering.js";

function reply(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

export const config = {
  api: { bodyParser: { sizeLimit: "8kb" } }
};

const DAY_MS = 24 * 60 * 60 * 1000;
const PRODUCT_EVENT_NAMES = new Set([
  "page_view", "section_view", "feature_action", "account_created",
  "login_success", "scan_started", "rescan_started"
]);
const PRODUCT_FEATURES = new Set([
  "home", "features", "agent-security", "scanner", "analytics", "history",
  "monitoring", "intelligence", "research", "challenge-hub", "teams", "usage"
]);
const PRODUCT_IGNORED_ACTIONS = new Set([
  "sign-in-user", "sign-up-user", "sign-out-user",
  "toggle-password", "reset-password", "update-password", "toggle-navigation"
]);
const GENERIC_PRODUCT_ACTIONS = new Set(["button", "link", "navigation"]);
const PRODUCT_EVENT_RATES = new Map();
const PRODUCT_EVENT_WINDOW_MS = 60_000;
const PRODUCT_EVENT_SESSION_LIMIT = 90;
const PRODUCT_EVENT_IP_LIMIT = 600;
const PRODUCT_EVENT_RATE_MAP_MAX = 5000;

function recordProductEventRate(key, timestamp, limit) {
  const current = PRODUCT_EVENT_RATES.get(key);
  const next = !current || timestamp - current.startedAt >= PRODUCT_EVENT_WINDOW_MS
    ? { startedAt: timestamp, count: 1 }
    : { startedAt: current.startedAt, count: current.count + 1 };
  PRODUCT_EVENT_RATES.delete(key);
  PRODUCT_EVENT_RATES.set(key, next);

  if (PRODUCT_EVENT_RATES.size > PRODUCT_EVENT_RATE_MAP_MAX) {
    for (const [entryKey, entry] of PRODUCT_EVENT_RATES) {
      if (timestamp - entry.startedAt >= PRODUCT_EVENT_WINDOW_MS) {
        PRODUCT_EVENT_RATES.delete(entryKey);
      }
    }
    while (PRODUCT_EVENT_RATES.size > PRODUCT_EVENT_RATE_MAP_MAX) {
      const oldestKey = PRODUCT_EVENT_RATES.keys().next().value;
      if (oldestKey === undefined) break;
      PRODUCT_EVENT_RATES.delete(oldestKey);
    }
  }

  return next.count > limit;
}

function cleanProductPath(value) {
  if (typeof value !== "string") return "/";
  try {
    const path = new URL(value, "https://sentinel.invalid").pathname;
    return path.length <= 160 && path.startsWith("/") ? path : "/";
  } catch {
    return "/";
  }
}

function classifyProductDevice(userAgent) {
  const agent = String(userAgent || "");
  if (!agent) return "unknown";
  if (/bot|crawler|spider|slurp|preview|headless/i.test(agent)) return "bot";
  if (/ipad|tablet|kindle|silk/i.test(agent)) return "tablet";
  if (/mobi|iphone|android/i.test(agent)) return "mobile";
  return "desktop";
}

function cleanProductReferrer(value, requestHost) {
  if (typeof value !== "string" || !value) return "direct";
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return "direct";
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    const currentHost = String(requestHost || "").toLowerCase().split(":")[0].replace(/^www\./, "");
    return hostname === currentHost ? "direct" : hostname.slice(0, 253);
  } catch {
    return "direct";
  }
}

function summarizeDimensions(rows, key, limit = 8) {
  const groups = new Map();
  for (const row of rows) {
    const value = typeof row?.event_data?.[key] === "string" && row.event_data[key]
      ? row.event_data[key]
      : "unknown";
    const group = groups.get(value) || { value, sessions: new Set(), views: 0 };
    group.views += 1;
    if (row.session_id) group.sessions.add(row.session_id);
    groups.set(value, group);
  }
  return [...groups.values()]
    .map(({ value, sessions, views }) => ({ value, sessions: sessions.size, views }))
    .sort((a, b) => b.sessions - a.sessions || b.views - a.views || a.value.localeCompare(b.value))
    .slice(0, limit);
}

function replyProductEvent(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(body);
}

async function recordProductEvent(req, res, admin, now, env) {
  if (!admin) return replyProductEvent(res, 503, { error: "Analytics event service is not configured." });
  const length = Number(req.headers?.["content-length"] || 0);
  if (Number.isFinite(length) && length > 8 * 1024) {
    return replyProductEvent(res, 413, { error: "Analytics event is too large." });
  }
  const origin = req.headers?.origin;
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host.toLowerCase(); } catch {}
    const requestHost = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").toLowerCase();
    if (!originHost || !requestHost || originHost !== requestHost) {
      return replyProductEvent(res, 403, { error: "Cross-origin analytics requests are not allowed." });
    }
  }
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : null;
  const eventName = typeof body?.event_name === "string" ? body.event_name : "";
  const sessionId = typeof body?.session_id === "string" &&
    /^[A-Za-z0-9_-]{16,64}$/.test(body.session_id) ? body.session_id : null;
  if (!body || !PRODUCT_EVENT_NAMES.has(eventName) || !sessionId) {
    return replyProductEvent(res, 400, { error: "The analytics event is invalid." });
  }

  const timestamp = new Date(now()).getTime();
  const clientIp = getTrustedClientIp(req.headers, req.socket?.remoteAddress);
  const rateLimitSecret = env.PRODUCT_EVENT_RATE_LIMIT_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
  if (typeof rateLimitSecret !== "string" || rateLimitSecret.length < 16) {
    return replyProductEvent(res, 503, { error: "Analytics event service is temporarily unavailable." });
  }
  const clientScopeHash = createHmac("sha256", rateLimitSecret).update(clientIp).digest("hex");
  const windowStart = new Date(Math.floor(timestamp / PRODUCT_EVENT_WINDOW_MS) * PRODUCT_EVENT_WINDOW_MS).toISOString();
  let networkAllowed = false;
  try {
    const { data, error } = await admin.rpc("check_intelligence_rate_limit", {
      p_scope_key: "product-events:" + clientScopeHash,
      p_window_start: windowStart,
      p_rate_limit: PRODUCT_EVENT_IP_LIMIT
    });
    if (error) {
      console.error("Product analytics network rate limit failed:", error);
      return replyProductEvent(res, 503, { error: "Analytics event service is temporarily unavailable." });
    }
    networkAllowed = data === true;
  } catch (error) {
    console.error("Product analytics network rate limit failed:", error);
    return replyProductEvent(res, 503, { error: "Analytics event service is temporarily unavailable." });
  }
  if (!networkAllowed) {
    return replyProductEvent(res, 429, { error: "Too many analytics events from this network. Try again shortly." });
  }
  if (recordProductEventRate("session:" + sessionId, timestamp, PRODUCT_EVENT_SESSION_LIMIT)) {
    return replyProductEvent(res, 429, { error: "Too many analytics events. Try again shortly." });
  }

  let userId = null;
  const authorization = req.headers?.authorization || "";
  if (authorization.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (!token) return replyProductEvent(res, 401, { error: "The analytics session is invalid." });
    try {
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data?.user?.id) return replyProductEvent(res, 401, { error: "The analytics session is invalid." });
      userId = data.user.id;
    } catch {
      return replyProductEvent(res, 401, { error: "The analytics session is invalid." });
    }
  }

  const feature = typeof body.feature === "string" && PRODUCT_FEATURES.has(body.feature)
    ? body.feature
    : null;
  const requestHost = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "");
  const countryHeader = String(req.headers?.["x-vercel-ip-country"] || "").toUpperCase();
  const country = /^[A-Z]{2}$/.test(countryHeader) ? countryHeader : "unknown";
  const device = classifyProductDevice(req.headers?.["user-agent"]);
  const eventData = {
    path: cleanProductPath(body.path),
    country,
    device,
    ...(eventName === "page_view" ? {
      referrer: cleanProductReferrer(req.headers?.referer || req.headers?.referrer, requestHost)
    } : {}),
    ...(feature ? { feature } : {}),
    ...(eventName === "feature_action" && typeof body.action === "string" &&
      /^[a-z0-9_-]{1,40}$/i.test(body.action) &&
      !PRODUCT_IGNORED_ACTIONS.has(body.action.toLowerCase())
      ? { action: body.action.toLowerCase() } : {})
  };

  try {
    const { error } = await admin.from("product_events").insert({
      user_id: userId,
      session_id: sessionId,
      event_name: eventName,
      event_data: eventData
    });
    if (error) throw error;
    return replyProductEvent(res, 202, { success: true });
  } catch (error) {
    console.error("Sentinel product event error:", error);
    return replyProductEvent(res, 503, { error: "Analytics event could not be saved." });
  }
}

export function summarizePlatformActivity({ users = [], usageEvents = [], scanRows = [], productEvents = [], now = new Date() } = {}) {
  const currentTime = new Date(now).getTime();
  const thirtyDaysAgo = currentTime - 30 * DAY_MS;
  const isRecent = (value) => {
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp) && timestamp >= thirtyDaysAgo && timestamp <= currentTime;
  };
  const events = Array.isArray(usageEvents) ? usageEvents : [];
  const accounts = Array.isArray(users) ? users : [];
  const savedScans = Array.isArray(scanRows) ? scanRows : [];
  const product = Array.isArray(productEvents) ? productEvents : [];
  const humanProduct = product.filter((row) => row?.event_data?.device !== "bot");
  const humanPageViews = humanProduct.filter((row) => row?.event_name === "page_view");
  const botPageViews = product.filter((row) => row?.event_name === "page_view" && row?.event_data?.device === "bot");
  const unique = (rows) => new Set(rows.map((row) => row?.user_id).filter(Boolean)).size;
  const productRecent = humanProduct.filter((row) => isRecent(row?.created_at));
  const uniqueSessions = (rows) => new Set(rows.map((row) => row?.session_id).filter(Boolean)).size;
  const countProductEvent = (rows, name) => rows.filter((row) => row?.event_name === name).length;
  const featureMap = new Map();
  const pageMap = new Map();
  for (const row of humanProduct) {
    const feature = typeof row?.event_data?.feature === "string" ? row.event_data.feature : "";
    const path = typeof row?.event_data?.path === "string" ? row.event_data.path : "";
    if (feature && row?.event_name === "section_view") {
      const current = featureMap.get(feature) || { feature, views: 0, sessions: new Set() };
      current.views += 1;
      if (row.session_id) current.sessions.add(row.session_id);
      featureMap.set(feature, current);
    }
    if (path && row?.event_name === "page_view") {
      pageMap.set(path, (pageMap.get(path) || 0) + 1);
    }
  }
  const topFeatures = [...featureMap.values()]
    .map(({ feature, views, sessions }) => ({ feature, views, sessions: sessions.size }))
    .sort((a, b) => b.views - a.views || a.feature.localeCompare(b.feature))
    .slice(0, 8);
  const topPages = [...pageMap.entries()]
    .map(([path, views]) => ({ path, views }))
    .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path))
    .slice(0, 8);
  const actionMap = new Map();
  for (const row of humanProduct) {
    if (row?.event_name !== "feature_action") continue;
    const feature = row?.event_data?.feature;
    const action = typeof row?.event_data?.action === "string"
      ? row.event_data.action.toLowerCase()
      : "";
    if (!PRODUCT_FEATURES.has(feature) || !/^[a-z0-9_-]{1,40}$/.test(action) ||
      PRODUCT_IGNORED_ACTIONS.has(action) || GENERIC_PRODUCT_ACTIONS.has(action)) continue;
    const key = feature + ":" + action;
    const current = actionMap.get(key) || { feature, action, events: 0, sessions: new Set() };
    current.events += 1;
    if (row.session_id) current.sessions.add(row.session_id);
    actionMap.set(key, current);
  }
  const topActions = [...actionMap.values()]
    .map(({ feature, action, events, sessions }) => ({ feature, action, events, sessions: sessions.size }))
    .sort((a, b) => b.events - a.events || b.sessions - a.sessions ||
      a.feature.localeCompare(b.feature) || a.action.localeCompare(b.action))
    .slice(0, 10);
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
    product_analytics: {
      event_window: "latest_1000_events",
      tracked_sessions: uniqueSessions(humanProduct),
      page_views: humanPageViews.length,
      section_views: countProductEvent(humanProduct, "section_view"),
      feature_actions: countProductEvent(humanProduct, "feature_action"),
      events_last_30_days: productRecent.length,
      sessions_last_30_days: uniqueSessions(productRecent),
      bot_page_views: botPageViews.length,
      top_features: topFeatures,
      top_pages: topPages,
      top_actions: topActions,
      top_countries: summarizeDimensions(humanPageViews, "country"),
      top_devices: summarizeDimensions(humanPageViews, "device"),
      top_referrers: summarizeDimensions(humanPageViews, "referrer")
    },
    visitor_metrics: "Country is stored as a coarse country code, device as a broad category, and referrer as a domain only. No IP addresses, passwords, form contents, or scan evidence are stored. Session counts are browser sessions, not verified unique people."
  };
}

export function createUsageHandler({
  admin = createSupabaseAdmin(),
  env = process.env,
  now = () => new Date(),
  platformOwnerUserId = env.SENTINEL_PLATFORM_OWNER_USER_ID
} = {}) {
  return async function handler(req, res) {
    if (req.method === "POST") {
      return recordProductEvent(req, res, admin, now, env);
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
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
        const [usersResult, eventsResult, scansResult, productEventsResult] = await Promise.all([
          admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
          admin.from("usage_events")
            .select("user_id,event_type,occurred_at")
            .order("occurred_at", { ascending: false })
            .limit(10000),
          admin.from("scan_history")
            .select("user_id,created_at")
            .order("created_at", { ascending: false })
            .limit(10000),
          admin.from("product_events")
            .select("session_id,event_name,event_data,created_at")
            .order("created_at", { ascending: false })
            .limit(1000)
        ]);
        const failure = usersResult?.error || eventsResult?.error || scansResult?.error || productEventsResult?.error;
        if (failure) throw failure;
        const users = usersResult?.data?.users || [];
        return reply(res, 200, {
          success: true,
          scope: "platform_owner",
          activity: summarizePlatformActivity({
            users,
            usageEvents: eventsResult?.data || [],
            scanRows: scansResult?.data || [],
            productEvents: productEventsResult?.data || [],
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
