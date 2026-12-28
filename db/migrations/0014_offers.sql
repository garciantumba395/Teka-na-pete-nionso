-- 0014_offers : offres de prix (négociation). La table offers existe depuis 0001 ; elle n'était pas encore utilisée.
-- expires_at a deux sens successifs : date limite de réponse tant que l'offre est « pending », puis, une fois acceptée,
-- date limite pour commander au prix convenu.

-- Commande qui a consommé l'offre. L'offre redevient utilisable si cette commande expire ou est annulée (état calculé à la
-- lecture à partir du statut de la commande : aucune écriture à synchroniser).
alter table offers add column order_id uuid references orders(id) on delete set null;
alter table offers add column responded_at timestamptz;

-- Une seule offre en attente par conversation : la base tranche si deux envois arrivent en même temps.
create unique index offers_one_pending_per_conversation on offers (conversation_id) where status = 'pending';
-- Offres acceptées d'un acheteur sur un article : lues à chaque commande, fiche et panier.
create index offers_accepted_idx on offers (buyer_id, item_id) where status = 'accepted';
-- Une commande consomme au plus une offre par article.
create unique index offers_order_item_uq on offers (order_id, item_id) where order_id is not null;
create index messages_offer_idx on messages (offer_id) where offer_id is not null;

-- RLS : déjà activée sans politique sur offers et messages par 0003 (aucune nouvelle table ici).
