export function isVerifiedMemberAsset(site, memberIds) {
  return Boolean(
    site &&
    typeof site.id === "string" &&
    typeof site.user_id === "string" &&
    site.verified_at &&
    Array.isArray(memberIds) &&
    memberIds.includes(site.user_id)
  );
}

/**
 * Return only the requesting member's verified assets that are not already
 * shared. Other members' private monitoring inventory is never exposed.
 */
export function getAvailableTeamAssets(availableAssets, sharedIds, sharingEnabled, requestingUserId) {
  if (!sharingEnabled || !Array.isArray(availableAssets) || !(sharedIds instanceof Set) ||
      typeof requestingUserId !== "string" || !requestingUserId) {
    return [];
  }
  return availableAssets.filter((asset) =>
    asset &&
    asset.user_id === requestingUserId &&
    asset.verified_at &&
    typeof asset.id === "string" &&
    !sharedIds.has(asset.id)
  );
}
