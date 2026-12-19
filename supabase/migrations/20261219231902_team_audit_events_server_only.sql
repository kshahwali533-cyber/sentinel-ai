-- Audit events are intentionally served only through the authenticated
-- workspace API, which enforces owner/admin roles. Prevent direct reads by
-- ordinary authenticated clients so database access matches that boundary.
REVOKE SELECT ON TABLE public.organization_audit_events FROM authenticated;
DROP POLICY IF EXISTS "Members can view organization audit events"
  ON public.organization_audit_events;
