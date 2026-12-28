import { z, type ZodType } from "zod";
import { AppError } from "./types";
import { cleanLine, cleanText } from "./text";
import { MISMATCH_NOTE_MAX, MISMATCH_NOTE_MIN, MISMATCH_OUTCOMES } from "./mismatch";
import { PHOTO_INVALID_MESSAGE, PHOTO_MAX_CHARS } from "./photos";

// Validation SERVEUR de toutes les entrées. Le client valide pour le confort, jamais pour la sécurité.

const uuid = z.string().uuid("Identifiant invalide.");
const phone = z.string().trim().min(5, "Numéro trop court.").max(30, "Numéro trop long.");
const method = z.enum(["mpesa", "orange_money", "airtel_money", "africell_money"], { message: "Moyen de paiement non pris en charge." });
const currency = z.enum(["USD", "CDF"], { message: "Devise non prise en charge." });
/** Texte libre nettoyé (voir text.ts) puis borné : la longueur compte après nettoyage. */
const line = (max: number) => z.string().transform(cleanLine).pipe(z.string().trim().max(max));
const multiline = (max: number) => z.string().transform(cleanText).pipe(z.string().max(max));
const idempotencyKey = z.string().min(8).max(100);

export const otpRequest = z.object({ phone });
export const otpVerify = z.object({
  phone,
  code: z.string().trim().regex(/^\d{6}$/, "Le code a 6 chiffres."),
  displayName: line(60).optional(),
});
export const mePatch = z.object({
  displayName: line(60).optional(),
  bio: multiline(500).optional(),
  areaId: uuid.nullable().optional(),
  lang: z.enum(["fr", "en", "ln", "sw"], { message: "Langue non prise en charge." }).optional(),
});
export const itemCreate = z.object({
  // Même borne que la contrainte de la base (3 à 80) : sinon la couche factice accepterait un brouillon que PostgreSQL refuse.
  title: z.string().transform(cleanLine).pipe(z.string().trim().min(3, "Le titre doit faire entre 3 et 80 caractères.").max(80, "Le titre doit faire entre 3 et 80 caractères.")),
  description: multiline(5000).default(""),
  categoryId: uuid,
  condition: z.string().max(30),
  sizeLabel: line(40).nullish(),
  brand: line(80).nullish(),
  priceMinor: z.number({ message: "Indique un prix valide." }).int("Indique un prix valide."),
  currency,
  areaId: uuid.nullish(),
  photos: z.array(z.string().max(600_000)).max(20, "Maximum 20 photos."),
});
export const orderCreate = z.object({
  itemIds: z.array(uuid).min(1, "Choisis au moins un article.").max(20),
  deliveryMethod: z.enum(["hand_delivery", "courier", "relay_point"]).default("hand_delivery"),
  deliveryAreaId: uuid.nullish(),
  deliveryLandmark: line(200).nullish(),
  /** agent U : identifiants des offres affichées à l'acheteur. Jamais un prix : le serveur le relit dans sa base. */
  offerIds: z.array(uuid).max(20).optional(),
});
export const shipOrder = z.object({
  courierName: line(80).pipe(z.string().trim().min(2, "Indique le nom du coursier.")),
  courierPhone: phone,
  trackingRef: line(60).nullish(),
});
export const reportLost = z.object({ description: multiline(1000).optional() });
export const shippingQuote = z.object({ itemId: uuid, areaId: uuid });
export const conversationCreate = z.object({ itemId: uuid });
// ---- agent B : photos de preuve et de messagerie
/** Photo envoyée en data URL ; le type réel et la taille sont revérifiés par la couche de données (src/lib/photos.ts). */
const photoData = z.string({ message: PHOTO_INVALID_MESSAGE }).max(PHOTO_MAX_CHARS, PHOTO_INVALID_MESSAGE);
/** Un message a du texte, une photo, ou les deux : jamais ni l'un ni l'autre. */
export const messageCreate = z.object({
  body: z.string().transform(cleanText).pipe(z.string().trim().max(2000, "Un message est limité à 2 000 caractères.")).default(""),
  photo: photoData.optional(),
}).refine((v) => v.body.length > 0 || !!v.photo, { message: "Écris un message.", path: ["body"] });
export const disputeEvidence = z.object({
  photo: photoData,
  note: z.string().transform(cleanText).pipe(z.string().trim().max(500, "La note est limitée à 500 caractères.")).default(""),
});
export const disputeOpen = z.object({
  reason: z.enum(["not_received", "damaged", "not_as_described", "other"], { message: "Choisis le motif du problème." }),
  description: multiline(2000).pipe(z.string().trim().min(10, "Décris le problème en quelques mots (10 caractères au moins).")),
  /** agent V : obligatoire pour le motif « abîmé » (contrôlé par la couche de données). */
  photo: photoData.optional(),
});
export const disputeNote = z.object({ note: z.string().transform(cleanText).pipe(z.string().trim().min(1, "Écris un message.").max(1000, "Un message est limité à 1 000 caractères.")) });
export const disputeResolve = z.object({
  outcome: z.enum(["refund_buyer", "release_seller"], { message: "Choisis une décision." }),
  note: z.string().transform(cleanText).pipe(z.string().trim().max(1000)).optional(),
});
// ---- écarts de montant annoncés par le fournisseur
const mismatchNote = z.string().transform(cleanText).pipe(z.string().trim().min(MISMATCH_NOTE_MIN, "Indique ce que tu as vérifié (5 à 500 caractères).").max(MISMATCH_NOTE_MAX, "Indique ce que tu as vérifié (5 à 500 caractères)."));
export const mismatchResolve = z.object({
  outcome: z.enum(MISMATCH_OUTCOMES, { message: "Choisis une décision." }),
  note: mismatchNote,
}).strict();
export const refundSettle = z.object({ note: mismatchNote }).strict();
export const refundReview = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), proposedAt: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("reject"), note: mismatchNote }).strict(),
], { message: "Choisis une décision." });
export const mismatchReview = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), outcome: z.enum(MISMATCH_OUTCOMES, { message: "Choisis une décision." }) }).strict(),
  z.object({ action: z.literal("reject"), note: mismatchNote }).strict(),
], { message: "Choisis une décision." });
// ---- agent G : frais de livraison par coursier
export const courierFeeModeInput = z.object({ mode: z.enum(["seller", "platform"], { message: "Choisis un mode." }) });
export const reviewCreate = z.object({
  rating: z.number({ message: "Choisis une note de 1 à 5." }).int("Choisis une note de 1 à 5.").min(1, "Choisis une note de 1 à 5.").max(5, "Choisis une note de 1 à 5."),
  comment: z.string().transform(cleanText).pipe(z.string().trim().max(500, "Un avis est limité à 500 caractères.")).default(""),
});
export const reportCreate = z.object({
  targetType: z.enum(["item", "user"], { message: "Cible invalide." }),
  targetId: uuid,
  reason: z.enum(["prohibited", "counterfeit", "scam", "offensive", "harassment", "other"], { message: "Choisis un motif." }),
  details: z.string().transform(cleanText).pipe(z.string().trim().max(1000, "Les précisions sont limitées à 1 000 caractères.")).default(""),
});
export const reportHandle = z.object({ action: z.enum(["dismiss", "hide_item", "suspend_user", "ban_user"], { message: "Action invalide." }) });
// ---- agent V : annonce corrigée, décision de l'assistance
export const hiddenItemDecision = z.object({ decision: z.enum(["restore", "remove"], { message: "Choisis une décision." }) }).strict();
export const payOrder = z.object({ method, msisdn: phone, idempotencyKey });
export const confirmDelivery = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Le code a 6 chiffres.") });
export const payoutCreate = z.object({
  amountMinor: z.number().int("Indique un montant valide.").positive("Indique un montant valide."),
  currency,
  method,
  msisdn: phone,
  idempotencyKey,
});
export const webhookEvent = z.object({
  eventId: z.string().min(1).max(200),
  type: z.enum(["collection.succeeded", "collection.failed", "payout.succeeded", "payout.failed"]),
  providerRef: z.string().min(1).max(200),
  failureCode: z.string().max(100).optional(),
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  currency: z.enum(["CDF", "USD"]).optional(),
}).refine((e) => !e.type.endsWith(".succeeded") || (e.amountMinor !== undefined && e.currency !== undefined), { message: "Requête invalide.", path: ["amountMinor"] });
// ---- agent C : notifications
export const notificationPrefsPatch = z.object({
  orders: z.boolean({ message: "Valeur invalide." }).optional(),
  disputes: z.boolean({ message: "Valeur invalide." }).optional(),
}).strict();
// ---- fin agent C : notifications
// ---- agent H : découverte
export const favouriteCreate = z.object({ itemId: uuid }).strict();
/** Marque ou taille à suivre ; la longueur est vérifiée après nettoyage par la couche de données (cleanFollowValue). */
export const followInput = z.object({
  kind: z.enum(["brand", "size"], { message: "Type invalide : marque ou taille." }),
  value: z.string({ message: "Valeur invalide." }).transform(cleanLine).pipe(z.string().max(200, "Valeur trop longue.")),
}).strict();
// ---- fin agent H
export const idParam = uuid;

/** Valide une entrée et lève une erreur 422 avec un message par champ. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const details: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!details[key]) details[key] = issue.message;
  }
  throw new AppError("VALIDATION", Object.values(details)[0] ?? "Requête invalide.", 422, details);
}

/** Identifiant valide ou null (pour décider un 404 sans lever d'erreur). */
export const parseIdOrNull = (raw: string): string | null => { const r = idParam.safeParse(raw); return r.success ? r.data : null; };

/** Identifiant d'URL invalide = ressource introuvable (jamais une erreur serveur). */
export function parseId(raw: string, what = "Ressource"): string {
  const r = idParam.safeParse(raw);
  if (!r.success) throw new AppError("NOT_FOUND", `${what} introuvable.`, 404);
  return r.data;
}

// ---- agent U : offres de prix
export const offerCreate = z.object({
  amountMinor: z.number({ message: "Indique un montant valide." }).int("Indique un montant valide.").positive("Indique un montant valide."),
  currency,
}).strict();
// ---- fin agent U
// ---- agent J : lots
export const cartItem = z.object({ itemId: uuid });
// ---- fin agent J
