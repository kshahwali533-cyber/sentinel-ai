import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLocalCredentials = Boolean(url && publishableKey && serviceRoleKey);
const admin = hasLocalCredentials ? createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
}) : null;

function publicClient() {
  return createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });
}

async function createTestUser(label) {
  const client = publicClient();
  const email = `sentinel-team-e2e-${label}-${randomUUID()}@example.test`;
  const password = "Sentinel-Team-E2E-Password-2026!";
  const { data, error } = await client.auth.signUp({ email, password });
  assert.ifError(error);
  assert.ok(data.user?.id);
  let session = data.session;
  if (!session) {
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signedIn.error);
    session = signedIn.data.session;
  }
  assert.ok(session?.access_token);
  return { client, user: data.user, token: session.access_token };
}

async function invoke(handler, method, token, body = {}, query = {}) {
  let statusCode = 0;
  let payload = null;
  const response = {
    setHeader() {},
    status(code) { statusCode = code; return this; },
    json(value) { payload = value; return this; }
  };
  await handler({ method, headers: { authorization: `Bearer ${token}` }, body, query }, response);
  return { statusCode, payload };
}

test("isolated Supabase enforces workspace membership, invitations, roles, policies and audit boundaries", { skip: !hasLocalCredentials }, async () => {
  const owner = await createTestUser("owner");
  const invited = await createTestUser("invited");
  const outsider = await createTestUser("outsider");
  const limitedUser = await createTestUser("workspace-cap");
  const secondOwner = await createTestUser("workspace-cap-inviter");
  let organizationId = null;
  let secondOwnerOrganizationId = null;
  const extraOrganizationIds = [];
  const limitedOrganizationIds = [];
  let monitoringSiteId = null;

  try {
    const { default: organizationsHandler } = await import("../api/organizations.js");
    const { default: adminHandler } = await import("../api/organization-admin.js");
    const { default: assetsHandler } = await import("../api/organization-assets.js");

    const created = await invoke(organizationsHandler, "POST", owner.token, {
      action: "create", name: "Sentinel Isolated E2E Team"
    });
    assert.equal(created.statusCode, 201);
    organizationId = created.payload.organization.id;
    assert.ok(organizationId);

    const concurrentWorkspaceCreates = await Promise.all(
      [1, 2, 3].map((index) => invoke(organizationsHandler, "POST", owner.token, {
        action: "create", name: `Sentinel Concurrent Workspace ${index}`
      }))
    );
    assert.deepEqual(concurrentWorkspaceCreates.map((result) => result.statusCode).sort(), [201, 201, 429],
      "parallel workspace creation must never exceed the three-workspace account cap");
    extraOrganizationIds.push(...concurrentWorkspaceCreates
      .filter((result) => result.statusCode === 201)
      .map((result) => result.payload.organization.id));

    const defaultPolicy = await admin.from("organization_policies")
      .select("allow_member_invites,allow_asset_sharing,audit_export_enabled")
      .eq("organization_id", organizationId).single();
    assert.ifError(defaultPolicy.error);
    assert.deepEqual(defaultPolicy.data, {
      allow_member_invites: true, allow_asset_sharing: true, audit_export_enabled: true
    });

    const duplicateInviteResults = await Promise.all([
      invoke(organizationsHandler, "POST", owner.token, {
        action: "invite", organizationId, email: invited.user.email, role: "analyst"
      }),
      invoke(organizationsHandler, "POST", owner.token, {
        action: "invite", organizationId, email: invited.user.email, role: "analyst"
      })
    ]);
    assert.deepEqual(duplicateInviteResults.map((result) => result.statusCode).sort(), [201, 409],
      "concurrent duplicate invitations must serialize to one creation and one conflict");
    const invitation = duplicateInviteResults.find((result) => result.statusCode === 201);
    assert.equal(invitation.payload.invitation.role, "analyst");
    const duplicateInviteAudit = await admin.from("organization_audit_events")
      .select("id,details").eq("organization_id", organizationId)
      .eq("event_type", "member.invited")
      .eq("details->>email", invited.user.email.toLowerCase());
    assert.ifError(duplicateInviteAudit.error);
    assert.equal(duplicateInviteAudit.data.length, 1,
      "the rejected duplicate must not create a second audit event");

    const revocableInvitation = await invoke(organizationsHandler, "POST", owner.token, {
      action: "invite", organizationId, email: "revoked-invite@example.test", role: "member"
    });
    assert.equal(revocableInvitation.statusCode, 201);
    const revoked = await invoke(organizationsHandler, "POST", owner.token, {
      action: "revoke_invitation", organizationId,
      invitationId: revocableInvitation.payload.invitation.id
    });
    assert.equal(revoked.statusCode, 200);
    assert.equal(revoked.payload.revoked, true);
    const revokedInvitationAudit = await admin.from("organization_audit_events")
      .select("id").eq("organization_id", organizationId)
      .eq("event_type", "member.invitation_revoked");
    assert.ifError(revokedInvitationAudit.error);
    assert.equal(revokedInvitationAudit.data.length, 1,
      "revoking an invitation must persist its audit event atomically");

    assert.equal(invitation.payload.delivery, "manual_share");
    assert.match(invitation.payload.token, /^[a-f0-9]{64}$/);

    const pendingForInvitee = await invoke(organizationsHandler, "GET", invited.token);
    assert.equal(pendingForInvitee.statusCode, 200);
    assert.equal(pendingForInvitee.payload.invitations.length, 1);
    assert.equal(pendingForInvitee.payload.invitations[0].organization_id, organizationId);

    const outsiderBeforeJoin = await invoke(organizationsHandler, "GET", outsider.token);
    assert.equal(outsiderBeforeJoin.statusCode, 200);
    assert.equal(outsiderBeforeJoin.payload.organizations.length, 0);
    assert.equal(outsiderBeforeJoin.payload.invitations.length, 0);

    const accepted = await invoke(organizationsHandler, "POST", invited.token, {
      action: "accept_invitation", token: invitation.payload.token
    });
    assert.equal(accepted.statusCode, 200);
    assert.equal(accepted.payload.accepted, true);
    assert.equal(accepted.payload.organizationId, organizationId);

    const invitedDashboard = await invoke(organizationsHandler, "GET", invited.token);
    assert.equal(invitedDashboard.statusCode, 200);
    assert.equal(invitedDashboard.payload.organizations.length, 1);
    assert.equal(invitedDashboard.payload.organizations[0].my_role, "analyst");
    assert.deepEqual(invitedDashboard.payload.organizations[0].invitations, []);
    assert.deepEqual(invitedDashboard.payload.organizations[0].audit_events, []);

    // Two simultaneous invitations must not let one account exceed three workspaces.
    for (let index = 1; index <= 2; index += 1) {
      const workspace = await invoke(organizationsHandler, "POST", limitedUser.token, {
        action: "create", name: "Sentinel Limited Account Workspace " + index
      });
      assert.equal(workspace.statusCode, 201);
      limitedOrganizationIds.push(workspace.payload.organization.id);
    }
    const secondOwnerWorkspace = await invoke(organizationsHandler, "POST", secondOwner.token, {
      action: "create", name: "Sentinel Second Inviter Workspace"
    });
    assert.equal(secondOwnerWorkspace.statusCode, 201);
    secondOwnerOrganizationId = secondOwnerWorkspace.payload.organization.id;

    const firstCapInvitation = await invoke(organizationsHandler, "POST", owner.token, {
      action: "invite", organizationId, email: limitedUser.user.email, role: "member"
    });
    const secondCapInvitation = await invoke(organizationsHandler, "POST", secondOwner.token, {
      action: "invite", organizationId: secondOwnerOrganizationId,
      email: limitedUser.user.email, role: "member"
    });
    assert.equal(firstCapInvitation.statusCode, 201);
    assert.equal(secondCapInvitation.statusCode, 201);

    const concurrentAcceptances = await Promise.all([
      invoke(organizationsHandler, "POST", limitedUser.token, {
        action: "accept_invitation", token: firstCapInvitation.payload.token
      }),
      invoke(organizationsHandler, "POST", limitedUser.token, {
        action: "accept_invitation", token: secondCapInvitation.payload.token
      })
    ]);
    assert.deepEqual(concurrentAcceptances.map((result) => result.statusCode).sort(), [200, 429],
      "concurrent invitation acceptance must serialize at the three-workspace account cap");
    const limitedDashboard = await invoke(organizationsHandler, "GET", limitedUser.token);
    assert.equal(limitedDashboard.statusCode, 200);
    assert.equal(limitedDashboard.payload.organizations.length, 3);

    const analystDirectAudit = await invited.client.from("organization_audit_events")
      .select("id").eq("organization_id", organizationId);
    assert.ok(analystDirectAudit.error, "non-admin members must not read audit events directly");

    const outsiderWorkspace = await invoke(organizationsHandler, "POST", outsider.token, {
      action: "invite", organizationId, email: "nobody@example.test", role: "member"
    });
    assert.equal(outsiderWorkspace.statusCode, 404);
    const outsiderPolicy = await invoke(adminHandler, "GET", outsider.token, {}, { organizationId });
    assert.equal(outsiderPolicy.statusCode, 404);
    const outsiderAssets = await invoke(assetsHandler, "GET", outsider.token, {}, { organizationId });
    assert.equal(outsiderAssets.statusCode, 404);

    const analystInvite = await invoke(organizationsHandler, "POST", invited.token, {
      action: "invite", organizationId, email: "another@example.test", role: "member"
    });
    assert.equal(analystInvite.statusCode, 403);
    const analystPolicyChange = await invoke(adminHandler, "POST", invited.token, {
      action: "update_policy", organizationId,
      allow_member_invites: false, allow_asset_sharing: false, audit_export_enabled: false
    });
    assert.equal(analystPolicyChange.statusCode, 403);

    const promoted = await invoke(organizationsHandler, "POST", owner.token, {
      action: "change_role", organizationId, userId: invited.user.id, role: "admin"
    });
    assert.equal(promoted.statusCode, 200);
    assert.equal(promoted.payload.member.role, "admin");

    const adminPolicy = await invoke(adminHandler, "GET", invited.token, {}, { organizationId });
    assert.equal(adminPolicy.statusCode, 200);
    assert.equal(adminPolicy.payload.my_role, "admin");
    assert.equal(adminPolicy.payload.can_manage, false);

    const adminCannotInviteAnotherAdmin = await invoke(organizationsHandler, "POST", invited.token, {
      action: "invite", organizationId, email: "new-admin@example.test", role: "admin"
    });
    assert.equal(adminCannotInviteAnotherAdmin.statusCode, 403);
    const adminDashboardAfterPromotion = await invoke(organizationsHandler, "GET", invited.token);
    assert.equal(adminDashboardAfterPromotion.statusCode, 200);
    assert.ok(adminDashboardAfterPromotion.payload.organizations[0].audit_events.length > 0,
      "admins must retain audit access through the server-authorized workspace API");

    // Exercise shared-asset writes through the transactional API/database path.
    const hostname = "sentinel-team-e2e-" + randomUUID() + ".example.test";
    const monitoredSite = await admin.from("monitoring_sites").insert({
      user_id: owner.user.id,
      url: "https://" + hostname,
      hostname,
      verification_token: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""),
      verified_at: new Date().toISOString(),
      status: "active",
      next_scan_at: new Date(Date.now() + 60 * 60 * 1000).toISOString()
    }).select("id").single();
    assert.ifError(monitoredSite.error);
    monitoringSiteId = monitoredSite.data.id;

    // The server-only RPC runs as service_role with SECURITY INVOKER semantics;
    // its role and policy checks must still pass against real local Supabase.
    const shared = await invoke(assetsHandler, "POST", owner.token, {
      action: "share", organizationId, monitoringSiteId
    });
    assert.equal(shared.statusCode, 201);
    assert.equal(shared.payload.asset.monitoring_site_id, monitoringSiteId);
    assert.ok(shared.payload.asset.id);

    const visibleSharedAssets = await invoke(assetsHandler, "GET", invited.token, {}, { organizationId });
    assert.equal(visibleSharedAssets.statusCode, 200);
    assert.equal(visibleSharedAssets.payload.assets.length, 1);
    assert.equal(visibleSharedAssets.payload.assets[0].monitoring_site.id, monitoringSiteId);

    const ownerPolicyChange = await invoke(adminHandler, "POST", owner.token, {
      action: "update_policy", organizationId,
      allow_member_invites: false, allow_asset_sharing: false, audit_export_enabled: false
    });
    assert.equal(ownerPolicyChange.statusCode, 200);
    assert.equal(ownerPolicyChange.payload.policy.allow_member_invites, false);
    assert.equal(ownerPolicyChange.payload.policy.allow_asset_sharing, false);
    assert.equal(ownerPolicyChange.payload.policy.audit_export_enabled, false);

    const blockedShare = await invoke(assetsHandler, "POST", owner.token, {
      action: "share", organizationId, monitoringSiteId
    });
    assert.equal(blockedShare.statusCode, 403,
      "disabling sharing must prevent new shares");

    const removedSharedAsset = await invoke(assetsHandler, "POST", owner.token, {
      action: "remove", organizationId, assetId: shared.payload.asset.id
    });
    assert.equal(removedSharedAsset.statusCode, 200,
      "disabling new shares must not prevent owners from revoking existing shares");
    assert.equal(removedSharedAsset.payload.removed, true);

    const assetAudit = await admin.from("organization_audit_events")
      .select("event_type,details").eq("organization_id", organizationId)
      .in("event_type", ["asset.shared", "asset.removed"]);
    assert.ifError(assetAudit.error);
    assert.deepEqual(new Set(assetAudit.data.map((event) => event.event_type)),
      new Set(["asset.shared", "asset.removed"]));
    assert.equal(assetAudit.data.find((event) => event.event_type === "asset.shared").details.hostname, hostname);

    const blockedInvite = await invoke(organizationsHandler, "POST", owner.token, {
      action: "invite", organizationId, email: "blocked@example.test", role: "member"
    });
    assert.equal(blockedInvite.statusCode, 403);
    const blockedAuditExport = await invoke(adminHandler, "POST", invited.token, {
      action: "export_audit", organizationId
    });
    assert.equal(blockedAuditExport.statusCode, 403);

    const ownerSelfRemoval = await invoke(organizationsHandler, "POST", owner.token, {
      action: "remove_member", organizationId, userId: owner.user.id
    });
    assert.equal(ownerSelfRemoval.statusCode, 400);

    const audit = await admin.from("organization_audit_events")
      .select("event_type").eq("organization_id", organizationId);
    assert.ifError(audit.error);
    const eventTypes = new Set(audit.data.map((event) => event.event_type));
    for (const event of [
      "organization.created", "member.invited", "member.invitation_accepted",
      "member.role_changed", "workspace.security_policy_updated"
    ]) assert.ok(eventTypes.has(event), `missing audit event: ${event}`);

    const memberRls = await invited.client.from("organizations").select("id").eq("id", organizationId);
    assert.ifError(memberRls.error);
    assert.equal(memberRls.data.length, 1);
    const outsiderRls = await outsider.client.from("organizations").select("id").eq("id", organizationId);
    assert.ifError(outsiderRls.error);
    assert.equal(outsiderRls.data.length, 0);

    const removed = await invoke(organizationsHandler, "POST", owner.token, {
      action: "remove_member", organizationId, userId: invited.user.id
    });
    assert.equal(removed.statusCode, 200);
    assert.equal(removed.payload.removed, true);
    const removedMemberDashboard = await invoke(organizationsHandler, "GET", invited.token);
    assert.equal(removedMemberDashboard.statusCode, 200);
    assert.equal(removedMemberDashboard.payload.organizations.length, 0);
  } finally {
    if (organizationId) await admin.from("organizations").delete().eq("id", organizationId);
    if (extraOrganizationIds.length) await admin.from("organizations").delete().in("id", extraOrganizationIds);
    if (limitedOrganizationIds.length) await admin.from("organizations").delete().in("id", limitedOrganizationIds);
    if (secondOwnerOrganizationId) await admin.from("organizations").delete().eq("id", secondOwnerOrganizationId);
    if (monitoringSiteId) await admin.from("monitoring_sites").delete().eq("id", monitoringSiteId);
    await admin.auth.admin.deleteUser(owner.user.id);
    await admin.auth.admin.deleteUser(invited.user.id);
    await admin.auth.admin.deleteUser(outsider.user.id);
    await admin.auth.admin.deleteUser(limitedUser.user.id);
    await admin.auth.admin.deleteUser(secondOwner.user.id);
  }
});
