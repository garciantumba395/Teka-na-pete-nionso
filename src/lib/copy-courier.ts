// Libellés de la livraison par coursier local (agent D). Les textes vivent dans l'espace de noms « courier » (src/i18n/ns/courier.ts).
// Ne pas importer ce catalogue ici : ce module est aussi chargé par le navigateur.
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
