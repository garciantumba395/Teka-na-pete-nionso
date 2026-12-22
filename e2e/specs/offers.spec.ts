import type { Locator, Page } from "@playwright/test";
import { frenchLeftovers, setLang } from "../i18n-helpers";
import { apiCode, apiListing, apiOrder, expect, money, noHorizontalScroll, open, scan, test, uniqueTitle, type Actor } from "../support";

// ---- agent U : offres de prix (négociation)
type MakeActor = (n?: string) => Promise<Actor>;
const NIL = "00000000-0000-4000-8000-000000000000";

async function duo(makeActor: MakeActor, priceMinor = 10_000, currency: "USD" | "CDF" = "USD") {
  const seller = await makeActor("Vendeur Prix");
  const buyer = await makeActor("Acheteur Prix");
  const item = await apiListing(seller.request, { priceMinor, currency, title: uniqueTitle("Offre") });
  return { seller, buyer, item };
}
async function conversation(buyer: Actor, itemId: string): Promise<string> {
  return (await (await buyer.request.post("/api/v1/conversations", { data: { itemId } })).json()).conversation.id;
}
const propose = (a: Actor, conv: string, amountMinor: number, currency = "USD") => a.request.post(`/api/v1/conversations/${conv}/offers`, { data: { amountMinor, currency } });
const answer = (a: Actor, offerId: string, action: "accept" | "decline" | "withdraw") => a.request.post(`/api/v1/offers/${offerId}/${action}`, { data: {} });
const offerId = async (r: Awaited<ReturnType<typeof propose>>) => { expect(r.status(), await r.text()).toBe(201); return (await r.json()).message.offer.id as string; };
const bubble = (p: Page): Locator => p.getByTestId("offer").last();

test.describe("Offres de prix", () => {
  test("U-H1 parcours complet au clavier et à la souris : proposer depuis la fiche, accepter, commander, payer et remettre au prix négocié", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor);
    const p = buyer.page;
    await open(p, `/items/${item.id}`);
    await p.getByRole("button", { name: "Proposer un prix" }).click();
    await expect(p).toHaveURL(/\/inbox\/[0-9a-f-]{36}\?offer=1$/);
    const conv = p.url().split("/inbox/")[1].split("?")[0];
    const field = p.getByLabel("Ton prix en dollars");
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleDescription(/Prix affiché : 100.\$\. Propose entre 50.\$ et 99,99.\$\./);
    // hors bornes : erreur annoncée, rien n'est envoyé
    await field.fill("40");
    await p.keyboard.press("Enter");
    await expect(p.locator("#offer-err")).toHaveText(/Propose un prix entre/);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(p.getByTestId("offer")).toHaveCount(0);
    await field.fill("60");
    await p.keyboard.press("Enter");
    await expect(bubble(p)).toHaveAttribute("data-status", "pending");
    await expect(bubble(p)).toContainText("En attente");
    await expect(p.getByRole("button", { name: "Proposer un prix" })).toHaveCount(0); // une seule offre à la fois

    // vendeur : notification, liste des messages, puis acceptation
    const s = seller.page;
    await open(s, "/notifications");
    await expect(s.getByText("Nouvelle offre de prix")).toBeVisible();
    await open(s, "/inbox");
    await expect(s.getByText("Offre de prix")).toBeVisible();
    await open(s, `/inbox/${conv}`);
    await s.getByRole("button", { name: /^Accepter l'offre de 60/ }).click();
    await expect(bubble(s)).toHaveAttribute("data-status", "accepted");
    await expect(s.getByRole("button", { name: /l'offre de/ })).toHaveCount(0);

    // acheteur : la bulle se met à jour toute seule, puis la fiche affiche le prix convenu
    await expect(bubble(p)).toHaveAttribute("data-status", "accepted", { timeout: 15_000 });
    await bubble(p).getByRole("link", { name: "Commander à ce prix" }).click();
    await expect(p).toHaveURL(new RegExp(`/items/${item.id}$`));
    await expect(p.getByText(/Ton prix est accepté : 60.\$/)).toBeVisible();
    await p.getByRole("button", { name: /^Acheter · 63.\$/ }).click(); // 60 $ + 5 % de protection
    await expect(p).toHaveURL(/\/orders\/[0-9a-f-]{36}\/pay$/);
    const orderId = p.url().split("/")[4];
    expect(money(await p.locator("dd.total").innerText())).toBe("63 $");
    await p.getByRole("button", { name: /^Payer/ }).click();
    await expect(p.getByText("Paiement reçu").first()).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await seller.request.post(`/api/v1/orders/${orderId}/confirm-delivery`, { data: { code: await apiCode(buyer.request, orderId) } })).status()).toBe(200);
    await open(s, "/wallet");
    expect(money(await s.getByTestId("balance-USD").innerText())).toBe("60 $");
    // l'offre est consommée et mène à la commande ; le prix public n'a pas changé
    await open(p, `/inbox/${conv}`);
    await expect(bubble(p)).toHaveAttribute("data-status", "used");
    await expect(bubble(p).getByRole("link", { name: "Voir la commande" })).toHaveAttribute("href", `/orders/${orderId}`);
    expect((await (await buyer.request.get(`/api/v1/items/${item.id}`)).json()).item.priceMinor).toBe(10_000);
  });

  test("U-H2 le vendeur refuse, l'acheteur propose à nouveau puis retire son offre", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor);
    const conv = await conversation(buyer, item.id);
    await offerId(await propose(buyer, conv, 6000));
    await open(seller.page, `/inbox/${conv}`);
    await seller.page.getByRole("button", { name: /^Refuser l'offre de 60/ }).click();
    await expect(bubble(seller.page)).toHaveAttribute("data-status", "declined");
    const p = buyer.page;
    await open(p, `/inbox/${conv}`);
    await expect(bubble(p)).toContainText("Refusée");
    await p.getByRole("button", { name: "Proposer un prix" }).click();
    await expect(p.getByLabel("Ton prix en dollars")).toBeFocused();
    await p.getByRole("button", { name: "Annuler" }).click();
    await expect(p.getByRole("button", { name: "Proposer un prix" })).toBeFocused(); // le focus revient au bouton
    await p.getByRole("button", { name: "Proposer un prix" }).click();
    await p.getByLabel("Ton prix en dollars").fill("75,50");
    await p.getByRole("button", { name: "Envoyer l'offre" }).click();
    await expect(bubble(p)).toContainText("75,50");
    await p.getByRole("button", { name: "Retirer mon offre" }).click();
    await expect(bubble(p)).toHaveAttribute("data-status", "withdrawn");
    await expect(p.getByRole("button", { name: "Proposer un prix" })).toBeVisible();
  });

  test("U-H3 panier : la ligne négociée affiche le prix convenu et la commande du lot l'applique", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor);
    const other = await apiListing(seller.request, { priceMinor: 4000, title: uniqueTitle("Autre") });
    const conv = await conversation(buyer, item.id);
    expect((await answer(seller, await offerId(await propose(buyer, conv, 6000)), "accept")).status()).toBe(200);
    for (const id of [item.id, other.id]) expect((await buyer.request.post("/api/v1/cart", { data: { itemId: id } })).ok()).toBe(true);
    const p = buyer.page;
    await open(p, "/cart");
    await expect(p.getByText(/Prix convenu avec le vendeur \(prix affiché : 100.\$\)/)).toHaveCount(1);
    expect(money(await p.locator("dd.total").innerText())).toBe("105 $"); // 60 + 40 + 5 %
    await p.getByRole("button", { name: /^Commander le lot/ }).click();
    await p.getByRole("button", { name: "Confirmer la commande du lot" }).click();
    await expect(p).toHaveURL(/\/pay$/);
    expect(money(await p.locator("dd.total").innerText())).toBe("105 $");
  });

  test("U-E1 droits et règles par l'API : tiers, vendeur, bornes, doublon, prix envoyé par le client ignoré", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor);
    const tiers = await makeActor("Tiers Prix");
    const conv = await conversation(buyer, item.id);
    expect((await propose(tiers, conv, 6000)).status()).toBe(404);
    expect((await propose(tiers, "pas-un-id", 6000)).status()).toBe(404);
    expect((await propose(seller, conv, 6000)).status()).toBe(409);
    expect((await propose(buyer, conv, 10_000)).status()).toBe(422);
    expect((await propose(buyer, conv, 4999)).status()).toBe(422);
    expect((await buyer.request.post(`/api/v1/conversations/${conv}/offers`, { data: { amountMinor: 6000, currency: "USD", status: "accepted" } })).status()).toBe(422);
    const id = await offerId(await propose(buyer, conv, 6000));
    for (const a of ["accept", "decline", "withdraw"] as const) {
      expect((await answer(tiers, id, a)).status()).toBe(404);
      expect((await answer(seller, NIL, a)).status()).toBe(404);
    }
    expect((await answer(buyer, id, "accept")).status()).toBe(404); // l'acheteur n'accepte pas sa propre offre
    expect((await answer(seller, id, "accept")).status()).toBe(200);
    expect((await answer(seller, id, "accept")).status()).toBe(409);
    expect((await tiers.request.get(`/api/v1/conversations/${conv}`)).status()).toBe(404);
    // un tiers paie le prix affiché, même en citant l'offre ou un prix
    expect((await tiers.request.post("/api/v1/orders", { data: { itemIds: [item.id], deliveryMethod: "hand_delivery", offerIds: [id] } })).status()).toBe(409);
    const r = await tiers.request.post("/api/v1/orders", { data: { itemIds: [item.id], deliveryMethod: "hand_delivery", priceMinor: 1, itemsMinor: 1, totalMinor: 1 } });
    if (r.status() === 201) expect((await r.json()).order.totalMinor).toBe(10_500);
    else { expect(r.status()).toBe(422); await apiOrder(tiers.request, item.id); }
    // article réservé : plus d'offre ni de commande
    expect((await buyer.request.post("/api/v1/orders", { data: { itemIds: [item.id], deliveryMethod: "hand_delivery", offerIds: [id] } })).status()).toBe(409);
    await open(buyer.page, `/inbox/${conv}`);
    await expect(bubble(buyer.page)).toContainText("L'article n'est pas disponible en ce moment.");
    await expect(buyer.page.getByRole("link", { name: "Commander à ce prix" })).toHaveCount(0);
  });

  test("U-E2 limite de débit : la 7e offre de l'heure sur une même conversation est refusée", async ({ makeActor }) => {
    const { buyer, item } = await duo(makeActor);
    const conv = await conversation(buyer, item.id);
    for (let i = 0; i < 6; i++) expect((await answer(buyer, await offerId(await propose(buyer, conv, 6000 + i)), "withdraw")).status()).toBe(200);
    expect((await propose(buyer, conv, 7000)).status()).toBe(429);
  });

  test("U-I1 en anglais, en francs congolais : bulle, formulaire et fiche traduits", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor, 10_000_000, "CDF");
    const conv = await conversation(buyer, item.id);
    const p = buyer.page;
    await setLang(p, "en");
    await open(p, `/inbox/${conv}?offer=1`);
    await p.getByLabel("Your price in Congolese francs").fill("60000");
    await p.getByRole("button", { name: "Send offer" }).click();
    await expect(bubble(p)).toContainText("Waiting");
    await expect(bubble(p)).toContainText(/60,000/);
    const ignore = [new RegExp(item.title), /Vendeur Prix|Acheteur Prix/];
    expect(await frenchLeftovers(p, { ignore })).toEqual([]);
    await setLang(seller.page, "en");
    await open(seller.page, `/inbox/${conv}`);
    await seller.page.getByRole("button", { name: /^Accept the offer of/ }).click();
    await expect(bubble(seller.page)).toContainText("Accepted");
    await open(p, `/items/${item.id}`);
    await expect(p.getByText(/Your price was accepted/)).toBeVisible();
    await open(p, "/inbox");
    await expect(p.getByText("Price offer")).toBeVisible();
  });

  test("U-A1 accessibilité et largeur : formulaire en erreur, offre en attente (vendeur), offre acceptée, fiche", async ({ makeActor }) => {
    const { seller, buyer, item } = await duo(makeActor);
    const conv = await conversation(buyer, item.id);
    const p = buyer.page;
    const clean = async (page: Page) => { expect(await scan(page)).toEqual([]); expect(await noHorizontalScroll(page)).toBe(true); };
    await open(p, `/inbox/${conv}?offer=1`);
    await p.getByLabel("Ton prix en dollars").fill("1");
    await p.getByRole("button", { name: "Envoyer l'offre" }).click();
    await expect(p.locator("#offer-err")).toBeVisible();
    await clean(p);
    await p.screenshot({ path: test.info().outputPath("formulaire.png"), fullPage: true });
    const id = await offerId(await propose(buyer, conv, 6000));
    await open(seller.page, `/inbox/${conv}`);
    await expect(seller.page.getByRole("button", { name: /^Accepter/ })).toBeVisible();
    await clean(seller.page);
    await seller.page.screenshot({ path: test.info().outputPath("vendeur.png"), fullPage: true });
    expect((await answer(seller, id, "accept")).status()).toBe(200);
    await open(p, `/inbox/${conv}`);
    await expect(bubble(p)).toHaveAttribute("data-status", "accepted");
    await clean(p);
    await p.screenshot({ path: test.info().outputPath("acheteur.png"), fullPage: true });
    await open(p, `/items/${item.id}`);
    await clean(p);
    await p.screenshot({ path: test.info().outputPath("fiche.png"), fullPage: true });
  });
});
