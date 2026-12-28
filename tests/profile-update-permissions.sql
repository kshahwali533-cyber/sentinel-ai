DO $$
DECLARE
  update_policy_count integer;
BEGIN
  IF has_table_privilege('anon', 'public.profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'anon must not be able to update public.profiles';
  END IF;

  IF has_table_privilege('authenticated', 'public.profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated must not be able to update public.profiles';
  END IF;

  IF has_column_privilege('authenticated', 'public.profiles', 'plan', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.profiles', 'scans_used', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated retains an unexpected column-level UPDATE grant';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.profiles', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must retain SELECT for the existing own-profile policy';
  END IF;

  SELECT count(*) INTO update_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'profiles'
    AND cmd = 'UPDATE';

  IF update_policy_count <> 0 THEN
    RAISE EXCEPTION 'public.profiles must not retain a client UPDATE policy';
  END IF;
END;
$$;
