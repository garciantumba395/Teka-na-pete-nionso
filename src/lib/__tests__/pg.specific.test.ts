import { seedDemo } from "../data/pg/seed";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { REFUND_PENDING_GRACE_MS, REFUND_SENDING_STALE_MS } from "../refunds";
import { seedId as S } from "../data/ids";
import { applyMigrations } from "../data/pg/migrate";
import { createPool } from "../data/pg/pool";
import { deriveHandoverCode } from "../handover";
import type { AppError } from "../types";
import { endTestPool, makePgEnv, MIGRATIONS, TEST_URL, type PgEnv } from "./pg-env";

const suite = TEST_URL ? describe : describe.skip;
const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ";
// PNG 1x1 valide
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const code = (e: unknown) => (e as AppError).code;

afterAll(endTestPool);

suite("PostgreSQL : comportements propres à la base", () => {
  let env: PgEnv;
  let data: PgEnv["data"];
  beforeEach(async () => {
    env = await makePgEnv();
    data = env.data;
  });

  async function signup(phone: string, name: string) {
    await data.requestOtp(phone);
    return (await data.verifyOtp(phone, "123456", name)).user;
  }
  async function listing(sellerId: string, over: Record<string, unknown> = {}) {
    const d = await data.createDraft(sellerId, {
      title: "Robe test", description: "", categoryId: S("cat-robes"), condition: "good", priceMinor: 2500, currency: "USD", areaId: S("area-com-gombe"), photos: [PHOTO], ...over,
    });
    return data.publishItem(sellerId, d.id);
  }
  const rejects = async (p: Promise<unknown>): Promise<AppError> => {
    try { await p; } catch (e) { return e as AppError; }
    throw new Error("aurait dû échouer");
  };
  async function paid(buyerPhone: string, priceMinor = 2500) {
    const seller = (await data.getUser(S("user-marie")))!;
    const buyer = await signup(buyerPhone, "Acheteur");
    const item = await listing(seller.id, { priceMinor });
    const order = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    await data.startPayment(order.id, buyer.id, { method: "mpesa", msisdn: buyerPhone, idempotencyKey: `k-${order.id}` });
    await env.flush();
    return { seller, buyer, item, order };
  }

  it("migrations : modifier un fichier déjà appliqué est refusé (on écrit une nouvelle migration)", async () => {
    const admin = createPool(TEST_URL!.replace(/\/[^/]*$/, "/postgres"));
    const name = `mig_${Date.now()}`;
    await admin.query(`create database ${name}`);
    const scratch = createPool(TEST_URL!.replace(/\/[^/]*$/, `/${name}`));
    const dir = mkdtempSync(join(tmpdir(), "mig-"));
    try {
      writeFileSync(join(dir, "0001_a.sql"), "create table t1 (id int);");
      expect(await applyMigrations(scratch, dir)).toEqual(["0001_a.sql"]);
      expect(await applyMigrations(scratch, dir)).toEqual([]); // rejouable
      writeFileSync(join(dir, "0002_b.sql"), "create table t2 (id int);");
      expect(await applyMigrations(scratch, dir)).toEqual(["0002_b.sql"]);
      writeFileSync(join(dir, "0001_a.sql"), "create table t1 (id int, extra int);");
      await expect(applyMigrations(scratch, dir)).rejects.toThrow(/modifiée après/);
      writeFileSync(join(dir, "0003_bad.sql"), "create table t3 (id int); select no_such_function();");
      writeFileSync(join(dir, "0001_a.sql"), "create table t1 (id int);");
      await expect(applyMigrations(scratch, dir)).rejects.toThrow(/0003_bad/);
      // la migration en échec n'a rien laissé derrière elle (transaction annulée)
      expect((await scratch.query(`select to_regclass('public.t3') as r`)).rows[0].r).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await scratch.end();
      await admin.query(`drop database ${name} with (force)`);
      await admin.end();
    }
  });

  it("connexion inactive coupée par la base (redémarrage, bascule) : l'application continue, sans erreur non gérée", async () => {
    const admin = createPool(TEST_URL!);
    const app = createPool(TEST_URL!);
    try {
      const pid = (await app.query(`select pg_backend_pid() as p`)).rows[0].p;
      const cut = new Promise((r) => app.once("remove", r));
      await admin.query(`select pg_terminate_backend($1)`, [pid]);
      await cut;
      expect((await app.query(`select 1 as un`)).rows[0].un).toBe(1);
      expect(app.listenerCount("error")).toBeGreaterThan(0); // sans écouteur, Node arrête le processus
    } finally {
      await app.end();
      await admin.end();
    }
  });

  it("secrets : le jeton de session et le code SMS ne sont jamais stockés en clair", async () => {
    const u = await signup("0831000001", "Secret");
    const { token } = await data.createSession(u.id);
    const s = (await env.pool.query(`select token_hash from sessions where user_id = $1`, [u.id])).rows[0];
    expect(s.token_hash).toBe(sha256(token));
    expect(s.token_hash).not.toContain(token);
    await data.requestOtp("0831000002");
    const o = (await env.pool.query(`select code_hash from otp_codes where phone = '+243831000002'`)).rows[0];
    expect(o.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(o.code_hash).not.toContain("123456");
    // le code de remise n'est pas stocké non plus : seulement son empreinte
    const { order } = await paid("0831000003");
    const sh = (await env.pool.query(`select handover_code_hash from shipments where order_id = $1`, [order.id])).rows[0];
    expect(sh.handover_code_hash).toBe(sha256(deriveHandoverCode(order.id)));
    expect(sh.handover_code_hash).not.toContain(deriveHandoverCode(order.id));
  });

  it("le code SMS envoyé n'est pas renvoyé au client en production-like (devCode seulement avec le fournisseur console)", async () => {
    const r = await data.requestOtp("0831000004");
    expect(r.devCode).toBe("123456"); // fournisseur console + hors production
    expect(env.sms.sent.at(-1)?.text).toContain("123456");
  });

  it("concurrence : 8 acheteurs simultanés sur le même article, un seul l'obtient", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const item = await listing(m.id);
    const buyers = await Promise.all(Array.from({ length: 8 }, (_, i) => signup(`08320000${String(i).padStart(2, "0")}`, `Acheteur ${i}`)));
    const results = await Promise.allSettled(buyers.map((b) => data.createOrder(b.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(code(r.reason)).toBe("ITEM_UNAVAILABLE");
    expect((await env.pool.query(`select count(*)::int as n from order_items where item_id = $1 and is_open`, [item.id])).rows[0].n).toBe(1);
  });

  it("concurrence : deux commandes qui prennent les mêmes articles dans l'ordre inverse ne provoquent pas d'interblocage", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const [i1, i2] = [await listing(m.id), await listing(m.id)];
    const a = await signup("0833000001", "Acheteur A");
    const b = await signup("0833000002", "Acheteur B");
    const results = await Promise.allSettled([
      data.createOrder(a.id, { itemIds: [i1.id, i2.id], deliveryMethod: "hand_delivery" }),
      data.createOrder(b.id, { itemIds: [i2.id, i1.id], deliveryMethod: "hand_delivery" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(code(lost.reason)).toBe("ITEM_UNAVAILABLE"); // pas « deadlock detected »
  });

  it("concurrence : deux retraits simultanés ne dépensent pas deux fois le même solde", async () => {
    const { order, seller } = await paid("0834000001", 20_000);
    await data.confirmDelivery(order.id, seller.id, deriveHandoverCode(order.id));
    const base = { currency: "USD" as const, method: "mpesa" as const, msisdn: "0810000001", amountMinor: 12_000 };
    const results = await Promise.allSettled([
      data.requestPayout(seller.id, { ...base, idempotencyKey: "retrait-aaaa-1" }),
      data.requestPayout(seller.id, { ...base, idempotencyKey: "retrait-bbbb-2" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(code(lost.reason)).toBe("INSUFFICIENT_FUNDS");
    const w = await data.getWallet(seller.id);
    expect(w.balances.find((b) => b.currency === "USD")!.availableMinor).toBeGreaterThanOrEqual(0);
  });

  it("concurrence : la même clé d'idempotence envoyée deux fois en même temps ne crée qu'un retrait", async () => {
    const { order, seller } = await paid("0834000002", 20_000);
    await data.confirmDelivery(order.id, seller.id, deriveHandoverCode(order.id));
    const input = { currency: "USD" as const, method: "mpesa" as const, msisdn: "0810000001", amountMinor: 5_000, idempotencyKey: "meme-cle-1234" };
    const [a, b] = await Promise.all([data.requestPayout(seller.id, input), data.requestPayout(seller.id, input)]);
    expect(a.id).toBe(b.id);
    expect(await data.listPayouts(seller.id)).toHaveLength(1);
  });

  it("concurrence : un webhook reçu deux fois en même temps n'encaisse qu'une fois", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0835000001", "Acheteur C");
    const item = await listing(m.id);
    const o = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    await data.startPayment(o.id, buyer.id, { method: "mpesa", msisdn: "0835000001", idempotencyKey: "webhook-race-1" });
    const [ev] = await env.pendingEvents();
    const [r1, r2] = await Promise.all([data.handleProviderEvent(ev), data.handleProviderEvent(ev)]);
    expect([r1.duplicate, r2.duplicate].sort()).toEqual([false, true]);
    const holds = (await env.ledger()).filter((e) => e.account === "order_escrow");
    expect(holds).toHaveLength(1);
    expect(holds[0].amountMinor).toBe(-o.totalMinor);
  });

  it("webhook arrivé AVANT l'écriture de notre référence : non consommé, traité au rejeu", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0835000002", "Acheteur D");
    const item = await listing(m.id);
    const o = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    const ev = { eventId: "evt-precoce", type: "collection.succeeded" as const, providerRef: "ref-pas-encore-connue", amountMinor: o.totalMinor, currency: o.currency };
    expect(await data.handleProviderEvent(ev)).toEqual({ duplicate: false, matched: false });
    expect((await env.pool.query(`select count(*)::int as n from webhook_events`)).rows[0].n).toBe(0); // pas consommé
    await data.startPayment(o.id, buyer.id, { method: "mpesa", msisdn: "0835000002", idempotencyKey: "precoce-1" });
    await env.pool.query(`update payments set provider_ref = 'ref-pas-encore-connue' where order_id = $1`, [o.id]);
    expect((await data.handleProviderEvent(ev)).matched).toBe(true);
    expect((await data.getOrder(o.id, buyer.id)).status).toBe("paid");
  });

  it("montant erroné : laissé en trace dans audit_log pour rapprochement manuel", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0835000003", "Acheteur Trace");
    const item = await listing(m.id);
    const o = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    const pay = await data.startPayment(o.id, buyer.id, { method: "mpesa", msisdn: "0835000003", idempotencyKey: "trace-1" });
    await data.handleProviderEvent({ eventId: "evt-trace", type: "collection.succeeded", providerRef: pay.providerRef!, amountMinor: 1, currency: o.currency });
    const { rows } = await env.pool.query(`select target_id, meta from audit_log where action = 'provider_amount_mismatch'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].target_id).toBe(pay.id);
    expect(rows[0].meta).toMatchObject({ expectedMinor: o.totalMinor, expectedCurrency: o.currency, receivedMinor: 1, receivedCurrency: o.currency });
  });

  it("retrait annoncé à un autre montant : laissé en traitement, tracé, grand livre inchangé", async () => {
    const uid = S("user-marie");
    const { rows: [po] } = await env.pool.query(
      `insert into payouts (user_id, amount_minor, fee_minor, currency, method, msisdn, status, provider, provider_ref, idempotency_key)
       values ($1, 5000, 100, 'USD', 'mpesa', '+243810000001', 'processing', 'fake', 'ref-retrait', 'retrait-montant') returning id`, [uid]);
    const before = (await env.ledger()).length;
    await data.handleProviderEvent({ eventId: "evt-retrait", type: "payout.succeeded", providerRef: "ref-retrait", amountMinor: 4000, currency: "USD" });
    expect((await env.pool.query(`select status from payouts where id = $1`, [po.id])).rows[0].status).toBe("processing");
    expect((await env.ledger()).length).toBe(before);
    expect((await env.pool.query(`select 1 from audit_log where action = 'provider_amount_mismatch' and target_id = $1`, [po.id])).rowCount).toBe(1);
  });

  it("écart sur un retrait : deux décisions et un webhook simultanés, un seul effet sur l'argent", async () => {
    const uid = S("user-marie");
    const staff = [S("user-support-1"), S("user-support-2")];
    for (let i = 0; i < 8; i++) {
      const ref = `ref-course-${i}`;
      const { rows: [po] } = await env.pool.query(
        `insert into payouts (user_id, amount_minor, fee_minor, currency, method, msisdn, status, provider, provider_ref, idempotency_key)
         values ($1, 5000, 50, 'USD', 'mpesa', '+243810000001', 'processing', 'fake', $2, $2) returning id`, [uid, ref]);
      const ev = { type: "payout.succeeded" as const, providerRef: ref, currency: "USD" as const };
      await data.handleProviderEvent({ ...ev, eventId: `${ref}-faux`, amountMinor: 4000 });
      const m = (await data.listPaymentMismatches(staff[0])).open.find((x) => x.targetId === po.id)!;
      const res = await Promise.allSettled([
        data.resolvePaymentMismatch(staff[0], m.id, { outcome: "payout_paid", note: "Versé, vérifié" }),
        data.resolvePaymentMismatch(staff[1], m.id, { outcome: "payout_failed", note: "Non versé, vérifié" }),
        data.handleProviderEvent({ ...ev, eventId: `${ref}-bon`, amountMinor: 5000 }),
      ]);
      expect(res[2].status).toBe("fulfilled");
      for (const r of res) if (r.status === "rejected") expect(r.reason.code).toBe("INVALID_STATE"); // jamais un interblocage
      const txns = await env.pool.query(`select count(distinct txn_id)::int as n, sum(amount_minor)::int as s from ledger_entries where ref_id = $1`, [po.id]);
      expect(txns.rows[0]).toEqual({ n: 1, s: 0 });
    }
  });

  it("double validation : confirmation, refus et webhook simultanés, un seul effet ; la base refuse une même personne deux fois", async () => {
    const [a, b, c] = [S("user-support-1"), S("user-support-2"), S("user-admin-1")];
    for (let i = 0; i < 8; i++) {
      const ref = `ref-double-${i}`;
      const { rows: [po] } = await env.pool.query(
        `insert into payouts (user_id, amount_minor, fee_minor, currency, method, msisdn, status, provider, provider_ref, idempotency_key)
         values ($1, 23500000, 235000, 'CDF', 'mpesa', '+243810000001', 'processing', 'fake', $2, $2) returning id`, [S("user-marie"), ref]);
      const ev = { type: "payout.succeeded" as const, providerRef: ref, currency: "CDF" as const };
      await data.handleProviderEvent({ ...ev, eventId: `${ref}-faux`, amountMinor: 100 });
      const m = (await data.listPaymentMismatches(a)).open.find((x) => x.targetId === po.id)!;
      expect(m.needsSecond).toBe(true); // 235 000 FC = 100 $ au taux de l'application
      await data.resolvePaymentMismatch(a, m.id, { outcome: "payout_failed", note: "Non versé, vérifié" });
      if (i === 0) await expect(env.pool.query(`update payment_mismatches set outcome = 'payout_failed', note = 'x', resolved_at = now(), resolved_by = $2 where id = $1`, [m.id, a])).rejects.toThrow(/payment_mismatches_two_people/);
      const res = await Promise.allSettled([
        data.reviewPaymentMismatch(b, m.id, { action: "confirm", outcome: "payout_failed" }),
        data.reviewPaymentMismatch(c, m.id, { action: "confirm", outcome: "payout_failed" }),
        data.reviewPaymentMismatch(c, m.id, { action: "reject", note: "Pas d'accord" }),
        data.handleProviderEvent({ ...ev, eventId: `${ref}-bon`, amountMinor: 23_500_000 }),
      ]);
      expect(res[3].status).toBe("fulfilled");
      for (const r of res) if (r.status === "rejected") expect(r.reason.code).toBe("INVALID_STATE");
      expect((await env.pool.query(`select count(distinct txn_id)::int as n, sum(amount_minor)::int as s from ledger_entries where ref_id = $1`, [po.id])).rows[0]).toEqual({ n: 1, s: 0 });
    }
  });

  it("seuil de double validation : modifiable dans settings", async () => {
    await env.pool.query(`update settings set value = '5000' where key = 'mismatch_review_usd_minor'`);
    env.advance(60_000); // cache des réglages
    expect((await data.listPaymentMismatches(S("user-support-1"))).reviewFromUsdMinor).toBe(5000);
  });

  it("migration 0018 : anciens tarifs en francs alignés, tarif déjà personnalisé conservé, rejouable", async () => {
    const sql = readFileSync(join(MIGRATIONS, "0018_cdf_fees_at_rate.sql"), "utf8");
    const fresh = await env.pool.query(`select key, value from settings where key in ('buyer_protection','payout_fee','shipping_grid') order by key`);
    await env.pool.query(`update settings set value = jsonb_set(value, '{fixed_minor,CDF}', '100000') where key = 'buyer_protection'`);
    await env.pool.query(`update settings set value = jsonb_set(value, '{min_minor,CDF}', '1000000') where key = 'payout_fee'`);
    await env.pool.query(`update settings set value = value || '{"sameCommune":{"USD":200,"CDF":500000},"sameCity":{"USD":400,"CDF":1000000},"otherCity":{"USD":1200,"CDF":3000000}}' where key = 'shipping_grid'`);
    await env.pool.query(sql);
    await env.pool.query(sql);
    const after = await env.pool.query(`select key, value from settings where key in ('buyer_protection','payout_fee','shipping_grid') order by key`);
    expect(after.rows).toEqual(fresh.rows); // même résultat que le seed d'une base neuve
    await env.pool.query(`update settings set value = jsonb_set(value, '{sameCity,CDF}', '777700') where key = 'shipping_grid'`);
    await env.pool.query(sql);
    expect((await env.pool.query(`select value #> '{sameCity,CDF}' as v from settings where key = 'shipping_grid'`)).rows[0].v).toBe(777_700);
  });

  it("arrêt du serveur : un remboursement jamais envoyé, ou coupé pendant l'envoi, est repris", async () => {
    const o = await paid("0837000001");
    await data.cancelOrder(o.order.id, o.seller.id);
    const support = S("user-support-1");
    // état exact laissé par un arrêt entre la transaction et l'appel au fournisseur
    env.provider.refunds.length = 0;
    await env.pool.query(`update refunds set status = 'pending', attempts = 0, claimed_at = null, settled_at = null, next_attempt_at = created_at + interval '2 minutes'`);
    expect((await data.listRefundIssues(support)).open).toEqual([]);
    env.advance(REFUND_PENDING_GRACE_MS);
    expect((await data.listRefundIssues(support)).open).toMatchObject([{ status: "pending", attempts: 0, uncertain: false }]);
    expect(await data.retryDueRefunds()).toEqual({ sent: 1, failed: 0 });
    expect(env.refunds()).toBe(1);
    // arrêt pendant l'appel : l'envoi est bloqué « en cours »
    const cut = () => env.pool.query(`update refunds set status = 'sending', claimed_at = $1, settled_at = null, next_attempt_at = null`, [new Date(env.now())]);
    await cut();
    const { id } = (await env.pool.query(`select id from refunds`)).rows[0];
    await expect(data.retryRefund(support, id)).rejects.toMatchObject({ code: "REFUND_BUSY" });
    await expect(data.settleRefundManually(support, id, "Fait à la main")).rejects.toMatchObject({ code: "REFUND_BUSY" });
    env.advance(REFUND_SENDING_STALE_MS);
    expect((await data.listRefundIssues(support)).open).toMatchObject([{ failure: "interrupted", uncertain: true }]);
    expect(await data.retryDueRefunds()).toEqual({ sent: 1, failed: 0 });
    expect(env.refunds()).toBe(1); // même clé : pas de second versement
    env.provider.refundIdempotent = false;
    await cut();
    env.advance(REFUND_SENDING_STALE_MS);
    expect(await data.retryDueRefunds()).toEqual({ sent: 0, failed: 0 });
    expect((await data.listRefundIssues(support)).open).toMatchObject([{ status: "failed", failure: "interrupted", uncertain: true, nextAttemptAt: null }]);
    expect(env.refunds()).toBe(1);
  });

  it("remboursement : écrit dans la même transaction que la compta ; un autre fournisseur n'est jamais appelé", async () => {
    const o = await paid("0837000003");
    await env.pool.query(`create function refuse_refund() returns trigger language plpgsql as $f$ begin raise exception 'panne simulée'; end $f$`);
    await env.pool.query(`create trigger refuse_refund before insert on refunds for each row execute function refuse_refund()`);
    try {
      const before = (await env.ledger()).length;
      await expect(data.cancelOrder(o.order.id, o.seller.id)).rejects.toThrow();
      expect((await env.ledger()).length).toBe(before);
      expect((await data.getOrder(o.order.id, o.buyer.id)).status).toBe("paid");
    } finally {
      await env.pool.query(`drop trigger refuse_refund on refunds`);
      await env.pool.query(`drop function refuse_refund()`);
    }
    await env.pool.query(`update payments set provider = 'ancien' where order_id = $1`, [o.order.id]);
    await data.cancelOrder(o.order.id, o.seller.id);
    expect(env.refunds()).toBe(0);
    expect((await data.listRefundIssues(S("user-support-1"))).open).toMatchObject([{ failure: "refused", failureCode: "OTHER_PROVIDER" }]);
  });

  it("double validation d'un remboursement manuel : décisions simultanées, contrainte de la base, seuil en francs et réglable", async () => {
    const [support, admin] = [S("user-support-1"), S("user-admin-1")];
    env.provider.refundMode = "refuse";
    const o = await paid("0837000007");
    await data.cancelOrder(o.order.id, o.seller.id);
    const { id } = (await data.listRefundIssues(support)).open[0];
    await env.pool.query(`update refunds set currency = 'CDF', amount_minor = 23497500`); // 234 975 FC = 99,99 $
    expect((await data.listRefundIssues(support)).open[0].needsSecond).toBe(false);
    await env.pool.query(`update refunds set amount_minor = 23500000`); // 235 000 FC = 100 $
    expect((await data.listRefundIssues(support)).open[0].needsSecond).toBe(true);
    env.provider.refundMode = "ok";
    // proposition et relance en même temps : jamais les deux
    const race = await Promise.allSettled([data.settleRefundManually(support, id, "Transfert n° 79"), data.retryRefund(admin, id)]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await env.pool.query(`update refunds set status = 'failed', settled_at = null, proposed_note = 'Transfert', proposed_at = $1, proposed_by = $2`, [new Date(env.now()), support]);
    await expect(env.pool.query(`update refunds set status = 'manual', note = 'x', settled_at = now(), settled_by = $1`, [support])).rejects.toThrow(/refunds_two_people/);
    const sent = env.refunds();
    const res = await Promise.allSettled([
      data.reviewRefund(admin, id, { action: "confirm", proposedAt: env.now() }), data.reviewRefund(admin, id, { action: "reject", note: "Pas trouvé" }), data.retryRefund(admin, id),
    ]);
    expect(res.slice(0, 2).filter((r) => r.status === "fulfilled")).toHaveLength(1);
    if (res[0].status === "fulfilled") expect(env.refunds()).toBe(sent); // confirmé : aucun envoi
    await env.pool.query(`update refunds set status = 'failed', settled_at = null, settled_by = null, proposed_note = null, proposed_at = null, proposed_by = null`);
    await env.pool.query(`update settings set value = '20000' where key = 'mismatch_review_usd_minor'`);
    expect(await data.settleRefundManually(support, id, "Transfert n° 80")).toMatchObject({ status: "manual", needsSecond: false });
  });

  it("migration 0019 : les échecs déjà journalisés sont repris, à vérifier avant toute relance", async () => {
    const o = await paid("0837000005");
    await data.cancelOrder(o.order.id, o.seller.id);
    const pay = (await env.pool.query(`select id, provider_ref, amount_minor from payments where order_id = $1`, [o.order.id])).rows[0];
    await env.pool.query(`insert into audit_log (action, target_type, meta) values ('refund_failed', 'payment', $1), ('refund_failed', 'payment', $1)`, [JSON.stringify({ providerRef: pay.provider_ref, amountMinor: pay.amount_minor })]);
    await env.pool.query(`drop table refunds`);
    await env.pool.query(readFileSync(join(MIGRATIONS, "0019_refunds.sql"), "utf8"));
    await env.pool.query(readFileSync(join(MIGRATIONS, "0020_refund_second_approval.sql"), "utf8"));
    expect((await data.listRefundIssues(S("user-support-1"))).open).toMatchObject([{ orderId: o.order.id, amountMinor: pay.amount_minor, uncertain: true, nextAttemptAt: null, attempts: 1 }]);
  });

  it("migration 0016 : les écarts déjà journalisés sont repris, un par opération, avec le dernier montant", async () => {
    const sql = readFileSync(join(MIGRATIONS, "0016_payment_mismatches.sql"), "utf8");
    const backfill = sql.slice(sql.indexOf("insert into payment_mismatches"), sql.indexOf("-- Même traitement"));
    const id = S("reprise");
    for (const [at, received] of [["2026-12-01", 100], ["2026-12-02", null]] as const) {
      await env.pool.query(`insert into audit_log (action, target_type, target_id, meta, created_at) values ('provider_amount_mismatch', 'payment', $1, $2, $3)`,
        [id, JSON.stringify({ providerRef: "r", expectedMinor: 2500, expectedCurrency: "USD", receivedMinor: received, receivedCurrency: received ? "USD" : null }), at]);
    }
    await env.pool.query(backfill);
    const { rows } = await env.pool.query(`select kind, expected_minor::int as e, received_minor as r, occurrences as n, created_at < last_seen_at as ordered, resolved_at from payment_mismatches`);
    expect(rows).toEqual([{ kind: "payment", e: 2500, r: null, n: 2, ordered: true, resolved_at: null }]);
  });

  it("données de démonstration : refusées si la base contient un vrai membre", async () => {
    await seedDemo(env.pool); // base de démonstration seule : autorisé, rejouable
    await signup("0835000004", "Vrai Membre");
    await expect(seedDemo(env.pool)).rejects.toThrow(/membres qui ne sont pas de démonstration/);
  });

  it("rattrapage : un paiement dont le webhook s'est perdu est résolu en interrogeant le fournisseur", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0836000001", "Acheteur E");
    const item = await listing(m.id);
    const o = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    await data.startPayment(o.id, buyer.id, { method: "mpesa", msisdn: "0836000001", idempotencyKey: "perdu-1234" });
    env.advance(3 * 60_000); // le webhook n'est jamais arrivé (on ne vide pas la file)
    expect(await data.reconcilePendingPayments()).toBe(1);
    expect((await data.getOrder(o.id, buyer.id)).status).toBe("paid");
    await env.flush(); // le vrai webhook arrive enfin : sans effet
    expect((await env.ledger()).filter((e) => e.account === "order_escrow")).toHaveLength(1);
  });

  it("rattrapage : une demande jamais confirmée par le fournisseur est abandonnée", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0836000002", "Acheteur F");
    const item = await listing(m.id);
    const o = await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
    await env.pool.query(
      `insert into payments (order_id, provider, method, msisdn, amount_minor, currency, status, idempotency_key, created_at) values ($1,'fake','mpesa','+243836000002',$2,'USD','initiated','orphelin-123',$3)`,
      [o.id, o.totalMinor, new Date(env.now() - 10 * 60_000)]);
    expect(await data.reconcilePendingPayments()).toBe(1);
    expect((await env.pool.query(`select status, failure_code from payments where idempotency_key = 'orphelin-123'`)).rows[0]).toEqual({ status: "failed", failure_code: "PROVIDER_TIMEOUT" });
  });

  it("paramètres : les frais se changent en base, une valeur invalide est ignorée", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const buyer = await signup("0837000001", "Acheteur G");
    await env.pool.query(`update settings set value = '{"pct_bps":1000,"fixed_minor":{"USD":50,"CDF":100000}}' where key = 'buyer_protection'`);
    const item = await listing(m.id, { priceMinor: 10_000 });
    expect((await data.createOrder(buyer.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" })).protectionFeeMinor).toBe(1000); // 10 %
    await env.pool.query(`update settings set value = '"abc"' where key = 'max_item_value_usd_minor'`);
    const e = await rejects(listing(m.id, { priceMinor: 100_001 }));
    expect(e.details?.priceMinor).toMatch(/maximum/); // valeur invalide : le plafond par défaut s'applique toujours
  });

  it("photos : le type vient du CONTENU, une fausse image est refusée, la lecture renvoie les octets", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const base = { title: "Photo test", description: "", categoryId: S("cat-robes"), condition: "good", priceMinor: 100, currency: "USD" };
    const svg = `data:image/jpeg;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`;
    expect(code(await rejects(data.createDraft(m.id, { ...base, photos: [svg] })))).toBe("VALIDATION");
    const png = await data.createDraft(m.id, { ...base, photos: [`data:image/jpeg;base64,${PNG_B64}`] }); // annoncée « jpeg », c'est un PNG
    expect(png.photos[0]).toMatch(/^\/api\/v1\/photos\/[0-9a-f-]{36}$/);
    const blob = await data.getPhoto(png.photos[0].split("/").pop()!);
    expect(blob?.mime).toBe("image/png");
    expect(blob?.bytes.length).toBeGreaterThan(20);
    expect(await data.getPhoto("pas-un-uuid")).toBeNull();
    const big = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(460_000)]).toString("base64")}`;
    expect(code(await rejects(data.createDraft(m.id, { ...base, photos: [big] })))).toBe("VALIDATION");
  });

  it("données invalides : erreur de validation propre, jamais une erreur serveur", async () => {
    const m = (await data.getUser(S("user-marie")))!;
    const base = { title: "Titre ok", description: "", categoryId: S("cat-robes"), condition: "good", priceMinor: 100, currency: "USD", photos: [PHOTO] };
    expect(code(await rejects(data.createDraft(m.id, { ...base, categoryId: "00000000-0000-4000-8000-000000000999" })))).toBe("VALIDATION"); // catégorie inconnue
    expect(code(await rejects(data.createDraft(m.id, { ...base, condition: "cassé" })))).toBe("VALIDATION"); // état hors liste
    expect(code(await rejects(data.createDraft(m.id, { ...base, priceMinor: -5 })))).toBe("VALIDATION"); // prix négatif
    expect(code(await rejects(data.createDraft(m.id, { ...base, currency: "EUR" })))).toBe("VALIDATION"); // devise inconnue
  });

  it("refus par défaut : même avec des droits de lecture accordés, un rôle soumis à la RLS ne voit aucune ligne", async () => {
    const tables = (await env.pool.query(`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and relname <> 'schema_migrations'`)).rows;
    expect(tables.length).toBeGreaterThanOrEqual(33);
    expect(tables.filter((t) => !t.relrowsecurity).map((t) => t.relname)).toEqual([]); // toutes les tables ont la RLS
    await paid("0838000001"); // il existe maintenant des lignes sensibles
    const c = await env.pool.connect();
    try {
      await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon_test') then create role anon_test nologin; end if; end $$`);
      await c.query(`grant select on profiles, orders, payments, ledger_entries, sessions, otp_codes to anon_test`); // simule les droits par défaut de Supabase
      await c.query(`set role anon_test`);
      for (const t of ["profiles", "orders", "payments", "ledger_entries", "sessions", "otp_codes"]) {
        expect((await c.query(`select count(*)::int as n from ${t}`)).rows[0].n, t).toBe(0);
      }
      await c.query(`reset role`);
    } finally {
      await c.query(`reset role`).catch(() => undefined);
      c.release();
    }
  });
});
