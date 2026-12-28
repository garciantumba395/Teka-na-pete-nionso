import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { CourierFeeMode } from "../fees";
import { assertLotOrderable, buildCartView, CART_MAX_ITEMS, type CartRow } from "../cart";
import { COURIER_FEE_MODES, FEES, payoutFee, protectionFee, shippingFee, shippingZone } from "../fees";
import { assertTransition } from "../fsm";
import { assertExpectedOffers, assertPending, assertProposable, offerForm, offerView, usableOffers, type OfferFacts, type StoredOfferStatus } from "../offers";
import { coarsen, distanceKm } from "../geo";
import { codesEqual, checkAttempt, deriveHandoverCode, hashCode, type AttemptState } from "../handover";
import {
  assertBalanced, holdEntries, payoutFailedEntries, payoutPaidEntries, payoutRequestEntries, refundEntries,
  courierSettleEntries, releaseEntries, sellerAvailable, sellerPending, type NewEntry,
} from "../ledger";
import { detectOffPlatform, MESSAGE_MAX } from "../messaging";
import { normalizeDrcPhone } from "../phone";
import { decodePhotoDataUrl, MAX_EVIDENCE_PER_MEMBER, PHOTO_INVALID_MESSAGE, privatePhotoUrl } from "../photos";
import {
  DEFAULT_SMS_PREFERENCES, NOTIFICATIONS_PAGE_LIMIT, NOTIFICATIONS_RETENTION_DAYS, SMS_DAILY_LIMIT, SMS_KIND_CATEGORY, smsText,
  type NotificationItem, type NotificationKind, type NotificationPayload, type NotifySpec, type SmsPreferences,
} from "../notifications";
import { ConsoleSmsProvider, type SmsProvider } from "../sms/provider";
import { FakeMobileMoneyProvider } from "../payments/fake-provider";
import {
  AppError, amountMatches, type Area, type Category, type ChatMessage, type ConversationSummary, type CourierDue, type Currency, type DisputeNote, type DisputeOutcome, type DisputeReason, type DisputeStatus, type DisputeSummary, type DisputeView, type ReportAction, type ReportReason, type ReportStatus, type ReportTarget, type ReportView, type Review, type UserRole, type Item, type ItemCard, type ItemDetail, type ItemQuery, type LedgerEntry, type Order, type OrderAction, type OrderView, type CancelRequestStatus, type Payment, type PaymentMethod, type Payout, type DisputeEvidence, type BannedMember, type HiddenItemReview, type ItemModeration,
  type ProviderEvent, type PublicProfile, type User, type Wallet,
  type ShipmentEventKind, type ShipmentStatus, type ShipmentView, type ShippingQuote,
} from "../types";
import { checkListingText, defaultCompiledRules, DEFAULT_RULES, publicRule } from "../prohibited";
import { CONDITIONS, validateListing, type ListingInput } from "../validation";
import type { DataLayer } from "./types";
import { cleanFollowValue, followKey, followLimitError, FOLLOW_MAX, FOR_YOU_MAX, priceSortKey, type FollowKind } from "../discovery";
import { USD_CDF_RATE } from "../money";
import { afterRefundFailure, REFUND_CLOSED_LIMIT, REFUND_PENDING_GRACE_MS, REFUND_SENDING_STALE_MS, checkRefundConfirm, refundBusy, refundNeedsSecond, refundSettled, sendRefund, type RefundView } from "../refunds";
import { cleanLine } from "../text";
import { allowedOutcomes, checkMismatchConfirm, checkMismatchDecision, checkMismatchNote, MISMATCH_CLOSED_LIMIT, needsSecondApproval, noProposal, proposalPending, type MismatchKind, type MismatchOutcome, type PaymentMismatch } from "../mismatch";
import { seedAreas, seedCategories, seedItems, seedUsers } from "./seed";

export interface FakeOptions {
  now?: () => number;
  /** true : le fournisseur factice « appelle le webhook » tout seul après providerDelayMs. false : manuel (tests). */
  autoComplete?: boolean;
  providerDelayMs?: number;
  otpCode?: string;
  seed?: boolean;
  /** Fournisseur SMS des notifications critiques (par défaut : console factice). */
  sms?: SmsProvider;
  /** agent G : qui règle le coursier (défaut : FEES.courierFeeMode). */
  courierFeeMode?: CourierFeeMode;
}

export interface FakeData extends DataLayer {
  /** Crochets de test, absents de l'implémentation réelle. */
  __ledger(): LedgerEntry[];
  __pendingEvents(): ProviderEvent[];
  __flush(): Promise<void>;
  __provider: FakeMobileMoneyProvider;
  __sms: SmsProvider;
  /** Attend la fin des envois SMS de notification en cours (ils ne bloquent jamais les méthodes métier). */
  __settleSms(): Promise<void>;
  /** agent U : change le prix ou la devise d'une annonce publiée (aucune méthode publique ne le permet encore). */
  __setItemPrice(itemId: string, priceMinor: number, currency: Currency): void;
}

interface ShipmentRec {
  orderId: string;
  status: ShipmentStatus;
  attempt: AttemptState;
  codeHash: string;
  confirmedBy: "buyer_code" | "buyer" | "courier" | "auto" | null;
  // ---- agent D : livraison par coursier
  courierName: string | null;
  courierPhone: string | null;
  trackingRef: string | null;
  events: { id: string; kind: ShipmentEventKind; at: number; note: string | null }[];
}

const LOST_DEFAULT_TEXT = "Colis signalé perdu : il n'est pas arrivé à destination.";
/** agent V : description des litiges ouverts par l'assistance quand un des deux membres est bloqué. */
const BAN_DISPUTE_TEXT = "Litige ouvert par l'assistance : le compte de l'un des deux membres est bloqué. L'argent reste protégé en attendant la décision.";
const METHODS: PaymentMethod[] = ["mpesa", "orange_money", "airtel_money", "africell_money"];
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function createFakeData(opts: FakeOptions = {}): FakeData {
  const now = opts.now ?? Date.now;
  const autoComplete = opts.autoComplete ?? false;
  const delay = opts.providerDelayMs ?? 3000;
  const OTP = opts.otpCode ?? "123456";
  const provider = new FakeMobileMoneyProvider();

  const users = new Map<string, User>();
  const categories: Category[] = seedCategories();
  const areas: Area[] = seedAreas();
  const items = new Map<string, Item>();
  const orders = new Map<string, Order>();
  const openItem = new Map<string, string>(); // itemId -> orderId (équivalent de l'index unique partiel order_items_one_open_per_item)
  const payments = new Map<string, Payment>();
  const payouts = new Map<string, Payout>();
  const shipments = new Map<string, ShipmentRec>();
  const ledger: LedgerEntry[] = [];
  const seenEvents = new Set<string>();
  const otps = new Map<string, { code: string; expiresAt: number; attempts: number; sent: number[] }>();
  const queue: ProviderEvent[] = [];
  const sessions = new Map<string, { userId: string; expiresAt: number }>();
  const limits = new Map<string, { start: number; count: number }>();
  const deleted = new Set<string>();
  interface ConvRec { id: string; itemId: string; buyerId: string; sellerId: string; lastMessageAt: number | null; createdAt: number }
  interface MsgRec { id: string; convId: string; senderId: string | null; kind: ChatMessage["kind"]; body: string; flagged: boolean; readAt: number | null; createdAt: number; photoId?: string; offerId?: string }
  interface DisputeRec { id: string; orderId: string; openedBy: string; reason: DisputeReason; description: string; status: DisputeStatus; openedAt: number; resolvedAt: number | null }
  interface NoteRec { id: string; disputeId: string; authorId: string; staff: boolean; note: string; createdAt: number }
  interface ReviewRec { id: string; orderId: string; authorId: string; targetId: string; rating: number; comment: string; createdAt: number }
  interface ReportRec { id: string; reporterId: string; targetType: ReportTarget; targetId: string; reason: ReportReason; details: string; status: ReportStatus; createdAt: number }
  // ---- agent A : annulation encadrée
  interface CancelReqRec { id: string; orderId: string; requestedBy: string; status: "pending" | "accepted" | "declined" | "withdrawn" | "closed"; requestedAt: number; resolvedAt: number | null }
  const cancelReqs: CancelReqRec[] = [];
  // ---- fin agent A
  const disputes = new Map<string, DisputeRec>();
  const disputeNotes: NoteRec[] = [];
  const reviews: ReviewRec[] = [];
  const reports = new Map<string, ReportRec>();
  const suspensions: { userId: string; endsAt: number }[] = [];
  // ---- agent V : blocage permanent et annonces masquées (motif général, délai, renvoi en vérification)
  const bans = new Map<string, { reason: ReportReason; at: number }>();
  const hiddenMeta = new Map<string, { reason: ReportReason; fixUntil: number | null; reviewAt: number | null }>();
  const accountBanned = () => new AppError("ACCOUNT_BANNED", "Ton compte est bloqué définitivement. S'il reste de l'argent sur ton solde, il te reste dû : contacte l'assistance.", 403);
  const assertNotBanned = (userId: string) => { if (bans.has(userId)) throw accountBanned(); };
  // ---- fin agent V
  const convs = new Map<string, ConvRec>();
  const messages: MsgRec[] = [];
  // ---- agent B : photos de preuve et de messagerie
  // Photos privées gardées en mémoire. `scope` dit qui peut les lire : les deux membres d'une conversation, ou les
  // parties d'un litige et l'assistance.
  interface PrivatePhotoRec { id: string; ownerId: string; mime: string; bytes: Buffer; scope: { type: "message"; convId: string } | { type: "evidence"; disputeId: string } }
  interface EvidenceRec { id: string; disputeId: string; authorId: string; staff: boolean; photoId: string; note: string; createdAt: number }
  const privatePhotos = new Map<string, PrivatePhotoRec>();
  const evidenceRows: EvidenceRec[] = [];

  // ---- agent J : lots
  const carts = new Map<string, Map<string, number>>(); // userId -> (itemId -> date d'ajout)
  // ---- fin agent J

  // ---- agent U : offres de prix
  interface OfferRec { id: string; convId: string; itemId: string; buyerId: string; amountMinor: number; currency: Currency; status: StoredOfferStatus; expiresAt: number; createdAt: number; orderId: string | null }
  const offers = new Map<string, OfferRec>();
  /** Prix figés à la commande (équivalent de order_items.price_minor) : commande -> article -> prix. */
  const orderPrices = new Map<string, Map<string, number>>();
  // ---- fin agent U

  // ---- agent C : notifications
  const sms = opts.sms ?? new ConsoleSmsProvider();
  interface NotifRec { id: string; userId: string; kind: NotificationKind; payload: NotificationPayload; eventKey: string | null; groupKey: string | null; readAt: number | null; createdAt: number; channels: string[] }
  const notifs: NotifRec[] = [];
  const smsPrefs = new Map<string, SmsPreferences>();
  const smsInFlight = new Set<Promise<void>>();
  // ---- fin agent C : notifications
  // ---- agent F : « colis perdu » ouvre un litige mais notifie sous son propre type
  let lostParcelFlow = false;
  // ---- fin agent F

  // ---- agent H : favoris et marques/tailles suivies
  interface FavRec { userId: string; itemId: string; at: number; seq: number }
  interface FollowRec { userId: string; kind: FollowKind; key: string; label: string; seq: number }
  const favRows: FavRec[] = [];
  const followRows: FollowRec[] = [];
  let discoverySeq = 0;
  const favCount = (itemId: string) => favRows.reduce((n, f) => (f.itemId === itemId ? n + 1 : n), 0);
  const isFav = (userId: string | null | undefined, itemId: string) => !!userId && favRows.some((f) => f.userId === userId && f.itemId === itemId);
  const FAVOURABLE = new Set(["active", "reserved", "sold"]);
  // ---- fin agent H

  if (opts.seed !== false) {
    const t = now();
    seedUsers(t).forEach((u) => users.set(u.id, u));
    seedItems(t, areas).forEach((i) => items.set(i.id, i));
  }

  // ----------------------------------------------------------------- utilitaires
  const post = (entries: NewEntry[]) => {
    assertBalanced(entries);
    for (const e of entries) ledger.push({ ...e, id: randomUUID(), createdAt: now() });
  };
  const ctx = (refType: LedgerEntry["refType"], refId: string, currency: Currency) => ({ txnId: randomUUID(), refType, refId, currency });
  const byPhone = (phone: string) => [...users.values()].find((u) => u.phone === phone) ?? null;
  const notFound = (what: string) => new AppError("NOT_FOUND", `${what} introuvable.`, 404);

  // ---- agent C : notifications
  const isMember = (id: string) => users.has(id) && !deleted.has(id);
  const orderTitle = (o: Order) => items.get(o.itemIds[0])?.title ?? "Article";

  /** Crée (ou fusionne, ou ignore) une notification. Jamais pour un membre supprimé ou inconnu. Retourne la notification si elle est NOUVELLE. */
  function notify(spec: NotifySpec): NotifRec | null {
    if (!isMember(spec.userId)) return null;
    if (spec.eventKey && notifs.some((n) => n.userId === spec.userId && n.eventKey === spec.eventKey)) return null; // idempotence
    if (spec.groupKey) {
      const open = notifs.find((n) => n.userId === spec.userId && n.groupKey === spec.groupKey && n.readAt === null);
      if (open) {
        open.payload = { ...open.payload, ...spec.payload, count: (open.payload.count ?? 1) + 1 };
        open.createdAt = now();
        return null;
      }
    }
    const rec: NotifRec = {
      id: randomUUID(), userId: spec.userId, kind: spec.kind, payload: spec.groupKey ? { ...spec.payload, count: 1 } : spec.payload,
      eventKey: spec.eventKey ?? null, groupKey: spec.groupKey ?? null, readAt: null, createdAt: now(), channels: [],
    };
    notifs.push(rec);
    return rec;
  }

  /** SMS d'une notification critique : hors transaction, jamais bloquant, une erreur est journalisée sans donnée personnelle. */
  function dispatchSms(rec: NotifRec | null) {
    if (!rec) return;
    const category = SMS_KIND_CATEGORY[rec.kind];
    if (!category || !smsText(rec.kind)) return;
    const p: Promise<void> = (async () => {
      try {
        const u = users.get(rec.userId);
        if (!u || deleted.has(rec.userId) || !u.phone) return;
        const text = smsText(rec.kind, u.lang ?? "fr")!; // agent N : le SMS part dans la langue du destinataire
        if (!(smsPrefs.get(rec.userId) ?? DEFAULT_SMS_PREFERENCES)[category]) return;
        const rl = await api.rateLimit(`sms:notif:${sha256(u.phone).slice(0, 24)}`, SMS_DAILY_LIMIT, 86_400);
        if (!rl.allowed) return;
        await sms.send(u.phone, text);
        rec.channels.push("sms");
      } catch (e) {
        console.error("[notifications] SMS non envoyé", (e as Error).message);
      }
    })().finally(() => smsInFlight.delete(p));
    smsInFlight.add(p);
  }
  const notifyAndSms = (spec: NotifySpec) => dispatchSms(notify(spec));
  const bothParties = (o: Order, make: (role: "buyer" | "seller") => NotifySpec, except?: string) => {
    for (const [id, role] of [[o.buyerId, "buyer"], [o.sellerId, "seller"]] as const) if (id !== except) notifyAndSms({ ...make(role), userId: id });
  };
  // ---- fin agent C : notifications

  const publicProfile = (u: User): PublicProfile => ({
    id: u.id, displayName: u.displayName, bio: u.bio, areaId: u.areaId,
    verificationLevel: u.verificationLevel, ratingAvg: u.ratingAvg, ratingCount: u.ratingCount,
  });
  const profileOf = (id: string): PublicProfile => {
    const u = users.get(id);
    return u ? publicProfile(u) : { id, displayName: "Membre supprimé", bio: "", areaId: null, verificationLevel: "none", ratingAvg: null, ratingCount: 0 };
  };

  // ---- écarts de montant annoncés par le fournisseur
  interface MismatchRec {
    id: string; kind: MismatchKind; targetId: string; providerRef: string; expectedMinor: number; expectedCurrency: Currency;
    receivedMinor: number | null; receivedCurrency: Currency | null; occurrences: number; createdAt: number;
    resolvedAt: number | null; resolvedBy: string | null; outcome: PaymentMismatch["outcome"]; note: string | null;
    proposal: { outcome: MismatchOutcome; note: string; at: number; by: string } | null; rejection: { note: string; by: string } | null;
  }
  const mismatches: MismatchRec[] = [];
  function traceMismatch(kind: MismatchKind, target: { id: string; amountMinor: number; currency: Currency }, ev: ProviderEvent) {
    const open = mismatches.find((m) => m.kind === kind && m.targetId === target.id && m.resolvedAt === null);
    const received = { receivedMinor: ev.amountMinor ?? null, receivedCurrency: ev.currency ?? null };
    if (open) Object.assign(open, received, { occurrences: open.occurrences + 1 });
    else mismatches.push({
      id: randomUUID(), kind, targetId: target.id, providerRef: ev.providerRef, expectedMinor: target.amountMinor, expectedCurrency: target.currency, ...received,
      occurrences: 1, createdAt: now(), resolvedAt: null, resolvedBy: null, outcome: null, note: null, proposal: null, rejection: null,
    });
  }
  function openMismatch(staffId: string, id: string): { m: MismatchRec; status: string } {
    requireRole(staffId, ["support", "admin"]);
    const m = mismatches.find((x) => x.id === id);
    if (!m) throw notFound("Écart");
    if (m.resolvedAt !== null) throw new AppError("INVALID_STATE", "Cet écart est déjà traité.", 409);
    return { m, status: (m.kind === "payment" ? payments : payouts).get(m.targetId)!.status };
  }
  function settleMismatch(m: MismatchRec, staffId: string, outcome: MismatchOutcome, note: string) {
    const payout = m.kind === "payout" ? payouts.get(m.targetId)! : null;
    const at = now();
    if (payout && outcome === "payout_paid") {
      payout.status = "paid";
      payout.paidAt = at;
      post(payoutPaidEntries(ctx("payout", payout.id, payout.currency), { userId: payout.userId, amountMinor: payout.amountMinor }));
    } else if (payout && outcome === "payout_failed") {
      payout.status = "failed";
      payout.failureCode = "AMOUNT_MISMATCH";
      post(payoutFailedEntries(ctx("payout", payout.id, payout.currency), { userId: payout.userId, amountMinor: payout.amountMinor, feeMinor: payout.feeMinor }));
    }
    Object.assign(m, { outcome, note, resolvedAt: at, resolvedBy: staffId });
  }
  function mismatchView(m: MismatchRec, staffId: string): PaymentMismatch {
    const pay = m.kind === "payment" ? payments.get(m.targetId)! : null;
    const target = pay ?? payouts.get(m.targetId)!;
    const order = pay ? orders.get(pay.orderId)! : null;
    return {
      id: m.id, kind: m.kind, targetId: m.targetId, memberName: profileOf(order ? order.buyerId : payouts.get(m.targetId)!.userId).displayName,
      orderId: order?.id ?? null, itemTitle: order ? (items.get(order.itemIds[0])?.title ?? null) : null, method: target.method, providerRef: m.providerRef,
      expectedMinor: m.expectedMinor, expectedCurrency: m.expectedCurrency, receivedMinor: m.receivedMinor, receivedCurrency: m.receivedCurrency,
      occurrences: m.occurrences, createdAt: m.createdAt, outcomes: m.resolvedAt === null ? allowedOutcomes(m.kind, target.status) : [],
      resolvedAt: m.resolvedAt, resolvedByName: m.resolvedBy ? profileOf(m.resolvedBy).displayName : null, outcome: m.outcome, note: m.note,
      needsSecond: m.resolvedAt === null && needsSecondApproval(m.kind, target.status, m.expectedMinor, m.expectedCurrency, FEES.mismatchReviewUsdMinor),
      proposal: m.proposal && (m.resolvedAt !== null || allowedOutcomes(m.kind, target.status).includes(m.proposal.outcome))
        ? { outcome: m.proposal.outcome, note: m.proposal.note, at: m.proposal.at, byName: profileOf(m.proposal.by).displayName, mine: m.proposal.by === staffId } : null,
      rejection: m.rejection && m.resolvedAt === null ? { note: m.rejection.note, byName: profileOf(m.rejection.by).displayName } : null,
    };
  }

  function schedule(ev: ProviderEvent) {
    if (!autoComplete) {
      queue.push(ev);
      return;
    }
    const timer = setTimeout(() => void api.handleProviderEvent(ev).catch(() => undefined), delay);
    (timer as { unref?: () => void }).unref?.();
  }

  function setOrderStatus(order: Order, to: Order["status"]) {
    assertTransition(order.status, to);
    order.status = to;
    // Équivalent des triggers orders_close_items : libère ou solde les articles.
    if (to === "cancelled" || to === "expired" || to === "refunded") {
      for (const id of order.itemIds) {
        openItem.delete(id);
        const it = items.get(id);
        if (it && it.status === "reserved") it.status = bans.has(it.sellerId) ? "removed" : "active"; // agent V : jamais remis en vente si le vendeur est bloqué
      }
    } else if (to === "completed") {
      for (const id of order.itemIds) {
        openItem.delete(id);
        const it = items.get(id);
        if (it) it.status = "sold";
      }
    }
  }

  // ---- agent G : qui règle le coursier
  let courierFeeMode: CourierFeeMode = opts.courierFeeMode ?? FEES.courierFeeMode;
  const settledCourier = new Set<string>();
  /** Part « livraison » réellement versée au vendeur pour cette commande (lue dans le grand livre une fois la commande terminée). */
  function shippingToSeller(order: Order): number {
    if (order.shippingMinor <= 0) return 0;
    if (order.status === "completed") return -ledger.filter((e) => e.refId === order.id && e.refType === "order_shipping").reduce((s, e) => s + e.amountMinor, 0);
    if (order.status === "cancelled" || order.status === "refunded" || order.status === "expired") return 0;
    return courierFeeMode === "seller" ? order.shippingMinor : 0;
  }

  function release(order: Order) {
    post(releaseEntries(ctx("order", order.id, order.currency), {
      sellerId: order.sellerId, itemsMinor: order.itemsMinor, shippingMinor: order.shippingMinor, feeMinor: order.protectionFeeMinor, courierFeeMode,
    }));
  }

  function toCard(it: Item, from?: { lat: number; lng: number }, viewerId?: string | null): ItemCard {
    const meta = [it.brand, it.sizeLabel, CONDITIONS.find((c) => c.value === it.condition)?.label].filter(Boolean).join(" · ");
    return {
      id: it.id, title: it.title, priceMinor: it.priceMinor, currency: it.currency,
      protectedPriceMinor: it.priceMinor + protectionFee(it.priceMinor, it.currency),
      status: it.status, photo: it.photos[0] ?? null, meta,
      areaName: areas.find((a) => a.id === it.areaId)?.name ?? null,
      distanceKm: from && it.lat != null && it.lng != null ? Math.round(distanceKm(from.lat, from.lng, it.lat, it.lng) * 10) / 10 : null,
      favouriteCount: favCount(it.id), favourited: isFav(viewerId, it.id), own: !!viewerId && it.sellerId === viewerId,
    };
  }

  // ---- agent D : livraison par coursier
  function logShipment(ship: ShipmentRec, kind: ShipmentEventKind, note: string | null = null) {
    ship.events.push({ id: randomUUID(), kind, at: now(), note });
  }
  function shipmentView(order: Order): ShipmentView | null {
    const ship = order.deliveryMethod === "courier" ? shipments.get(order.id) : undefined;
    if (!ship) return null;
    return {
      status: ship.status, courierName: ship.courierName, courierPhone: ship.courierPhone, trackingRef: ship.trackingRef,
      events: ship.events.map((e) => ({ ...e })),
    };
  }

  function view(order: Order, viewerId: string): OrderView {
    if (viewerId !== order.buyerId && viewerId !== order.sellerId) throw notFound("Commande");
    const role = viewerId === order.buyerId ? "buyer" : "seller";
    const pays = [...payments.values()].filter((p) => p.orderId === order.id).sort((a, b) => b.createdAt - a.createdAt);
    const pay = pays[0] ?? null;
    const ship = shipments.get(order.id);
    const actions: OrderAction[] = [];
    const live = order.status === "paid" || order.status === "in_delivery";
    const courier = order.deliveryMethod === "courier";
    if (role === "buyer") {
      if (order.status === "pending_payment") actions.push("pay", "cancel");
      if (live && !courier) {
        actions.push("reveal_code", "issue");
        if (livePending(order.id)) actions.push("withdraw_cancel");
        else if (!cancelReqs.some((r) => r.orderId === order.id && (r.status === "declined" || reqExpired(r)))) actions.push("request_cancel");
      }
      // ---- agent D : livraison par coursier (pas de code ; une fois le colis remis, l'acheteur ne peut plus annuler seul)
      if (live && courier) {
        if (order.status === "paid") {
          actions.push("issue");
          if (livePending(order.id)) actions.push("withdraw_cancel");
          else if (!cancelReqs.some((r) => r.orderId === order.id && (r.status === "declined" || reqExpired(r)))) actions.push("request_cancel");
        } else actions.push("confirm_received", "report_lost", "issue");
      }
      if (order.status === "delivered") {
        actions.push("accept");
        if (order.autoReleaseAt == null || now() < order.autoReleaseAt) actions.push("issue");
      }
    } else {
      if (order.status === "pending_payment") actions.push("cancel");
      if (live && !courier) {
        actions.push("confirm_delivery", "cancel", "issue");
        if (livePending(order.id)) actions.push("accept_cancel", "decline_cancel");
      }
      if (live && courier) {
        if (order.status === "paid") {
          actions.push("ship", "cancel", "issue");
          if (livePending(order.id)) actions.push("accept_cancel", "decline_cancel");
        } else {
          if (ship?.status === "handed_to_courier") actions.push("mark_in_transit");
          actions.push("report_lost", "issue");
        }
      }
    }
    if (order.status === "completed" && !reviews.some((r) => r.orderId === order.id && r.authorId === viewerId)) actions.push("review");
    const dsp = [...disputes.values()].filter((d) => d.orderId === order.id).sort((a, b) => b.openedAt - a.openedAt)[0];
    return {
      ...order, viewerRole: role,
      items: order.itemIds.map((id) => {
        const it = items.get(id)!;
        return { id, title: it.title, photo: it.photos[0] ?? null, priceMinor: orderPrices.get(order.id)?.get(id) ?? it.priceMinor, currency: order.currency }; // agent U : prix payé, pas le prix affiché du moment
      }),
      counterpart: profileOf(role === "buyer" ? order.sellerId : order.buyerId),
      payment: pay ? { id: pay.id, status: pay.status, method: pay.method, failureCode: pay.failureCode } : null,
      shipment: shipmentView(order),
      handover: role === "seller" && live && ship && !courier
        ? { attemptsLeft: Math.max(0, FEES.handoverMaxAttempts - ship.attempt.attempts), lockedUntil: ship.attempt.lockedUntil && ship.attempt.lockedUntil > now() ? ship.attempt.lockedUntil : null }
        : null,
      actions,
      dispute: dsp ? { id: dsp.id, status: dsp.status } : null,
      cancelRequest: cancelRequestView(order),
      shippingToSellerMinor: role === "seller" ? shippingToSeller(order) : 0,
    };
  }

  function loadConv(convId: string, viewerId: string): ConvRec {
    const c = convs.get(convId);
    if (!c || (c.buyerId !== viewerId && c.sellerId !== viewerId)) throw notFound("Conversation");
    return c;
  }

  function convSummary(c: ConvRec, viewerId: string): ConversationSummary {
    const it = items.get(c.itemId)!;
    const mine = messages.filter((m) => m.convId === c.id);
    const last = mine[mine.length - 1];
    return {
      id: c.id, itemId: c.itemId, itemTitle: it.title, itemPhoto: it.photos[0] ?? null,
      counterpart: profileOf(viewerId === c.buyerId ? c.sellerId : c.buyerId),
      lastMessage: last ? (last.kind === "offer" ? "Offre de prix" : last.kind === "image" && !last.body ? "Photo" : last.body.slice(0, 140)) : null, lastMessageKind: last?.kind ?? null, lastMessageAt: c.lastMessageAt,
      unread: mine.filter((m) => m.senderId !== viewerId && m.readAt === null).length,
    };
  }

  const chatMessage = (m: MsgRec, viewerId: string): ChatMessage => ({
    id: m.id, mine: m.senderId === viewerId, kind: m.kind, body: m.body, flagged: m.flagged, createdAt: m.createdAt,
    photoUrl: m.photoId ? privatePhotoUrl(m.photoId) : null, senderName: m.senderId ? profileOf(m.senderId).displayName : null,
    offer: m.offerId ? offerOf(offers.get(m.offerId)!, viewerId) : null,
  });

  // ---- agent U : offres de prix
  function offerFacts(o: OfferRec): OfferFacts {
    const it = items.get(o.itemId)!;
    return {
      id: o.id, conversationId: o.convId, itemId: o.itemId, buyerId: o.buyerId, amountMinor: o.amountMinor, currency: o.currency, status: o.status,
      expiresAt: o.expiresAt, createdAt: o.createdAt, orderId: o.orderId, orderStatus: o.orderId ? (orders.get(o.orderId)?.status ?? null) : null,
      itemStatus: it.status, itemPriceMinor: it.priceMinor, itemCurrency: it.currency,
    };
  }
  const offerOf = (o: OfferRec, viewerId: string) => offerView(offerFacts(o), viewerId === o.buyerId ? "buyer" : "seller", now());
  const convOffers = (convId: string) => [...offers.values()].filter((o) => o.convId === convId).map(offerFacts);
  const usableOf = (buyerId: string) => usableOffers([...offers.values()].filter((o) => o.buyerId === buyerId && o.status === "accepted").map(offerFacts), now());
  /** Offre en attente de réponse, pour le membre qui a ce rôle ; tout autre membre (tiers ou l'autre partie) = 404. */
  function answerable(offerId: string, userId: string, role: "buyer" | "seller"): { o: OfferRec; c: ConvRec } {
    const o = offers.get(offerId);
    const c = o && convs.get(o.convId);
    if (!o || !c || (role === "buyer" ? c.buyerId : c.sellerId) !== userId) throw notFound("Offre");
    assertPending(offerFacts(o), now());
    return { o, c };
  }
  const notifyOffer = (kind: "offer_received" | "offer_accepted" | "offer_declined" | "offer_withdrawn", o: OfferRec, userId: string) =>
    void notify({ userId, kind, payload: { conversationId: o.convId, itemId: o.itemId, itemTitle: items.get(o.itemId)?.title ?? "Article" }, eventKey: `${kind}:${o.id}` });
  // ---- fin agent U

  // ---- agent A : annulation encadrée
  const reqsOf = (orderId: string) => cancelReqs.filter((r) => r.orderId === orderId).sort((a, b) => b.requestedAt - a.requestedAt);
  const reqExpired = (r: CancelReqRec) => r.status === "pending" && now() - r.requestedAt >= FEES.cancelRequestTtlMs;
  /** Demande en attente ET dans le délai (une demande trop ancienne vaut refus). */
  const livePending = (orderId: string) => cancelReqs.find((r) => r.orderId === orderId && r.status === "pending" && !reqExpired(r));
  /** Clôt toute demande en attente devenue sans objet (remise par code, annulation du vendeur, remboursement automatique). */
  const closePending = (orderId: string) => {
    for (const r of cancelReqs) if (r.orderId === orderId && r.status === "pending") { r.status = "closed"; r.resolvedAt = now(); }
  };
  function cancelRequestView(order: Order): OrderView["cancelRequest"] {
    const r = reqsOf(order.id).find((x) => x.status !== "withdrawn" && x.status !== "closed");
    if (!r) return null;
    const live = order.status === "paid" || order.status === "in_delivery";
    if (r.status === "pending" && !live) return null;
    const status: CancelRequestStatus = reqExpired(r) ? "expired" : (r.status as CancelRequestStatus);
    return { status, requestedAt: r.requestedAt, expiresAt: r.requestedAt + FEES.cancelRequestTtlMs };
  }
  function cancelCtx(orderId: string, userId: string, role: "buyer" | "seller") {
    const order = loadOrder(orderId);
    if (order.buyerId !== userId && order.sellerId !== userId) throw notFound("Commande");
    // Un participant qui n'a pas ce rôle n'a pas cette action : même convention que confirmDelivery (404).
    if ((role === "buyer" ? order.buyerId : order.sellerId) !== userId) throw notFound("Commande");
    if (order.status !== "paid" && order.status !== "in_delivery") throw new AppError("INVALID_STATE", "L'annulation ne concerne qu'une commande payée et pas encore remise.", 409);
    return order;
  }
  const noOrExpired = (orderId: string) =>
    cancelReqs.some((x) => x.orderId === orderId && reqExpired(x))
      ? new AppError("CANCEL_REQUEST_EXPIRED", "Cette demande d'annulation est restée sans réponse trop longtemps : elle est close. L'acheteur peut ouvrir un litige.", 409)
      : new AppError("CANCEL_REQUEST_NONE", "Aucune demande d'annulation en attente sur cette commande.", 409);
  // ---- fin agent A

  // ---- remboursements chez le fournisseur (mêmes règles que la couche PostgreSQL)
  interface RefundRec extends Omit<RefundView, "orderId" | "itemTitle" | "memberName" | "method" | "providerRef" | "settledByName" | "needsSecond" | "proposal" | "rejection"> {
    pay: Payment; settledBy: string | null;
    proposal: { note: string; at: number; by: string } | null; rejection: { note: string; by: string } | null;
  }
  const refundQueue = new Map<string, RefundRec>();
  function queueRefund(pay: Payment): RefundRec {
    const at = now();
    const r: RefundRec = {
      id: randomUUID(), pay, amountMinor: pay.amountMinor, currency: pay.currency, status: "pending", attempts: 0, failure: null, failureCode: null, uncertain: false,
      createdAt: at, lastAttemptAt: null, nextAttemptAt: at + REFUND_PENDING_GRACE_MS, settledAt: null, settledBy: null, note: null, proposal: null, rejection: null,
    };
    refundQueue.set(r.id, r);
    return r;
  }
  const refundStale = (r: RefundRec, at: number) => r.status === "sending" && r.lastAttemptAt! <= at - REFUND_SENDING_STALE_MS;
  async function sendQueuedRefund(r: RefundRec, dueAt?: number): Promise<"sent" | "failed" | null> {
    if (r.proposal) return null; // remboursement manuel à confirmer : relancer pourrait payer deux fois
    const at = now();
    const due = dueAt === undefined || (r.nextAttemptAt !== null && r.nextAttemptAt <= dueAt);
    if (!(((r.status === "pending" || r.status === "failed") && due) || refundStale(r, dueAt ?? at))) return null;
    const attempt = ++r.attempts;
    Object.assign(r, { status: "sending", lastAttemptAt: at, nextAttemptAt: null });
    const res = await sendRefund(provider, { id: r.id, provider: provider.name, providerRef: r.pay.providerRef ?? null, amountMinor: r.amountMinor, currency: r.currency });
    if (r.status !== "sending" || r.attempts !== attempt) return res.ok ? "sent" : "failed"; // réponse tardive
    if (res.ok) Object.assign(r, { status: "sent", settledAt: now(), failure: null, failureCode: null, uncertain: false });
    else Object.assign(r, { status: "failed", failure: res.failure, failureCode: res.code, ...afterRefundFailure(res.failure, attempt, provider.refundIdempotent, now()) });
    return res.ok ? "sent" : "failed";
  }
  function refundView({ pay, settledBy, proposal, rejection, ...r }: RefundRec, staffId: string): RefundView {
    const nameOf = (id: string) => users.get(id)?.displayName ?? "";
    const order = orders.get(pay.orderId);
    return {
      ...r, failure: r.failure ?? (r.status === "sending" ? "interrupted" : null), uncertain: r.uncertain || r.status === "sending",
      orderId: pay.orderId, itemTitle: order ? orderTitle(order) : null, memberName: (order && users.get(order.buyerId)?.displayName) ?? "",
      method: pay.method, providerRef: pay.providerRef ?? null, settledByName: settledBy ? users.get(settledBy)?.displayName ?? null : null,
      needsSecond: refundNeedsSecond(r.amountMinor, r.currency, FEES.mismatchReviewUsdMinor),
      proposal: proposal && { note: proposal.note, at: proposal.at, byName: nameOf(proposal.by), mine: proposal.by === staffId },
      rejection: rejection && { note: rejection.note, byName: nameOf(rejection.by) },
    };
  }
  function refundFor(staffId: string, id: string): RefundRec {
    requireRole(staffId, ["support", "admin"]);
    const r = refundQueue.get(id);
    if (!r) throw notFound("Remboursement");
    return r;
  }

  /** Rembourse intégralement l'acheteur depuis le séquestre (grand livre + fournisseur de paiement). */
  async function refundEscrow(order: Order) {
    post(refundEntries(ctx("order", order.id, order.currency), order.totalMinor));
    const pay = [...payments.values()].find((p) => p.orderId === order.id && p.status === "succeeded");
    if (pay) {
      pay.status = "refunded";
      await sendQueuedRefund(queueRefund(pay));
    }
  }

  function requireRole(userId: string, allowed: UserRole[]): User {
    const u = users.get(userId);
    if (!u || deleted.has(userId) || !allowed.includes(u.role ?? "member")) throw notFound("Ressource");
    return u;
  }

  function disputeView(d: DisputeRec, viewerId: string): DisputeView {
    const order = loadOrder(d.orderId);
    const staff = !!users.get(viewerId) && ["support", "admin"].includes(users.get(viewerId)!.role ?? "member");
    if (!staff && viewerId !== order.buyerId && viewerId !== order.sellerId) throw notFound("Litige");
    const it = items.get(order.itemIds[0]);
    return {
      id: d.id, orderId: d.orderId, status: d.status, reason: d.reason, description: d.description,
      openedByName: d.openedBy === order.buyerId || d.openedBy === order.sellerId ? profileOf(d.openedBy).displayName : "Assistance", openedByMe: d.openedBy === viewerId, openedAt: d.openedAt, resolvedAt: d.resolvedAt,
      notes: disputeNotes.filter((n) => n.disputeId === d.id).sort((a, b) => a.createdAt - b.createdAt).map((n): DisputeNote => ({
        id: n.id, authorName: n.staff ? "Assistance" : profileOf(n.authorId).displayName, mine: n.authorId === viewerId, staff: n.staff, note: n.note, createdAt: n.createdAt,
      })),
      evidence: evidenceRows.filter((e) => e.disputeId === d.id).map((e): DisputeEvidence => ({
        id: e.id, authorName: e.staff ? "Assistance" : profileOf(e.authorId).displayName, mine: e.authorId === viewerId, staff: e.staff,
        photoUrl: privatePhotoUrl(e.photoId), note: e.note, createdAt: e.createdAt,
      })),
      order: { itemTitle: it?.title ?? "Article", totalMinor: order.totalMinor, currency: order.currency, buyerName: profileOf(order.buyerId).displayName, sellerName: profileOf(order.sellerId).displayName },
      viewerRole: staff && viewerId !== order.buyerId && viewerId !== order.sellerId ? "staff" : viewerId === order.buyerId ? "buyer" : "seller",
    };
  }

  function reportView(r: ReportRec): ReportView {
    const label = r.targetType === "item" ? (items.get(r.targetId)?.title ?? "Annonce supprimée") : profileOf(r.targetId).displayName;
    return { id: r.id, targetType: r.targetType, targetId: r.targetId, targetLabel: label, reason: r.reason, details: r.details, reporterName: profileOf(r.reporterId).displayName, status: r.status, createdAt: r.createdAt };
  }

  // ---- agent V : modération
  function moderationView(it: Item): ItemModeration | null {
    const m = hiddenMeta.get(it.id);
    if (!m || (it.status !== "hidden" && it.status !== "removed")) return null;
    const hidden = it.status === "hidden";
    return { reason: m.reason, fixUntil: hidden ? m.fixUntil : null, reviewRequestedAt: hidden ? m.reviewAt : null, canFix: hidden && m.reviewAt === null && (m.fixUntil === null || now() < m.fixUntil) };
  }

  /**
   * Blocage permanent (règles d'argent : voir DataLayer.listBannedMembers). Tous les changements d'état sont faits SANS point d'attente ;
   * seuls les appels au fournisseur de paiement (remboursements) sont attendus, à la fin.
   */
  async function banMember(staffId: string, userId: string, reason: ReportReason): Promise<void> {
    if (bans.has(userId)) return;
    bans.set(userId, { reason, at: now() });
    for (const [h, s] of sessions) if (s.userId === userId) sessions.delete(h);
    for (const it of items.values()) if (it.sellerId === userId && ["active", "draft", "hidden"].includes(it.status)) it.status = "removed";
    const refunds: Promise<void>[] = [];
    for (const o of orders.values()) {
      if (o.buyerId !== userId && o.sellerId !== userId) continue;
      const other = o.buyerId === userId ? o.sellerId : o.buyerId;
      const role = other === o.buyerId ? "buyer" as const : "seller" as const;
      const cancelled = (refunded: boolean) => {
        setOrderStatus(o, "cancelled");
        o.cancelledAt = now();
        closePending(o.id);
        notifyAndSms({ userId: other, kind: "order_cancelled", payload: { orderId: o.id, itemTitle: orderTitle(o), role, moderation: true, refunded }, eventKey: `order_cancelled:${o.id}` });
      };
      if (o.status === "pending_payment") cancelled(false);
      else if (o.status === "paid" && o.sellerId === userId) {
        refunds.push(refundEscrow(o)); // écritures comptables immédiates, appel au fournisseur attendu plus bas
        cancelled(true);
      } else if (o.status === "paid" || o.status === "in_delivery" || o.status === "delivered") {
        setOrderStatus(o, "disputed");
        closePending(o.id);
        const d: DisputeRec = { id: randomUUID(), orderId: o.id, openedBy: staffId, reason: "other", description: BAN_DISPUTE_TEXT, status: "open", openedAt: now(), resolvedAt: null };
        disputes.set(d.id, d);
        notifyAndSms({ userId: other, kind: "dispute_opened", payload: { orderId: o.id, disputeId: d.id, itemTitle: orderTitle(o) }, eventKey: `dispute_opened:${d.id}` });
      }
    }
    await Promise.all(refunds);
  }
  // ---- fin agent V

  function loadOrder(orderId: string): Order {
    const o = orders.get(orderId);
    if (!o) throw notFound("Commande");
    return o;
  }

  function validateMsisdn(raw: string): string {
    const p = normalizeDrcPhone(raw);
    if (!p) throw new AppError("PHONE_INVALID", "Numéro de téléphone invalide.", 422);
    return p;
  }

  // ------------------------------------------------------------------------ API

  // ---- agent J : lots
  function cartView(userId: string) {
    const usable = usableOf(userId); // agent U
    const rows: CartRow[] = [];
    for (const [itemId, addedAt] of carts.get(userId) ?? []) {
      const it = items.get(itemId);
      if (!it) continue;
      const offer = usable.get(itemId);
      rows.push({
        offer: offer ? { id: offer.id, listPriceMinor: it.priceMinor } : null,
        itemId, title: it.title, photo: it.photos[0] ?? null, priceMinor: offer?.amountMinor ?? it.priceMinor, currency: it.currency, status: it.status,
        sellerId: it.sellerId, sellerName: users.get(it.sellerId)?.displayName ?? "Membre", addedAt,
      });
    }
    return buildCartView(rows, FEES);
  }
  // ---- fin agent J

  const api: FakeData = {
    __provider: provider,
    __sms: sms,
    async __settleSms() {
      while (smsInFlight.size) await Promise.all([...smsInFlight]);
    },
    __setItemPrice(itemId, priceMinor, currency) {
      Object.assign(items.get(itemId)!, { priceMinor, currency });
    },
    __ledger: () => ledger,
    __pendingEvents: () => [...queue],
    async __flush() {
      while (queue.length) await api.handleProviderEvent(queue.shift()!);
    },

    // ---- authentification
    async requestOtp(phoneInput) {
      const phone = normalizeDrcPhone(phoneInput);
      if (!phone) throw new AppError("PHONE_INVALID", "Numéro de téléphone invalide.", 422);
      const t = now();
      const rec = otps.get(phone) ?? { code: OTP, expiresAt: 0, attempts: 0, sent: [] };
      rec.sent = rec.sent.filter((s) => t - s < 10 * 60_000);
      if (rec.sent.length >= 3) throw new AppError("OTP_RATE_LIMIT", "Trop de demandes. Réessaie dans quelques minutes.", 429);
      rec.sent.push(t);
      rec.code = OTP;
      rec.expiresAt = t + 5 * 60_000;
      rec.attempts = 0;
      otps.set(phone, rec);
      return { phone, devCode: process.env.NODE_ENV === "production" ? undefined : OTP };
    },

    async verifyOtp(phoneInput, code, displayName) {
      const phone = normalizeDrcPhone(phoneInput);
      if (!phone) throw new AppError("PHONE_INVALID", "Numéro de téléphone invalide.", 422);
      const rec = otps.get(phone);
      if (!rec || rec.expiresAt < now()) throw new AppError("OTP_EXPIRED", "Ce code a expiré. Demandes-en un nouveau.", 400);
      if (rec.attempts >= 5) throw new AppError("OTP_LOCKED", "Trop d'essais. Demande un nouveau code.", 429);
      if (code !== rec.code) {
        rec.attempts++;
        throw new AppError("OTP_WRONG", "Code incorrect.", 400);
      }
      let user = byPhone(phone);
      let isNew = false;
      if (!user) {
        const name = displayName?.trim() ?? "";
        if (name.length < 2 || name.length > 40) throw new AppError("NAME_REQUIRED", "Dis-nous comment t'appeler (2 à 40 caractères).", 422);
        user = { id: randomUUID(), phone, displayName: name, bio: "", areaId: null, verificationLevel: "phone", ratingAvg: null, ratingCount: 0, createdAt: now() };
        users.set(user.id, user);
        isNew = true;
      }
      otps.delete(phone);
      assertNotBanned(user.id); // agent V : seulement après un code juste, pour ne rien révéler à un tiers
      return { user, isNew };
    },

    async getUser(id) {
      const u = deleted.has(id) ? null : (users.get(id) ?? null);
      if (!u) return null;
      const until = Math.max(0, ...suspensions.filter((s) => s.userId === id && s.endsAt > now()).map((s) => s.endsAt));
      return { ...u, role: u.role ?? "member", suspendedUntil: until > 0 ? until : null, banned: bans.has(id) };
    },
    async getPublicProfile(id) {
      const u = users.get(id);
      return u && !deleted.has(id) && !bans.has(id) ? publicProfile(u) : null;
    },
    async updateMe(userId, patch) {
      const u = users.get(userId);
      if (!u) throw notFound("Compte");
      if (patch.displayName !== undefined) {
        const n = patch.displayName.trim();
        if (n.length < 2 || n.length > 40) throw new AppError("VALIDATION", "Le nom doit faire entre 2 et 40 caractères.", 422);
        u.displayName = n;
      }
      if (patch.bio !== undefined) u.bio = patch.bio.slice(0, 500);
      if (patch.areaId !== undefined) u.areaId = patch.areaId;
      if (patch.lang !== undefined) u.lang = patch.lang;
      return u;
    },

    // ---- sessions, limites, entretien
    async createSession(userId) {
      if (!users.has(userId) || deleted.has(userId)) throw notFound("Compte");
      assertNotBanned(userId); // agent V
      const token = randomBytes(32).toString("base64url");
      const expiresAt = now() + 30 * 86400_000;
      sessions.set(sha256(token), { userId, expiresAt });
      return { token, expiresAt };
    },
    async getSessionUser(token) {
      const s = sessions.get(sha256(token));
      if (!s || s.expiresAt < now() || bans.has(s.userId)) return null;
      return api.getUser(s.userId);
    },
    async deleteSession(token) {
      sessions.delete(sha256(token));
    },
    async deleteAllSessions(userId) {
      for (const [h, s] of sessions) if (s.userId === userId) sessions.delete(h);
    },
    async deleteAccount(userId) {
      const u = users.get(userId);
      if (!u || deleted.has(userId)) throw notFound("Compte");
      const open = [...orders.values()].some(
        (o) => (o.buyerId === userId || o.sellerId === userId) && !["completed", "refunded", "cancelled", "expired"].includes(o.status),
      );
      if (open) throw new AppError("ACCOUNT_HAS_OPEN_ORDERS", "Termine ou annule tes commandes en cours avant de supprimer ton compte.", 409);
      const w = await api.getWallet(userId);
      if (w.balances.some((b) => b.availableMinor > 0 || b.pendingMinor > 0))
        throw new AppError("ACCOUNT_HAS_FUNDS", "Retire l'argent de ton portefeuille avant de supprimer ton compte.", 409);
      for (const it of items.values()) if (it.sellerId === userId && (it.status === "active" || it.status === "draft" || it.status === "hidden")) it.status = "removed";
      u.displayName = "Membre supprimé";
      u.bio = "";
      u.phone = `deleted:${userId}`;
      u.areaId = null;
      deleted.add(userId);
      for (let i = notifs.length - 1; i >= 0; i--) if (notifs[i].userId === userId) notifs.splice(i, 1);
      smsPrefs.delete(userId);
      carts.delete(userId); // ---- agent J
      for (let i = favRows.length - 1; i >= 0; i--) if (favRows[i].userId === userId) favRows.splice(i, 1); // agent H
      for (let i = followRows.length - 1; i >= 0; i--) if (followRows[i].userId === userId) followRows.splice(i, 1);
      await api.deleteAllSessions(userId);
    },
    async getPhoto() {
      return null;
    },
    async health() {
      return { ok: true as const };
    },
    async rateLimit(key, limit, windowSec) {
      const t = now();
      const rec = limits.get(key);
      if (!rec || t - rec.start >= windowSec * 1000) {
        limits.set(key, { start: t, count: 1 });
        return { allowed: true, retryAfterSec: 0 };
      }
      rec.count++;
      return rec.count > limit
        ? { allowed: false, retryAfterSec: Math.max(1, Math.ceil((rec.start + windowSec * 1000 - t) / 1000)) }
        : { allowed: true, retryAfterSec: 0 };
    },
    async purgeExpired() {
      const t = now();
      let otp = 0, s = 0, r = 0;
      for (const [k, v] of otps) if (v.expiresAt < t) { otps.delete(k); otp++; }
      for (const [k, v] of sessions) if (v.expiresAt < t) { sessions.delete(k); s++; }
      for (const [k, v] of limits) if (t - v.start > 86_400_000) { limits.delete(k); r++; }
      return { otp, sessions: s, rateLimits: r };
    },
    async reconcilePendingPayments() {
      return 0; // le fournisseur factice appelle toujours son webhook
    },

    // ---- catalogue
    async listCategories() {
      return categories.map((c) => ({ ...c, names: { ...(c.names ?? {}) } }));
    },
    async listAreas(parentId) {
      return areas.filter((a) => (parentId === undefined ? true : a.parentId === parentId));
    },

    async listItems(q) {
      await api.expireUnpaidOrders();
      const centre = q.areaId ? areas.find((a) => a.id === q.areaId) : undefined;
      const from = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : centre?.lat != null && centre.lng != null ? { lat: centre.lat, lng: centre.lng } : undefined;
      const tokens = norm(q.q ?? "").split(/\s+/).filter(Boolean);
      const catIds = q.categoryId ? new Set([q.categoryId, ...categories.filter((c) => c.parentId === q.categoryId).map((c) => c.id)]) : null;
      let list = [...items.values()].filter((it) => {
        if (it.status !== "active" && !(q.includeSold && (it.status === "sold" || it.status === "reserved"))) return false;
        if (q.sellerId && it.sellerId !== q.sellerId) return false;
        if (catIds && !catIds.has(it.categoryId)) return false;
        if (tokens.length) {
          const hay = norm(`${it.title} ${it.brand ?? ""} ${it.description}`);
          if (!tokens.every((t) => hay.includes(t))) return false;
        }
        if (q.brand && !norm(it.brand ?? "").includes(norm(q.brand))) return false;
        if (q.sizeLabel && norm(it.sizeLabel ?? "") !== norm(q.sizeLabel)) return false;
        if (q.conditions?.length && !q.conditions.includes(it.condition)) return false;
        const usd = it.currency === "USD" ? it.priceMinor : Math.round(it.priceMinor / USD_CDF_RATE);
        if (q.minPriceUsdMinor != null && usd < q.minPriceUsdMinor) return false;
        if (q.maxPriceUsdMinor != null && usd > q.maxPriceUsdMinor) return false;
        if (q.radiusKm != null && from) {
          if (it.lat == null || it.lng == null) return false;
          if (distanceKm(from.lat, from.lng, it.lat, it.lng) > q.radiusKm) return false;
        }
        return true;
      });
      // Départage commun à tous les tris : plus récent d'abord, puis identifiant décroissant (pagination stable).
      const recent = (a: Item, b: Item) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0) || (b.createdAt - a.createdAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
      const key = (it: Item) => priceSortKey(it.priceMinor, it.currency, USD_CDF_RATE);
      if (q.sort === "price_asc") list.sort((a, b) => key(a) - key(b) || recent(a, b));
      else if (q.sort === "price_desc") list.sort((a, b) => key(b) - key(a) || recent(a, b));
      else if (q.sort === "favourites") list.sort((a, b) => favCount(b.id) - favCount(a.id) || recent(a, b));
      else if (q.sort === "recent" || !(q.radiusKm != null && from)) list.sort(recent);
      else list.sort((a, b) => distanceKm(from!.lat, from!.lng, a.lat!, a.lng!) - distanceKm(from!.lat, from!.lng, b.lat!, b.lng!) || recent(a, b));
      list = list.slice(Math.max(q.offset ?? 0, 0), Math.max(q.offset ?? 0, 0) + (q.limit ?? 60));
      return list.map((it) => toCard(it, q.radiusKm != null ? from : undefined, q.viewerId));
    },

    async getItem(id, viewerId) {
      const it = items.get(id);
      if (!it) return null;
      if ((it.status === "draft" || it.status === "hidden" || it.status === "removed") && it.sellerId !== viewerId) return null;
      const seller = users.get(it.sellerId);
      if (!seller) return null;
      const detail: ItemDetail = {
        ...toCard(it, undefined, viewerId), brand: it.brand, sizeLabel: it.sizeLabel, description: it.description, photos: it.photos, condition: it.condition,
        categoryName: categories.find((c) => c.id === it.categoryId)?.name ?? "",
        categoryNames: { ...(categories.find((c) => c.id === it.categoryId)?.names ?? {}) }, seller: publicProfile(seller), sellerId: it.sellerId,
        categoryId: it.categoryId, areaId: it.areaId,
      };
      if (it.sellerId === viewerId) detail.moderation = moderationView(it); // agent V : pour son vendeur seulement
      return detail;
    },

    async createDraft(sellerId, input: ListingInput) {
      if (!users.has(sellerId)) throw notFound("Compte");
      assertNotBanned(sellerId); // agent V
      const photos = input.photos ?? [];
      if (photos.length > FEES.maxPhotos) throw new AppError("VALIDATION", `Tu peux ajouter ${FEES.maxPhotos} photos au maximum.`, 422, { photos: `Maximum ${FEES.maxPhotos} photos.` });
      for (const p of photos) {
        if (!PHOTO_RE.test(p) || p.length > 600_000)
          throw new AppError("VALIDATION", "Une photo est invalide ou trop lourde.", 422, { photos: "Photo invalide ou trop lourde (JPEG, PNG ou WebP, compressée)." });
      }
      const area = input.areaId ? areas.find((a) => a.id === input.areaId) : undefined;
      const item: Item = {
        id: randomUUID(), sellerId, categoryId: input.categoryId, title: (input.title ?? "").trim(),
        description: input.description ?? "", condition: input.condition as Item["condition"],
        sizeLabel: input.sizeLabel?.trim() || null, brand: input.brand?.trim() || null,
        priceMinor: input.priceMinor, currency: input.currency as Currency, status: "draft",
        areaId: area?.id ?? null, lat: area?.lat != null ? coarsen(area.lat) : null, lng: area?.lng != null ? coarsen(area.lng) : null,
        photos, publishedAt: null, createdAt: now(),
      };
      items.set(item.id, item);
      return item;
    },

    async publishItem(sellerId, itemId) {
      const it = items.get(itemId);
      if (!it || it.sellerId !== sellerId) throw notFound("Annonce");
      assertNotBanned(sellerId); // agent V
      if (it.status !== "draft") throw new AppError("INVALID_STATE", "Cette annonce est déjà publiée.", 409);
      const errors = validateListing(
        { title: it.title, description: it.description, categoryId: it.categoryId, condition: it.condition, sizeLabel: it.sizeLabel,
          brand: it.brand, priceMinor: it.priceMinor, currency: it.currency, areaId: it.areaId, photos: it.photos },
        categories,
      );
      if (Object.keys(errors).length) throw new AppError("VALIDATION", "Corrige les champs signalés.", 422, errors as Record<string, string>);
      // ---- agent E : articles interdits (aucun contournement, pour personne ; l'annonce reste en brouillon)
      const banned = checkListingText(it, defaultCompiledRules());
      if (banned) throw new AppError("PROHIBITED_ITEM", banned.hit.message, 422, { [banned.field]: banned.hit.message });
      // ---- fin agent E
      it.status = "active";
      it.publishedAt = now();
      return it;
    },

    // ---- commandes
    async expireUnpaidOrders() {
      let n = 0;
      for (const o of orders.values()) {
        if (o.status === "pending_payment" && o.paymentExpiresAt != null && o.paymentExpiresAt < now()) {
          setOrderStatus(o, "expired");
          bothParties(o, (role) => ({ userId: "", kind: "order_expired", payload: { orderId: o.id, itemTitle: orderTitle(o), role }, eventKey: `order_expired:${o.id}` }));
          n++;
        }
      }
      return n;
    },

    async createOrder(buyerId, input) {
      await api.expireUnpaidOrders();
      if (!users.has(buyerId)) throw notFound("Compte");
      assertNotBanned(buyerId); // agent V
      if (input.deliveryMethod === "relay_point")
        throw new AppError("NOT_SUPPORTED", "La livraison en point relais n'est pas encore disponible.", 400);
      const ids = [...new Set(input.itemIds)];
      if (!ids.length) throw new AppError("VALIDATION", "Choisis au moins un article.", 422);
      const list = ids.map((id) => items.get(id));
      if (list.some((x) => !x)) throw notFound("Article");
      // Ordre fixe (par identifiant) : même article de référence pour le devis de livraison que la couche PostgreSQL.
      const its = (list as Item[]).sort((a, b) => (a.id < b.id ? -1 : 1));
      // ---- agent U : le prix convenu remplace le prix affiché, pour cet acheteur et ces articles seulement
      const usable = new Map([...usableOf(buyerId)].filter(([itemId]) => ids.includes(itemId)));
      const priceOf = (i: Item) => usable.get(i.id)?.amountMinor ?? i.priceMinor;
      // Réservation atomique : toutes les règles du lot sont vérifiées, puis tous les articles sont réservés, sans point d'attente entre les deux.
      const { currency, itemsMinor } = assertLotOrderable(buyerId, its.map((i) => ({ ...i, priceMinor: priceOf(i) })), FEES);
      assertExpectedOffers(input.offerIds, usable);
      const fee = protectionFee(itemsMinor, currency);
      // ---- agent D : livraison par coursier (commune de l'acheteur + repère obligatoires, frais selon la grille)
      let shippingMinor = 0;
      if (input.deliveryMethod === "courier") {
        const landmark = input.deliveryLandmark?.trim() ?? "";
        if (!input.deliveryAreaId || !areas.some((a) => a.id === input.deliveryAreaId && a.kind === "commune"))
          throw new AppError("VALIDATION", "Choisis ta commune pour la livraison.", 422, { deliveryAreaId: "Choisis ta commune pour la livraison." });
        if (landmark.length < 3)
          throw new AppError("VALIDATION", "Décris un repère pour le coursier (3 caractères au moins).", 422, { deliveryLandmark: "Décris un repère pour le coursier (3 caractères au moins)." });
        shippingMinor = shippingFee(shippingZone(its[0].areaId ?? users.get(its[0].sellerId)?.areaId, input.deliveryAreaId, areas), currency);
      }
      const at = now();
      const order: Order = {
        id: randomUUID(), buyerId, sellerId: its[0].sellerId, status: "pending_payment", currency,
        itemsMinor, shippingMinor, protectionFeeMinor: fee, totalMinor: itemsMinor + shippingMinor + fee, autoReleaseAt: null,
        deliveryMethod: input.deliveryMethod, deliveryAreaId: input.deliveryAreaId ?? null,
        deliveryLandmark: input.deliveryLandmark?.trim().slice(0, 200) || null, itemIds: its.map((i) => i.id),
        paymentExpiresAt: at + FEES.orderPaymentTtlMs, paidAt: null, deliveredAt: null, completedAt: null, cancelledAt: null, createdAt: at,
      };
      orders.set(order.id, order);
      orderPrices.set(order.id, new Map(its.map((i) => [i.id, priceOf(i)]))); // agent U
      for (const o of usable.values()) offers.get(o.id)!.orderId = order.id; // agent U : offre consommée
      for (const i of its) {
        i.status = "reserved";
        openItem.set(i.id, order.id);
        carts.get(buyerId)?.delete(i.id); // ---- agent J : les articles commandés quittent le panier
      }
      return order;
    },

    async getOrder(orderId, viewerId) {
      await api.expireUnpaidOrders();
      return view(loadOrder(orderId), viewerId);
    },

    async listMyOrders(userId) {
      await api.expireUnpaidOrders();
      return [...orders.values()]
        .filter((o) => o.buyerId === userId || o.sellerId === userId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((o) => view(o, userId));
    },

    async startPayment(orderId, buyerId, input) {
      await api.expireUnpaidOrders();
      const order = loadOrder(orderId);
      if (order.buyerId !== buyerId) throw notFound("Commande");
      const existing = [...payments.values()].find((p) => p.idempotencyKey === input.idempotencyKey);
      if (existing) {
        if (existing.orderId !== orderId) throw new AppError("IDEMPOTENCY_CONFLICT", "Clé d'idempotence déjà utilisée.", 409);
        return existing;
      }
      if (order.status === "expired") throw new AppError("ORDER_EXPIRED", "Le délai de paiement est dépassé.", 409);
      if (order.status !== "pending_payment") throw new AppError("INVALID_STATE", "Cette commande ne peut plus être payée.", 409);
      if (!METHODS.includes(input.method)) throw new AppError("VALIDATION", "Moyen de paiement non pris en charge.", 422);
      const msisdn = validateMsisdn(input.msisdn);
      const active = [...payments.values()].find((p) => p.orderId === orderId && (p.status === "initiated" || p.status === "pending_user"));
      if (active) throw new AppError("PAYMENT_IN_PROGRESS", "Un paiement est déjà en attente de validation sur ton téléphone.", 409);
      const pay: Payment = {
        id: randomUUID(), orderId, provider: provider.name, method: input.method, msisdn, amountMinor: order.totalMinor,
        currency: order.currency, status: "initiated", providerRef: null, idempotencyKey: input.idempotencyKey, failureCode: null, createdAt: now(),
      };
      payments.set(pay.id, pay);
      const { providerRef } = await provider.initiateCollection({
        orderId, paymentId: pay.id, amountMinor: pay.amountMinor, currency: pay.currency, method: pay.method, msisdn, idempotencyKey: pay.idempotencyKey,
      });
      pay.providerRef = providerRef;
      pay.status = "pending_user";
      const ok = FakeMobileMoneyProvider.outcomeFor(msisdn) === "succeeded";
      schedule({ eventId: `evt_${randomUUID()}`, type: ok ? "collection.succeeded" : "collection.failed", providerRef, amountMinor: FakeMobileMoneyProvider.announced(pay.amountMinor, pay.msisdn), currency: pay.currency, failureCode: ok ? undefined : "INSUFFICIENT_FUNDS" });
      return pay;
    },

    async getPayment(orderId, buyerId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== buyerId) throw notFound("Commande");
      return [...payments.values()].filter((p) => p.orderId === orderId).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
    },

    async getHandoverCode(orderId, buyerId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== buyerId) throw notFound("Commande");
      if (order.deliveryMethod === "courier") throw new AppError("INVALID_STATE", "La livraison par coursier n'utilise pas de code de remise.", 409);
      if (order.status !== "paid" && order.status !== "in_delivery" && order.status !== "delivered")
        throw new AppError("INVALID_STATE", "Le code est disponible une fois la commande payée.", 409);
      return deriveHandoverCode(orderId);
    },

    async confirmDelivery(orderId, sellerId, code) {
      const order = loadOrder(orderId);
      if (order.sellerId !== sellerId) throw notFound("Commande");
      if (order.status !== "paid" && order.status !== "in_delivery") throw new AppError("INVALID_STATE", "Cette commande n'attend pas de remise.", 409);
      if (order.deliveryMethod === "courier") throw new AppError("INVALID_STATE", "Cette commande est livrée par coursier : l'acheteur confirme la réception.", 409);
      const ship = shipments.get(orderId);
      if (!ship) throw new AppError("INVALID_STATE", "Aucune remise en cours pour cette commande.", 409);
      const ok = codesEqual(deriveHandoverCode(orderId), (code ?? "").trim());
      const r = checkAttempt(ship.attempt, ok, now(), FEES.handoverMaxAttempts, FEES.handoverLockMs);
      ship.attempt = r.state;
      if (r.result === "locked") throw new AppError("CODE_LOCKED", "Trop d'essais. Réessaie dans quelques minutes.", 429);
      if (r.result === "wrong") {
        const left = FEES.handoverMaxAttempts - r.state.attempts;
        throw new AppError("CODE_WRONG", `Code incorrect. Il te reste ${left} essai${left > 1 ? "s" : ""}.`, 400);
      }
      // Le code vaut acceptation : livré puis terminé, l'argent est libéré au vendeur.
      ship.status = "delivered";
      ship.confirmedBy = "buyer_code";
      setOrderStatus(order, "delivered");
      order.deliveredAt = now();
      setOrderStatus(order, "completed");
      order.completedAt = now();
      release(order);
      closePending(orderId); // agent A : le code vaut acceptation, la demande d'annulation est close
      notifyAndSms({ userId: order.buyerId, kind: "order_completed", payload: { orderId, itemTitle: orderTitle(order), role: "buyer" }, eventKey: `order_completed:${orderId}` });
      return view(order, sellerId);
    },

    async acceptOrder(orderId, buyerId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== buyerId) throw notFound("Commande");
      if (order.status !== "delivered") throw new AppError("INVALID_STATE", "Tu pourras accepter l'article une fois qu'il est livré.", 409);
      setOrderStatus(order, "completed");
      order.completedAt = now();
      release(order);
      notifyAndSms({ userId: order.sellerId, kind: "order_completed", payload: { orderId, itemTitle: orderTitle(order), role: "seller" }, eventKey: `order_completed:${orderId}` });
      return view(order, buyerId);
    },

    async cancelOrder(orderId, actorId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== actorId && order.sellerId !== actorId) throw notFound("Commande");
      let refunded = false;
      if (order.status === "pending_payment") {
        setOrderStatus(order, "cancelled");
        order.cancelledAt = now();
      } else if (order.status === "paid" || order.status === "in_delivery") {
        // ---- agent D : colis remis au coursier, l'acheteur ne peut plus annuler seul (colis perdu ou litige à la place)
        if (order.status === "in_delivery" && order.deliveryMethod === "courier" && actorId === order.buyerId)
          throw new AppError("INVALID_STATE", "Le colis est parti : signale-le comme non reçu ou ouvre un litige.", 409);
                // Après paiement, l'acheteur ne peut plus annuler seul (il pourrait avoir reçu l'article sans donner le code).
        if (actorId === order.buyerId) {
          throw new AppError("CANCEL_REQUEST_REQUIRED", "Après paiement, tu ne peux plus annuler seul : demande l'annulation au vendeur. S'il refuse, tu peux ouvrir un litige.", 409);
        }
        // Vendeur, non remis : remboursement intégral de l'acheteur.
        await refundEscrow(order);
        setOrderStatus(order, "cancelled");
        order.cancelledAt = now();
        closePending(orderId);
        refunded = true;
      } else {
        throw new AppError("INVALID_STATE", "Cette commande ne peut plus être annulée.", 409);
      }
      const other = actorId === order.buyerId ? order.sellerId : order.buyerId;
      notifyAndSms({ userId: other, kind: "order_cancelled", payload: { orderId, itemTitle: orderTitle(order), role: other === order.buyerId ? "buyer" : "seller", refunded }, eventKey: `order_cancelled:${orderId}` });
      return view(order, actorId);
    },

    // ---- agent A : annulation encadrée
    async requestCancellation(orderId, buyerId) {
      const order = cancelCtx(orderId, buyerId, "buyer");
      if (livePending(orderId)) throw new AppError("CANCEL_REQUEST_EXISTS", "Ta demande d'annulation est déjà envoyée au vendeur.", 409);
      if (cancelReqs.some((r) => r.orderId === orderId && (r.status === "declined" || reqExpired(r))))
        throw new AppError("CANCEL_REQUEST_REFUSED", "Le vendeur n'a pas accepté l'annulation. Si tu as un problème avec cette commande, ouvre un litige.", 409);
      const rec: CancelReqRec = { id: randomUUID(), orderId, requestedBy: buyerId, status: "pending", requestedAt: now(), resolvedAt: null };
      cancelReqs.push(rec);
      notifyAndSms({ userId: order.sellerId, kind: "cancel_requested", payload: { orderId, itemTitle: orderTitle(order), role: "seller" }, eventKey: `cancel_requested:${rec.id}` }); // agent F
      return view(order, buyerId);
    },

    async withdrawCancellation(orderId, buyerId) {
      const order = cancelCtx(orderId, buyerId, "buyer");
      const r = livePending(orderId);
      if (!r) throw noOrExpired(orderId);
      r.status = "withdrawn";
      r.resolvedAt = now();
      notifyAndSms({ userId: order.sellerId, kind: "cancel_withdrawn", payload: { orderId, itemTitle: orderTitle(order), role: "seller" }, eventKey: `cancel_withdrawn:${r.id}` }); // agent F
      return view(order, buyerId);
    },

    async acceptCancellation(orderId, sellerId) {
      const order = cancelCtx(orderId, sellerId, "seller");
      const r = livePending(orderId);
      if (!r) throw noOrExpired(orderId);
      await refundEscrow(order);
      setOrderStatus(order, "cancelled");
      order.cancelledAt = now();
      r.status = "accepted";
      r.resolvedAt = now();
      notifyAndSms({ userId: order.buyerId, kind: "cancel_accepted", payload: { orderId, itemTitle: orderTitle(order), role: "buyer", refunded: true }, eventKey: `cancel_accepted:${r.id}` }); // agent F
      return view(order, sellerId);
    },

    async declineCancellation(orderId, sellerId) {
      const order = cancelCtx(orderId, sellerId, "seller");
      const r = livePending(orderId);
      if (!r) throw noOrExpired(orderId);
      r.status = "declined";
      r.resolvedAt = now();
      notifyAndSms({ userId: order.buyerId, kind: "cancel_declined", payload: { orderId, itemTitle: orderTitle(order), role: "buyer" }, eventKey: `cancel_declined:${r.id}` }); // agent F
      return view(order, sellerId);
    },
    // ---- fin agent A

    async handleProviderEvent(ev) {
      const key = `${provider.name}:${ev.eventId}`;
      if (seenEvents.has(key)) return { duplicate: true };
      const known = ev.type.startsWith("collection.")
        ? [...payments.values()].some((p) => p.providerRef === ev.providerRef)
        : [...payouts.values()].some((p) => p.providerRef === ev.providerRef);
      if (!known) return { duplicate: false, matched: false };
      seenEvents.add(key);
      await api.expireUnpaidOrders();

      if (ev.type === "collection.succeeded" || ev.type === "collection.failed") {
        const pay = [...payments.values()].find((p) => p.providerRef === ev.providerRef);
        if (!pay) return { duplicate: false };
        if (pay.status === "succeeded" || pay.status === "refunded") return { duplicate: true };
        const order = orders.get(pay.orderId)!;
        if (ev.type === "collection.failed") {
          pay.status = "failed";
          pay.failureCode = ev.failureCode ?? "DECLINED";
          return { duplicate: false };
        }
        if (!amountMatches(ev, pay)) {
          // Jamais d'encaissement à un autre montant que celui de la commande : à rapprocher à la main avec le fournisseur.
          pay.status = "failed";
          pay.failureCode = "AMOUNT_MISMATCH";
          console.error("[pay] montant annoncé différent du montant attendu", pay.id);
          traceMismatch("payment", pay, ev);
          return { duplicate: false };
        }
        pay.status = "succeeded";
        if (order.status === "pending_payment") {
          setOrderStatus(order, "paid");
          order.paidAt = now();
          post(holdEntries(ctx("payment", pay.id, order.currency), order.totalMinor));
          notifyAndSms({ userId: order.sellerId, kind: "order_paid", payload: { orderId: order.id, itemTitle: orderTitle(order), role: "seller" }, eventKey: `order_paid:${order.id}` });
          const code = deriveHandoverCode(order.id);
          const ship: ShipmentRec = {
            orderId: order.id, status: "pending", attempt: { attempts: 0, lockedUntil: null }, codeHash: order.deliveryMethod === "courier" ? "" : hashCode(code), confirmedBy: null,
            courierName: null, courierPhone: null, trackingRef: null, events: [],
          };
          if (order.deliveryMethod === "courier") logShipment(ship, "paid");
          shipments.set(order.id, ship);
        } else {
          // Paiement arrivé APRÈS expiration ou annulation : on ne garde jamais l'argent, remboursement automatique.
          post(holdEntries(ctx("payment", pay.id, order.currency), pay.amountMinor));
          post(refundEntries(ctx("payment", pay.id, order.currency), pay.amountMinor));
          pay.status = "refunded";
          await sendQueuedRefund(queueRefund(pay));
        }
        return { duplicate: false };
      }

      const payout = [...payouts.values()].find((p) => p.providerRef === ev.providerRef);
      if (!payout) return { duplicate: false };
      if (payout.status === "paid" || payout.status === "failed") return { duplicate: true };
      if (ev.type === "payout.succeeded" && !amountMatches(ev, payout)) {
        console.error("[payout] montant annoncé différent du montant attendu", payout.id);
        traceMismatch("payout", payout, ev);
        return { duplicate: false }; // reste « en traitement »
      }
      if (ev.type === "payout.succeeded") {
        payout.status = "paid";
        payout.paidAt = now();
        post(payoutPaidEntries(ctx("payout", payout.id, payout.currency), { userId: payout.userId, amountMinor: payout.amountMinor }));
      } else {
        payout.status = "failed";
        payout.failureCode = ev.failureCode ?? "FAILED";
        post(payoutFailedEntries(ctx("payout", payout.id, payout.currency), { userId: payout.userId, amountMinor: payout.amountMinor, feeMinor: payout.feeMinor }));
      }
      return { duplicate: false };
    },

    // ---- portefeuille
    async startConversation(buyerId, itemId) {
      const u = users.get(buyerId);
      if (!u || deleted.has(buyerId)) throw notFound("Compte");
      const it = items.get(itemId);
      if (!it || !["active", "reserved", "sold"].includes(it.status)) throw notFound("Annonce");
      if (it.sellerId === buyerId) throw new AppError("OWN_ITEM", "C'est ton annonce : tu ne peux pas t'écrire à toi-même.", 409);
      if (deleted.has(it.sellerId)) throw new AppError("MEMBER_DELETED", "Ce membre a supprimé son compte.", 409);
      const existing = [...convs.values()].find((c) => c.itemId === itemId && c.buyerId === buyerId);
      if (existing) return { id: existing.id, created: false };
      const c: ConvRec = { id: randomUUID(), itemId, buyerId, sellerId: it.sellerId, lastMessageAt: null, createdAt: now() };
      convs.set(c.id, c);
      return { id: c.id, created: true };
    },

    async listConversations(userId) {
      return [...convs.values()]
        .filter((c) => c.buyerId === userId || c.sellerId === userId)
        .map((c) => convSummary(c, userId))
        .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));
    },

    async getConversation(conversationId, viewerId) {
      await api.expireUnpaidOrders(); // agent U : une commande expirée rend l'offre utilisable
      const c = loadConv(conversationId, viewerId);
      const mine = messages.filter((m) => m.convId === c.id);
      for (const m of mine) if (m.senderId !== viewerId && m.readAt === null) m.readAt = now();
      for (const n of notifs) if (n.userId === viewerId && (n.groupKey === `conv:${c.id}` || (n.kind.startsWith("offer_") && n.payload.conversationId === c.id)) && n.readAt === null) n.readAt = now(); // agent C : ouvrir la conversation lit sa notification
      const it = items.get(c.itemId)!;
      const role = viewerId === c.buyerId ? "buyer" : "seller";
      return {
        ...convSummary(c, viewerId), messages: mine.map((m) => chatMessage(m, viewerId)),
        offerForm: offerForm({ role, itemStatus: it.status, priceMinor: it.priceMinor, currency: it.currency, counterpartGone: deleted.has(role === "buyer" ? c.sellerId : c.buyerId), current: convOffers(c.id) }, now()),
      };
    },

    async sendMessage(conversationId, senderId, body) {
      const c = loadConv(conversationId, senderId);
      const text = body.trim();
      if (text.length < 1) throw new AppError("VALIDATION", "Écris un message.", 422, { body: "Écris un message." });
      if (text.length > MESSAGE_MAX) throw new AppError("VALIDATION", "Un message est limité à 2 000 caractères.", 422, { body: "Un message est limité à 2 000 caractères." });
      const other = senderId === c.buyerId ? c.sellerId : c.buyerId;
      if (deleted.has(other)) throw new AppError("MEMBER_DELETED", "Ce membre a supprimé son compte.", 409);
      const m: MsgRec = { id: randomUUID(), convId: c.id, senderId, kind: "text", body: text, flagged: detectOffPlatform(text) !== null, readAt: null, createdAt: now() };
      messages.push(m);
      c.lastMessageAt = m.createdAt;
      notifyAndSms({ userId: other, kind: "message_received", payload: { conversationId: c.id, itemTitle: items.get(c.itemId)?.title ?? "Article", senderName: profileOf(senderId).displayName }, groupKey: `conv:${c.id}` });
      return chatMessage(m, senderId);
    },

    async openDispute(orderId, userId, input) {
      const order = loadOrder(orderId);
      if (order.buyerId !== userId && order.sellerId !== userId) throw notFound("Commande");
      if (order.status === "disputed") throw new AppError("DISPUTE_EXISTS", "Un litige est déjà ouvert sur cette commande.", 409);
      if (order.status === "delivered") {
        // ---- agent D : après « reçu » (livraison par coursier), litige possible pour l'acheteur seul, pendant la fenêtre de réclamation
        if (order.buyerId !== userId) throw new AppError("INVALID_STATE", "Après la livraison, seul l'acheteur peut ouvrir un litige.", 409);
        if (order.autoReleaseAt == null || now() >= order.autoReleaseAt) throw new AppError("INVALID_STATE", "La fenêtre de réclamation est terminée.", 409);
      } else if (order.status !== "paid" && order.status !== "in_delivery") throw new AppError("INVALID_STATE", "Un litige ne peut être ouvert que sur une commande payée et pas encore remise.", 409);
      const text = input.description.trim();
      if (text.length < 10) throw new AppError("VALIDATION", "Décris le problème en quelques mots (10 caractères au moins).", 422, { description: "Décris le problème en quelques mots (10 caractères au moins)." });
      if (text.length > 2000) throw new AppError("VALIDATION", "La description est limitée à 2 000 caractères.", 422, { description: "La description est limitée à 2 000 caractères." });
      if (!["not_received", "damaged", "not_as_described", "other"].includes(input.reason)) throw new AppError("VALIDATION", "Choisis le motif du problème.", 422, { reason: "Choisis le motif du problème." });
      // ---- agent V : « abîmé » exige une photo, contrôlée AVANT tout changement (pas de litige ouvert sans preuve)
      const proof = input.reason === "damaged" ? decodePhotoDataUrl(input.photo) : null;
      if (input.reason === "damaged" && !input.photo) throw new AppError("VALIDATION", "Ajoute au moins une photo de l'article abîmé.", 422, { photo: "Ajoute au moins une photo de l'article abîmé." });
      if (input.reason === "damaged" && !proof) throw new AppError("VALIDATION", "Une photo est invalide ou trop lourde.", 422, { photo: PHOTO_INVALID_MESSAGE });
      // ---- fin agent V
      setOrderStatus(order, "disputed");
      const d: DisputeRec = { id: randomUUID(), orderId, openedBy: userId, reason: input.reason, description: text, status: "open", openedAt: now(), resolvedAt: null };
      disputes.set(d.id, d);
      if (proof) { // agent V : même enregistrement que addDisputeEvidence
        const photoId = randomUUID();
        privatePhotos.set(photoId, { id: photoId, ownerId: userId, mime: proof.mime, bytes: proof.bytes, scope: { type: "evidence", disputeId: d.id } });
        evidenceRows.push({ id: randomUUID(), disputeId: d.id, authorId: userId, staff: false, photoId, note: "", createdAt: now() });
      }
      const other = userId === order.buyerId ? order.sellerId : order.buyerId;
      notifyAndSms({ userId: other, kind: lostParcelFlow ? "parcel_lost" : "dispute_opened", payload: { orderId, disputeId: d.id, itemTitle: orderTitle(order) }, eventKey: `${lostParcelFlow ? "parcel_lost" : "dispute_opened"}:${d.id}` }); // agent F : « colis perdu » notifie en son nom
      return disputeView(d, userId);
    },

    async getOrderDispute(orderId, viewerId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== viewerId && order.sellerId !== viewerId) throw notFound("Commande");
      const d = [...disputes.values()].filter((x) => x.orderId === orderId).sort((a, b) => b.openedAt - a.openedAt)[0];
      return d ? disputeView(d, viewerId) : null;
    },

    async getDisputeById(disputeId, viewerId) {
      const d = disputes.get(disputeId);
      if (!d) throw notFound("Litige");
      return disputeView(d, viewerId);
    },

    async addDisputeNote(disputeId, authorId, note) {
      const d = disputes.get(disputeId);
      if (!d) throw notFound("Litige");
      const view0 = disputeView(d, authorId); // 404 pour un tiers
      if (d.status !== "open") throw new AppError("INVALID_STATE", "Ce litige est clos.", 409);
      const text = note.trim();
      if (text.length < 1 || text.length > 1000) throw new AppError("VALIDATION", "Un message fait entre 1 et 1 000 caractères.", 422, { note: "Un message fait entre 1 et 1 000 caractères." });
      const noteId = randomUUID();
      disputeNotes.push({ id: noteId, disputeId, authorId, staff: view0.viewerRole === "staff", note: text, createdAt: now() });
      const dOrder = loadOrder(d.orderId);
      bothParties(dOrder, () => ({ userId: "", kind: "dispute_message", payload: { orderId: d.orderId, disputeId, itemTitle: orderTitle(dOrder) }, eventKey: `dispute_message:${noteId}` }), authorId);
      return disputeView(d, authorId);
    },

    async listRefundIssues(staffId) {
      requireRole(staffId, ["support", "admin"]);
      const all = [...refundQueue.values()];
      const at = now();
      return {
        open: all.filter((r) => r.status === "failed" || (r.status === "pending" && r.createdAt <= at - REFUND_PENDING_GRACE_MS) || refundStale(r, at)).sort((a, b) => a.createdAt - b.createdAt).map((r) => refundView(r, staffId)),
        closed: all.filter((r) => r.status === "manual" || (r.status === "sent" && r.attempts > 1)).sort((a, b) => b.settledAt! - a.settledAt!).slice(0, REFUND_CLOSED_LIMIT).map((r) => refundView(r, staffId)),
        reviewFromUsdMinor: FEES.mismatchReviewUsdMinor,
      };
    },
    async retryRefund(staffId, refundId) {
      const r = refundFor(staffId, refundId);
      if (!(await sendQueuedRefund(r))) throw r.status === "sent" || r.status === "manual" ? refundSettled() : r.proposal ? proposalPending() : refundBusy();
      return refundView(r, staffId);
    },
    async settleRefundManually(staffId, refundId, note) {
      const r = refundFor(staffId, refundId);
      const why = checkMismatchNote(note);
      if (r.status === "sent" || r.status === "manual") throw refundSettled();
      if (r.status === "sending" && !refundStale(r, now())) throw refundBusy();
      if (refundNeedsSecond(r.amountMinor, r.currency, FEES.mismatchReviewUsdMinor)) {
        if (r.proposal) throw proposalPending();
        Object.assign(r, { proposal: { note: why, at: now(), by: staffId }, rejection: null });
      } else Object.assign(r, { status: "manual", note: why, settledAt: now(), settledBy: staffId, nextAttemptAt: null });
      return refundView(r, staffId);
    },
    async reviewRefund(staffId, refundId, review) {
      const r = refundFor(staffId, refundId);
      if (r.status === "sent" || r.status === "manual") throw refundSettled();
      if (!r.proposal) throw noProposal();
      if (review.action === "confirm") {
        checkRefundConfirm(r.proposal, staffId, review.proposedAt);
        Object.assign(r, { status: "manual", note: r.proposal.note, settledAt: now(), settledBy: staffId, nextAttemptAt: null });
      } else {
        Object.assign(r, { rejection: { note: checkMismatchNote(review.note), by: staffId }, proposal: null, uncertain: true, nextAttemptAt: null });
        if (r.status !== "failed") Object.assign(r, { status: "failed", failure: r.status === "sending" ? "interrupted" : r.failure });
      }
      return refundView(r, staffId);
    },
    async retryDueRefunds(o) {
      const at = o?.at ?? now();
      const all = [...refundQueue.values()];
      if (!provider.refundIdempotent) for (const r of all) if (refundStale(r, at)) Object.assign(r, { status: "failed", failure: "interrupted", uncertain: true, nextAttemptAt: null });
      const out = { sent: 0, failed: 0 };
      for (const r of all) {
        const res = await sendQueuedRefund(r, at);
        if (res) out[res]++;
      }
      return out;
    },

    async listOpenDisputes(staffId) {
      requireRole(staffId, ["support", "admin"]);
      return [...disputes.values()].filter((d) => d.status === "open").sort((a, b) => a.openedAt - b.openedAt).map((d): DisputeSummary => {
        const o = loadOrder(d.orderId);
        return { id: d.id, orderId: d.orderId, reason: d.reason, openedAt: d.openedAt, itemTitle: items.get(o.itemIds[0])?.title ?? "Article", totalMinor: o.totalMinor, currency: o.currency };
      });
    },

    async resolveDispute(staffId, disputeId, outcome: DisputeOutcome, note) {
      requireRole(staffId, ["support", "admin"]);
      const d = disputes.get(disputeId);
      if (!d) throw notFound("Litige");
      if (d.status !== "open") throw new AppError("INVALID_STATE", "Ce litige est déjà clos.", 409);
      const order = loadOrder(d.orderId);
      if (order.status !== "disputed") throw new AppError("INVALID_STATE", "La commande n'est plus en litige.", 409);
      if (outcome === "refund_buyer") {
        await refundEscrow(order);
        setOrderStatus(order, "refunded");
        d.status = "resolved_refund";
      } else {
        const ship = shipments.get(order.id);
        if (ship) { ship.status = "delivered"; ship.confirmedBy = "auto"; }
        setOrderStatus(order, "completed");
        order.deliveredAt = order.deliveredAt ?? now();
        order.completedAt = now();
        release(order);
        d.status = "resolved_release";
      }
      d.resolvedAt = now();
      const text = (note ?? "").trim();
      if (text) disputeNotes.push({ id: randomUUID(), disputeId, authorId: staffId, staff: true, note: text.slice(0, 1000), createdAt: now() });
      bothParties(order, () => ({ userId: "", kind: "dispute_resolved", payload: { orderId: order.id, disputeId, itemTitle: orderTitle(order), outcome }, eventKey: `dispute_resolved:${disputeId}` }), staffId);
      return disputeView(d, staffId);
    },

    // ---- agent B : photos de preuve et de messagerie
    async sendPhotoMessage(conversationId, senderId, input) {
      const c = loadConv(conversationId, senderId);
      const text = (input.body ?? "").trim();
      if (text.length > MESSAGE_MAX) throw new AppError("VALIDATION", "Un message est limité à 2 000 caractères.", 422, { body: "Un message est limité à 2 000 caractères." });
      const photo = decodePhotoDataUrl(input.photo);
      if (!photo) throw new AppError("VALIDATION", "Une photo est invalide ou trop lourde.", 422, { photo: PHOTO_INVALID_MESSAGE });
      const other = senderId === c.buyerId ? c.sellerId : c.buyerId;
      if (deleted.has(other)) throw new AppError("MEMBER_DELETED", "Ce membre a supprimé son compte.", 409);
      const photoId = randomUUID();
      privatePhotos.set(photoId, { id: photoId, ownerId: senderId, mime: photo.mime, bytes: photo.bytes, scope: { type: "message", convId: c.id } });
      const m: MsgRec = { id: randomUUID(), convId: c.id, senderId, kind: "image", body: text, flagged: detectOffPlatform(text) !== null, readAt: null, createdAt: now(), photoId };
      messages.push(m);
      c.lastMessageAt = m.createdAt;
      // agent F : une photo reçue notifie comme un message (même regroupement par conversation)
      notifyAndSms({ userId: other, kind: "message_received", payload: { conversationId: c.id, itemTitle: items.get(c.itemId)?.title ?? "Article", senderName: profileOf(senderId).displayName }, groupKey: `conv:${c.id}` });
      return chatMessage(m, senderId);
    },

    async addDisputeEvidence(disputeId, authorId, input) {
      const d = disputes.get(disputeId);
      if (!d) throw notFound("Litige");
      const view0 = disputeView(d, authorId); // 404 pour un tiers
      if (d.status !== "open") throw new AppError("INVALID_STATE", "Ce litige est clos.", 409);
      const note = (input.note ?? "").trim();
      if (note.length > 500) throw new AppError("VALIDATION", "La note est limitée à 500 caractères.", 422, { note: "La note est limitée à 500 caractères." });
      const photo = decodePhotoDataUrl(input.photo);
      if (!photo) throw new AppError("VALIDATION", "Une photo est invalide ou trop lourde.", 422, { photo: PHOTO_INVALID_MESSAGE });
      if (evidenceRows.filter((e) => e.disputeId === d.id && e.authorId === authorId).length >= MAX_EVIDENCE_PER_MEMBER)
        throw new AppError("EVIDENCE_LIMIT", `Tu as déjà ajouté ${MAX_EVIDENCE_PER_MEMBER} photos à ce litige : c'est le maximum.`, 409);
      const photoId = randomUUID();
      privatePhotos.set(photoId, { id: photoId, ownerId: authorId, mime: photo.mime, bytes: photo.bytes, scope: { type: "evidence", disputeId: d.id } });
      const ev: EvidenceRec = { id: randomUUID(), disputeId: d.id, authorId, staff: view0.viewerRole === "staff", photoId, note, createdAt: now() };
      evidenceRows.push(ev);
      const evOrder = loadOrder(d.orderId);
      bothParties(evOrder, () => ({ userId: "", kind: "dispute_evidence", payload: { orderId: evOrder.id, disputeId: d.id, itemTitle: orderTitle(evOrder) }, eventKey: `dispute_evidence:${ev.id}` }), authorId); // agent F
      return disputeView(d, authorId);
    },

    async getPrivatePhoto(id, viewerId) {
      const p = privatePhotos.get(id);
      if (!p || !users.has(viewerId) || deleted.has(viewerId)) return null;
      if (p.scope.type === "message") {
        const c = convs.get(p.scope.convId);
        if (!c || (c.buyerId !== viewerId && c.sellerId !== viewerId)) return null;
      } else {
        const d = disputes.get(p.scope.disputeId);
        if (!d) return null;
        try { disputeView(d, viewerId); } catch { return null; } // parties ou assistance seulement
      }
      return { mime: p.mime, bytes: p.bytes };
    },

    async expireStalePaidOrders() {
      let n = 0;
      for (const o of orders.values()) {
        // Un colis déjà remis au coursier relève de refundStaleCourierOrders (délai propre), pas de ce filet.
        if ((o.status === "paid" || o.status === "in_delivery") && !(o.status === "in_delivery" && o.deliveryMethod === "courier") && o.paidAt != null && now() - o.paidAt >= FEES.unhandedOrderMs) {
          await refundEscrow(o);
          setOrderStatus(o, "cancelled");
          o.cancelledAt = now();
          closePending(o.id);
          bothParties(o, (role) => ({ userId: "", kind: "order_cancelled", payload: { orderId: o.id, itemTitle: orderTitle(o), role, auto: true, refunded: true }, eventKey: `order_cancelled:${o.id}` }));
          n++;
        }
      }
      return n;
    },

    async createReview(orderId, authorId, input) {
      const order = loadOrder(orderId);
      if (order.buyerId !== authorId && order.sellerId !== authorId) throw notFound("Commande");
      if (order.status !== "completed") throw new AppError("INVALID_STATE", "Tu pourras donner ton avis une fois la vente terminée.", 409);
      if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new AppError("VALIDATION", "Choisis une note de 1 à 5.", 422, { rating: "Choisis une note de 1 à 5." });
      const comment = input.comment.trim();
      if (comment.length > 500) throw new AppError("VALIDATION", "Un avis est limité à 500 caractères.", 422, { comment: "Un avis est limité à 500 caractères." });
      if (reviews.some((r) => r.orderId === orderId && r.authorId === authorId)) throw new AppError("REVIEW_EXISTS", "Tu as déjà donné ton avis sur cette commande.", 409);
      const targetId = authorId === order.buyerId ? order.sellerId : order.buyerId;
      const r: ReviewRec = { id: randomUUID(), orderId, authorId, targetId, rating: input.rating, comment, createdAt: now() };
      reviews.push(r);
      notifyAndSms({ userId: targetId, kind: "review_received", payload: { orderId, itemTitle: orderTitle(order), rating: input.rating }, eventKey: `review:${r.id}` });
      const t = users.get(targetId);
      if (t) {
        // Arithmétique entière (centièmes) : comme numeric côté PostgreSQL, sans erreur d'arrondi flottante.
        const totalHundredths = Math.round((t.ratingAvg ?? 0) * 100) * t.ratingCount + input.rating * 100;
        t.ratingCount += 1;
        t.ratingAvg = Math.round(totalHundredths / t.ratingCount) / 100;
      }
      return { id: r.id, orderId, authorName: profileOf(authorId).displayName, rating: r.rating, comment: r.comment, createdAt: r.createdAt };
    },

    async getMyReview(orderId, authorId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== authorId && order.sellerId !== authorId) throw notFound("Commande");
      const r = reviews.find((x) => x.orderId === orderId && x.authorId === authorId);
      return r ? { id: r.id, orderId, authorName: profileOf(authorId).displayName, rating: r.rating, comment: r.comment, createdAt: r.createdAt } : null;
    },

    async listReviews(userId) {
      return reviews.filter((r) => r.targetId === userId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30)
        .map((r) => ({ id: r.id, orderId: r.orderId, authorName: profileOf(r.authorId).displayName, rating: r.rating, comment: r.comment, createdAt: r.createdAt }));
    },

    async createReport(reporterId, input) {
      if (!users.has(reporterId) || deleted.has(reporterId)) throw notFound("Compte");
      if (input.targetType === "item") {
        const it = items.get(input.targetId);
        if (!it || it.status === "draft" || it.status === "removed") throw notFound("Annonce");
        if (it.sellerId === reporterId) throw new AppError("OWN_TARGET", "Tu ne peux pas signaler ta propre annonce.", 409);
      } else {
        if (!users.has(input.targetId) || deleted.has(input.targetId)) throw notFound("Membre");
        if (input.targetId === reporterId) throw new AppError("OWN_TARGET", "Tu ne peux pas te signaler toi-même.", 409);
      }
      const details = input.details.trim();
      if (details.length > 1000) throw new AppError("VALIDATION", "Les précisions sont limitées à 1 000 caractères.", 422, { details: "Les précisions sont limitées à 1 000 caractères." });
      const dup = [...reports.values()].find((r) => r.reporterId === reporterId && r.targetType === input.targetType && r.targetId === input.targetId && r.status === "open");
      if (dup) return { id: dup.id, created: false };
      const r: ReportRec = { id: randomUUID(), reporterId, targetType: input.targetType, targetId: input.targetId, reason: input.reason, details, status: "open", createdAt: now() };
      reports.set(r.id, r);
      return { id: r.id, created: true };
    },

    async listReports(staffId, status = "open") {
      requireRole(staffId, ["moderator", "support", "admin"]);
      return [...reports.values()].filter((r) => r.status === status).sort((a, b) => a.createdAt - b.createdAt).map(reportView);
    },

    async handleReport(staffId, reportId, action: ReportAction) {
      requireRole(staffId, ["moderator", "support", "admin"]);
      const r = reports.get(reportId);
      if (!r) throw notFound("Signalement");
      if (r.status !== "open") throw new AppError("INVALID_STATE", "Ce signalement est déjà traité.", 409);
      if (action === "dismiss") {
        r.status = "dismissed";
      } else if (action === "hide_item") {
        if (r.targetType !== "item") throw new AppError("VALIDATION", "Seule une annonce peut être masquée.", 422);
        const it = items.get(r.targetId);
        if (it && it.status === "active") {
          it.status = "hidden";
          const fixUntil = now() + FEES.hiddenFixMs; // agent V : délai de correction
          hiddenMeta.set(it.id, { reason: r.reason, fixUntil, reviewAt: null });
          // agent F : le vendeur est prévenu, sans le détail du signalement (ni motif, ni auteur)
          if (it.sellerId !== staffId) notifyAndSms({ userId: it.sellerId, kind: "listing_hidden", payload: { itemId: it.id, itemTitle: it.title, until: fixUntil }, eventKey: `listing_hidden:${r.id}` });
        }
        r.status = "actioned";
      } else if (action === "ban_user") {
        requireRole(staffId, ["support", "admin"]); // agent V
        const userId = r.targetType === "user" ? r.targetId : items.get(r.targetId)?.sellerId;
        if (!userId || deleted.has(userId)) throw notFound("Membre");
        if ((users.get(userId)?.role ?? "member") !== "member") throw new AppError("TEAM_MEMBER", "Un membre de l'équipe ne peut pas être bloqué.", 409);
        const done = banMember(staffId, userId, r.reason);
        r.status = "actioned";
        await done;
      } else {
        const userId = r.targetType === "user" ? r.targetId : items.get(r.targetId)?.sellerId;
        if (!userId) throw notFound("Membre");
        const endsAt = now() + 7 * 86_400_000;
        suspensions.push({ userId, endsAt });
        await api.deleteAllSessions(userId);
        r.status = "actioned";
        notifyAndSms({ userId, kind: "suspension", payload: { until: endsAt }, eventKey: `suspension:${r.id}` });
      }
      if (r.reporterId !== staffId) notifyAndSms({ userId: r.reporterId, kind: "report_handled", payload: {}, eventKey: `report_handled:${r.id}` });
      return reportView(r);
    },

    // ---- agent V : blocage permanent et correction d'une annonce masquée
    async listBannedMembers(staffId) {
      requireRole(staffId, ["support", "admin"]);
      const out: BannedMember[] = [];
      for (const [userId, b] of bans) {
        if (deleted.has(userId)) continue;
        out.push({
          userId, displayName: profileOf(userId).displayName, reason: b.reason, bannedAt: b.at,
          balances: (["USD", "CDF"] as Currency[])
            .map((currency) => ({ currency, availableMinor: sellerAvailable(ledger, userId, currency) + 0, pendingMinor: sellerPending(ledger, userId, currency) + 0 })) // + 0 : jamais « -0 »
            .filter((x) => x.availableMinor !== 0 || x.pendingMinor !== 0),
          openDisputes: [...orders.values()].filter((o) => o.status === "disputed" && (o.buyerId === userId || o.sellerId === userId)).length,
        });
      }
      return out.sort((a, b) => b.bannedAt - a.bannedAt);
    },

    async unbanUser(adminId, userId) {
      requireRole(adminId, ["admin"]);
      if (!users.has(userId) || deleted.has(userId)) throw notFound("Membre");
      if (!bans.delete(userId)) throw new AppError("INVALID_STATE", "Ce membre n'est pas bloqué.", 409);
    },

    async resubmitHiddenItem(sellerId, itemId, input) {
      const it = items.get(itemId);
      if (!it || it.sellerId !== sellerId) throw notFound("Annonce");
      assertNotBanned(sellerId);
      const meta = hiddenMeta.get(itemId);
      if (it.status !== "hidden" || !meta) throw new AppError("INVALID_STATE", "Cette annonce n'est pas masquée : il n'y a rien à corriger.", 409);
      if (meta.reviewAt !== null) throw new AppError("INVALID_STATE", "Cette annonce est déjà en cours de vérification.", 409);
      if (meta.fixUntil !== null && now() >= meta.fixUntil) throw new AppError("FIX_WINDOW_OVER", "Le délai pour corriger cette annonce est dépassé.", 409);
      const errors = validateListing(input, categories);
      if (Object.keys(errors).length) throw new AppError("VALIDATION", "Corrige les champs signalés.", 422, errors as Record<string, string>);
      const banned = checkListingText(input, defaultCompiledRules());
      if (banned) throw new AppError("PROHIBITED_ITEM", banned.hit.message, 422, { [banned.field]: banned.hit.message });
      for (const p of input.photos) {
        if (!it.photos.includes(p) && !decodePhotoDataUrl(p))
          throw new AppError("VALIDATION", "Une photo est invalide ou trop lourde.", 422, { photos: "Photo invalide ou trop lourde (JPEG, PNG ou WebP, compressée)." });
      }
      const area = input.areaId ? areas.find((a) => a.id === input.areaId) : undefined;
      Object.assign(it, {
        title: input.title.trim(), description: input.description ?? "", categoryId: input.categoryId, condition: input.condition as Item["condition"],
        sizeLabel: input.sizeLabel?.trim() || null, brand: input.brand?.trim() || null, priceMinor: input.priceMinor, currency: input.currency as Currency,
        areaId: area?.id ?? null, lat: area?.lat != null ? coarsen(area.lat) : null, lng: area?.lng != null ? coarsen(area.lng) : null, photos: [...input.photos],
      });
      meta.reviewAt = now();
    },

    async listHiddenItemReviews(staffId) {
      requireRole(staffId, ["support", "admin"]);
      return [...hiddenMeta].flatMap(([id, m]): HiddenItemReview[] => {
        const it = items.get(id);
        if (!it || it.status !== "hidden" || m.reviewAt === null) return [];
        return [{
          id, title: it.title, description: it.description, brand: it.brand, sizeLabel: it.sizeLabel, priceMinor: it.priceMinor, currency: it.currency,
          photos: it.photos, sellerName: profileOf(it.sellerId).displayName, reason: m.reason, reviewRequestedAt: m.reviewAt,
        }];
      }).sort((a, b) => a.reviewRequestedAt - b.reviewRequestedAt);
    },

    async reviewHiddenItem(staffId, itemId, decision) {
      requireRole(staffId, ["support", "admin"]);
      const it = items.get(itemId);
      if (!it) throw notFound("Annonce");
      if (it.sellerId === staffId) throw new AppError("OWN_TARGET", "Tu ne peux pas décider de ta propre annonce.", 409);
      const meta = hiddenMeta.get(itemId);
      if (it.status !== "hidden" || !meta || meta.reviewAt === null) throw new AppError("INVALID_STATE", "Cette annonce n'attend pas de vérification.", 409);
      const key = `${itemId}:${meta.reviewAt}`;
      if (decision === "restore") {
        it.status = "active";
        hiddenMeta.delete(itemId);
      } else {
        it.status = "removed";
        hiddenMeta.set(itemId, { reason: meta.reason, fixUntil: null, reviewAt: null });
      }
      const kind = decision === "restore" ? "listing_restored" as const : "listing_removed" as const;
      notifyAndSms({ userId: it.sellerId, kind, payload: { itemId, itemTitle: it.title }, eventKey: `${kind}:${key}` });
    },

    async removeExpiredHiddenItems(o) {
      const t = o?.at ?? now();
      let n = 0;
      for (const [id, m] of hiddenMeta) {
        const it = items.get(id);
        if (!it || it.status !== "hidden" || m.reviewAt !== null || m.fixUntil === null || m.fixUntil > t) continue;
        it.status = "removed";
        notifyAndSms({ userId: it.sellerId, kind: "listing_removed", payload: { itemId: id, itemTitle: it.title, auto: true }, eventKey: `listing_removed:${id}:${m.fixUntil}` });
        m.fixUntil = null;
        n++;
      }
      return n;
    },
    // ---- fin agent V

    async getWallet(userId) {
      const mine = ledger.filter((e) => e.userId === userId && e.account === "seller_available");
      const balances = (["USD", "CDF"] as Currency[])
        .map((currency) => ({ currency, availableMinor: sellerAvailable(ledger, userId, currency), pendingMinor: sellerPending(ledger, userId, currency) }))
        .filter((b) => b.availableMinor !== 0 || b.pendingMinor !== 0 || mine.some((e) => e.currency === b.currency));
      const entries = mine
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((e) => ({
          id: e.id, at: e.createdAt, currency: e.currency, amountMinor: -e.amountMinor,
          label: e.refType === "order" ? "Vente" : e.refType === "order_shipping" ? "Frais de livraison à remettre au coursier" : e.refType === "payout" ? (e.amountMinor > 0 ? "Retrait" : "Retrait annulé") : "Ajustement",
        }));
      return { balances, entries };
    },

    async requestPayout(userId, input) {
      const dup = [...payouts.values()].find((p) => p.idempotencyKey === input.idempotencyKey);
      if (dup) {
        if (dup.userId !== userId) throw new AppError("IDEMPOTENCY_CONFLICT", "Clé d'idempotence déjà utilisée.", 409);
        return dup;
      }
      if (!users.has(userId)) throw notFound("Compte");
      assertNotBanned(userId); // agent V : le solde reste dû, l'assistance le traite
      if (input.currency !== "USD" && input.currency !== "CDF") throw new AppError("VALIDATION", "Devise non prise en charge.", 422);
      if (!METHODS.includes(input.method)) throw new AppError("VALIDATION", "Moyen de retrait non pris en charge.", 422);
      const msisdn = validateMsisdn(input.msisdn);
      const amount = input.amountMinor;
      if (!Number.isInteger(amount) || amount <= 0) throw new AppError("VALIDATION", "Indique un montant valide.", 422);
      if (input.currency === "CDF" && amount % 100 !== 0) throw new AppError("VALIDATION", "Le montant en francs doit être un nombre entier.", 422);
      if (amount < FEES.payout.minMinor[input.currency]) throw new AppError("BELOW_MINIMUM", "Le montant est inférieur au minimum de retrait.", 422);
      const fee = payoutFee(amount);
      if (sellerAvailable(ledger, userId, input.currency) < amount + fee)
        throw new AppError("INSUFFICIENT_FUNDS", "Ton solde disponible est insuffisant (frais de retrait inclus).", 409);
      const payout: Payout = {
        id: randomUUID(), userId, amountMinor: amount, feeMinor: fee, currency: input.currency, method: input.method, msisdn,
        status: "requested", providerRef: null, idempotencyKey: input.idempotencyKey, failureCode: null, requestedAt: now(), paidAt: null,
      };
      payouts.set(payout.id, payout);
      post(payoutRequestEntries(ctx("payout", payout.id, payout.currency), { userId, amountMinor: amount, feeMinor: fee }));
      const { providerRef } = await provider.initiatePayout({
        payoutId: payout.id, amountMinor: amount, currency: payout.currency, method: input.method, msisdn, idempotencyKey: payout.idempotencyKey,
      });
      payout.providerRef = providerRef;
      payout.status = "processing";
      const ok = FakeMobileMoneyProvider.outcomeFor(msisdn) === "succeeded";
      schedule({ eventId: `evt_${randomUUID()}`, type: ok ? "payout.succeeded" : "payout.failed", providerRef, amountMinor: FakeMobileMoneyProvider.announced(payout.amountMinor, msisdn), currency: payout.currency, failureCode: ok ? undefined : "ACCOUNT_BLOCKED" });
      return payout;
    },

    async listPayouts(userId) {
      return [...payouts.values()].filter((p) => p.userId === userId).sort((a, b) => b.requestedAt - a.requestedAt);
    },

    // ---- agent E : articles interdits
    async listProhibitedRules() {
      return DEFAULT_RULES.map(publicRule);
    },
    // ---- fin agent E
    // ---- agent D : livraison par coursier
    async quoteShipping(itemId, destAreaId): Promise<ShippingQuote> {
      const it = items.get(itemId);
      if (!it || (it.status !== "active" && it.status !== "reserved")) throw notFound("Annonce");
      if (!areas.some((a) => a.id === destAreaId && a.kind === "commune"))
        throw new AppError("VALIDATION", "Choisis ta commune pour la livraison.", 422, { areaId: "Choisis ta commune pour la livraison." });
      const zone = shippingZone(it.areaId ?? users.get(it.sellerId)?.areaId, destAreaId, areas);
      return { shippingMinor: shippingFee(zone, it.currency), currency: it.currency, zone };
    },

    async shipOrder(orderId, sellerId, input) {
      const order = loadOrder(orderId);
      if (order.sellerId !== sellerId) throw notFound("Commande");
      if (order.deliveryMethod !== "courier") throw new AppError("INVALID_STATE", "Cette commande est en remise en main propre.", 409);
      if (order.status !== "paid") throw new AppError("INVALID_STATE", "Tu pourras remettre le colis au coursier une fois la commande payée.", 409);
      const name = input.courierName.trim();
      if (name.length < 2 || name.length > 80) throw new AppError("VALIDATION", "Indique le nom du coursier.", 422, { courierName: "Indique le nom du coursier." });
      const phone = normalizeDrcPhone(input.courierPhone);
      if (!phone) throw new AppError("VALIDATION", "Numéro du coursier invalide.", 422, { courierPhone: "Numéro du coursier invalide." });
      const ship = shipments.get(orderId);
      if (!ship) throw new AppError("INVALID_STATE", "Aucune expédition pour cette commande.", 409);
      ship.courierName = name;
      ship.courierPhone = phone;
      ship.trackingRef = input.trackingRef?.trim().slice(0, 60) || null;
      ship.status = "handed_to_courier";
      logShipment(ship, "handed_to_courier");
      setOrderStatus(order, "in_delivery");
      notifyAndSms({ userId: order.buyerId, kind: "parcel_handed", payload: { orderId, itemTitle: orderTitle(order), role: "buyer" }, eventKey: `parcel_handed:${orderId}` }); // agent F
      return view(order, sellerId);
    },

    async markInTransit(orderId, sellerId) {
      const order = loadOrder(orderId);
      if (order.sellerId !== sellerId) throw notFound("Commande");
      const ship = shipments.get(orderId);
      if (order.deliveryMethod !== "courier" || !ship || order.status !== "in_delivery" || ship.status !== "handed_to_courier")
        throw new AppError("INVALID_STATE", "Le colis doit d'abord être remis au coursier.", 409);
      ship.status = "in_transit";
      logShipment(ship, "in_transit");
      notifyAndSms({ userId: order.buyerId, kind: "parcel_in_transit", payload: { orderId, itemTitle: orderTitle(order), role: "buyer" }, eventKey: `parcel_in_transit:${orderId}` }); // agent F
      return view(order, sellerId);
    },

    async confirmReceived(orderId, buyerId) {
      const order = loadOrder(orderId);
      if (order.buyerId !== buyerId) throw notFound("Commande");
      const ship = shipments.get(orderId);
      if (order.deliveryMethod !== "courier" || !ship) throw new AppError("INVALID_STATE", "Cette commande n'est pas livrée par coursier.", 409);
      if (order.status !== "in_delivery") throw new AppError("INVALID_STATE", "Le colis n'est pas encore parti : tu pourras confirmer la réception ensuite.", 409);
      ship.status = "delivered";
      ship.confirmedBy = "buyer";
      setOrderStatus(order, "delivered");
      const at = now(); // une seule lecture : la fenêtre dure exactement claimWindowMs
      order.deliveredAt = at;
      order.autoReleaseAt = at + FEES.claimWindowMs;
      logShipment(ship, "received");
      notifyAndSms({ userId: order.sellerId, kind: "parcel_received", payload: { orderId, itemTitle: orderTitle(order), role: "seller" }, eventKey: `parcel_received:${orderId}` }); // agent F
      return view(order, buyerId);
    },

    async reportParcelLost(orderId, userId, input) {
      const order = loadOrder(orderId);
      if (order.buyerId !== userId && order.sellerId !== userId) throw notFound("Commande");
      const ship = shipments.get(orderId);
      if (order.deliveryMethod !== "courier" || !ship) throw new AppError("INVALID_STATE", "Cette commande n'est pas livrée par coursier.", 409);
      if (order.status !== "in_delivery") throw new AppError("INVALID_STATE", "Le colis ne peut être signalé perdu qu'une fois remis au coursier et tant qu'il n'est pas reçu.", 409);
      const text = (input?.description ?? "").trim() || LOST_DEFAULT_TEXT;
      lostParcelFlow = true; // agent F : openDispute est synchrone jusqu'à la notification, aucun autre appel ne s'intercale
      let d: DisputeView;
      try { d = await api.openDispute(orderId, userId, { reason: "not_received", description: text }); } finally { lostParcelFlow = false; }
      ship.status = "lost_suspected";
      logShipment(ship, "lost_reported");
      return d;
    },

    async releaseDeliveredOrders(o) {
      const t = o?.at ?? now();
      let n = 0;
      for (const order of orders.values()) {
        if (order.status !== "delivered" || order.deliveryMethod !== "courier" || order.autoReleaseAt == null || order.autoReleaseAt > t) continue;
        setOrderStatus(order, "completed");
        order.completedAt = now();
        release(order);
        const ship = shipments.get(order.id);
        if (ship) logShipment(ship, "auto_released");
        bothParties(order, (role) => ({ userId: "", kind: "order_auto_released", payload: { orderId: order.id, itemTitle: orderTitle(order), role }, eventKey: `order_auto_released:${order.id}` })); // agent F
        n++;
      }
      return n;
    },

    async refundStaleCourierOrders(o) {
      const t = o?.at ?? now();
      let n = 0;
      for (const order of orders.values()) {
        if (order.status !== "in_delivery" || order.deliveryMethod !== "courier") continue;
        const ship = shipments.get(order.id);
        const handedAt = ship?.events.find((e) => e.kind === "handed_to_courier")?.at;
        if (!ship || handedAt == null || t - handedAt < FEES.courierStaleMs) continue;
        await refundEscrow(order);
        setOrderStatus(order, "cancelled");
        order.cancelledAt = now();
        ship.status = "lost_suspected";
        logShipment(ship, "auto_refunded");
        bothParties(order, (role) => ({ userId: "", kind: "parcel_auto_refunded", payload: { orderId: order.id, itemTitle: orderTitle(order), role }, eventKey: `parcel_auto_refunded:${order.id}` })); // agent F
        n++;
      }
      return n;
    },

    // ---- agent F : rappels et expirations notifiés
    async notifyExpiredCancelRequests(o) {
      const t = o?.at ?? now();
      let n = 0;
      for (const r of cancelReqs) {
        if (r.status !== "pending" || t - r.requestedAt < FEES.cancelRequestTtlMs) continue;
        const order = orders.get(r.orderId);
        if (!order || (order.status !== "paid" && order.status !== "in_delivery")) continue;
        const before = notifs.length;
        bothParties(order, (role) => ({ userId: "", kind: "cancel_expired", payload: { orderId: order.id, itemTitle: orderTitle(order), role }, eventKey: `cancel_expired:${r.id}` }));
        if (notifs.length > before) n++; // rejouée : rien de nouveau
      }
      return n;
    },

    async remindClaimWindows(o) {
      const t = o?.at ?? now();
      let n = 0;
      for (const order of orders.values()) {
        if (order.status !== "delivered" || order.deliveryMethod !== "courier" || order.autoReleaseAt == null || order.autoReleaseAt <= t) continue;
        if (order.autoReleaseAt - t > FEES.claimWindowMs / 2) continue;
        const before = notifs.length;
        notifyAndSms({ userId: order.buyerId, kind: "claim_reminder", payload: { orderId: order.id, itemTitle: orderTitle(order), role: "buyer" }, eventKey: `claim_reminder:${order.id}` });
        if (notifs.length > before) n++;
      }
      return n;
    },
    // ---- fin agent F

    // ---- agent G : frais de livraison par coursier
    async getCourierFeeMode() {
      return courierFeeMode;
    },
    async setCourierFeeMode(adminId, mode) {
      requireRole(adminId, ["admin"]);
      if (!COURIER_FEE_MODES.includes(mode)) throw new AppError("VALIDATION", "Mode inconnu.", 422);
      courierFeeMode = mode;
      return courierFeeMode;
    },
    async listCourierDues(staffId) {
      requireRole(staffId, ["support", "admin"]);
      const byOrder = new Map<string, number>();
      for (const e of ledger) if (e.account === "shipping_payable") byOrder.set(e.refId, (byOrder.get(e.refId) ?? 0) + e.amountMinor);
      const dues: CourierDue[] = [];
      for (const [orderId, sum] of byOrder) {
        if (sum >= 0) continue; // crédit négatif : montant dû
        const o = orders.get(orderId);
        if (!o) continue;
        const ship = shipments.get(orderId);
        dues.push({
          orderId, itemTitle: items.get(o.itemIds[0])?.title ?? "Article", currency: o.currency, amountMinor: -sum,
          courierName: ship?.courierName ?? null, courierPhone: ship?.courierPhone ?? null, releasedAt: o.completedAt ?? o.createdAt,
        });
      }
      return dues.sort((a, b) => a.releasedAt - b.releasedAt);
    },
    async settleCourierFee(staffId, orderId) {
      requireRole(staffId, ["support", "admin"]);
      const o = orders.get(orderId);
      if (!o) throw notFound("Commande");
      const due = -ledger.filter((e) => e.account === "shipping_payable" && e.refId === orderId).reduce((s, e) => s + e.amountMinor, 0);
      if (due <= 0 || settledCourier.has(orderId)) throw new AppError("INVALID_STATE", "Aucun frais de livraison à régler pour cette commande.", 409);
      settledCourier.add(orderId);
      post(courierSettleEntries(ctx("order", orderId, o.currency), due));
      return { orderId, amountMinor: due, currency: o.currency };
    },

    // ---- écarts de montant annoncés par le fournisseur
    async listPaymentMismatches(staffId) {
      requireRole(staffId, ["support", "admin"]);
      return {
        open: mismatches.filter((m) => m.resolvedAt === null).sort((a, b) => a.createdAt - b.createdAt).map((m) => mismatchView(m, staffId)),
        closed: mismatches.filter((m) => m.resolvedAt !== null).sort((a, b) => b.resolvedAt! - a.resolvedAt!).slice(0, MISMATCH_CLOSED_LIMIT).map((m) => mismatchView(m, staffId)),
        reviewFromUsdMinor: FEES.mismatchReviewUsdMinor,
      };
    },
    async resolvePaymentMismatch(staffId, mismatchId, { outcome, note }) {
      const { m, status } = openMismatch(staffId, mismatchId);
      const why = checkMismatchDecision(m.kind, status, outcome, note);
      if (!needsSecondApproval(m.kind, status, m.expectedMinor, m.expectedCurrency, FEES.mismatchReviewUsdMinor)) {
        m.proposal = null;
        settleMismatch(m, staffId, outcome, why);
      } else {
        if (m.proposal) throw proposalPending();
        m.proposal = { outcome, note: why, at: now(), by: staffId };
        m.rejection = null;
      }
      return mismatchView(m, staffId);
    },
    async reviewPaymentMismatch(staffId, mismatchId, review) {
      const { m, status } = openMismatch(staffId, mismatchId);
      if (!m.proposal) throw noProposal();
      if (review.action === "confirm") {
        checkMismatchConfirm(m.kind, status, m.proposal, staffId, review.outcome);
        settleMismatch(m, staffId, m.proposal.outcome, m.proposal.note);
      } else {
        m.rejection = { note: checkMismatchNote(review.note), by: staffId };
        m.proposal = null;
      }
      return mismatchView(m, staffId);
    },

    // ---- agent C : notifications
    async listNotifications(userId, o) {
      const mine = notifs.filter((n) => n.userId === userId);
      const items = [...mine]
        .sort((a, b) => (a.readAt === null ? 0 : 1) - (b.readAt === null ? 0 : 1) || b.createdAt - a.createdAt)
        .slice(0, Math.max(1, Math.min(o?.limit ?? NOTIFICATIONS_PAGE_LIMIT, NOTIFICATIONS_PAGE_LIMIT)))
        .map((n): NotificationItem => ({ id: n.id, kind: n.kind, payload: { ...n.payload }, read: n.readAt !== null, createdAt: n.createdAt }));
      return { items, unreadCount: mine.filter((n) => n.readAt === null).length };
    },
    async countUnreadNotifications(userId) {
      return notifs.filter((n) => n.userId === userId && n.readAt === null).length;
    },
    async markNotificationRead(userId, notificationId) {
      const n = notifs.find((x) => x.id === notificationId && x.userId === userId);
      if (!n) throw notFound("Notification");
      if (n.readAt === null) n.readAt = now();
    },
    async markAllNotificationsRead(userId) {
      let c = 0;
      for (const n of notifs) if (n.userId === userId && n.readAt === null) { n.readAt = now(); c++; }
      return c;
    },
    async getNotificationPreferences(userId) {
      if (!isMember(userId)) throw notFound("Compte");
      return { ...DEFAULT_SMS_PREFERENCES, ...smsPrefs.get(userId) };
    },
    async updateNotificationPreferences(userId, patch) {
      if (!isMember(userId)) throw notFound("Compte");
      const cur = { ...DEFAULT_SMS_PREFERENCES, ...smsPrefs.get(userId) };
      if (patch.orders !== undefined) cur.orders = !!patch.orders;
      if (patch.disputes !== undefined) cur.disputes = !!patch.disputes;
      smsPrefs.set(userId, cur);
      return { ...cur };
    },
    async purgeOldNotifications() {
      const cutoff = now() - NOTIFICATIONS_RETENTION_DAYS * 86_400_000;
      let c = 0;
      for (let i = notifs.length - 1; i >= 0; i--) if (notifs[i].readAt !== null && notifs[i].readAt! < cutoff) { notifs.splice(i, 1); c++; }
      return c;
    },
    // ---- fin agent C : notifications

    // ---- agent J : lots (panier d'un même vendeur)
    async getCart(userId) {
      if (!users.has(userId)) throw notFound("Compte");
      return cartView(userId);
    },
    async addToCart(userId, itemId) {
      if (!users.has(userId) || deleted.has(userId)) throw notFound("Compte");
      const it = items.get(itemId);
      if (!it || it.status === "draft") throw notFound("Article");
      if (it.sellerId === userId) throw new AppError("SELF_PURCHASE", "Tu ne peux pas ajouter ton propre article au panier.", 409);
      const cart = carts.get(userId) ?? new Map<string, number>();
      if (cart.has(itemId)) throw new AppError("ALREADY_IN_CART", "Cet article est déjà dans ton panier.", 409);
      if (it.status !== "active") throw new AppError("ITEM_UNAVAILABLE", it.status === "sold" ? "Cet article est déjà vendu." : "Cet article n'est plus disponible.", 409);
      if (cart.size >= CART_MAX_ITEMS) throw new AppError("CART_FULL", `Ton panier est plein (${CART_MAX_ITEMS} articles au plus).`, 409);
      cart.set(itemId, now());
      carts.set(userId, cart);
      return cartView(userId);
    },
    async removeFromCart(userId, itemId) {
      if (!users.has(userId)) throw notFound("Compte");
      carts.get(userId)?.delete(itemId);
      return cartView(userId);
    },
    // ---- fin agent J

    // ---- agent H : découverte
    async addFavourite(userId, itemId) {
      if (!isMember(userId)) throw notFound("Compte");
      const it = items.get(itemId);
      if (!it || !FAVOURABLE.has(it.status)) throw notFound("Annonce");
      if (it.sellerId === userId) throw new AppError("CANNOT_FAVOURITE_OWN", "Tu ne peux pas mettre ta propre annonce en favori.", 409);
      if (!isFav(userId, itemId)) favRows.push({ userId, itemId, at: now(), seq: ++discoverySeq });
      return { favourited: true as const, favouriteCount: favCount(itemId) };
    },
    async removeFavourite(userId, itemId) {
      const i = favRows.findIndex((f) => f.userId === userId && f.itemId === itemId);
      if (i >= 0) favRows.splice(i, 1);
      return { favourited: false as const, favouriteCount: favCount(itemId) };
    },
    async listFavourites(userId) {
      return favRows
        .filter((f) => f.userId === userId)
        .sort((a, b) => b.at - a.at || b.seq - a.seq)
        .map((f) => items.get(f.itemId))
        .filter((it): it is Item => !!it && FAVOURABLE.has(it.status))
        .map((it) => toCard(it, undefined, userId));
    },
    async getFollows(userId) {
      const mine = followRows.filter((f) => f.userId === userId).sort((a, b) => a.seq - b.seq);
      return { brands: mine.filter((f) => f.kind === "brand").map((f) => f.label), sizes: mine.filter((f) => f.kind === "size").map((f) => f.label) };
    },
    async addFollow(userId, kind, value) {
      if (!isMember(userId)) throw notFound("Compte");
      const label = cleanFollowValue(kind, value);
      const key = followKey(label);
      const mine = followRows.filter((f) => f.userId === userId && f.kind === kind);
      if (!mine.some((f) => f.key === key)) {
        if (mine.length >= FOLLOW_MAX) throw followLimitError(kind);
        followRows.push({ userId, kind, key, label, seq: ++discoverySeq });
      }
      return api.getFollows(userId);
    },
    async removeFollow(userId, kind, value) {
      const key = followKey(cleanLine(String(value ?? "")));
      const i = followRows.findIndex((f) => f.userId === userId && f.kind === kind && f.key === key);
      if (i >= 0) followRows.splice(i, 1);
      return api.getFollows(userId);
    },
    async listForYou(userId, o) {
      const mine = followRows.filter((f) => f.userId === userId);
      if (!mine.length) return [];
      const brands = new Set(mine.filter((f) => f.kind === "brand").map((f) => f.key));
      const sizes = new Set(mine.filter((f) => f.kind === "size").map((f) => f.key));
      const recent = (a: Item, b: Item) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0) || (b.createdAt - a.createdAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
      return [...items.values()]
        .filter((it) => it.status === "active" && it.sellerId !== userId && ((it.brand && brands.has(followKey(it.brand))) || (it.sizeLabel && sizes.has(followKey(it.sizeLabel)))))
        .sort(recent)
        .slice(0, Math.min(o?.limit ?? FOR_YOU_MAX, FOR_YOU_MAX))
        .map((it) => toCard(it, undefined, userId));
    },
    // ---- fin agent H

    // ---- agent U : offres de prix
    async proposeOffer(conversationId, buyerId, input) {
      await api.expireUnpaidOrders();
      const c = loadConv(conversationId, buyerId);
      if (c.sellerId === buyerId) throw new AppError("OWN_ITEM", "C'est ton annonce : tu ne peux pas te faire une offre.", 409);
      if (deleted.has(c.sellerId)) throw new AppError("MEMBER_DELETED", "Ce membre a supprimé son compte.", 409);
      const it = items.get(c.itemId)!;
      assertProposable(it, convOffers(c.id), input, now());
      const t = now();
      for (const x of offers.values()) if (x.convId === c.id && x.status === "pending") x.status = "expired"; // échue ou caduque : elle laisse la place
      const o: OfferRec = { id: randomUUID(), convId: c.id, itemId: c.itemId, buyerId, amountMinor: input.amountMinor, currency: it.currency, status: "pending", expiresAt: t + FEES.offers.pendingTtlMs, createdAt: t, orderId: null };
      offers.set(o.id, o);
      const m: MsgRec = { id: randomUUID(), convId: c.id, senderId: buyerId, kind: "offer", body: "", flagged: false, readAt: null, createdAt: t, offerId: o.id };
      messages.push(m);
      c.lastMessageAt = t;
      notifyOffer("offer_received", o, c.sellerId);
      return chatMessage(m, buyerId);
    },
    async acceptOffer(offerId, sellerId) {
      await api.expireUnpaidOrders();
      const { o, c } = answerable(offerId, sellerId, "seller");
      if (items.get(o.itemId)!.status !== "active") throw new AppError("ITEM_UNAVAILABLE", "Cet article n'est plus disponible.", 409);
      if (deleted.has(c.buyerId)) throw new AppError("MEMBER_DELETED", "Ce membre a supprimé son compte.", 409);
      o.status = "accepted";
      o.expiresAt = now() + FEES.offers.acceptedTtlMs;
      notifyOffer("offer_accepted", o, c.buyerId);
      return offerOf(o, sellerId);
    },
    async declineOffer(offerId, sellerId) {
      const { o, c } = answerable(offerId, sellerId, "seller");
      o.status = "declined";
      notifyOffer("offer_declined", o, c.buyerId);
      return offerOf(o, sellerId);
    },
    async withdrawOffer(offerId, buyerId) {
      const { o, c } = answerable(offerId, buyerId, "buyer");
      o.status = "withdrawn";
      notifyOffer("offer_withdrawn", o, c.sellerId);
      return offerOf(o, buyerId);
    },
    async getUsableOffer(itemId, buyerId) {
      await api.expireUnpaidOrders();
      const o = usableOf(buyerId).get(itemId);
      return o && o.itemStatus === "active" ? offerView(o, "buyer", now()) : null;
    },
    // ---- fin agent U
  };

  return api;
}

export type { Wallet };
