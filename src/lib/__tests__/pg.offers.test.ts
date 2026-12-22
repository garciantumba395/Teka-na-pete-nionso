import { afterAll, describe, expect, it } from "vitest";
import { seedId as S } from "../data/ids";
import { protectionFee } from "../fees";
import type { AppError } from "../types";
import { endTestPool, makePgEnv, TEST_URL } from "./pg-env";

const suite = TEST_URL ? describe : describe.skip;
afterAll(endTestPool);

// ---- agent U : offres de prix sous concurrence. Chaque course est rejouée : sans les verrous (ou sans l'index), elle échoue.
suite("PostgreSQL : offres de prix sous concurrence", () => {
  const ROUNDS = 25;
  async function setup() {
    const env = await makePgEnv();
    const data = env.data;
    await data.requestOtp("0821000701");
    const buyer = (await data.verifyOtp("0821000701", "123456", "Acheteur Course")).user.id;
    const seller = S("user-marie");
    const scene = async (tag: string) => {
      const d = await data.createDraft(seller, { title: `Offre ${tag}`, description: "", categoryId: S("cat-robes"), condition: "good", priceMinor: 10_000, currency: "USD", areaId: S("area-com-gombe"), photos: ["data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ"] });
      const item = (await data.publishItem(seller, d.id)).id;
      const conv = (await data.startConversation(buyer, item)).id;
      const propose = (amountMinor = 6000) => data.proposeOffer(conv, buyer, { amountMinor, currency: "USD" as const });
      return { item, conv, propose };
    };
    const count = async (sql: string, args: unknown[]) => (await env.pool.query(`select count(*)::int as n from ${sql}`, args)).rows[0].n as number;
    return { env, data, buyer, seller, scene, count };
  }
  const split = (rs: PromiseSettledResult<unknown>[]) => ({
    ok: rs.filter((r) => r.status === "fulfilled").length,
    ko: rs.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => (r.reason as AppError).code),
  });

  it("plusieurs offres envoyées en même temps : une seule en attente, un seul message, une seule notification", async () => {
    const { scene, count } = await setup();
    for (let i = 0; i < ROUNDS; i++) {
      const s = await scene(`p${i}`);
      const r = split(await Promise.allSettled([s.propose(6000), s.propose(7000), s.propose(8000)]));
      expect(r, `tour ${i}`).toEqual({ ok: 1, ko: ["OFFER_PENDING", "OFFER_PENDING"] });
      expect(await count(`offers where conversation_id = $1`, [s.conv])).toBe(1);
      expect(await count(`messages where conversation_id = $1`, [s.conv])).toBe(1);
      expect(await count(`notifications where kind = 'offer_received' and payload->>'conversationId' = $1`, [s.conv])).toBe(1);
    }
  });

  it("deux acceptations simultanées, ou accepter contre refuser et retirer : un seul effet", async () => {
    const { data, seller, buyer, scene, count, env } = await setup();
    for (let i = 0; i < ROUNDS; i++) {
      const a = await scene(`a${i}`);
      const o = (await a.propose()).offer!.id;
      expect(split(await Promise.allSettled([data.acceptOffer(o, seller), data.acceptOffer(o, seller)])), `tour ${i}`).toEqual({ ok: 1, ko: ["INVALID_STATE"] });
      expect(await count(`notifications where kind = 'offer_accepted' and payload->>'conversationId' = $1`, [a.conv])).toBe(1);

      const b = await scene(`b${i}`);
      const p = (await b.propose()).offer!.id;
      const rs = await Promise.allSettled([data.acceptOffer(p, seller), data.declineOffer(p, seller), data.withdrawOffer(p, buyer)]);
      expect(split(rs), `tour ${i}`).toEqual({ ok: 1, ko: ["INVALID_STATE", "INVALID_STATE"] });
      const won = ["accepted", "declined", "withdrawn"][rs.findIndex((r) => r.status === "fulfilled")];
      expect((await env.pool.query(`select status from offers where id = $1`, [p])).rows[0].status).toBe(won);
      const kinds = (await env.pool.query(`select kind from notifications where kind <> 'offer_received' and kind like 'offer\\_%' and payload->>'conversationId' = $1`, [b.conv])).rows.map((r) => r.kind);
      expect(kinds).toEqual([`offer_${won}`]);
    }
  });

  it("deux commandes simultanées avec la même offre : une seule commande, au prix convenu, offre consommée une fois", async () => {
    const { data, seller, buyer, scene, env } = await setup();
    for (let i = 0; i < ROUNDS; i++) {
      const s = await scene(`o${i}`);
      const o = (await s.propose()).offer!.id;
      await data.acceptOffer(o, seller);
      const order = () => data.createOrder(buyer, { itemIds: [s.item], deliveryMethod: "hand_delivery", offerIds: [o] });
      expect(split(await Promise.allSettled([order(), order(), order()])), `tour ${i}`).toEqual({ ok: 1, ko: ["ITEM_UNAVAILABLE", "ITEM_UNAVAILABLE"] });
      const rows = (await env.pool.query(`select o.id, o.total_minor, oi.price_minor from orders o join order_items oi on oi.order_id = o.id where oi.item_id = $1`, [s.item])).rows;
      expect(rows).toHaveLength(1);
      expect([Number(rows[0].price_minor), Number(rows[0].total_minor)]).toEqual([6000, 6000 + protectionFee(6000, "USD")]);
      expect((await env.pool.query(`select order_id from offers where id = $1`, [o])).rows[0].order_id).toBe(rows[0].id);
    }
  });

  it("le vendeur accepte pendant que l'acheteur commande : prix convenu OU prix affiché, jamais un mélange, et aucun interblocage", async () => {
    const { data, seller, buyer, scene, env } = await setup();
    for (let i = 0; i < ROUNDS; i++) {
      const s = await scene(`m${i}`);
      const o = (await s.propose()).offer!.id;
      const [acc, ord] = await Promise.allSettled([data.acceptOffer(o, seller), data.createOrder(buyer, { itemIds: [s.item], deliveryMethod: "hand_delivery" })]);
      expect(ord.status, `tour ${i}`).toBe("fulfilled");
      const row = (await env.pool.query(`select o.items_minor, oi.price_minor, f.order_id, f.status from orders o join order_items oi on oi.order_id = o.id join offers f on f.id = $2 where oi.item_id = $1`, [s.item, o])).rows[0];
      expect(Number(row.items_minor)).toBe(Number(row.price_minor));
      if (acc.status === "fulfilled") expect([Number(row.price_minor), !!row.order_id]).toEqual([6000, true]);
      else {
        expect((acc.reason as AppError).code).toBe("ITEM_UNAVAILABLE");
        expect([Number(row.price_minor), row.order_id, row.status]).toEqual([10_000, null, "pending"]);
      }
    }
  });

  it("les réglages offer_* de la table settings sont appliqués", async () => {
    const { data, seller, scene, env } = await setup();
    await env.pool.query(`update settings set value = '8000' where key = 'offer_min_pct_bps'`);
    await env.pool.query(`update settings set value = '2' where key = 'offer_pending_hours'`);
    await env.pool.query(`update settings set value = '3' where key = 'offer_accepted_hours'`);
    const s = await scene("réglages");
    await expect(s.propose(7999)).rejects.toMatchObject({ code: "VALIDATION", message: "Ton offre est trop basse : propose au moins 80 % du prix affiché." });
    const o = (await s.propose(8000)).offer!;
    expect(o.expiresAt - env.now()).toBe(2 * 3_600_000);
    expect((await data.acceptOffer(o.id, seller)).expiresAt - env.now()).toBe(3 * 3_600_000);
  });
});
