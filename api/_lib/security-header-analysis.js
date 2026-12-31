/**
 * Conservative validation for anti-framing response headers.
 * Presence alone is not enough: invalid X-Frame-Options values and malformed
 * or empty CSP frame-ancestors directives must not be reported as protection.
 */

function isValidFrameAncestorSource(source) {
  // Wildcard and scheme-only sources allow arbitrary framing origins.
  if (source === "*" || /^[a-z][a-z0-9+.-]*:$/i.test(source)) return false;
  if (/^(?:'self'|'none')$/i.test(source)) return true;

  // CSP host-source: optional scheme, optional wildcard subdomain, host,
  // optional port, and optional path. Deliberately reject unknown keywords.
  const hostPattern = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:\*|\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*\.?(?::(?:\*|[0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%\/-]*)?$/i;
  const ipv6Pattern = /^(?:[a-z][a-z0-9+.-]*:\/\/)?\[[0-9a-f:.]+\](?::(?:\*|[0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%\/-]*)?$/i;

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

  if (typeof contentSecurityPolicy === "string" && contentSecurityPolicy.trim()) {
    const directives = contentSecurityPolicy.split(";").map(item => item.trim()).filter(Boolean);
    // CSP duplicate directives are ignored after the first occurrence.
    const directive = directives.find(item => /^frame-ancestors(?:\s|$)/i.test(item));

    // CSP frame-ancestors takes precedence over X-Frame-Options in browsers.
    // If present but malformed/permissive, XFO must not mask the weakness.
    if (directive) {
      const match = directive.match(/^frame-ancestors(?:\s+(.+))?$/i);
      if (!match?.[1]) return false;
      const sources = match[1].trim().split(/\s+/).filter(Boolean);
      if (!sources.length) return false;
      if (sources.some(source => /^'none'$/i.test(source)) && sources.length !== 1) return false;
      return sources.every(isValidFrameAncestorSource);
    }
  }

  return xfo === "deny" || xfo === "sameorigin";
}

const REFERRER_POLICIES = new Set([
  "no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin",
  "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"
]);

const RESTRICTIVE_REFERRER_POLICIES = new Set([
  "no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"
]);

function effectiveReferrerPolicy(value) {
  if (typeof value !== "string") return null;
  const policies = value.split(",").map(item => item.trim().toLowerCase());
  // Referrer-Policy supports a fallback list; the last recognized token wins.
  for (let index = policies.length - 1; index >= 0; index--) {
    if (REFERRER_POLICIES.has(policies[index])) return policies[index];
  }
  return null;
}

export function hasRecognizedReferrerPolicy(value) {
  return effectiveReferrerPolicy(value) !== null;
}

export function hasRestrictiveReferrerPolicy(value) {
  const policy = effectiveReferrerPolicy(value);
  return policy !== null && RESTRICTIVE_REFERRER_POLICIES.has(policy);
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

const PROTECTIVE_CROSS_ORIGIN_POLICIES = {
  coop: new Set(["same-origin", "noopener-allow-popups"]),
  corp: new Set(["same-site", "same-origin"]),
  coep: new Set(["require-corp", "credentialless"])
};

export function hasProtectiveCrossOriginPolicy(value, kind) {
  if (!hasRecognizedCrossOriginPolicy(value, kind)) return false;
  return PROTECTIVE_CROSS_ORIGIN_POLICIES[kind]?.has(value.trim().toLowerCase()) || false;
}
