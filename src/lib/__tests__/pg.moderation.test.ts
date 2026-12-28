import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FEES } from "../fees";
import { seedId as S } from "../data/ids";
import { endTestPool, makePgEnv, TEST_URL, type PgEnv } from "./pg-env";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ";

/** agent V : ce que seule la base réelle peut prouver (concurrence, journal, paramètres). */
describe.skipIf(!TEST_URL)("modération PostgreSQL : concurrence et traces", () => {
  let env: PgEnv;
  let data: PgEnv["data"];
  let seq = 0;
  beforeEach(async () => { env = await makePgEnv(); data = env.data; });
  afterAll(async () => { await endTestPool(); });

  const signup = async (name: string) => {
    const phone = `08319${String(10_000 + ++seq)}`;
    await data.requestOtp(phone);
    return (await data.verifyOtp(phone, "123456", name)).user;
  };
  const input = (over: Record<string, unknown> = {}) => ({ title: "Robe test", description: "", categoryId: S("cat-robes"), condition: "good", priceMinor: 2500, currency: "USD", areaId: S("area-com-gombe"), photos: [PHOTO], ...over });
  const listing = async (sellerId: string) => data.publishItem(sellerId, (await data.createDraft(sellerId, input())).id);
  const report = async (by: string, userId: string) => (await data.createReport(by, { targetType: "user", targetId: userId, reason: "scam", details: "" })).id;
  const one = async (sql: string, args: unknown[]) => (await env.pool.query(sql, args)).rows[0];

  it("blocage du vendeur en même temps qu'un achat, une annulation et une publication : jamais d'annonce en vente ni de commande ouverte", async () => {
    for (let i = 0; i < 12; i++) {
      const [seller, a, b] = [await signup("Vendeur C"), await signup("Acheteur C1"), await signup("Acheteur C2")];
      const [i1, i2] = [await listing(seller.id), await listing(seller.id)];
      const draft = await data.createDraft(seller.id, input());
      const pending = await data.createOrder(a.id, { itemIds: [i2.id], deliveryMethod: "hand_delivery" });
      const r = await report(a.id, seller.id);
      const res = await Promise.allSettled([
        data.handleReport(S("user-support-1"), r, "ban_user"),
        data.createOrder(b.id, { itemIds: [i1.id], deliveryMethod: "hand_delivery" }),
        data.cancelOrder(pending.id, a.id),
        data.publishItem(seller.id, draft.id),
        data.createSession(seller.id),
      ]);
      expect(res[0].status, JSON.stringify(res[0])).toBe("fulfilled");
      for (const x of res) if (x.status === "rejected") expect((x.reason as { code?: string }).code ?? String(x.reason)).toMatch(/^(ACCOUNT_BANNED|INVALID_STATE|ITEM_|NOT_FOUND|CONFLICT)/); // jamais une erreur SQL (interblocage)
      expect((await one(`select count(*)::int as n from items where seller_id = $1 and status in ('active','draft','reserved','hidden')`, [seller.id])).n).toBe(0);
      expect((await one(`select count(*)::int as n from orders where seller_id = $1 and status in ('pending_payment','paid')`, [seller.id])).n).toBe(0);
      expect((await one(`select count(*)::int as n from sessions where user_id = $1`, [seller.id])).n).toBe(0);
    }
  });

  it("deux signalements traités en même temps contre le même membre : un seul blocage, un seul remboursement", async () => {
    for (let i = 0; i < 6; i++) {
      const [seller, a, b] = [await signup("Vendeur D"), await signup("Acheteur D1"), await signup("Acheteur D2")];
      const item = await listing(seller.id);
      const o = await data.createOrder(a.id, { itemIds: [item.id], deliveryMethod: "hand_delivery" });
      await data.startPayment(o.id, a.id, { method: "mpesa", msisdn: "0821111111", idempotencyKey: `k-${o.id}` });
      await env.flush();
      const before = env.refunds();
      const [r1, r2] = [await report(a.id, seller.id), await report(b.id, seller.id)];
      await Promise.all([data.handleReport(S("user-support-1"), r1, "ban_user"), data.handleReport(S("user-support-2"), r2, "ban_user")]);
      expect(env.refunds()).toBe(before + 1);
      expect((await one(`select count(*)::int as n from sanctions where user_id = $1 and kind = 'ban' and ends_at is null`, [seller.id])).n).toBe(1);
      expect(Number((await one(`select coalesce(sum(amount_minor),0) as s from ledger_entries where ref_id = $1`, [o.id])).s)).toBe(0);
    }
  });

  it("renvoi du vendeur en même temps que la tâche de retrait : l'un ou l'autre, jamais les deux", async () => {
    for (let i = 0; i < 8; i++) {
      const [seller, reporter] = [await signup("Vendeur E"), await signup("Signaleur E")];
      const item = await listing(seller.id);
      const r = await data.createReport(reporter.id, { targetType: "item", targetId: item.id, reason: "other", details: "" });
      await data.handleReport(S("user-moderator-1"), r.id, "hide_item");
      const [sent] = await Promise.allSettled([data.resubmitHiddenItem(seller.id, item.id, input({ title: "Corrigée" })), data.removeExpiredHiddenItems({ at: env.now() + FEES.hiddenFixMs })]);
      const row = await one(`select status, review_requested_at from items where id = $1`, [item.id]);
      expect(row.status).toBe(sent.status === "fulfilled" ? "hidden" : "removed");
      expect(row.review_requested_at !== null).toBe(sent.status === "fulfilled");
    }
  });

  it("délai lu dans settings ; photo retirée effacée ; journal des décisions ; déblocage daté", async () => {
    await env.pool.query(`insert into settings (key, value) values ('hidden_fix_hours', '2') on conflict (key) do update set value = excluded.value`);
    const [seller, reporter] = [await signup("Vendeur F"), await signup("Signaleur F")];
    const item = await listing(seller.id);
    const r = await data.createReport(reporter.id, { targetType: "item", targetId: item.id, reason: "other", details: "" });
    await data.handleReport(S("user-moderator-1"), r.id, "hide_item");
    const mine = (await data.getItem(item.id, seller.id))!;
    expect(mine.moderation!.fixUntil).toBe(env.now() + 2 * 3_600_000);
    const old = mine.photos[0].split("/").pop()!;
    await data.resubmitHiddenItem(seller.id, item.id, input());
    expect(await data.getPhoto(old)).toBeNull();
    await data.reviewHiddenItem(S("user-support-1"), item.id, "remove");
    await data.handleReport(S("user-support-1"), await report(reporter.id, seller.id), "ban_user");
    await data.unbanUser(S("user-admin-1"), seller.id);
    const actions = (await env.pool.query(`select action from audit_log where target_id = any($1) order by created_at, action`, [[item.id, seller.id]])).rows.map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["item_removed", "user_banned", "user_unbanned"]));
    expect((await one(`select ends_at from sanctions where user_id = $1 and kind = 'ban'`, [seller.id])).ends_at.getTime()).toBe(env.now());
  });
});
