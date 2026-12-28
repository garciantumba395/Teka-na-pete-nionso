-- 0015_moderation_plus : annonce masquée à corriger, et blocage permanent d'un membre.
-- Aucune nouvelle table : `items.hidden_reason` (motif général), `items.fix_deadline` (fin du délai), `sanctions` et
-- `profiles.status` existent depuis 0001 ; les droits de l'API publique (0003) s'appliquent donc déjà.

-- 1. Date à laquelle le vendeur a renvoyé son annonce masquée en vérification (null : pas renvoyée).
alter table items add column review_requested_at timestamptz;
create index items_review_queue_idx on items (review_requested_at) where status = 'hidden' and review_requested_at is not null;

-- 2. Un seul blocage permanent en cours par membre (le déblocage renseigne ends_at).
create unique index sanctions_one_open_ban on sanctions (user_id) where kind = 'ban' and ends_at is null;

-- 3. Une commande annulée, expirée ou remboursée remet ses articles en vente, SAUF si leur vendeur est bloqué : ils sont alors
-- retirés. Placé dans le trigger pour couvrir tous les chemins, y compris un litige tranché bien après le blocage.
create or replace function orders_close_items() returns trigger
language plpgsql as $$
begin
  if new.status in ('cancelled','expired','refunded') and old.status <> new.status then
    update order_items set is_open = false where order_id = new.id;
    update items i
       set status = case when exists (select 1 from profiles p where p.id = i.seller_id and p.status = 'banned') then 'removed' else 'active' end,
           updated_at = now()
      where i.id in (select item_id from order_items where order_id = new.id) and i.status = 'reserved';
  elsif new.status = 'completed' and old.status <> 'completed' then
    update items set status = 'sold', updated_at = now()
      where id in (select item_id from order_items where order_id = new.id);
  end if;
  return null;
end $$;
