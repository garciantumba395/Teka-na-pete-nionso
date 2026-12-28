import type { CourierFeeMode } from "../fees";
import type { MismatchOutcome, MismatchReview, PaymentMismatch } from "../mismatch";
import type { RefundReview, RefundView } from "../refunds";
import type {
  Area,
  CourierDue,
  Category,
  ChatMessage,
  ConversationSummary,
  ConversationView,
  DisputeOutcome,
  DisputeReason,
  DisputeSummary,
  DisputeView,
  ReportAction,
  ReportReason,
  ReportStatus,
  ReportTarget,
  ReportView,
  Review,
  BannedMember,
  HiddenItemDecision,
  HiddenItemReview,
  Item,
  ItemCard,
  ItemDetail,
  ItemQuery,
  Order,
  OrderView,
  Payment,
  PaymentMethod,
  Payout,
  ProviderEvent,
  PublicProfile,
  User,
  Wallet,
  Currency,
  OfferView,
  DeliveryMethod,
  ShippingQuote,
  CartView,
} from "../types";
import type { PublicProhibitedRule } from "../prohibited";
import type { Follows, FollowKind } from "../discovery";
import type { NotificationList, SmsPreferences } from "../notifications";
import type { ListingInput } from "../validation";

/**
 * Contrat de la couche de données. L'implémentation factice (fake.ts) et l'implémentation réelle
 * (replica-backend : Supabase + PSP) respectent les MÊMES signatures : changer l'une pour l'autre
 * ne modifie aucun écran.
 */
export interface DataLayer {
  // Authentification (identité = numéro de téléphone)
  requestOtp(phoneInput: string): Promise<{ phone: string; devCode?: string }>;
  verifyOtp(phoneInput: string, code: string, displayName?: string): Promise<{ user: User; isNew: boolean }>;
  getUser(id: string): Promise<User | null>;
  getPublicProfile(id: string): Promise<PublicProfile | null>;
  updateMe(userId: string, patch: { displayName?: string; bio?: string; areaId?: string | null; lang?: "fr" | "en" | "ln" | "sw" }): Promise<User>;

  // Sessions : jeton opaque (seule son empreinte est stockée), révocable.
  createSession(userId: string, meta?: { ip?: string; userAgent?: string }): Promise<{ token: string; expiresAt: number }>;
  getSessionUser(token: string): Promise<User | null>;
  deleteSession(token: string): Promise<void>;
  deleteAllSessions(userId: string): Promise<void>;
  /** Suppression de compte : anonymise le profil (les commandes passées restent pour la comptabilité). Refuse s'il reste une commande ouverte ou de l'argent. */
  deleteAccount(userId: string): Promise<void>;

  /** Photo stockée côté serveur (null si l'implémentation garde les photos dans l'annonce). */
  getPhoto(id: string): Promise<{ mime: string; bytes: Buffer } | null>;

  /** Santé du service : la base répond. Sert au point de contrôle /api/health (supervision). */
  health(): Promise<{ ok: true }>;

  // Limitation de débit (fenêtre fixe) et entretien
  rateLimit(key: string, limit: number, windowSec: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
  purgeExpired(): Promise<{ otp: number; sessions: number; rateLimits: number }>;
  /** Interroge le PSP pour les paiements restés « en attente » sans webhook. Retourne le nombre de paiements résolus. */
  reconcilePendingPayments(): Promise<number>;

  // Catalogue
  listCategories(): Promise<Category[]>;
  listAreas(parentId?: string | null): Promise<Area[]>;
  listItems(query: ItemQuery): Promise<ItemCard[]>;
  getItem(id: string, viewerId?: string | null): Promise<ItemDetail | null>;
  createDraft(sellerId: string, input: ListingInput): Promise<Item>;
  publishItem(sellerId: string, itemId: string): Promise<Item>;

  // Commandes et paiement
  createOrder(
    buyerId: string,
    /**
     * Le serveur applique TOUT SEUL le prix convenu aux articles pour lesquels l'acheteur a une offre acceptée utilisable.
     * `offerIds` (facultatif) : offres que l'écran affiche ; si l'une n'est plus utilisable, 409 OFFER_UNAVAILABLE et rien n'est créé.
     */
    input: { itemIds: string[]; deliveryMethod: DeliveryMethod; deliveryAreaId?: string | null; deliveryLandmark?: string | null; offerIds?: string[] },
  ): Promise<Order>;
  getOrder(orderId: string, viewerId: string): Promise<OrderView>;
  listMyOrders(userId: string): Promise<OrderView[]>;
  startPayment(
    orderId: string,
    buyerId: string,
    input: { method: PaymentMethod; msisdn: string; idempotencyKey: string },
  ): Promise<Payment>;
  getPayment(orderId: string, buyerId: string): Promise<Payment | null>;
  getHandoverCode(orderId: string, buyerId: string): Promise<string>;
  confirmDelivery(orderId: string, sellerId: string, code: string): Promise<OrderView>;
  acceptOrder(orderId: string, buyerId: string): Promise<OrderView>;
  /** Avant paiement : libre pour les deux. Après paiement, avant remise : le VENDEUR seul (409 CANCEL_REQUEST_REQUIRED pour l'acheteur, qui doit demander l'annulation). */
  cancelOrder(orderId: string, actorId: string): Promise<OrderView>;
  // ---- agent A : annulation encadrée
  /** Acheteur : demande l'annulation d'une commande payée non remise. Le vendeur accepte (remboursement intégral) ou refuse ; sans réponse sous cancelRequestTtlMs, vaut refus. */
  requestCancellation(orderId: string, buyerId: string): Promise<OrderView>;
  /** Acheteur : retire sa demande en attente. */
  withdrawCancellation(orderId: string, buyerId: string): Promise<OrderView>;
  /** Vendeur : accepte la demande => commande annulée, acheteur remboursé en totalité, articles remis en vente. */
  acceptCancellation(orderId: string, sellerId: string): Promise<OrderView>;
  /** Vendeur : refuse la demande (l'acheteur peut alors ouvrir un litige). */
  declineCancellation(orderId: string, sellerId: string): Promise<OrderView>;
  // ---- fin agent A
  /**
   * Traite un événement du PSP, de façon idempotente. `matched: false` = référence inconnue : l'événement n'est PAS
   * enregistré (le PSP peut arriver avant que notre référence soit écrite, il doit pouvoir le rejouer).
   */
  handleProviderEvent(event: ProviderEvent): Promise<{ duplicate: boolean; matched?: boolean }>;
  expireUnpaidOrders(): Promise<number>;

  // Messagerie acheteur-vendeur, rattachée à une annonce. Un tiers n'y a jamais accès (404).
  /** Ouvre (ou retrouve) la conversation de cet acheteur sur cette annonce. */
  startConversation(buyerId: string, itemId: string): Promise<{ id: string; created: boolean }>;
  listConversations(userId: string): Promise<ConversationSummary[]>;
  /** Lit la conversation et marque comme lus les messages de l'interlocuteur. */
  getConversation(conversationId: string, viewerId: string): Promise<ConversationView>;
  sendMessage(conversationId: string, senderId: string, body: string): Promise<ChatMessage>;

  // Litiges : gèlent le séquestre ; seule l'équipe d'assistance (rôle support ou admin) tranche.
  /** Motif « abîmé » (`damaged`) : `photo` OBLIGATOIRE (422 `details.photo`), enregistrée comme preuve dans la même opération. Ignorée pour les autres motifs. */
  openDispute(orderId: string, userId: string, input: { reason: DisputeReason; description: string; photo?: string }): Promise<DisputeView>;
  getOrderDispute(orderId: string, viewerId: string): Promise<DisputeView | null>;
  getDisputeById(disputeId: string, viewerId: string): Promise<DisputeView>;
  addDisputeNote(disputeId: string, authorId: string, note: string): Promise<DisputeView>;
  listOpenDisputes(staffId: string): Promise<DisputeSummary[]>;
  resolveDispute(staffId: string, disputeId: string, outcome: DisputeOutcome, note?: string): Promise<DisputeView>;
  /** Commandes payées jamais remises depuis trop longtemps (sans litige) : remboursées automatiquement. Retourne leur nombre. */
  expireStalePaidOrders(): Promise<number>;

  // ---- agent B : photos de preuve et de messagerie
  /**
   * Message avec UNE photo (data URL JPEG/PNG/WebP, type vérifié sur le contenu), avec ou sans texte.
   * Mêmes règles d'accès que sendMessage (tiers = 404).
   */
  sendPhotoMessage(conversationId: string, senderId: string, input: { body: string; photo: string }): Promise<ChatMessage>;
  /**
   * Ajoute une photo de preuve (et une note facultative) à un litige ouvert : parties ou assistance, 6 au plus par membre.
   * Retourne le litige à jour. Tiers = 404.
   */
  addDisputeEvidence(disputeId: string, authorId: string, input: { photo: string; note?: string }): Promise<DisputeView>;
  /**
   * Octets d'une photo de message ou de preuve. null (donc 404) si elle n'existe pas OU si `viewerId` n'est pas
   * participant : un tiers ne peut pas savoir si l'identifiant existe.
   */
  getPrivatePhoto(id: string, viewerId: string): Promise<{ mime: string; bytes: Buffer } | null>;

  // Avis : une note par membre et par commande terminée.
  createReview(orderId: string, authorId: string, input: { rating: number; comment: string }): Promise<Review>;
  getMyReview(orderId: string, authorId: string): Promise<Review | null>;
  listReviews(userId: string): Promise<Review[]>;

  // Signalement et modération (rôles moderator, support, admin).
  createReport(reporterId: string, input: { targetType: ReportTarget; targetId: string; reason: ReportReason; details: string }): Promise<{ id: string; created: boolean }>;
  listReports(staffId: string, status?: ReportStatus): Promise<ReportView[]>;
  handleReport(staffId: string, reportId: string, action: ReportAction): Promise<ReportView>;

  // ---- agent V : blocage permanent et correction d'une annonce masquée
  // `handleReport(…, "ban_user")` : support et admin seulement (404 pour un modérateur), jamais contre un membre de l'équipe (409 TEAM_MEMBER).
  // Effets, en une seule opération : sessions coupées, reconnexion refusée (403 ACCOUNT_BANNED), annonces retirées. Argent :
  //   - commandes non payées : annulées ;
  //   - membre bloqué VENDEUR, commande payée et pas encore remise : annulée, acheteur remboursé en totalité ;
  //   - colis en route ou livré, ou membre bloqué ACHETEUR : litige ouvert, l'assistance tranche ;
  //   - solde du portefeuille : intact et toujours dû (retraits en cours menés à terme), visible dans listBannedMembers.
  /** Membres bloqués, avec leur solde dû (support, admin). */
  listBannedMembers(staffId: string): Promise<BannedMember[]>;
  /** Débloque un membre (admin seulement). Ses annonces retirées ne reviennent pas en vente. 409 s'il n'est pas bloqué. */
  unbanUser(adminId: string, userId: string): Promise<void>;
  /**
   * Vendeur : corrige son annonce masquée et la renvoie en vérification, avant la fin du délai (409 FIX_WINDOW_OVER ensuite).
   * Mêmes contrôles qu'à la publication, articles interdits compris ; en cas de refus rien n'est modifié.
   * `photos` accepte les adresses des photos déjà présentes sur l'annonce et de nouvelles data URL.
   */
  resubmitHiddenItem(sellerId: string, itemId: string, input: ListingInput): Promise<void>;
  /** Annonces corrigées en attente d'une décision, la plus ancienne d'abord (support, admin). */
  listHiddenItemReviews(staffId: string): Promise<HiddenItemReview[]>;
  /** Remet en ligne ou retire une annonce renvoyée en vérification (support, admin). Le vendeur est prévenu. */
  reviewHiddenItem(staffId: string, itemId: string, decision: HiddenItemDecision): Promise<void>;
  /** Tâche planifiée : retire les annonces masquées dont le délai est passé sans renvoi en vérification. Idempotente. `at` : horloge simulée (tests). */
  removeExpiredHiddenItems(opts?: { at?: number }): Promise<number>;
  // ---- fin agent V

  // Portefeuille
  getWallet(userId: string): Promise<Wallet>;

  // Écarts de montant annoncés par le fournisseur (support, admin)
  /** Écarts à traiter (les plus anciens d'abord) et dernières décisions. */
  listPaymentMismatches(staffId: string): Promise<{ open: PaymentMismatch[]; closed: PaymentMismatch[]; reviewFromUsdMinor: number }>;
  /** Clôt un écart une seule fois, avec justification. Sur un retrait bloqué, solde le retrait ou rend l'argent au membre ; à partir du seuil, enregistre seulement une proposition. */
  resolvePaymentMismatch(staffId: string, mismatchId: string, input: { outcome: MismatchOutcome; note: string }): Promise<PaymentMismatch>;
  /** Seconde personne : confirme la proposition (l'argent bouge à ce moment) ou la refuse. Son auteur peut la retirer, jamais la confirmer. */
  reviewPaymentMismatch(staffId: string, mismatchId: string, review: MismatchReview): Promise<PaymentMismatch>;
  /** Assistance : remboursements que le fournisseur n'a pas exécutés, et ceux réglés récemment après un incident. */
  listRefundIssues(staffId: string): Promise<{ open: RefundView[]; closed: RefundView[]; reviewFromUsdMinor: number }>;
  /** Renvoie le remboursement au fournisseur maintenant. Le résultat (envoyé ou encore en échec) est dans `status`. */
  retryRefund(staffId: string, refundId: string): Promise<RefundView>;
  /** Note un remboursement fait à la main chez le fournisseur : plus aucune relance. Ne verse rien. À partir du seuil, enregistre seulement une proposition. */
  settleRefundManually(staffId: string, refundId: string, note: string): Promise<RefundView>;
  /** Confirme (autre personne que l'auteur) ou refuse un remboursement manuel proposé. Après un refus, plus de relance automatique : l'argent est peut-être versé. */
  reviewRefund(staffId: string, refundId: string, review: RefundReview): Promise<RefundView>;
  /** Tâche planifiée : envoie les remboursements en attente dont l'heure de relance est passée. */
  retryDueRefunds(o?: { at?: number }): Promise<{ sent: number; failed: number }>;

  // ---- agent G : frais de livraison par coursier
  /** Mode courant : `seller` (le vendeur règle le coursier) ou `platform` (la plateforme règle). */
  getCourierFeeMode(): Promise<CourierFeeMode>;
  /** Administrateur seulement. Ne change que les libérations FUTURES : les frais déjà versés ou en attente restent tels quels. */
  setCourierFeeMode(adminId: string, mode: CourierFeeMode): Promise<CourierFeeMode>;
  /** Assistance : frais de livraison en attente de règlement au coursier (mode `platform`), un par commande menée à terme. */
  listCourierDues(staffId: string): Promise<CourierDue[]>;
  /** Assistance : solde `shipping_payable` de la commande vers `courier_paid`. Idempotent : un second appel renvoie 409. */
  settleCourierFee(staffId: string, orderId: string): Promise<{ orderId: string; amountMinor: number; currency: Currency }>;
  requestPayout(
    userId: string,
    input: { amountMinor: number; currency: Currency; method: PaymentMethod; msisdn: string; idempotencyKey: string },
  ): Promise<Payout>;
  listPayouts(userId: string): Promise<Payout[]>;

  // ---- agent E : articles interdits
  /** Règles d'articles interdits en vigueur, SANS les mots-clés (page publique et administration). */
  listProhibitedRules(): Promise<PublicProhibitedRule[]>;
  // ---- fin agent E

  // ---- agent D : livraison par coursier
  /** Frais de livraison par coursier d'un article vers une commune (grille de frais, voir fees.ts). Sans effet de bord. */
  quoteShipping(itemId: string, destAreaId: string): Promise<ShippingQuote>;
  /** Vendeur : renseigne le coursier et marque le colis « remis au coursier » (commande payée -> en cours de livraison). */
  shipOrder(orderId: string, sellerId: string, input: { courierName: string; courierPhone: string; trackingRef?: string | null }): Promise<OrderView>;
  /** Vendeur (pour le compte du coursier) : le colis est « en route ». */
  markInTransit(orderId: string, sellerId: string): Promise<OrderView>;
  /** Acheteur : « j'ai reçu le colis ». Commande livrée ; la fenêtre de réclamation démarre. */
  confirmReceived(orderId: string, buyerId: string): Promise<OrderView>;
  /** Acheteur ou vendeur : « colis perdu ». Ouvre un litige (motif : non reçu) et gèle l'argent. */
  reportParcelLost(orderId: string, userId: string, input?: { description?: string }): Promise<DisputeView>;
  /** Tâche planifiée : libère au vendeur les commandes livrées dont la fenêtre de réclamation est close et sans litige. `at` : horloge simulée (tests, jamais en production). */
  releaseDeliveredOrders(opts?: { at?: number }): Promise<number>;
  /** Tâche planifiée : rembourse les colis restés « remis au coursier » trop longtemps sans livraison. */
  refundStaleCourierOrders(opts?: { at?: number }): Promise<number>;

  // ---- agent C : notifications
  // Notifications internes (centre de notifications). Un membre ne voit QUE les siennes ; une notification d'un tiers = 404.
  // Les événements (message, commande, litige, avis, signalement, suspension) les créent DANS les méthodes ci-dessus,
  // dans la même transaction que l'événement, sans jamais notifier l'auteur de l'action.
  /** Non lues d'abord, puis les plus récentes. `unreadCount` compte TOUTES les non lues, pas seulement la page renvoyée. */
  listNotifications(userId: string, opts?: { limit?: number }): Promise<NotificationList>;
  countUnreadNotifications(userId: string): Promise<number>;
  /** Idempotent. 404 si la notification n'existe pas ou n'est pas à ce membre. */
  markNotificationRead(userId: string, notificationId: string): Promise<void>;
  /** Retourne le nombre de notifications passées de non lue à lue. */
  markAllNotificationsRead(userId: string): Promise<number>;
  /** Préférences SMS par catégorie (les notifications internes ne se désactivent pas). */
  getNotificationPreferences(userId: string): Promise<SmsPreferences>;
  updateNotificationPreferences(userId: string, patch: Partial<SmsPreferences>): Promise<SmsPreferences>;
  /** Supprime les notifications LUES depuis plus de 90 jours. Retourne leur nombre. */
  purgeOldNotifications(): Promise<number>;
  // ---- fin agent C : notifications

  // ---- agent F : rappels et expirations notifiés (tâche planifiée send_order_reminders)
  /** Prévient l'acheteur ET le vendeur des demandes d'annulation restées sans réponse (traitées comme un refus). Idempotent par demande. Retourne le nombre de demandes notifiées. */
  notifyExpiredCancelRequests(opts?: { at?: number }): Promise<number>;
  /** Rappelle à l'acheteur, à mi-parcours de la fenêtre de réclamation, qu'il peut encore ouvrir un litige. Idempotent par commande. Retourne le nombre de rappels créés. */
  remindClaimWindows(opts?: { at?: number }): Promise<number>;
  // ---- fin agent F

  // ---- agent J : lots (panier d'un même vendeur)
  /** Panier du membre, groupé en lots (un vendeur, une devise). Sous-totaux et frais calculés par le serveur. */
  getCart(userId: string): Promise<CartView>;
  /** 404 article inconnu ; 409 SELF_PURCHASE, ITEM_UNAVAILABLE (réservé, vendu, retiré), ALREADY_IN_CART, CART_FULL (20 au plus). */
  addToCart(userId: string, itemId: string): Promise<CartView>;
  /** Idempotent : retirer un article absent ne fait pas d'erreur. */
  removeFromCart(userId: string, itemId: string): Promise<CartView>;
  // ---- fin agent J

  // ---- agent H : découverte (favoris, marques et tailles suivies, fil « Pour toi »)
  /**
   * Met une annonce en favori. Idempotent. 404 si l'annonce n'existe pas ou n'est pas visible (brouillon, masquée, retirée),
   * 409 CANNOT_FAVOURITE_OWN si c'est l'annonce du membre. Retourne le nombre de favoris de l'annonce.
   */
  addFavourite(userId: string, itemId: string): Promise<{ favourited: true; favouriteCount: number }>;
  /** Retire un favori. Idempotent, même si l'annonce a disparu. */
  removeFavourite(userId: string, itemId: string): Promise<{ favourited: false; favouriteCount: number }>;
  /** Favoris du membre, les plus récemment ajoutés d'abord ; disponibles, réservés ou vendus (jamais brouillon, masqué, retiré). Un membre ne lit que les siens. */
  listFavourites(userId: string): Promise<ItemCard[]>;
  /** Marques et tailles suivies (libellés tels que saisis, nettoyés). */
  getFollows(userId: string): Promise<Follows>;
  /** Suit une marque ou une taille. Idempotent (sans accent ni casse). 422 FOLLOW_LIMIT au-delà de 10 par type, 422 si vide. */
  addFollow(userId: string, kind: FollowKind, value: string): Promise<Follows>;
  /** Cesse de suivre (même comparaison). Idempotent. */
  removeFollow(userId: string, kind: FollowKind, value: string): Promise<Follows>;
  /** Annonces actives récentes correspondant à une marque OU une taille suivie, hors annonces du membre. 12 au plus. */
  listForYou(userId: string, opts?: { limit?: number }): Promise<ItemCard[]>;
  // ---- fin agent H

  // ---- agent U : offres de prix (règles et décisions : src/lib/offers.ts)
  /**
   * Acheteur : propose un prix dans SA conversation. Tiers = 404 ; vendeur = 409 OWN_ITEM ; annonce réservée, vendue ou retirée = 409 ;
   * offre déjà en attente ou acceptée = 409 ; montant hors bornes ou autre devise = 422. Prévient le vendeur (sans SMS).
   */
  proposeOffer(conversationId: string, buyerId: string, input: { amountMinor: number; currency: Currency }): Promise<ChatMessage>;
  /** Vendeur : l'acheteur peut commander à ce prix pendant `offers.acceptedTtlMs`. Tout autre membre = 404 ; annonce indisponible = 409. */
  acceptOffer(offerId: string, sellerId: string): Promise<OfferView>;
  declineOffer(offerId: string, sellerId: string): Promise<OfferView>;
  /** Acheteur : retire son offre en attente. */
  withdrawOffer(offerId: string, buyerId: string): Promise<OfferView>;
  /** Offre acceptée que CE membre peut utiliser maintenant sur cet article, sinon null. */
  getUsableOffer(itemId: string, buyerId: string): Promise<OfferView | null>;
  // ---- fin agent U
}
