-- The current application uses account_entitlements for plan and usage decisions.
-- public.profiles is retained as legacy account metadata; clients have no active
-- profile-editing flow, so authenticated users must not update legacy control fields.
-- The hosted project has this table outside its tracked migration history, so
-- keep this migration safe for clean local Supabase resets where it may not exist.
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles';
    EXECUTE 'REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated';
  END IF;
END;
$$;
