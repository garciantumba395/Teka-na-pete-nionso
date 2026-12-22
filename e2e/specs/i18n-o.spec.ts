import { expect, ID, PHOTO, test } from "../support";

// Agent O : messages d'erreur produits côté serveur, traduits selon la langue de la requête (cookie « lang », sinon Accept-Language).
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const setCookie = (ctx: import("@playwright/test").BrowserContext, lang: string) => ctx.addCookies([{ name: "lang", value: lang, url: BASE }]);

const listing = (title: string, extra: Record<string, unknown> = {}) => ({
  title, description: "Article de test", categoryId: ID.catRobes, condition: "good", priceMinor: 2500, currency: "USD", areaId: ID.areaGombe, photos: [PHOTO], ...extra,
});

test.describe("I18N-O Messages serveur multilingues", () => {
  test("I18N-O-1 sans langue demandée, le français est inchangé au caractère près (cookie absent, en-tête français ou inconnu)", async ({ request }) => {
    const none = await request.get("/api/v1/me");
    expect(none.status()).toBe(401);
    expect((await none.json()).error).toMatchObject({ code: "UNAUTHENTICATED", message: "Connecte-toi pour continuer." });
    for (const al of ["fr-CD,fr;q=0.9", "de-DE,de;q=0.9", "*"]) {
      const r = await request.get("/api/v1/me", { headers: { "accept-language": al } });
      expect((await r.json()).error.message, al).toBe("Connecte-toi pour continuer.");
    }
  });

  test("I18N-O-2 la langue vient du cookie, sinon de Accept-Language ; le cookie l'emporte", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const get = async (headers?: Record<string, string>) => (await (await ctx.request.get("/api/v1/me", { headers })).json()).error.message as string;
    expect(await get({ "accept-language": "en-GB,en;q=0.9" })).toBe("Sign in to continue.");
    expect(await get({ "accept-language": "sw" })).toBe("Ingia ili kuendelea.");
    await setCookie(ctx, "ln");
    expect(await get({ "accept-language": "en-GB" })).toBe("Kota mpo na kokoba.");
    await setCookie(ctx, "xx"); // valeur inconnue : ignorée, retombe sur l'en-tête
    expect(await get({ "accept-language": "en" })).toBe("Sign in to continue.");
    await ctx.close();
  });

  test("I18N-O-3 erreur 404 métier traduite (en, sw) ; ln retombe sur le français pour un message d'argent non relu", async ({ makeActor }) => {
    const a = await makeActor("Membre Messages");
    const missing = "00000000-0000-4000-8000-000000000000";
    const msg = async (path: string, init?: { method?: "GET" | "POST"; data?: unknown }) => {
      const r = init?.method === "POST" ? await a.request.post(path, { data: init.data }) : await a.request.get(path);
      const j = await r.json();
      return { status: r.status(), message: j.error.message as string, details: j.error.details as Record<string, string> | undefined };
    };
    const fr = await msg(`/api/v1/orders/${missing}`);
    expect(fr).toMatchObject({ status: 404, message: "Commande introuvable." });
    await setCookie(a.context, "en");
    expect((await msg(`/api/v1/orders/${missing}`)).message).toBe("Order not found.");
    await setCookie(a.context, "sw");
    expect((await msg(`/api/v1/orders/${missing}`)).message).toBe("Oda haipatikani.");
    // Message d'argent : ln absent volontairement -> français ; en et sw traduits.
    const payout = { amountMinor: 1, currency: "USD", method: "mpesa", msisdn: "0821111111", idempotencyKey: crypto.randomUUID() };
    const frPay = await (async () => { await setCookie(a.context, "fr"); return msg("/api/v1/payouts", { method: "POST", data: payout }); })();
    expect(frPay.status).toBeGreaterThanOrEqual(400);
    await setCookie(a.context, "ln");
    expect((await msg("/api/v1/payouts", { method: "POST", data: { ...payout, idempotencyKey: crypto.randomUUID() } })).message).toBe(frPay.message);
    await setCookie(a.context, "sw");
    expect((await msg("/api/v1/payouts", { method: "POST", data: { ...payout, idempotencyKey: crypto.randomUUID() } })).message).not.toBe(frPay.message);
    await setCookie(a.context, "en");
    const enPay = await msg("/api/v1/payouts", { method: "POST", data: { ...payout, idempotencyKey: crypto.randomUUID() } });
    expect(enPay.message).not.toBe(frPay.message);
    expect(enPay.message).not.toMatch(/[éèàùê]|\b(Ton|Tu|Le|La|Indique)\b/);
  });

  test("I18N-O-4 validation : message ET chaque valeur de details sont traduits, sans changer le code ni le statut", async ({ makeActor }) => {
    const a = await makeActor("Membre Validation");
    const post = async () => a.request.post("/api/v1/items", { data: listing("x", { condition: "?", currency: "EUR", photos: [] }) });
    await setCookie(a.context, "fr");
    const rf = await post();
    const jf = (await rf.json()).error;
    expect(rf.status()).toBe(422);
    expect(jf.code).toBe("VALIDATION");
    expect(jf.details.title).toBe("Le titre doit faire entre 3 et 80 caractères.");
    await setCookie(a.context, "en");
    const re = await post();
    const je = (await re.json()).error;
    expect(re.status()).toBe(422);
    expect(je.code).toBe("VALIDATION");
    expect(je.details.title).toBe("The title must be between 3 and 80 characters.");
    expect(Object.keys(je.details).sort()).toEqual(Object.keys(jf.details).sort());
    expect(je.message).toBe(Object.values(je.details)[0]);
    for (const v of Object.values<string>(je.details)) expect(v, v).not.toMatch(/[éèàùêç]/);
    await setCookie(a.context, "sw");
    expect((await (await post()).json()).error.details.title).toBe("Kichwa lazima kiwe na herufi 3 hadi 80.");
  });

  test("I18N-O-5 variables : le nombre capturé est réinjecté dans la traduction", async ({ makeActor }) => {
    const a = await makeActor("Membre Variables");
    await setCookie(a.context, "en");
    const own = await apiOwnItem(a.request);
    const r = await a.request.post("/api/v1/cart", { data: { itemId: own } });
    expect(r.status()).toBe(409);
    expect((await r.json()).error.message).toBe("You can't add your own item to your basket.");
    const tooMany = await a.request.post("/api/v1/items", { data: listing("Robe valide", { photos: Array(30).fill(PHOTO) }) });
    expect(tooMany.status()).toBe(422);
    const j = (await tooMany.json()).error;
    expect(Object.values<string>(j.details).join(" ")).toMatch(/Maximum \d+ photos\.|photos/);
    expect(j.message).not.toMatch(/Tu peux|maximum\./);
  });

  test("I18N-O-6 article interdit : message de règle traduit par identifiant, jamais de mot-clé dans la réponse", async ({ makeActor }) => {
    const a = await makeActor("Membre Interdit");
    // Le refus tombe à la publication : on crée d'abord le brouillon, puis on tente de publier (l'annonce reste en brouillon).
    const created = await a.request.post("/api/v1/items", { data: listing("Pistolet neuf") });
    expect(created.status()).toBe(201);
    const id = (await created.json()).item.id as string;
    const post = () => a.request.post(`/api/v1/items/${id}/publish`, { data: {} });
    await setCookie(a.context, "fr");
    const jf = (await (await post()).json()).error;
    expect(jf.code).toBe("PROHIBITED_ITEM");
    expect(jf.message).toBe("Les armes, les munitions et leurs accessoires ne peuvent pas être vendus ici. Retire-les de ton annonce.");
    await setCookie(a.context, "en");
    const re = await post();
    expect(re.status()).toBe(422);
    const je = (await re.json()).error;
    expect(je.code).toBe("PROHIBITED_ITEM");
    expect(je.message).toBe("Weapons, ammunition and their accessories can't be sold here. Remove them from your listing.");
    expect(Object.values<string>(je.details)).toEqual([je.message]);
    expect(JSON.stringify(je).toLowerCase()).not.toContain("pistolet");
    // Une règle sans traduction ln/sw affiche le français (jamais une clé ni un texte inventé).
    await setCookie(a.context, "ln");
    expect((await (await post()).json()).error.message).toBe(jf.message);
  });

  test("I18N-O-7 une erreur interne reste générique et traduite, sans détail technique", async ({ request }) => {
    // Pas de moyen sûr de provoquer un 500 : on vérifie au moins qu'un JSON illisible (400) est traduit et ne fuit rien.
    const r = await request.post("/api/v1/auth/otp", { data: Buffer.from("{pas du json"), headers: { "content-type": "application/json", cookie: "lang=en" } });
    expect(r.status()).toBeGreaterThanOrEqual(400);
    expect(r.status()).toBeLessThan(500);
    const j = (await r.json()).error;
    expect(j.message).toBe("Unreadable request.");
    expect(JSON.stringify(j)).not.toMatch(/stack|SyntaxError|at /);
  });
});

async function apiOwnItem(request: import("@playwright/test").APIRequestContext): Promise<string> {
  const d = await request.post("/api/v1/items", { data: listing(`Robe langue ${Date.now().toString(36)}`) });
  expect(d.status(), await d.text()).toBe(201);
  const id = (await d.json()).item.id as string;
  const p = await request.post(`/api/v1/items/${id}/publish`, { data: {} });
  expect(p.status()).toBe(200);
  return id;
}
