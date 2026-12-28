import { adminPhone, apiListing, apiOrder, apiPay, expect, moderatorPhone, money, open, scan, staffPhone, test, uniqueTitle, type Actor } from "../support";

// Remboursements : le numéro « …8099 » paie normalement, puis le fournisseur factice refuse le remboursement deux fois avant de l'accepter.
const REFUSED = "0821008099";
type MakeActor = (name: string, phone?: string) => Promise<Actor>;

async function refusedRefund(makeActor: MakeActor, tag: string, priceMinor = 2500) {
  const seller = await makeActor(`Vendeuse ${tag}`);
  const buyer = await makeActor(`Acheteur ${tag}`);
  const item = await apiListing(seller.request, { title: uniqueTitle("Remb"), priceMinor });
  const orderId = await apiOrder(buyer.request, item.id);
  expect((await apiPay(buyer.request, orderId, REFUSED)).status()).toBe(202);
  await expect.poll(async () => (await (await buyer.request.get(`/api/v1/orders/${orderId}/payment`)).json()).payment?.status, { timeout: 10_000 }).toBe("succeeded");
  expect((await seller.request.post(`/api/v1/orders/${orderId}/cancel`)).ok()).toBe(true);
  return { orderId, item };
}
const graves = async (a: Actor) => (await scan(a.page)).filter((i) => i.impact === "serious" || i.impact === "critical");
const card = (a: Actor, orderId: string, closed = false) => a.page.locator(`[data-testid="refund${closed ? "-closed" : ""}"][data-order-id="${orderId}"]`);

test.describe("Remboursements refusés (assistance)", () => {
  test("RF-H1 relance : encore refusée, puis acceptée", async ({ makeActor }) => {
    const staff = await makeActor("Assistance relance", staffPhone());
    const { orderId, item } = await refusedRefund(makeActor, "relance");
    await open(staff.page, "/staff");
    await staff.page.getByRole("link", { name: /Remboursements à relancer \(\d+\)/ }).click();
    const c = card(staff, orderId);
    await expect(c).toContainText(item.title);
    const text = money(await c.innerText());
    expect(text).toContain("Remboursement de Acheteur relance");
    expect(text).toMatch(/Montant à rembourser\s+26,25 \$/);
    expect(text).toContain("Refusé par le fournisseur (INSUFFICIENT_FLOAT)");
    expect(await graves(staff)).toEqual([]);

    await c.getByRole("button", { name: "Relancer maintenant" }).click();
    expect(await graves(staff)).toEqual([]);
    await c.getByRole("button", { name: "Oui, relancer" }).click();
    await expect(c.getByRole("alert")).toHaveText("Le remboursement n'est toujours pas passé.");
    await expect(c.locator("dd").nth(2)).toHaveText("2");

    await c.getByRole("button", { name: "Relancer maintenant" }).click();
    await c.getByRole("button", { name: "Oui, relancer" }).click();
    await expect(c).toHaveCount(0);
    await expect(card(staff, orderId, true)).toContainText("Accepté par le fournisseur au bout de 3 envois");
  });

  test("RF-H2 remboursé à la main : justification obligatoire, confirmation, une seule fois", async ({ makeActor }) => {
    const staff = await makeActor("Assistance main", staffPhone());
    const { orderId } = await refusedRefund(makeActor, "main");
    const id = ((await (await staff.request.get("/api/v1/staff/refunds")).json()).open as { id: string; orderId: string }[]).find((r) => r.orderId === orderId)!.id;
    await open(staff.page, "/staff/refunds");
    const c = card(staff, orderId);
    await c.getByRole("button", { name: "Déjà remboursé à la main" }).click();
    await c.getByRole("button", { name: "Noter le remboursement" }).click();
    await expect(c.getByRole("alert")).toHaveText("Indique ce que tu as vérifié (5 à 500 caractères).");
    expect(await graves(staff)).toEqual([]);
    await c.getByLabel("Ce que tu as vérifié").fill("Transfert n° 4410");
    await c.getByRole("button", { name: "Noter le remboursement" }).click();
    await expect(c.getByRole("alertdialog")).toContainText("cet écran ne verse rien");
    await c.getByRole("button", { name: "Oui, c'est remboursé" }).click();
    await expect(c).toHaveCount(0);
    await expect(card(staff, orderId, true)).toContainText("Transfert n° 4410");
    expect((await staff.request.post(`/api/v1/staff/refunds/${id}/retry`, { data: {} })).status()).toBe(409);
    expect((await staff.request.post(`/api/v1/staff/refunds/${id}/settle`, { data: { note: "Encore une fois" } })).status()).toBe(409);
  });

  test("RF-H3 à partir de 100 $ : une personne propose, ne peut pas confirmer ; une autre refuse, puis confirme", async ({ makeActor }) => {
    const first = await makeActor("Assistance propose remb", staffPhone());
    const second = await makeActor("Admin confirme remb", adminPhone());
    const { orderId } = await refusedRefund(makeActor, "double remb", 15_000);
    const propose = async (note: string) => {
      await open(first.page, "/staff/refunds");
      const c = card(first, orderId);
      await c.getByRole("button", { name: "Déjà remboursé à la main" }).click();
      await c.getByLabel("Ce que tu as vérifié").fill(note);
      await c.getByRole("button", { name: "Proposer la décision" }).click();
      await expect(c.getByRole("alertdialog")).toContainText("Les relances s'arrêtent");
      await c.getByRole("button", { name: "Oui, proposer" }).click();
      await expect(c).toContainText("une autre personne de l'assistance doit la confirmer");
    };
    await propose("Transfert n° 81");
    const c1 = card(first, orderId);
    await expect(c1.getByRole("button", { name: "Confirmer la décision" })).toHaveCount(0);
    await expect(c1.getByRole("button", { name: "Relancer maintenant" })).toHaveCount(0);
    await expect(c1).toContainText("En pause : décision à confirmer");
    expect(await graves(first)).toEqual([]);
    const r = ((await (await first.request.get("/api/v1/staff/refunds")).json()).open as { id: string; orderId: string; proposal: { at: number } }[]).find((x) => x.orderId === orderId)!;
    expect((await first.request.post(`/api/v1/staff/refunds/${r.id}/review`, { data: { action: "confirm", proposedAt: r.proposal.at } })).status()).toBe(409);
    expect((await second.request.post(`/api/v1/staff/refunds/${r.id}/retry`, { data: {} })).status()).toBe(409);

    await open(second.page, "/staff/refunds");
    const c2 = card(second, orderId);
    await c2.getByRole("button", { name: "Refuser" }).click();
    await c2.getByLabel("Motif").fill("Joindre le reçu");
    await c2.getByRole("button", { name: "Envoyer le refus" }).click();
    await expect(c2).toContainText(/refusée ou retirée par .* : Joindre le reçu/);
    await expect(c2).toContainText("Vérifie chez lui avant de relancer");
    expect(await graves(second)).toEqual([]);

    await propose("Reçu joint, transfert n° 81");
    await open(second.page, "/staff/refunds");
    await c2.getByRole("button", { name: "Confirmer la décision" }).click();
    await c2.getByRole("button", { name: "Oui, confirmer" }).click();
    await expect(c2).toHaveCount(0);
    await expect(card(second, orderId, true)).toContainText("Proposé par");
  });

  test("RF-N1 membre et modération : page et API introuvables ; saisie invalide refusée", async ({ makeActor }) => {
    const member = await makeActor("Membre remb");
    const mod = await makeActor("Modération remb", moderatorPhone());
    const staff = await makeActor("Assistance saisie remb", staffPhone());
    const url = "/api/v1/staff/refunds";
    const none = "00000000-0000-4000-8000-000000000000";
    for (const a of [member, mod]) {
      expect((await a.request.get(url)).status()).toBe(404);
      expect((await a.request.post(`${url}/${none}/retry`, { data: {} })).status()).toBe(404);
      expect((await a.request.post(`${url}/${none}/settle`, { data: { note: "Tentative" } })).status()).toBe(404);
      expect((await a.page.goto("/staff/refunds"))?.status()).toBe(404);
    }
    expect((await member.request.post(`${url}/${none}/review`, { data: { action: "reject", note: "Tentative" } })).status()).toBe(404);
    expect((await staff.request.post(`${url}/${none}/review`, { data: { action: "confirm" } })).status()).toBe(422);
    await open(mod.page, "/staff");
    await expect(mod.page.getByRole("link", { name: /Remboursements/ })).toHaveCount(0);
    expect((await staff.request.post(`${url}/${none}/settle`, { data: { note: "ab" } })).status()).toBe(422);
    expect((await staff.request.post(`${url}/${none}/retry`, { data: {} })).status()).toBe(404);
  });
});
