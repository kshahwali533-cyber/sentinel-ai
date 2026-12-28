-- The current application uses account_entitlements for plan and usage decisions.
-- public.profiles is retained as legacy account metadata; clients have no active
-- profile-editing flow, so authenticated users must not update legacy control fields.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
