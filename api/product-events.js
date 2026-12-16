import { createSupabaseAdmin } from "./_lib/supabase-admin.js";

export const config = {
  api: { bodyParser: { sizeLimit: "8kb" } }
};

const ALLOWED_EVENTS = new Set([
  "page_view",
  "section_view",
  "feature_action",
  "account_created",
  "login_success",
  "scan_started",
  "rescan_started"
]);
const ALLOWED_FEATURES = new Set([
  "home", "features", "agent-security", "scanner", "analytics", "history",
  "monitoring", "intelligence", "research", "challenge-hub", "teams", "usage"
]);
const MAX_BODY_BYTES = 8 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 90;
const sessionRates = new Map();

function reply(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(body);
}

function cleanPath(value) {
  if (typeof value !== "string") return "/";
  try {
    const path = new URL(value, "https://sentinel.invalid").pathname;
    return path.length <= 160 && path.startsWith("/") ? path : "/";
  } catch {
    return "/";
  }
}

function cleanFeature(value) {
  return typeof value === "string" && ALLOWED_FEATURES.has(value) ? value : null;
}

function cleanSessionId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value)
    ? value
    : null;
}

function checkRate(sessionId, now = Date.now()) {
  const current = sessionRates.get(sessionId);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    sessionRates.set(sessionId, { startedAt: now, count: 1 });
    if (sessionRates.size > 5000) {
      for (const [key, value] of sessionRates) {
        if (now - value.startedAt >= RATE_WINDOW_MS) sessionRates.delete(key);
      }
    }
    return true;
  }
  current.count += 1;
  return current.count <= RATE_LIMIT;
}

export function createProductEventsHandler({
  admin = createSupabaseAdmin(),
  now = () => Date.now()
} = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return reply(res, 405, { error: "Method not allowed." });
    }
    if (!admin) return reply(res, 503, { error: "Analytics event service is not configured." });

    const length = Number(req.headers?.["content-length"] || 0);
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      return reply(res, 413, { error: "Analytics event is too large." });
    }

    const origin = req.headers?.origin;
    if (origin) {
      let originHost = "";
      try { originHost = new URL(origin).host.toLowerCase(); } catch {}
      const requestHost = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").toLowerCase();
      if (!originHost || !requestHost || originHost !== requestHost) {
        return reply(res, 403, { error: "Cross-origin analytics requests are not allowed." });
      }
    }

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : null;
    if (!body) return reply(res, 400, { error: "A valid analytics event is required." });

    const eventName = typeof body.event_name === "string" ? body.event_name : "";
    const sessionId = cleanSessionId(body.session_id);
    if (!ALLOWED_EVENTS.has(eventName) || !sessionId) {
      return reply(res, 400, { error: "The analytics event is invalid." });
    }
    if (!checkRate(sessionId, now())) {
      return reply(res, 429, { error: "Too many analytics events. Try again shortly." });
    }

    let userId = null;
    const authorization = req.headers?.authorization || "";
    if (authorization.startsWith("Bearer ")) {
      const token = authorization.slice(7).trim();
      if (!token) return reply(res, 401, { error: "The analytics session is invalid." });
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data?.user?.id) {
        return reply(res, 401, { error: "The analytics session is invalid." });
      }
      userId = data.user.id;
    }

    const feature = cleanFeature(body.feature);
    const eventData = {
      path: cleanPath(body.path),
      ...(feature ? { feature } : {}),
      ...(eventName === "feature_action" && typeof body.action === "string" &&
        /^[a-z0-9_-]{1,40}$/i.test(body.action) ? { action: body.action } : {})
    };

    try {
      const { error } = await admin.from("product_events").insert({
        user_id: userId,
        session_id: sessionId,
        event_name: eventName,
        event_data: eventData
      });
      if (error) throw error;
      return reply(res, 202, { success: true });
    } catch (error) {
      console.error("Sentinel product event error:", error);
      return reply(res, 503, { error: "Analytics event could not be saved." });
    }
  };
}

export default createProductEventsHandler();
