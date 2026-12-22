// ---- agent U : offres de prix (négociation)
// Règles COMMUNES aux deux couches de données (factice et PostgreSQL) : un seul endroit, donc le même comportement.
//
//  - L'acheteur propose un prix dans la devise de l'annonce, strictement inférieur au prix affiché et au moins égal au
//    plancher (FEES.offers.minPctBps). Une seule offre en attente par conversation.
//  - Offre acceptée : l'acheteur, et lui seul, commande à ce prix jusqu'à `expiresAt`. Le prix public ne bouge pas et
//    l'article n'est PAS réservé : un autre acheteur peut l'acheter au prix affiché (premier arrivé).
//  - Si l'annonce change de prix, l'offre reste EXACTE (le vendeur s'est engagé sur un montant), sauf si elle n'a plus de
//    sens : autre devise, ou prix affiché descendu au niveau de l'offre ou en dessous. Elle est alors CADUQUE (« lapsed »).
//  - L'offre est consommée par la commande. Commande expirée ou annulée : elle redevient utilisable jusqu'à sa date limite.
//    Commande remboursée après litige : elle reste consommée.
//  - Lot (panier) : le prix convenu s'applique à la ligne de l'article concerné ; les autres lignes gardent leur prix.
import { FEES, protectionFee, type FeeConfig } from "./fees";
import { AppError, type Currency, type ItemStatus, type OfferForm, type OfferStatus, type OfferView, type OrderStatus } from "./types";

export type StoredOfferStatus = "pending" | "accepted" | "declined" | "expired" | "withdrawn";

/** Une offre et ce qu'il faut savoir de l'annonce et de la commande liée pour en déduire l'état réel. */
export interface OfferFacts {
  id: string;
  conversationId: string;
  itemId: string;
  buyerId: string;
  amountMinor: number;
  currency: Currency;
  status: StoredOfferStatus;
  expiresAt: number;
  createdAt: number;
  orderId: string | null;
  orderStatus: OrderStatus | null;
  itemStatus: ItemStatus;
  itemPriceMinor: number;
  itemCurrency: Currency;
}

/** État réel d'une offre à l'instant `at` : l'expiration et la caducité se calculent, elles ne dépendent d'aucune tâche planifiée. */
export function offerState(o: OfferFacts, at: number): OfferStatus {
  if (o.status !== "pending" && o.status !== "accepted") return o.status;
  if (o.status === "accepted" && o.orderId && o.orderStatus && o.orderStatus !== "cancelled" && o.orderStatus !== "expired") return "used";
  if (at >= o.expiresAt) return "expired";
  if (o.itemCurrency !== o.currency || o.itemPriceMinor <= o.amountMinor) return "lapsed";
  return o.status;
}

export function offerView(o: OfferFacts, role: "buyer" | "seller", at: number, cfg: FeeConfig = FEES): OfferView {
  const status = offerState(o, at);
  const available = o.itemStatus === "active";
  const actions: OfferView["actions"] = [];
  if (status === "pending") {
    if (role === "buyer") actions.push("withdraw");
    else actions.push(...(available ? (["accept", "decline"] as const) : (["decline"] as const)));
  }
  if (status === "accepted" && role === "buyer" && available) actions.push("order");
  return {
    id: o.id, itemId: o.itemId, amountMinor: o.amountMinor, currency: o.currency,
    protectedPriceMinor: o.amountMinor + protectionFee(o.amountMinor, o.currency, cfg),
    status, itemAvailable: available, createdAt: o.createdAt, expiresAt: o.expiresAt, orderId: status === "used" ? o.orderId : null, actions,
  };
}

/** Bornes d'une offre sur un prix affiché. En francs, on ne propose que des francs entiers (multiples de 100 centimes). */
export function offerBounds(priceMinor: number, currency: Currency, cfg: FeeConfig = FEES): { minMinor: number; maxMinor: number } {
  const step = currency === "CDF" ? 100 : 1;
  const minMinor = Math.max(step, Math.ceil((priceMinor * cfg.offers.minPctBps) / 10_000 / step) * step);
  return { minMinor, maxMinor: Math.ceil(priceMinor / step) * step - step };
}

/** Formulaire proposé à l'acheteur, ou null s'il ne peut pas faire d'offre maintenant. `current` : offres de la conversation. */
export function offerForm(
  p: { role: "buyer" | "seller"; itemStatus: ItemStatus; priceMinor: number; currency: Currency; counterpartGone: boolean; current: OfferFacts[] },
  at: number, cfg: FeeConfig = FEES,
): OfferForm | null {
  if (p.role !== "buyer" || p.itemStatus !== "active" || p.counterpartGone) return null;
  if (p.current.some((o) => ["pending", "accepted"].includes(offerState(o, at)))) return null;
  const { minMinor, maxMinor } = offerBounds(p.priceMinor, p.currency, cfg);
  return minMinor > maxMinor ? null : { priceMinor: p.priceMinor, currency: p.currency, minMinor, maxMinor };
}

/** Lève la première règle violée par une nouvelle offre ; ne modifie rien. */
export function assertProposable(
  item: { status: ItemStatus; priceMinor: number; currency: Currency }, current: OfferFacts[],
  input: { amountMinor: number; currency: Currency }, at: number, cfg: FeeConfig = FEES,
): void {
  if (item.status !== "active") throw new AppError("ITEM_UNAVAILABLE", "Cet article n'est plus disponible.", 409);
  const states = current.map((o) => offerState(o, at));
  if (states.includes("pending")) throw new AppError("OFFER_PENDING", "Tu as déjà une offre en attente. Retire-la pour en faire une autre.", 409);
  if (states.includes("accepted")) throw new AppError("OFFER_ALREADY_ACCEPTED", "Le vendeur a déjà accepté ton offre : commande l'article à ce prix.", 409);
  if (input.currency !== item.currency) throw new AppError("VALIDATION", "Ton offre doit être dans la devise de l'annonce.", 422, { amountMinor: "Ton offre doit être dans la devise de l'annonce." });
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
    throw new AppError("VALIDATION", "Indique un montant valide.", 422, { amountMinor: "Indique un montant valide." });
  if (item.currency === "CDF" && input.amountMinor % 100 !== 0)
    throw new AppError("VALIDATION", "Le prix en francs doit être un nombre entier.", 422, { amountMinor: "Le prix en francs doit être un nombre entier." });
  if (input.amountMinor >= item.priceMinor)
    throw new AppError("VALIDATION", "Ton offre doit être inférieure au prix affiché.", 422, { amountMinor: "Ton offre doit être inférieure au prix affiché." });
  if (input.amountMinor < offerBounds(item.priceMinor, item.currency, cfg).minMinor) {
    const pct = cfg.offers.minPctBps / 100;
    throw new AppError("VALIDATION", `Ton offre est trop basse : propose au moins ${pct} % du prix affiché.`, 422, { amountMinor: `Ton offre est trop basse : propose au moins ${pct} % du prix affiché.` });
  }
}

/** Vérifie que l'offre attend encore une réponse (accepter, refuser, retirer). */
export function assertPending(o: OfferFacts, at: number): void {
  const s = offerState(o, at);
  if (s === "pending") return;
  if (s === "expired") throw new AppError("OFFER_EXPIRED", "Cette offre a expiré.", 409);
  if (s === "lapsed") throw new AppError("OFFER_LAPSED", "Cette offre n'est plus valable : le prix ou la devise de l'annonce a changé.", 409);
  throw new AppError("INVALID_STATE", "Cette offre a déjà reçu une réponse.", 409);
}

/** Meilleure offre utilisable par article (la plus basse, s'il y en avait plusieurs). `offers` : offres acceptées de CET acheteur. */
export function usableOffers(offers: OfferFacts[], at: number): Map<string, OfferFacts> {
  const out = new Map<string, OfferFacts>();
  for (const o of offers) {
    if (offerState(o, at) !== "accepted") continue;
    const cur = out.get(o.itemId);
    if (!cur || o.amountMinor < cur.amountMinor) out.set(o.itemId, o);
  }
  return out;
}

/**
 * Le client peut annoncer les offres qu'il affiche (identifiants, JAMAIS un prix). Si l'une n'est plus utilisable, la commande est
 * refusée : sans cela, une offre expirée entre l'affichage et le clic ferait commander au prix public sans prévenir.
 */
export function assertExpectedOffers(expected: string[] | undefined, usable: Map<string, OfferFacts>): void {
  const ids = new Set([...usable.values()].map((o) => o.id));
  if ((expected ?? []).some((id) => !ids.has(id)))
    throw new AppError("OFFER_UNAVAILABLE", "Le prix convenu n'est plus utilisable. Recharge la page pour voir le prix actuel.", 409);
}
// ---- fin agent U
