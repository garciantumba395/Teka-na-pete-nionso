import type { CollectionRequest, PayoutRequest, PaymentProvider, RefundRequest } from "./provider";

/**
 * Fournisseur factice de mobile money (bac à sable).
 * Règle de démo : un numéro qui se termine par « 00 » simule un refus (solde insuffisant / compte bloqué),
 * « 9099 » simule un montant annoncé inférieur de 1 unité (1 $ ou 1 FC) à celui demandé,
 * « 8099 » simule un remboursement refusé les 2 premières fois, puis accepté ; tout autre numéro est accepté. Aucun appel réseau. Interdit en production (voir config.ts).
 */
export class FakeMobileMoneyProvider implements PaymentProvider {
  readonly name = "fake";
  private n = 0;
  private collections = new Map<string, CollectionRequest>();
  /** Remboursements acceptés (une seule fois par clé). */
  refunds: RefundRequest[] = [];
  /** Tests : « lost » verse l'argent mais perd la réponse. */
  refundMode: "ok" | "refuse" | "throw" | "lost" = "ok";
  refundIdempotent = true;
  private refusals = new Map<string, number>();

  async initiateCollection(req: CollectionRequest) {
    const providerRef = `fake_col_${++this.n}_${req.paymentId.slice(0, 8)}`;
    this.collections.set(providerRef, req);
    return { providerRef };
  }

  async initiatePayout(_req: PayoutRequest) {
    return { providerRef: `fake_pay_${++this.n}` };
  }

  async refund(args: RefundRequest) {
    if (this.refundMode === "throw") throw new Error("délai dépassé (simulé)");
    if (this.refundMode === "refuse") return { ok: false, failureCode: "INSUFFICIENT_FLOAT" };
    const refused = this.refusals.get(args.idempotencyKey) ?? 0;
    if (refused < 2 && this.collections.get(args.providerRef)?.msisdn.endsWith("8099")) {
      this.refusals.set(args.idempotencyKey, refused + 1);
      return { ok: false, failureCode: "INSUFFICIENT_FLOAT" };
    }
    if (!this.refundIdempotent || !this.refunds.some((r) => r.idempotencyKey === args.idempotencyKey)) this.refunds.push(args);
    if (this.refundMode === "lost") throw new Error("réponse perdue (simulée)");
    return { ok: true };
  }

  /** Comme l'endpoint d'état d'un vrai PSP : le résultat est déjà connu. */
  async getCollection(providerRef: string) {
    const req = this.collections.get(providerRef);
    if (!req) return { status: "pending" as const };
    return FakeMobileMoneyProvider.outcomeFor(req.msisdn) === "succeeded"
      ? { status: "succeeded" as const, amountMinor: FakeMobileMoneyProvider.announced(req.amountMinor, req.msisdn), currency: req.currency }
      : { status: "failed" as const, failureCode: "INSUFFICIENT_FUNDS" };
  }

  /** Montant annoncé par le fournisseur factice pour ce numéro. */
  static announced(amountMinor: number, msisdn: string): number {
    return msisdn.endsWith("9099") ? amountMinor - 100 : amountMinor;
  }

  static outcomeFor(msisdn: string): "succeeded" | "failed" {
    return msisdn.endsWith("00") ? "failed" : "succeeded";
  }
}
