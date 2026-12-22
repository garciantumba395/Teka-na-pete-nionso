// Libellés de la livraison par coursier local (agent D). Les textes vivent dans l'espace de noms « courier » (src/i18n/ns/courier.ts).
// Deux façons de les lire : une fonction qui prend le traducteur (à privilégier), ou les tables françaises ci-dessous (compatibilité).
import courier from "@/i18n/ns/courier";
import type { Translator } from "@/i18n/translate";

export const SHIPMENT_EVENT_KINDS = ["paid", "handed_to_courier", "in_transit", "received", "lost_reported", "auto_released", "auto_refunded"] as const;
export const SHIPMENT_STATUSES = ["pending", "handed_to_courier", "in_transit", "delivered", "lost_suspected"] as const;
export const COURIER_ORDER_STATUSES = ["paid", "in_delivery", "delivered"] as const;

/** Libellé traduit d'un événement du suivi du colis (le type inconnu est renvoyé tel quel). */
export const shipmentEventLabel = (t: Translator, kind: string): string => ((SHIPMENT_EVENT_KINDS as readonly string[]).includes(kind) ? t(`courier.event_${kind}`) : kind);
/** Libellé traduit de l'état d'un colis. */
export const shipmentStatusLabel = (t: Translator, status: string): string => ((SHIPMENT_STATUSES as readonly string[]).includes(status) ? t(`courier.shipment_${status}`) : status);
/** Libellé traduit du statut d'une commande livrée par coursier (le libellé générique parle de « remise » ; null si le statut n'a pas de variante coursier). */
export const courierOrderStatusLabel = (t: Translator, status: string): string | null => ((COURIER_ORDER_STATUSES as readonly string[]).includes(status) ? t(`courier.order_status_${status}`) : null);

const frTable = (kinds: readonly string[], prefix: string): Record<string, string> => Object.fromEntries(kinds.map((k) => [k, (courier.fr as Record<string, string>)[`${prefix}${k}`]]));

/** Tables en français (compatibilité : les écrans migrés utilisent les fonctions ci-dessus). */
export const SHIPMENT_EVENT_LABEL: Record<string, string> = frTable(SHIPMENT_EVENT_KINDS, "event_");
export const SHIPMENT_STATUS_LABEL: Record<string, string> = frTable(SHIPMENT_STATUSES, "shipment_");
export const COURIER_ORDER_STATUS_LABEL: Record<string, string> = frTable(COURIER_ORDER_STATUSES, "order_status_");
