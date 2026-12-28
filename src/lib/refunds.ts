import { toUsdMinor } from "./money";
import type { PaymentProvider } from "./payments/provider";
import { AppError, type Currency, type PaymentMethod } from "./types";

// Remboursements chez le fournisseur : règles de relance partagées par les deux couches de données et l'écran.

export type RefundStatus = "pending" | "sending" | "failed" | "sent" | "manual";
/** refused : réponse négative claire. no_answer : erreur ou délai dépassé. interrupted : le serveur s'est arrêté pendant l'appel. */
export type RefundFailure = "refused" | "no_answer" | "interrupted";

const MIN = 60_000;
/** Attente après le 1er, 2e… échec. Au-delà, plus de relance automatique : l'assistance décide. */
export const REFUND_RETRY_DELAYS_MS = [5 * MIN, 30 * MIN, 120 * MIN, 720 * MIN, 1440 * MIN];
/** Un remboursement jamais envoyé après ce délai (arrêt du serveur) est repris par la tâche planifiée. */
export const REFUND_PENDING_GRACE_MS = 2 * MIN;
/** Un envoi resté « en cours » plus longtemps a été interrompu. */
export const REFUND_SENDING_STALE_MS = 10 * MIN;
export const REFUND_BATCH = 50;
export const REFUND_CLOSED_LIMIT = 20;

export interface RefundView {
  id: string;
  orderId: string | null;
  itemTitle: string | null;
  memberName: string;
  method: PaymentMethod;
  providerRef: string | null;
  amountMinor: number;
  currency: Currency;
  status: RefundStatus;
  attempts: number;
  failure: RefundFailure | null;
  failureCode: string | null;
  /** Le fournisseur a peut-être versé l'argent : relancer sans vérifier pourrait rembourser deux fois. */
  uncertain: boolean;
  createdAt: number;
  lastAttemptAt: number | null;
  nextAttemptAt: number | null;
  settledAt: number | null;
  settledByName: string | null;
  note: string | null;
  /** Vrai si un remboursement noté à la main doit être confirmé par une seconde personne (à partir du seuil). */
  needsSecond: boolean;
  /** Remboursement manuel proposé, en attente de confirmation ou (réglé) confirmé. Suspend toute relance. */
  proposal: { note: string; at: number; byName: string; mine: boolean } | null;
  /** Dernière proposition refusée ou retirée. */
  rejection: { note: string; byName: string } | null;
}

/** `proposedAt` : proposition lue à l'écran, pour ne jamais en confirmer une autre. */
export type RefundReview = { action: "confirm"; proposedAt: number } | { action: "reject"; note: string };

export const refundNeedsSecond = (amountMinor: number, currency: Currency, thresholdUsdMinor: number) => toUsdMinor(amountMinor, currency) >= thresholdUsdMinor;

export function checkRefundConfirm(p: { at: number; by: string | null }, staffId: string, seenAt: number): void {
  if (p.by === staffId) throw new AppError("SECOND_PERSON_REQUIRED", "Une autre personne de l'assistance doit confirmer cette décision.", 409);
  if (p.at !== seenAt) throw new AppError("INVALID_STATE", "La proposition a changé. Recharge la page.", 409);
}

export type RefundResult = { ok: true } | { ok: false; failure: RefundFailure; code: string | null };

/** Appelle le fournisseur sans jamais lever : le résultat est toujours enregistrable. */
export async function sendRefund(provider: PaymentProvider, r: { id: string; provider: string; providerRef: string | null; amountMinor: number; currency: Currency }): Promise<RefundResult> {
  // Paiement encaissé par un autre fournisseur (changement de prestataire) : celui-ci ne peut pas le rembourser.
  if (r.provider !== provider.name || !r.providerRef) return { ok: false, failure: "refused", code: "OTHER_PROVIDER" };
  try {
    const res = await provider.refund({ providerRef: r.providerRef, amountMinor: r.amountMinor, currency: r.currency, idempotencyKey: r.id });
    if (res.ok) return { ok: true };
    return { ok: false, failure: "refused", code: (res.failureCode ?? "").replace(/[^\w.-]/g, "").slice(0, 60) || null };
  } catch (e) {
    console.error("[refund] pas de réponse du fournisseur", (e as Error).message); // le détail reste dans le journal du serveur
    return { ok: false, failure: "no_answer", code: null };
  }
}

/** Suite d'un échec : date de la prochaine relance automatique, ou aucune s'il faut d'abord vérifier. */
export function afterRefundFailure(failure: RefundFailure, attempts: number, idempotent: boolean, now: number): { uncertain: boolean; nextAttemptAt: number | null } {
  const uncertain = failure !== "refused" && !idempotent;
  const delay = REFUND_RETRY_DELAYS_MS[attempts - 1];
  return { uncertain, nextAttemptAt: uncertain || delay === undefined ? null : now + delay };
}

export const refundSettled = () => new AppError("INVALID_STATE", "Ce remboursement est déjà réglé.", 409);
export const refundBusy = () => new AppError("REFUND_BUSY", "Un envoi est déjà en cours pour ce remboursement. Réessaie dans quelques minutes.", 409);
