-- 0020_refund_second_approval : à partir de settings.mismatch_review_usd_minor, un remboursement noté « à la main »
-- est proposé par une personne et confirmé par une autre (settled_by). Aucune relance tant que la proposition est en attente.
alter table refunds
  add column proposed_note text,
  add column proposed_at timestamptz,
  add column proposed_by uuid references profiles(id) on delete set null,
  add column rejected_note text,
  add column rejected_by uuid references profiles(id) on delete set null,
  add constraint refunds_proposal_complete check ((proposed_at is null) = (proposed_note is null)),
  -- Dernier rempart : la base refuse qu'une même personne propose et confirme.
  add constraint refunds_two_people check (status <> 'manual' or proposed_by is null or settled_by is null or proposed_by <> settled_by);
