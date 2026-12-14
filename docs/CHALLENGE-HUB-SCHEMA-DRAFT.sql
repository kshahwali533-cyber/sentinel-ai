-- SENTINEL AI — CHALLENGE HUB DATABASE DRAFT
-- STATUS: REVIEW ONLY — NOT APPLIED. DO NOT RUN AGAINST PRODUCTION.
-- Private analysis workspace only. Inserts and source review never fetch URLs or contact targets.
-- No client role receives table privileges. Authenticated access is through the server API only.
-- Active testing, automatic discovery, file uploads, and automated disclosure are out of scope.

begin;

-- Add the composite key needed to enforce same-owner authorization-case links.
-- The existing research_cases.id primary key guarantees this constraint is unique.
alter table public.research_cases
  add constraint research_cases_id_owner_unique unique (id, owner_user_id);

create table public.research_challenges (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 10000),
  challenge_type text not null check (challenge_type in ('ctf','bug_bounty','authorized_assessment','code_review')),
  source_name text not null default '' check (char_length(source_name) <= 120),
  source_url text not null default '' check (source_url = '' or (source_url ~ '^https://' and char_length(source_url) <= 2048)),
  source_status text not null default 'unknown' check (source_status in ('unknown','active','paused','closed','stale')),
  source_checked_at timestamptz,
  source_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(source_snapshot) = 'object' and pg_column_size(source_snapshot) <= 8192),
  scope_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(scope_snapshot) = 'object' and pg_column_size(scope_snapshot) <= 8192),
  authorization_case_id uuid,
  workflow_status text not null default 'open'
    check (workflow_status in ('open','researching','report_ready','submitted','closed','archived')),
  result_state text not null default 'INCONCLUSIVE'
    check (result_state in ('VERIFIED','REFUTED','INCONCLUSIVE','SOLVED')),
  confidence text not null default 'low' check (confidence in ('low','medium','high')),
  limitations text not null default '' check (char_length(limitations) <= 5000),
  remediation text not null default '' check (char_length(remediation) <= 5000),
  acceptance_criteria text not null default '' check (char_length(acceptance_criteria) <= 3000),
  result_evidence_ids jsonb not null default '[]'::jsonb
    check (jsonb_typeof(result_evidence_ids) = 'array' and pg_column_size(result_evidence_ids) <= 4096),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint research_challenges_id_owner_unique unique (id, owner_user_id),
  constraint research_challenges_archive_state_check check (
    (workflow_status = 'archived' and archived_at is not null) or
    (workflow_status <> 'archived')
  ),
  constraint research_challenges_authorization_case_owner_fk
    foreign key (authorization_case_id, owner_user_id)
    references public.research_cases(id, owner_user_id) on delete set null (authorization_case_id)
);

create table public.research_challenge_notes (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  note_type text not null default 'observation'
    check (note_type in ('observation','hypothesis','test_plan','conclusion','remediation')),
  content text not null check (char_length(content) between 1 and 10000),
  source_reference text check (source_reference is null or char_length(source_reference) <= 2048),
  created_at timestamptz not null default now(),
  constraint research_challenge_notes_challenge_owner_fk
    foreign key (challenge_id, owner_user_id)
    references public.research_challenges(id, owner_user_id) on delete cascade
);

create table public.research_challenge_evidence (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  evidence_type text not null check (
    evidence_type in ('text_excerpt','file_reference','hash','screenshot_reference','log_excerpt','reproduction_step')
  ),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 5000),
  content_reference text check (
    content_reference is null or
    (char_length(content_reference) <= 512 and content_reference !~ '^https?://')
  ),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9A-Fa-f]{64}$'),
  created_at timestamptz not null default now(),
  constraint research_challenge_evidence_challenge_owner_fk
    foreign key (challenge_id, owner_user_id)
    references public.research_challenges(id, owner_user_id) on delete cascade
);

create table public.research_challenge_events (
  id bigint generated always as identity primary key,
  challenge_id uuid not null,
  owner_user_id uuid not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (char_length(btrim(event_type)) between 1 and 80),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192),
  created_at timestamptz not null default now(),
  constraint research_challenge_events_challenge_owner_fk
    foreign key (challenge_id, owner_user_id)
    references public.research_challenges(id, owner_user_id) on delete cascade
);

create index research_challenges_owner_updated_idx
  on public.research_challenges(owner_user_id, updated_at desc);
create index research_challenges_owner_status_idx
  on public.research_challenges(owner_user_id, workflow_status, result_state);
create index research_challenge_notes_parent_created_idx
  on public.research_challenge_notes(challenge_id, created_at desc);
create index research_challenge_evidence_parent_created_idx
  on public.research_challenge_evidence(challenge_id, created_at desc);
create index research_challenge_events_parent_created_idx
  on public.research_challenge_events(challenge_id, created_at desc);

alter table public.research_challenges enable row level security;
alter table public.research_challenge_notes enable row level security;
alter table public.research_challenge_evidence enable row level security;
alter table public.research_challenge_events enable row level security;

-- Policies are defense in depth. The browser receives no table grants; the
-- authenticated server API validates the JWT and filters every query by owner.
create policy research_challenges_select_own on public.research_challenges
  for select to authenticated using ((select auth.uid()) = owner_user_id);
create policy research_challenge_notes_select_own on public.research_challenge_notes
  for select to authenticated using (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.research_challenges c
      where c.id = challenge_id and c.owner_user_id = (select auth.uid())
    )
  );
create policy research_challenge_evidence_select_own on public.research_challenge_evidence
  for select to authenticated using (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.research_challenges c
      where c.id = challenge_id and c.owner_user_id = (select auth.uid())
    )
  );
create policy research_challenge_events_select_own on public.research_challenge_events
  for select to authenticated using (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.research_challenges c
      where c.id = challenge_id and c.owner_user_id = (select auth.uid())
    )
  );

revoke all on table
  public.research_challenges,
  public.research_challenge_notes,
  public.research_challenge_evidence,
  public.research_challenge_events
from public, anon, authenticated;

grant select, insert, update on public.research_challenges to service_role;
grant select, insert on public.research_challenge_notes to service_role;
grant select, insert on public.research_challenge_evidence to service_role;
grant select, insert on public.research_challenge_events to service_role;
grant usage, select on sequence public.research_challenge_events_id_seq to service_role;

commit;

-- REQUIRED ISOLATED-STAGING TESTS:
-- 1. RLS enabled on all four tables; anonymous and authenticated direct table access denied.
-- 2. Server API enforces owner isolation for parent and child rows with two distinct users.
-- 3. Composite owner foreign keys reject attaching notes/evidence/events to another user's challenge.
-- 4. No client update/delete access to append-only notes, evidence, or audit events.
-- 5. A linked authorization case must belong to the same owner; linking never authorizes a target.
-- 6. VERIFIED/REFUTED require evidence belonging to this challenge and explicit limitations.
-- 7. SOLVED requires evidence and acceptance criteria, and remains distinct from VERIFIED.
-- 8. Source URL is never fetched; creating, updating, or reviewing a source causes zero outbound traffic.
-- 9. Run Supabase security/performance advisors and inspect Data API exposure before any production migration.
-- 10. Do not activate this feature until isolated Auth/RLS/API tests pass and the owner approves the live migration.
