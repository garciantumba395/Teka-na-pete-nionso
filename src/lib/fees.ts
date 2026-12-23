import { USD_CDF_RATE } from "./money";
import type { Currency } from "./types";

export interface FeeConfig {
  buyerProtection: { pctBps: number; fixedMinor: Record<Currency, number> };
  payout: { pctBps: number; minMinor: Record<Currency, number> };
  maxItemValueUsdMinor: number;
  orderPaymentTtlMs: number;
  handoverMaxAttempts: number;
  handoverLockMs: number;
  maxPhotos: number;
  claimWindowMs: number;
  /** Commande payée mais jamais remise : au-delà, remboursement automatique de l'acheteur. */
  unhandedOrderMs: number;
  /** Demande d'annulation de l'acheteur sans réponse du vendeur : au-delà, elle est traitée comme un refus (aucun mouvement d'argent). */
  cancelRequestTtlMs: number;
  /** Grille de livraison par coursier, selon la distance entre la commune de l'article et celle de l'acheteur. */
  shippingGrid: Record<ShippingZone, Record<Currency, number>>;
  /** Colis resté « remis au coursier » sans livraison au-delà de ce délai : remboursement automatique. */
  courierStaleMs: number;
  /** Qui règle le coursier : `seller` (défaut, les frais de livraison sont versés au vendeur à la libération) ou `platform` (ils restent sur `shipping_payable` jusqu'au règlement par l'assistance). */
  courierFeeMode: CourierFeeMode;
  /** agent U : offres de prix. Plancher en points de base du prix affiché, délai de réponse du vendeur, délai pour commander une fois l'offre acceptée. */
  offers: { minPctBps: number; pendingTtlMs: number; acceptedTtlMs: number };
  /** Annonce masquée par la modération : délai laissé au vendeur pour la corriger et la renvoyer en vérification. */
  hiddenFixMs: number;
  /** Retrait bloqué par un écart de montant : à partir de cette valeur (en cents USD, francs convertis), deux personnes doivent valider la clôture. */
  mismatchReviewUsdMinor: number;
}

export type CourierFeeMode = "seller" | "platform";
export const COURIER_FEE_MODES: CourierFeeMode[] = ["seller", "platform"];

export type ShippingZone = "sameCommune" | "sameCity" | "otherCity";

// VALEURS PAR DÉFAUT = PLACEHOLDERS, sauf celles marquées « validé » : elles ne viennent PAS de Vinted (non lues) et ne sont pas décidées.
// Avec la couche PostgreSQL, la table `settings` fait foi et surcharge ces valeurs (voir data/pg/settings.ts).
/** Tarif fixé en cents USD ; le montant en francs suit le taux de change (validé le 23/12/2026). */
const atRate = (usdMinor: number): Record<Currency, number> => ({ USD: usdMinor, CDF: usdMinor * USD_CDF_RATE });

export const FEES: FeeConfig = {
  buyerProtection: { pctBps: 500, fixedMinor: atRate(50) }, // 5 %, minimum 0,50 $ / 1 175 FC
  payout: { pctBps: 100, minMinor: atRate(500) }, // 1 %, minimum 5 $ / 11 750 FC
  maxItemValueUsdMinor: 100_000, // 1 000 USD, plafond à décider pour la RDC
  orderPaymentTtlMs: 15 * 60 * 1000,
  handoverMaxAttempts: 5,
  handoverLockMs: 15 * 60 * 1000,
  maxPhotos: 20,
  claimWindowMs: 48 * 3600 * 1000,
  unhandedOrderMs: 7 * 86_400_000, // PLACEHOLDER : 7 jours
  cancelRequestTtlMs: 3 * 86_400_000, // PLACEHOLDER : 3 jours
  // PLACEHOLDERS : à fixer avec les coursiers partenaires. Montants en unités mineures (cents / centimes de franc).
  shippingGrid: {
    sameCommune: atRate(200), // 4 700 FC
    sameCity: atRate(400), // 9 400 FC
    otherCity: atRate(1200), // 28 200 FC
  },
  courierStaleMs: 10 * 86_400_000, // PLACEHOLDER : 10 jours
  courierFeeMode: "seller", // DÉCISION PAR DÉFAUT, modifiable par le propriétaire du produit (settings.courier_fee_mode)
  offers: { minPctBps: 5000, pendingTtlMs: 24 * 3_600_000, acceptedTtlMs: 24 * 3_600_000 }, // validé le 23/12/2026 : 50 %, 24 h, 24 h
  hiddenFixMs: 24 * 3_600_000, // validé le 23/12/2026 : 24 heures (settings.hidden_fix_hours)
  mismatchReviewUsdMinor: 10_000, // validé le 23/12/2026 : 100 $ (settings.mismatch_review_usd_minor)
};

/** Zone de tarification : même commune, même ville (même parent), ou autre ville. Origine ou destination inconnue : « même ville ». */
export function shippingZone(
  originAreaId: string | null | undefined,
  destAreaId: string | null | undefined,
  areas: { id: string; parentId: string | null }[],
): ShippingZone {
  if (!originAreaId || !destAreaId) return "sameCity";
  if (originAreaId === destAreaId) return "sameCommune";
  const parent = (id: string) => areas.find((a) => a.id === id)?.parentId ?? null;
  return parent(originAreaId) !== null && parent(originAreaId) === parent(destAreaId) ? "sameCity" : "otherCity";
}

export function shippingFee(zone: ShippingZone, currency: Currency, cfg: FeeConfig = FEES): number {
  return cfg.shippingGrid[zone][currency];
}

export function protectionFee(itemsMinor: number, currency: Currency, cfg: FeeConfig = FEES): number {
  const pct = Math.round((itemsMinor * cfg.buyerProtection.pctBps) / 10_000);
  return Math.max(pct, cfg.buyerProtection.fixedMinor[currency]);
}

export function payoutFee(amountMinor: number, cfg: FeeConfig = FEES): number {
  return Math.round((amountMinor * cfg.payout.pctBps) / 10_000);
}
