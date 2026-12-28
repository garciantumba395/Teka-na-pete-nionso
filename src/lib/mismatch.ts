import { toUsdMinor } from "./money";
import { AppError, type Currency, type PaymentMethod } from "./types";

// Écarts de montant annoncés par le fournisseur de paiement : règles partagées par les deux couches de données et l'écran.

export type MismatchKind = "payment" | "payout";
/**
 * Décision de l'assistance après vérification chez le fournisseur :
 *  - refunded / nothing_received : paiement d'un acheteur. Aucun effet sur le grand livre (rien n'y a été écrit).
 *  - payout_paid / payout_failed : retrait resté « en traitement ». Le premier le solde, le second rend l'argent au membre.
 *  - already_settled : l'opération a été réglée depuis par un événement au bon montant.
 */
export const MISMATCH_OUTCOMES = ["refunded", "nothing_received", "payout_paid", "payout_failed", "already_settled"] as const;
export type MismatchOutcome = (typeof MISMATCH_OUTCOMES)[number];
export const MISMATCH_NOTE_MIN = 5;
export const MISMATCH_NOTE_MAX = 500;
/** Nombre de décisions récentes affichées. */
export const MISMATCH_CLOSED_LIMIT = 20;

export interface PaymentMismatch {
  id: string;
  kind: MismatchKind;
  targetId: string;
  memberName: string;
  /** Paiement seulement. */
  orderId: string | null;
  itemTitle: string | null;
  method: PaymentMethod;
  providerRef: string | null;
  expectedMinor: number;
  expectedCurrency: Currency;
  receivedMinor: number | null;
  receivedCurrency: Currency | null;
  /** Nombre de fois où le fournisseur a annoncé un mauvais montant pour cette opération. */
  occurrences: number;
  createdAt: number;
  /** Décisions possibles dans l'état actuel de l'opération (vide si l'écart est clos). */
  outcomes: MismatchOutcome[];
  resolvedAt: number | null;
  resolvedByName: string | null;
  outcome: MismatchOutcome | null;
  note: string | null;
  /** Vrai si la décision doit être proposée par une personne puis confirmée par une autre (retrait à partir du seuil). */
  needsSecond: boolean;
  /** Décision en attente de confirmation, ou (écart clos) proposition qui a été confirmée. */
  proposal: { outcome: MismatchOutcome; note: string; at: number; byName: string; mine: boolean } | null;
  /** Dernier refus d'une proposition, tant qu'aucune autre n'a été faite. */
  rejection: { note: string; byName: string } | null;
}

/** Réponse à une proposition. `outcome` : décision affichée à l'écran, pour ne jamais confirmer une autre proposition que celle qui a été lue. */
export type MismatchReview = { action: "confirm"; outcome: MismatchOutcome } | { action: "reject"; note: string };

export function needsSecondApproval(kind: MismatchKind, targetStatus: string, amountMinor: number, currency: Currency, thresholdUsdMinor: number): boolean {
  return kind === "payout" && allowedOutcomes(kind, targetStatus).includes("payout_paid") && toUsdMinor(amountMinor, currency) >= thresholdUsdMinor;
}

/** Contrôles communs avant de confirmer ; le verrou est pris par la couche de données. */
export function checkMismatchConfirm(kind: MismatchKind, targetStatus: string, p: { outcome: MismatchOutcome; by: string | null }, staffId: string, seen: MismatchOutcome): void {
  if (p.by === staffId) throw new AppError("SECOND_PERSON_REQUIRED", "Une autre personne de l'assistance doit confirmer cette décision.", 409);
  if (p.outcome !== seen) throw new AppError("INVALID_STATE", "La proposition a changé. Recharge la page.", 409);
  if (!allowedOutcomes(kind, targetStatus).includes(p.outcome)) throw notPossible();
}
export const noProposal = () => new AppError("INVALID_STATE", "Aucune décision n'attend de confirmation.", 409);
export const proposalPending = () => new AppError("INVALID_STATE", "Une décision attend déjà d'être confirmée.", 409);
const notPossible = () => new AppError("INVALID_STATE", "Cette décision n'est pas possible dans l'état actuel de l'opération.", 409);

export function allowedOutcomes(kind: MismatchKind, targetStatus: string): MismatchOutcome[] {
  if (kind === "payment") return targetStatus === "succeeded" || targetStatus === "refunded" ? ["already_settled", "refunded", "nothing_received"] : ["refunded", "nothing_received"];
  return targetStatus === "paid" || targetStatus === "failed" ? ["already_settled"] : ["payout_paid", "payout_failed"];
}

/** Nettoie la justification. */
export function checkMismatchNote(note: string): string {
  const clean = note.trim();
  if (clean.length < MISMATCH_NOTE_MIN || clean.length > MISMATCH_NOTE_MAX) throw new AppError("VALIDATION", "Indique ce que tu as vérifié (5 à 500 caractères).", 422, { note: "Indique ce que tu as vérifié (5 à 500 caractères)." });
  return clean;
}
/** Idem, et refuse une décision qui ne correspond plus à l'état de l'opération. */
export function checkMismatchDecision(kind: MismatchKind, targetStatus: string, outcome: MismatchOutcome, note: string): string {
  const clean = checkMismatchNote(note);
  if (!allowedOutcomes(kind, targetStatus).includes(outcome)) throw notPossible();
  return clean;
}
