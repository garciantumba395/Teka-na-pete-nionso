-- 0019_refunds : file des remboursements à envoyer au fournisseur de paiement.
-- La ligne est créée dans la MÊME transaction que l'écriture comptable : un arrêt du serveur avant l'appel ne la perd pas.
-- pending : jamais envoyé · sending : appel en cours · failed : refusé ou sans réponse · sent : accepté · manual : fait à la main.
create table refunds (
  id uuid primary key default gen_random_uuid(),          -- sert aussi de clé anti-doublon chez le fournisseur
  payment_id uuid not null unique references payments(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null check (currency in ('CDF','USD')),
  status text not null default 'pending' check (status in ('pending','sending','failed','sent','manual')),
  attempts int not null default 0 check (attempts >= 0),
  claimed_at timestamptz,                                  -- début du dernier envoi
  next_attempt_at timestamptz,                             -- null : plus de relance automatique
  failure text check (failure in ('refused','no_answer','interrupted')),
  failure_code text,
  uncertain boolean not null default false,                -- le fournisseur a peut-être versé : vérifier avant de relancer
  note text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  settled_by uuid references profiles(id) on delete set null,
  constraint refunds_settled check ((status in ('sent','manual')) = (settled_at is not null)),
  constraint refunds_manual_note check (status <> 'manual' or length(note) > 0)
);
create index refunds_open_idx on refunds (created_at) where status in ('pending','sending','failed');
create index refunds_settled_idx on refunds (settled_at desc) where settled_at is not null;

-- Reprise des échecs déjà journalisés. Leur issue réelle est inconnue : aucune relance automatique, une personne vérifie d'abord.
insert into refunds (payment_id, amount_minor, currency, status, attempts, claimed_at, failure, uncertain, created_at)
select distinct on (p.id) p.id, p.amount_minor, p.currency, 'failed', 1, a.created_at, 'no_answer', true, a.created_at
  from audit_log a join payments p on p.provider_ref = a.meta->>'providerRef'
 where a.action = 'refund_failed' and p.status = 'refunded'
 order by p.id, a.created_at desc;

-- Même traitement que 0003 : RLS activée sans politique, rien de lisible par les rôles d'API publique.
alter table refunds enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.refunds from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.refunds from authenticated';
  end if;
end $$;
