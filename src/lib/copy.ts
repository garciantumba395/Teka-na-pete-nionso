// Tous les textes de l'interface, écrits pour ce produit (aucun repris de l'original).
// Français d'abord ; lingala et swahili plus tard : un seul endroit à traduire.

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

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending_payment: "En attente de paiement",
  paid: "Payée, remise à organiser",
  in_delivery: "En cours de remise",
  delivered: "Livrée",
  completed: "Terminée",
  disputed: "Litige en cours",
  refunded: "Remboursée",
  cancelled: "Annulée",
  expired: "Expirée",
};

/** Messages d'erreur lisibles pour les codes de l'API. Les messages du serveur restent prioritaires. */
export const ERROR_FALLBACK = "Une erreur est survenue. Réessaie dans un instant.";
export const NETWORK_ERROR = "Connexion impossible. Vérifie ton réseau puis réessaie.";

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
