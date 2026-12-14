-- Challenge Hub two-user isolation and schema verification.
-- This file runs only against the disposable local Supabase database in GitHub Actions.

BEGIN;

INSERT INTO auth.users (id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

SET LOCAL ROLE service_role;

INSERT INTO public.research_cases (id, owner_user_id, title)
VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tenant A authorization case'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Tenant B authorization case');

INSERT INTO public.research_challenges
  (id, owner_user_id, title, challenge_type, source_name, source_url, authorization_case_id)
VALUES
  ('aaaaaaaa-1000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Tenant A CTF challenge', 'ctf', 'Official CTF', 'https://ctf-a.example/challenges/1',
   'aaaaaaaa-0000-4000-8000-000000000001'),
  ('bbbbbbbb-1000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'Tenant B bug bounty', 'bug_bounty', 'Program B', 'https://program-b.example/security',
   'bbbbbbbb-0000-4000-8000-000000000002');

INSERT INTO public.research_challenge_notes (challenge_id, owner_user_id, content)
VALUES
  ('aaaaaaaa-1000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tenant A private observation'),
  ('bbbbbbbb-1000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Tenant B private observation');

INSERT INTO public.research_challenge_evidence
  (challenge_id, owner_user_id, evidence_type, title, description, sha256)
VALUES
  ('aaaaaaaa-1000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'hash', 'Tenant A evidence', 'Sanitized test evidence', repeat('a', 64)),
  ('bbbbbbbb-1000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'hash', 'Tenant B evidence', 'Sanitized test evidence', repeat('b', 64));

INSERT INTO public.research_challenge_events (challenge_id, owner_user_id, actor_user_id, event_type)
VALUES
  ('aaaaaaaa-1000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'challenge.created'),
  ('bbbbbbbb-1000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'challenge.created');

DO $$
BEGIN
  BEGIN
    INSERT INTO public.research_challenge_notes (challenge_id, owner_user_id, content)
    VALUES ('aaaaaaaa-1000-4000-8000-000000000001',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            'cross-owner attachment must fail');
    RAISE EXCEPTION 'Cross-owner child attachment unexpectedly succeeded';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.research_challenges
      (owner_user_id, title, challenge_type, authorization_case_id)
    VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            'Cross-owner authorization link', 'authorized_assessment',
            'aaaaaaaa-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Cross-owner authorization link unexpectedly succeeded';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END
$$;

RESET ROLE;

DO $$
DECLARE
  table_name text;
  table_names text[] := ARRAY[
    'research_challenges',
    'research_challenge_notes',
    'research_challenge_evidence',
    'research_challenge_events'
  ];
BEGIN
  FOREACH table_name IN ARRAY table_names LOOP
    IF NOT (SELECT relrowsecurity
            FROM pg_class
            WHERE oid = format('public.%I', table_name)::regclass) THEN
      RAISE EXCEPTION 'RLS is not enabled on %', table_name;
    END IF;

    IF has_table_privilege('anon', format('public.%I', table_name), 'SELECT')
       OR has_table_privilege('authenticated', format('public.%I', table_name), 'SELECT')
       OR has_table_privilege('authenticated', format('public.%I', table_name), 'INSERT')
       OR has_table_privilege('authenticated', format('public.%I', table_name), 'UPDATE')
       OR has_table_privilege('authenticated', format('public.%I', table_name), 'DELETE') THEN
      RAISE EXCEPTION 'Client role unexpectedly has direct privileges on %', table_name;
    END IF;
  END LOOP;
END
$$;

SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.research_challenges) <> 2
     OR (SELECT count(*) FROM public.research_challenge_notes) <> 2
     OR (SELECT count(*) FROM public.research_challenge_evidence) <> 2
     OR (SELECT count(*) FROM public.research_challenge_events) <> 2 THEN
    RAISE EXCEPTION 'Trusted server role cannot read expected Challenge Hub fixture rows';
  END IF;
END
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.research_challenges;
    RAISE EXCEPTION 'authenticated role unexpectedly read Challenge Hub table';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.research_challenges;
    RAISE EXCEPTION 'anon role unexpectedly read Challenge Hub table';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;
RESET ROLE;

ROLLBACK;

SELECT 'PASS: Challenge Hub schema enforces two-user ownership, private links, RLS, and no direct browser table access.' AS result;
