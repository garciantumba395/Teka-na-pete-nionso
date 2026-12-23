// Constantes et libellés d'interface partagés. Les textes vivent dans src/i18n/ns.
// Importé par des composants du navigateur : ne JAMAIS importer ici un catalogue (src/i18n/ns/*), il partirait dans le JavaScript de chaque page.
import type { Translator } from "@/i18n/translate";

export const APP_NAME = "NomAppli"; // PLACEHOLDER : le nom viendra de /replica-brand

export const NAV = [
  { href: "/", label: "Accueil", icon: "home" },
  { href: "/search", label: "Chercher", icon: "search" },
  { href: "/sell", label: "Vendre", icon: "plus" },
  { href: "/inbox", label: "Messages", icon: "msg" },
  { href: "/me", label: "Profil", icon: "user" },
] as const;

export const PAYMENT_METHODS = [
  { value: "mpesa", label: "M-Pesa" },
  { value: "orange_money", label: "Orange Money" },
  { value: "airtel_money", label: "Airtel Money" },
  { value: "africell_money", label: "Africell Money" },
] as const;

export const ORDER_STATUSES = ["pending_payment", "paid", "in_delivery", "delivered", "completed", "disputed", "refunded", "cancelled", "expired"] as const;

/** Libellé traduit du statut d'une commande (texte dans l'espace « orders », clés status_*). Statut inconnu : renvoyé tel quel. */
export const orderStatusLabel = (t: Translator, status: string): string => ((ORDER_STATUSES as readonly string[]).includes(status) ? t(`orders.status_${status}`) : status);

// ---- agent N : motifs de litige et de signalement (textes dans les espaces « disputes » et « reports »)
export const DISPUTE_REASON_VALUES = ["not_received", "damaged", "not_as_described", "other"] as const;
export type DisputeReasonValue = (typeof DISPUTE_REASON_VALUES)[number];
export const REPORT_REASON_VALUES = ["prohibited", "counterfeit", "scam", "offensive", "harassment", "other"] as const;
export type ReportReasonValue = (typeof REPORT_REASON_VALUES)[number];

type Tr = (key: string) => string;

/** Motifs de litige traduits (`t` : traducteur serveur ou client). */
export function disputeReasons(t: Tr): { value: DisputeReasonValue; label: string; hint: string }[] {
  return DISPUTE_REASON_VALUES.map((value) => ({ value, label: t(`disputes.reason_${value}_label`), hint: t(`disputes.reason_${value}_hint`) }));
}
/** Libellé d'un motif de litige (chaîne vide si la valeur est inconnue). */
export function disputeReasonLabel(t: Tr, value: string): string {
  return (DISPUTE_REASON_VALUES as readonly string[]).includes(value) ? t(`disputes.reason_${value}_label`) : "";
}

/** Motifs de signalement traduits. */
export function reportReasons(t: Tr): { value: ReportReasonValue; label: string }[] {
  return REPORT_REASON_VALUES.map((value) => ({ value, label: t(`reports.reason_${value}`) }));
}
export function reportReasonLabel(t: Tr, value: string): string {
  return (REPORT_REASON_VALUES as readonly string[]).includes(value) ? t(`reports.reason_${value}`) : "";
}
// ---- fin agent N
