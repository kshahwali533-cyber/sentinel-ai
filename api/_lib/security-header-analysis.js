/**
 * Conservative validation for anti-framing response headers.
 * Presence alone is not enough: invalid X-Frame-Options values and malformed
 * or empty CSP frame-ancestors directives must not be reported as protection.
 */

function isValidFrameAncestorSource(source) {
  if (/^(?:\*|'self'|'none')$/i.test(source)) return true;
  if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) return true;

  // CSP host-source: optional scheme, optional wildcard subdomain, host,
  // optional port, and optional path. Deliberately reject unknown keywords.
  const hostPattern = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:\*|\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*\.?(?::(?:\*|[0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?$/i;
  const ipv6Pattern = /^(?:[a-z][a-z0-9+.-]*:\/\/)?\[[0-9a-f:.]+\](?::(?:\*|[0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?$/i;

  if (!hostPattern.test(source) && !ipv6Pattern.test(source)) return false;

  const portMatch = source.match(/:(\d{1,5})(?:\/|$)/);
  return !portMatch || Number(portMatch[1]) <= 65535;
}

export function hasValidFrameProtection({
  xFrameOptions = "",
  contentSecurityPolicy = ""
} = {}) {
  const xfo = typeof xFrameOptions === "string"
    ? xFrameOptions.trim().toLowerCase()
    : "";

  if (xfo === "deny" || xfo === "sameorigin") return true;
  if (typeof contentSecurityPolicy !== "string" || !contentSecurityPolicy.trim()) return false;

  const directives = contentSecurityPolicy.split(";").map(item => item.trim()).filter(Boolean);
  // CSP duplicate directives are ignored after the first occurrence.
  const directive = directives.find(item => /^frame-ancestors(?:\s|$)/i.test(item));
  if (!directive) return false;

  const match = directive.match(/^frame-ancestors(?:\s+(.+))?$/i);
  if (!match?.[1]) return false;
  const sources = match[1].trim().split(/\s+/).filter(Boolean);
  if (!sources.length) return false;
  // A syntactically valid allowlist is not automatically protective: wildcard,
  // scheme-wide, and arbitrary external origins can still permit hostile framing.
  // Only same-origin or explicit deny is treated as a verified safe baseline.
  if (sources.some(source => /^'none'$/i.test(source)) && sources.length !== 1) return false;
  return sources.length === 1 &&
    (/^'none'$/i.test(sources[0]) || /^'self'$/i.test(sources[0]));
}

const REFERRER_POLICIES = new Set([
  "no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin",
  "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"
]);

export function hasRecognizedReferrerPolicy(value) {
  return typeof value === "string" &&
    value.split(",").some(item => REFERRER_POLICIES.has(item.trim().toLowerCase()));
}

export function hasRecognizedCrossOriginPolicy(value, kind) {
  if (typeof value !== "string") return false;
  const allowed = {
    coop: ["unsafe-none", "same-origin-allow-popups", "same-origin", "noopener-allow-popups"],
    corp: ["same-site", "same-origin", "cross-origin"],
    coep: ["unsafe-none", "require-corp", "credentialless"]
  };
  return (allowed[kind] || []).includes(value.trim().toLowerCase());
}


/**
 * Recognize only a small, explicit CSP baseline as a passing result.
 * Complex policies remain informational: header presence alone is not proof
 * that script, object, and base-URL sources are adequately restricted.
 */
export function hasRestrictiveContentSecurityPolicy(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 16000) return false;
  const directives = new Map();
  for (const raw of value.split(";")) {
    const parts = raw.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    const name = parts.shift().toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(name) || directives.has(name)) continue;
    directives.set(name, parts.map(item => item.toLowerCase()));
  }

  const defaultSources = directives.get("default-src");
  const objectSources = directives.get("object-src");
  const baseSources = directives.get("base-uri");
  const scriptSources = directives.get("script-src") || defaultSources;
  const scriptElementSources = directives.get("script-src-elem") || scriptSources;
  const workerSources = directives.get("worker-src") || directives.get("child-src") || defaultSources;
  const scriptAttributeSources = directives.get("script-src-attr");
  const isSingleSelfOrNone = sources =>
    Array.isArray(sources) && sources.length === 1 &&
    (sources[0] === "'self'" || sources[0] === "'none'");

  if (!isSingleSelfOrNone(defaultSources) ||
      !Array.isArray(objectSources) || objectSources.length !== 1 || objectSources[0] !== "'none'" ||
      !isSingleSelfOrNone(baseSources) ||
      !isSingleSelfOrNone(scriptSources) ||
      !isSingleSelfOrNone(scriptElementSources) ||
      !isSingleSelfOrNone(workerSources) ||
      (scriptAttributeSources && (scriptAttributeSources.length !== 1 || scriptAttributeSources[0] !== "'none'"))) {
    return false;
  }

  for (const sources of directives.values()) {
    if (sources.some(source => source === "*" || source === "'unsafe-inline'" || source === "'unsafe-eval'")) {
      return false;
    }
  }
  return true;
}
