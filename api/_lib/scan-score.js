/**
 * Calculate a conservative security-configuration score.
 * INFO checks are neutral; PASS, WARNING, and FAIL checks affect the score.
 */
export function calculateScanScore(checks) {
  if (!Array.isArray(checks)) {
    throw new TypeError("checks must be an array.");
  }

  const statuses = checks.map(check => String(check?.status || "").toUpperCase());
  const passed = statuses.filter(status => status === "PASS" || status === "PASSED").length;
  const warnings = statuses.filter(status => status === "WARNING" || status === "WARN").length;
  const failed = statuses.filter(status => status === "FAIL" || status === "FAILED").length;
  const informational = statuses.filter(status => status === "INFO" || status === "INFORMATIONAL").length;
  const scoredChecks = passed + warnings + failed;

  const score = scoredChecks === 0
    ? 0
    : Math.max(0, Math.min(100, Math.round((passed / scoredChecks) * 100)));

  let riskLevel = "Low";
  if (failed > 0 || score < 50 || warnings >= 5) {
    riskLevel = "High";
  } else if (score < 75 || warnings >= 2) {
    riskLevel = "Medium";
  }

  return {
    totalChecks: checks.length,
    passed,
    warnings,
    failed,
    informational,
    score,
    riskLevel
  };
}
