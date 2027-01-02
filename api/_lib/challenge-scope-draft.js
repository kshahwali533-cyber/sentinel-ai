import { isIP } from "node:net";

const MAX_RULES_LENGTH = 12000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const METHOD_PATTERN = /\b(GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE|TRACE|CONNECT)\b/gi;
const EXCLUSION_PATTERN = /\b(excluded?|out[- ]of[- ]scope|do not test|forbidden|not in scope)\b/i;
const INCLUSION_PATTERN = /\b(in[- ]scope|included?|eligible assets?|targets?)\b/i;

function unique(values) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function isNonPublicHostname(value) {
  const hostname = String(value || "").replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  return isIP(hostname) !== 0 ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "local" ||
    hostname.endsWith(".local") ||
    hostname === "internal" ||
    hostname.endsWith(".internal") ||
    hostname === "home.arpa" ||
    hostname.endsWith(".home.arpa") ||
    hostname === "test" || hostname.endsWith(".test") ||
    hostname === "example" || hostname.endsWith(".example") ||
    hostname === "invalid" || hostname.endsWith(".invalid") ||
    hostname === "onion" || hostname.endsWith(".onion") ||
    hostname === "alt" || hostname.endsWith(".alt");
}

function parseCandidate(raw) {
  const value = raw.replace(/[),.;]+$/, "");
  const wildcard = value.match(/^https:\/\/\*\.([a-z0-9.-]+)(?::\d{1,5})?(\/[^\s]*)?$/i);
  if (wildcard) {
    const hostname = wildcard[1].toLowerCase().replace(/\\.$/, "");
    if (isNonPublicHostname(hostname) || hostname.split(".").some((part) => !part || part.startsWith("-") || part.endsWith("-"))) return null;
    return { hostname, pattern: "*." + hostname, url: null };
  }
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/\\.$/, "");
    if (url.protocol !== "https:" || url.username || url.password || isNonPublicHostname(hostname)) return null;
    return { hostname, pattern: null, url: "https://" + hostname + (url.port ? ":" + url.port : "") + (url.pathname === "/" ? "" : url.pathname) };
  } catch {
    return null;
  }
}

function validIsoDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function sectionFor(line) {
  if (/^\s*(?:in[- ]scope(?: assets?| targets?)?|included assets?)\s*:?\s*$/i.test(line)) return "in_scope";
  if (/^\s*(?:excluded assets?|out[- ]of[- ]scope assets?|exclusions?)\s*:?\s*$/i.test(line)) return "excluded";
  if (/^\s*(?:permitted|allowed) methods?\s*:?\s*$/i.test(line)) return "permitted";
  if (/^\s*(?:prohibited|forbidden|disallowed|not permitted) methods?\s*:?\s*$/i.test(line)) return "prohibited";
  return null;
}

export function analyzeChallengeScopeText(input) {
  if (typeof input !== "string" || !input.trim() || input.length > MAX_RULES_LENGTH) return null;
  const text = input.replace(/\r\n?/g, "\n");
  const inScope = [];
  const excluded = [];
  const exclusionLines = [];
  const inclusionLines = [];
  const methodMentions = [];
  const prohibitedMethodMentions = [];
  const dates = unique(text.match(/\b20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g) || []).filter(validIsoDate).slice(0, 20);
  const invalidDateMentions = unique(text.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || []).filter((date) => !validIsoDate(date)).slice(0, 20);
  const disclosureLines = [];
  let section = null;

  for (const line of text.split("\n")) {
    const heading = sectionFor(line);
    if (heading) {
      section = heading;
      continue;
    }
    if (!line.trim()) continue;

    const isExcluded = EXCLUSION_PATTERN.test(line);
    const isIncluded = !isExcluded && INCLUSION_PATTERN.test(line);
    const activeAssetSection = isExcluded ? "excluded" : isIncluded ? "in_scope" : section;
    if (isExcluded) exclusionLines.push(line.trim());
    if (isIncluded) inclusionLines.push(line.trim());
    const candidates = (line.match(/https:\/\/[^\s<>"']+/gi) || []).map(parseCandidate).filter(Boolean);
    if (activeAssetSection === "excluded") excluded.push(...candidates);
    else if (activeAssetSection === "in_scope") inScope.push(...candidates);

    const methods = unique([...line.matchAll(METHOD_PATTERN)].map((match) => match[1].toUpperCase()));
    if (/\b(allowed|permitted|may use|only use)\b/i.test(line) || section === "permitted") methodMentions.push(...methods);
    if (/\b(not allowed|not permitted|prohibited|forbidden|do not use)\b/i.test(line) || section === "prohibited") prohibitedMethodMentions.push(...methods);
    if (/\b(disclosure|reporting|disclose|triage|response time|embargo|coordinated vulnerability)\b/i.test(line)) disclosureLines.push(line.trim());
  }

  const toAsset = (asset) => ({
    hostname: asset.hostname,
    ...(asset.pattern ? { pattern: asset.pattern } : {}),
    ...(asset.url ? { url: asset.url } : {}),
    verified: false,
    authorization: "not_established"
  });
  const uniqueAssets = (items) => {
    const seen = new Set();
    return items.filter((asset) => {
      const key = asset.pattern || asset.url || asset.hostname;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 50).map(toAsset);
  };
  const allowedMethods = unique(methodMentions).filter((method) => !prohibitedMethodMentions.includes(method));
  const prohibitedMethods = unique(prohibitedMethodMentions);
  const uncertainty = [];
  if (!inScope.length) uncertainty.push("No explicitly labelled in-scope HTTPS asset was detected.");
  if (!excluded.length && !exclusionLines.length) uncertainty.push("No explicit exclusions were detected.");
  if (!allowedMethods.length) uncertainty.push("No explicitly permitted HTTP methods were detected.");
  if (allowedMethods.some((method) => !SAFE_METHODS.has(method))) uncertainty.push("Potentially intrusive methods appear in the permitted-method text; do not use them.");
  if (prohibitedMethods.length) uncertainty.push("Prohibited methods were explicitly mentioned and must not be used: " + prohibitedMethods.join(", ") + ".");
  if (!dates.length) uncertainty.push("No valid ISO-format dates were detected; program validity and deadlines remain unverified.");
  if (invalidDateMentions.length) uncertainty.push("Invalid calendar dates were ignored: " + invalidDateMentions.join(", ") + ".");

  return {
    format: "sentinel-scope-draft-v2",
    mode: "analysis_only",
    authorization_granted: false,
    human_review_required: true,
    source_text_length: text.length,
    in_scope_assets: uniqueAssets(inScope),
    excluded_assets: uniqueAssets(excluded),
    candidate_assets: uniqueAssets(inScope),
    exclusion_lines: unique(exclusionLines).slice(0, 30),
    inclusion_lines: unique(inclusionLines).slice(0, 30),
    permitted_method_mentions: allowedMethods,
    prohibited_method_mentions: prohibitedMethods,
    date_mentions: dates,
    invalid_date_mentions: invalidDateMentions,
    disclosure_lines: unique(disclosureLines).slice(0, 20),
    uncertainty
  };
}
