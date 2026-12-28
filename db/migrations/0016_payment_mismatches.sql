-- 0016_payment_mismatches : file de rapprochement des écarts de montant annoncés par le fournisseur de paiement.
-- audit_log garde chaque événement (journal, jamais modifié) ; cette table porte le TRAITEMENT : une ligne ouverte par
-- paiement ou retrait, close par une décision de l'assistance.
create table payment_mismatches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('payment','payout')),
  target_id uuid not null,
  provider_ref text,
  expected_minor bigint not null,
  expected_currency text not null,
  received_minor bigint,
  received_currency text,
  occurrences int not null default 1 check (occurrences > 0),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  outcome text check (outcome in ('refunded','nothing_received','payout_paid','payout_failed','already_settled')),
  note text,
  resolved_at timestamptz,
  resolved_by uuid references profiles(id) on delete set null,
  check ((resolved_at is null) = (outcome is null)),
  check (resolved_at is null or length(note) > 0)
);
-- Une seule ligne ouverte par opération : le même écart annoncé plusieurs fois incrémente occurrences.
create unique index payment_mismatches_one_open on payment_mismatches (kind, target_id) where resolved_at is null;
create index payment_mismatches_resolved_idx on payment_mismatches (resolved_at desc) where resolved_at is not null;

-- Reprise des écarts déjà journalisés (dernier montant annoncé pour chaque opération).
insert into payment_mismatches (kind, target_id, provider_ref, expected_minor, expected_currency, received_minor, received_currency, occurrences, created_at, last_seen_at)
select distinct on (target_type, target_id) target_type, target_id, meta->>'providerRef', (meta->>'expectedMinor')::bigint, meta->>'expectedCurrency',
       (meta->>'receivedMinor')::bigint, meta->>'receivedCurrency',
       count(*) over w, min(created_at) over w, max(created_at) over w
  from audit_log
 where action = 'provider_amount_mismatch' and target_type in ('payment','payout') and target_id is not null
window w as (partition by target_type, target_id)
 order by target_type, target_id, created_at desc;

-- Même traitement que 0003 : RLS activée sans politique, rien de lisible par les rôles d'API publique.
alter table payment_mismatches enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.payment_mismatches from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.payment_mismatches from authenticated';
  end if;
end $$;
