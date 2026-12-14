import { isIP } from "node:net";

const MAX_RULES_LENGTH = 12000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const METHOD_PATTERN = /\b(GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE|TRACE|CONNECT)\b/gi;
function unique(values) { return [...new Set(values.map((value) => value.trim()).filter(Boolean))]; }
export function analyzeChallengeScopeText(input) {
  if (typeof input !== "string" || !input.trim() || input.length > MAX_RULES_LENGTH) return null;
  const text = input.replace(/\r\n?/g, "\n");
  const urls = unique((text.match(/https:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z0-9._~!$&'()*+,;=:@%/-]*)?/gi) || []).map((value) => {
    try { const url = new URL(value); if (url.username || url.password || isIP(url.hostname)) return ""; return url.origin + (url.pathname === "/" ? "" : url.pathname); }
    catch { return ""; }
  })).slice(0, 50);
  const hosts = unique(urls.map((value) => new URL(value).hostname)).slice(0, 50);
  const exclusions = unique(text.split("\n").filter((line) => /\b(excluded?|out[- ]of[- ]scope|not permitted|prohibited|do not test|forbidden)\b/i.test(line))).slice(0, 30);
  const methodMentions = unique([...text.matchAll(METHOD_PATTERN)].map((match) => match[1].toUpperCase()));
  const blockedMethods = methodMentions.filter((method) => !SAFE_METHODS.has(method));
  const dates = unique((text.match(/\b(?:20\d{2})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g) || [])).slice(0, 20);
  const disclosureLines = unique(text.split("\n").filter((line) => /\b(disclosure|reporting|disclose|triage|response time|embargo|coordinated vulnerability)\b/i.test(line))).slice(0, 20);
  const uncertainty = [];
  if (!hosts.length) uncertainty.push("No explicit HTTPS asset host was detected.");
  if (!exclusions.length) uncertainty.push("No explicit exclusion statement was detected.");
  if (!methodMentions.length) uncertainty.push("No HTTP methods were detected; permitted methods remain unknown.");
  if (blockedMethods.length) uncertainty.push("Potentially intrusive methods were mentioned and must not be used: " + blockedMethods.join(", ") + ".");
  if (!dates.length) uncertainty.push("No ISO-format dates were detected; program validity and deadlines remain unverified.");
  return { format: "sentinel-scope-draft-v1", mode: "analysis_only", authorization_granted: false, human_review_required: true,
    source_text_length: text.length, candidate_assets: hosts.map((hostname) => ({ hostname, verified: false, authorization: "not_established" })),
    candidate_urls: urls, exclusion_lines: exclusions, method_mentions: methodMentions,
    safe_method_mentions: methodMentions.filter((method) => SAFE_METHODS.has(method)), blocked_method_mentions: blockedMethods,
    date_mentions: dates, disclosure_lines: disclosureLines, uncertainty };
}
