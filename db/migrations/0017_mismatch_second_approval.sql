-- 0017_mismatch_second_approval : double validation des retraits bloqués à partir d'un seuil (settings.mismatch_review_usd_minor).
-- Une personne propose la décision, une autre la confirme (resolved_by) ou la refuse.
alter table payment_mismatches
  add column proposed_outcome text check (proposed_outcome in ('payout_paid','payout_failed')),
  add column proposed_note text,
  add column proposed_at timestamptz,
  add column proposed_by uuid references profiles(id) on delete set null,
  add column rejected_note text,
  add column rejected_by uuid references profiles(id) on delete set null,
  add constraint payment_mismatches_proposal_complete check ((proposed_outcome is null) = (proposed_at is null) and (proposed_outcome is null) = (proposed_note is null)),
  -- Dernier rempart : la base refuse qu'une même personne propose et confirme.
  add constraint payment_mismatches_two_people check (resolved_at is null or proposed_by is null or resolved_by is null or proposed_by <> resolved_by);
