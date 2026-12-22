import { DEFAULT_LOCALE, INTL_LOCALE, type Locale } from "../i18n/config";
import notifytexts from "../i18n/ns/notifytexts";
import { createTranslator, type Translator, type Vars } from "../i18n/translate";
import { APP_NAME } from "./copy";
import { FEES } from "./fees";

// Notifications internes : types partagés par les deux couches de données, textes français et liens.
// On stocke le TYPE et des identifiants (jamais de texte rédigé) : le libellé est produit à l'affichage,
// ce qui permet de corriger un texte sans migrer la base. Aucune donnée sensible dans la charge utile
// (ni code de remise, ni montant, ni numéro de téléphone).

export const NOTIFICATION_KINDS = [
  "message_received",
  "order_paid",
  "order_completed",
  "order_cancelled",
  "order_expired",
  "dispute_opened",
  "dispute_message",
  "dispute_resolved",
  "review_received",
  "report_handled",
  "suspension",
  // ---- agent F : événements ajoutés (annulation encadrée, coursier, preuves, modération)
  "cancel_requested",
  "cancel_accepted",
  "cancel_declined",
  "cancel_withdrawn",
  "cancel_expired",
  "parcel_handed",
  "parcel_in_transit",
  "parcel_received",
  "claim_reminder",
  "order_auto_released",
  "parcel_lost",
  "parcel_auto_refunded",
  "dispute_evidence",
  "listing_hidden",
  // ---- fin agent F
  // ---- agent U : offres de prix (interne seulement, jamais de SMS)
  "offer_received",
  "offer_accepted",
  "offer_declined",
  "offer_withdrawn",
  // ---- fin agent U
  // ---- agent V : suite donnée à une annonce masquée
  "listing_restored",
  "listing_removed",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface NotificationPayload {
  conversationId?: string;
  orderId?: string;
  /** Annonce concernée (annonce masquée) : sert au lien, jamais au texte du signalement. */
  itemId?: string;
  disputeId?: string;
  itemTitle?: string;
  senderName?: string;
  /** Messages regroupés : nombre de messages non lus de la conversation. */
  count?: number;
  /** Rôle du destinataire dans la commande (le texte diffère pour l'acheteur et le vendeur). */
  role?: "buyer" | "seller";
  /** Annulation décidée par le système (article jamais remis). */
  auto?: boolean;
  /** Annulation d'une commande déjà payée : l'acheteur est remboursé. */
  refunded?: boolean;
  outcome?: "refund_buyer" | "release_seller";
  rating?: number;
  /** Commande annulée par la modération (compte du vendeur ou de l'acheteur bloqué). */
  moderation?: boolean;
  /** Fin de suspension, ou du délai de correction d'une annonce masquée (ms depuis 1970). */
  until?: number;
}

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  payload: NotificationPayload;
  read: boolean;
  createdAt: number;
}

export interface NotificationList {
  items: NotificationItem[];
  unreadCount: number;
}

/** Ce qu'un événement demande au système de notification (entrée interne des couches de données). */
export interface NotifySpec {
  userId: string;
  kind: NotificationKind;
  payload: NotificationPayload;
  /** Idempotence : une seule notification par (membre, clé). Absente pour les notifications regroupées. */
  eventKey?: string;
  /** Regroupement : une seule notification non lue par (membre, groupe) ; une nouvelle arrivée l'incrémente. */
  groupKey?: string;
}

// ---------------------------------------------------------------------------------------------- SMS

export type SmsCategory = "orders" | "disputes";
export interface SmsPreferences { orders: boolean; disputes: boolean }
/** SMS critiques activés par défaut (ce sont des messages de service) ; chaque membre peut les couper. */
export const DEFAULT_SMS_PREFERENCES: SmsPreferences = { orders: true, disputes: true };

export const SMS_CATEGORIES: { key: SmsCategory; label: string; hint: string }[] = [
  { key: "orders", label: "Commandes", hint: "Un SMS quand une de tes ventes est payée ou qu'un acheteur demande à l'annuler, et quand le vendeur remet ton colis au coursier." },
  { key: "disputes", label: "Litiges", hint: "Un SMS quand un litige est ouvert ou résolu sur une de tes commandes." },
];

/** Sous-ensemble critique envoyé par SMS en plus de la notification interne. */
export const SMS_KIND_CATEGORY: Partial<Record<NotificationKind, SmsCategory>> = {
  order_paid: "orders",
  cancel_requested: "orders", // agent F
  parcel_handed: "orders", // agent F
  dispute_opened: "disputes",
  dispute_resolved: "disputes",
};

/** Plafond d'envois SMS de notification par numéro et par jour (maîtrise du coût et du harcèlement). */
export const SMS_DAILY_LIMIT = 5;

// Traducteur de l'espace « notifytexts » seulement (pas le catalogue entier : ce module est aussi importé par un composant client).
const tCache = new Map<Locale, Translator>();
function notifyT(locale: Locale): Translator {
  let t = tCache.get(locale);
  if (!t) {
    const flat = (l: Locale) => Object.fromEntries(Object.entries(notifytexts[l]).map(([k, v]) => [`notifytexts.${k}`, v]));
    t = createTranslator(locale, flat(locale), locale === DEFAULT_LOCALE ? {} : flat(DEFAULT_LOCALE));
    tCache.set(locale, t);
  }
  return t;
}

/** Texte court, sans donnée sensible : ni code de remise, ni montant, ni nom, ni titre d'annonce. Dans la langue du destinataire (français par défaut). */
export function smsText(kind: NotificationKind, locale: Locale = DEFAULT_LOCALE): string | null {
  if (!(kind in SMS_KIND_CATEGORY)) return null;
  return notifyT(locale)(`notifytexts.sms_${kind}`, { app: APP_NAME });
}

// -------------------------------------------------------------------------------------- affichage

// Le français garde « fr-FR » (texte inchangé) ; les autres langues suivent INTL_LOCALE.
const dayFmts = new Map<Locale, Intl.DateTimeFormat>();
function dayFmt(locale: Locale): Intl.DateTimeFormat {
  let f = dayFmts.get(locale);
  if (!f) {
    f = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : INTL_LOCALE[locale], { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kinshasa" });
    dayFmts.set(locale, f);
  }
  return f;
}

/** Date et heure en fuseau fixe (délai de correction d'une annonce masquée). */
const dateTimeFmt = (locale: Locale) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });

/** Texte, détail et lien (relatif au site) d'une notification, du point de vue de son destinataire, dans sa langue. */
export function describeNotification(n: Pick<NotificationItem, "kind" | "payload">, locale: Locale = DEFAULT_LOCALE): { title: string; body: string; href: string | null } {
  const T = notifyT(locale);
  const t = (k: string, v?: Vars) => T(`notifytexts.${k}`, v);
  const p = n.payload;
  const item = p.itemTitle ? t("item_quoted", { title: p.itemTitle }) : t("item_fallback");
  const order = p.orderId ? `/orders/${p.orderId}` : null;
  const dispute = p.orderId ? `/orders/${p.orderId}/dispute` : null;
  const buyer = p.role === "buyer";
  const both = (base: string) => ({ title: t(`${base}_${buyer ? "buyer" : "seller"}_title`, { item }), body: t(`${base}_${buyer ? "buyer" : "seller"}_body`, { item }), href: order });
  const plain = (base: string, href: string | null = order, vars: Vars = { item }) => ({ title: t(`${base}_title`, vars), body: t(`${base}_body`, vars), href });
  switch (n.kind) {
    case "message_received": {
      const c = p.count ?? 1;
      return {
        title: t("message_received_title", { name: p.senderName ?? t("sender_fallback") }),
        body: c > 1 ? t("message_received_body_multiple", { n: c, item }) : t("message_received_body_single", { item }),
        href: p.conversationId ? `/inbox/${p.conversationId}` : "/inbox",
      };
    }
    case "order_paid": return plain("order_paid");
    case "order_completed": return both("order_completed");
    case "order_cancelled": {
      const body = p.moderation ? t(buyer && p.refunded ? "order_cancelled_moderation_refunded_body" : "order_cancelled_moderation_body", { item })
        : p.auto ? t(buyer ? "order_cancelled_auto_buyer_body" : "order_cancelled_auto_seller_body", { item })
        : buyer ? t(p.refunded ? "order_cancelled_by_seller_refunded_body" : "order_cancelled_by_seller_body", { item })
        : t("order_cancelled_by_buyer_body", { item });
      return { title: t("order_cancelled_title"), body, href: order };
    }
    case "order_expired":
      return { title: t("order_expired_title"), body: t(buyer ? "order_expired_buyer_body" : "order_expired_seller_body", { item }), href: order };
    case "dispute_opened": return plain("dispute_opened", dispute);
    case "dispute_message": return plain("dispute_message", dispute);
    case "dispute_resolved":
      return { title: t("dispute_resolved_title"), body: t(p.outcome === "refund_buyer" ? "dispute_resolved_refund_body" : "dispute_resolved_release_body", { item }), href: dispute };
    case "review_received": {
      const r = p.rating ? t("review_rating_part", { rating: p.rating }) : "";
      return { title: t("review_received_title"), body: t("review_received_body", { rating: r, item }), href: order };
    }
    // ---- agent F : événements ajoutés. Aucun montant, code de remise ni numéro : seulement le titre de l'annonce.
    case "cancel_requested": return plain("cancel_requested");
    case "cancel_accepted": return plain("cancel_accepted");
    case "cancel_declined": return plain("cancel_declined");
    case "cancel_withdrawn": return plain("cancel_withdrawn");
    case "cancel_expired": return both("cancel_expired");
    case "parcel_handed": return plain("parcel_handed");
    case "parcel_in_transit": return plain("parcel_in_transit");
    case "parcel_received": return plain("parcel_received", order, { item, hours: Math.round(FEES.claimWindowMs / 3_600_000) });
    case "claim_reminder": return plain("claim_reminder");
    case "order_auto_released": return both("order_auto_released");
    case "parcel_lost": return plain("parcel_lost", dispute);
    case "parcel_auto_refunded": return both("parcel_auto_refunded");
    case "dispute_evidence": return plain("dispute_evidence", dispute);
    case "listing_hidden":
      return {
        title: t("listing_hidden_title"),
        body: p.until ? t("listing_hidden_fix_body", { item, date: dateTimeFmt(locale).format(p.until) }) : t("listing_hidden_body", { item }), // agent V : délai de correction
        href: p.itemId ? `/items/${p.itemId}` : null,
      };
    // ---- fin agent F
    // ---- agent U : offres de prix. Pas de montant dans le texte ; le lien mène à la conversation.
    case "offer_received":
    case "offer_accepted":
    case "offer_declined":
    case "offer_withdrawn": return plain(n.kind, p.conversationId ? `/inbox/${p.conversationId}` : "/inbox");
    // ---- fin agent U
    // ---- agent V
    case "listing_restored": return plain("listing_restored", p.itemId ? `/items/${p.itemId}` : null);
    case "listing_removed":
      return { title: t("listing_removed_title"), body: t(p.auto ? "listing_removed_auto_body" : "listing_removed_body", { item }), href: p.itemId ? `/items/${p.itemId}` : null };
    // ---- fin agent V
    case "report_handled": return plain("report_handled", null);
    case "suspension":
      return {
        title: t("suspension_title"),
        body: p.until ? t("suspension_until_body", { date: dayFmt(locale).format(p.until) }) : t("suspension_body"),
        href: null,
      };
  }
}

export const NOTIFICATIONS_PAGE_LIMIT = 100;
/** Les notifications lues sont supprimées après ce délai (tâche planifiée purge_old_notifications). */
export const NOTIFICATIONS_RETENTION_DAYS = 90;
