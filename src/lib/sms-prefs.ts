// Préférences SMS, séparées de notifications.ts : ce module est chargé par le navigateur, sans les textes des notifications.
export type SmsCategory = "orders" | "disputes";
export interface SmsPreferences { orders: boolean; disputes: boolean }
/** SMS critiques activés par défaut (ce sont des messages de service) ; chaque membre peut les couper. */
export const DEFAULT_SMS_PREFERENCES: SmsPreferences = { orders: true, disputes: true };

export const SMS_CATEGORIES: { key: SmsCategory; label: string; hint: string }[] = [
  { key: "orders", label: "Commandes", hint: "Un SMS quand une de tes ventes est payée ou qu'un acheteur demande à l'annuler, et quand le vendeur remet ton colis au coursier." },
  { key: "disputes", label: "Litiges", hint: "Un SMS quand un litige est ouvert ou résolu sur une de tes commandes." },
];
