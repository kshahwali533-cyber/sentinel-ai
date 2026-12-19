-- Cover every Challenge Hub foreign key so parent deletion and owner-scoped joins
-- do not require sequential scans as the workspace grows. These indexes are additive.
CREATE INDEX IF NOT EXISTS research_challenge_events_actor_user_id_fk_idx
  ON public.research_challenge_events (actor_user_id);

CREATE INDEX IF NOT EXISTS research_challenge_events_challenge_owner_fk_idx
  ON public.research_challenge_events (challenge_id, owner_user_id);

CREATE INDEX IF NOT EXISTS research_challenge_evidence_challenge_owner_fk_idx
  ON public.research_challenge_evidence (challenge_id, owner_user_id);

CREATE INDEX IF NOT EXISTS research_challenge_evidence_owner_user_id_fk_idx
  ON public.research_challenge_evidence (owner_user_id);

CREATE INDEX IF NOT EXISTS research_challenge_notes_challenge_owner_fk_idx
  ON public.research_challenge_notes (challenge_id, owner_user_id);

CREATE INDEX IF NOT EXISTS research_challenge_notes_owner_user_id_fk_idx
  ON public.research_challenge_notes (owner_user_id);

CREATE INDEX IF NOT EXISTS research_challenges_authorization_case_owner_fk_idx
  ON public.research_challenges (authorization_case_id, owner_user_id);
