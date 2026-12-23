import { createHmac, timingSafeEqual } from "node:crypto";
import type { Currency, PaymentMethod } from "../types";

// Interface PaymentProvider (voir replica/architecture.md). Le métier ne connaît que ceci :
// brancher un vrai agrégateur mobile money = écrire une autre implémentation, sans toucher aux écrans.

export interface CollectionRequest {
  orderId: string;
  paymentId: string;
  amountMinor: number;
  currency: Currency;
  method: PaymentMethod;
  msisdn: string;
  idempotencyKey: string;
}

export interface PayoutRequest {
  payoutId: string;
  amountMinor: number;
  currency: Currency;
  method: PaymentMethod;
  msisdn: string;
  idempotencyKey: string;
}

export interface RefundRequest {
  providerRef: string;
  amountMinor: number;
  currency: Currency;
  idempotencyKey: string;
}

export interface PaymentProvider {
  readonly name: string;
  /** Demande à l'abonné de valider sur son téléphone. Le résultat final arrive par webhook. */
  initiateCollection(req: CollectionRequest): Promise<{ providerRef: string }>;
  initiatePayout(req: PayoutRequest): Promise<{ providerRef: string }>;
  /**
   * Rembourse un encaissement. `ok: false` = refus clair, rien n'a été versé. Lever une exception = issue inconnue.
   * `idempotencyKey` est la même à chaque relance : la transmettre au fournisseur.
   */
  refund(args: RefundRequest): Promise<{ ok: boolean; failureCode?: string }>;
  /** Vrai SEULEMENT si le fournisseur garantit qu'une même clé ne rembourse qu'une fois. Sinon, un envoi sans réponse n'est jamais relancé automatiquement. */
  readonly refundIdempotent: boolean;
  /**
   * Interroge l'état d'un encaissement (rattrapage quand un webhook se perd).
   * Optionnel : un fournisseur qui n'expose pas cette fonction est rattrapé par le rapprochement quotidien.
   */
  getCollection?(providerRef: string): Promise<{
    status: "pending" | "succeeded" | "failed";
    failureCode?: string;
    /** Obligatoires si « succeeded » : montant réellement encaissé, comparé à celui de la commande. */
    amountMinor?: number;
    currency?: Currency;
  }>;
}

const SECRET = process.env.PSP_WEBHOOK_SECRET ?? "dev-only-webhook-secret-change-me";

export function signPayload(rawBody: string, secret: string = SECRET): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

export function verifySignature(rawBody: string, signature: string | null, secret: string = SECRET): boolean {
  if (!signature) return false;
  const expected = Buffer.from(signPayload(rawBody, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
