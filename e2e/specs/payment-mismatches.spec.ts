import { adminPhone, apiComplete, apiListing, apiOrder, apiPay, expect, moderatorPhone, money, open, posted, scan, staffPhone, test, uniqueTitle } from "../support";

// Écarts de paiement : le numéro « …9099 » fait annoncer au fournisseur factice 1 $ de moins que le montant demandé.
const WRONG = "0821009099";

test.describe("Écarts de paiement (assistance)", () => {
  test("PM-H1 paiement : l'écart apparaît, la saisie est contrôlée, la décision est enregistrée une seule fois", async ({ makeActor }) => {
    const seller = await makeActor("Vendeuse écart");
    const buyer = await makeActor("Acheteur écart");
    const staff = await makeActor("Assistance écart", staffPhone());
    const item = await apiListing(seller.request, { title: uniqueTitle("Écart"), priceMinor: 2500 });
    const orderId = await apiOrder(buyer.request, item.id);
    expect((await apiPay(buyer.request, orderId, WRONG)).status()).toBe(202);
    await expect.poll(async () => (await (await buyer.request.get(`/api/v1/orders/${orderId}/payment`)).json()).payment?.failureCode, { timeout: 10_000 }).toBe("AMOUNT_MISMATCH");

    await open(staff.page, "/staff");
    await staff.page.getByRole("link", { name: /Écarts de paiement à vérifier \(\d+\)/ }).click();
    const card = staff.page.getByTestId("mismatch").filter({ hasText: item.title });
    await expect(card).toHaveCount(1);
    const text = money(await card.innerText());
    expect(text).toContain("Paiement de Acheteur écart");
    expect(text).toMatch(/Montant attendu\s+26,25 \$/);
    expect(text).toMatch(/Montant annoncé\s+25,25 \$/);

    // sans choix, puis sans justification : message, rien n'est envoyé
    const close = card.getByRole("button", { name: "Clôturer l'écart" });
    await close.click();
    await expect(card.getByRole("alert")).toHaveText("Choisis une décision.");
    await card.getByRole("radio", { name: /remboursée à l'acheteur/ }).check();
    await close.click();
    await expect(card.getByRole("alert")).toHaveText("Indique ce que tu as vérifié (5 à 500 caractères).");
    await card.getByLabel("Ce que tu as vérifié").fill("Remboursé chez le fournisseur, n° 778");
    await close.click();
    const dialog = card.getByRole("alertdialog");
    await expect(dialog).toContainText("C'est définitif");
    const issues = (await scan(staff.page)).filter((i) => i.impact === "serious" || i.impact === "critical");
    expect(issues, JSON.stringify(issues)).toEqual([]);
    const targetId = await card.getAttribute("data-target-id");
    const id = ((await (await staff.request.get("/api/v1/staff/payment-mismatches")).json()).open as { id: string; targetId: string }[]).find((m) => m.targetId === targetId)!.id;
    await dialog.getByRole("button", { name: "Oui, clôturer" }).click();
    await expect(card).toHaveCount(0);
    await expect(staff.page.locator(`[data-testid="mismatch-closed"][data-target-id="${targetId}"]`)).toContainText("n° 778");
    await expect(posted(staff.page, "Remboursé chez le fournisseur, n° 778")).toHaveCount(1);
    const again = await staff.request.post(`/api/v1/staff/payment-mismatches/${id}/resolve`, { data: { outcome: "refunded", note: "Encore une fois" } });
    expect(again.status()).toBe(409);
  });

  test("PM-H2 retrait bloqué : « non versé » rend le montant et les frais au membre", async ({ makeActor }) => {
    const seller = await makeActor("Vendeuse retrait");
    const buyer = await makeActor("Acheteur retrait");
    const admin = await makeActor("Admin écart", adminPhone());
    const item = await apiListing(seller.request, { priceMinor: 5000 });
    await apiComplete(buyer.request, seller.request, item.id);
    const balance = async () => (await (await seller.request.get("/api/v1/wallet")).json()).wallet.balances[0].availableMinor as number;
    const before = await balance();
    const p = await seller.request.post("/api/v1/payouts", { data: { amountMinor: 2000, currency: "USD", method: "mpesa", msisdn: WRONG, idempotencyKey: `ecart-${Date.now()}` } });
    const payoutId = (await p.json()).payout.id as string;
    expect(await balance()).toBeLessThan(before);
    await expect.poll(async () => ((await (await admin.request.get("/api/v1/staff/payment-mismatches")).json()).open as { targetId: string }[]).some((m) => m.targetId === payoutId), { timeout: 10_000 }).toBe(true);
    await open(admin.page, "/staff/payment-mismatches");
    const card = admin.page.locator(`[data-testid="mismatch"][data-target-id="${payoutId}"]`);
    await card.getByRole("radio", { name: /Retrait non versé/ }).check();
    await card.getByLabel("Ce que tu as vérifié").fill("Somme revenue chez le fournisseur");
    await card.getByRole("button", { name: "Clôturer l'écart" }).click();
    await card.getByRole("button", { name: "Oui, clôturer" }).click();
    await expect(card).toHaveCount(0);
    expect(await balance()).toBe(before);
  });

  test("PM-H3 retrait de 100 $ : une personne propose, ne peut pas confirmer ; une autre refuse, puis confirme", async ({ makeActor }) => {
    const seller = await makeActor("Vendeuse double");
    const buyer = await makeActor("Acheteur double");
    const first = await makeActor("Assistance propose", staffPhone());
    const second = await makeActor("Admin confirme", adminPhone());
    const item = await apiListing(seller.request, { priceMinor: 15_000 });
    await apiComplete(buyer.request, seller.request, item.id);
    const balance = async () => (await (await seller.request.get("/api/v1/wallet")).json()).wallet.balances[0].availableMinor as number;
    const before = await balance();
    const p = await seller.request.post("/api/v1/payouts", { data: { amountMinor: 10_000, currency: "USD", method: "mpesa", msisdn: WRONG, idempotencyKey: `double-${Date.now()}` } });
    const payoutId = (await p.json()).payout.id as string;
    const blocked = await balance();
    type M = { id: string; targetId: string };
    let id = "";
    await expect.poll(async () => { id = ((await (await first.request.get("/api/v1/staff/payment-mismatches")).json()).open as M[]).find((m) => m.targetId === payoutId)?.id ?? ""; return id; }, { timeout: 10_000 }).not.toBe("");
    const card = (a: typeof first) => a.page.locator(`[data-testid="mismatch"][data-target-id="${payoutId}"]`);
    const graves = async (a: typeof first) => (await scan(a.page)).filter((i) => i.impact === "serious" || i.impact === "critical");
    const propose = async (note: string) => {
      await open(first.page, "/staff/payment-mismatches");
      await card(first).getByRole("radio", { name: /Retrait non versé/ }).check();
      await card(first).getByLabel("Ce que tu as vérifié").fill(note);
      await card(first).getByRole("button", { name: "Proposer la décision" }).click();
      await card(first).getByRole("button", { name: "Oui, proposer" }).click();
      await expect(card(first)).toContainText("une autre personne de l'assistance doit la confirmer");
    };

    await propose("Rien versé, dossier 12");
    await expect(card(first).getByRole("button", { name: "Confirmer la décision" })).toHaveCount(0);
    expect((await first.request.post(`/api/v1/staff/payment-mismatches/${id}/review`, { data: { action: "confirm", outcome: "payout_failed" } })).status()).toBe(409);
    expect(await balance()).toBe(blocked);
    expect(await graves(first)).toEqual([]);

    await open(second.page, "/staff/payment-mismatches");
    await expect(card(second)).toContainText("Rien versé, dossier 12");
    await card(second).getByRole("button", { name: "Refuser" }).click();
    await card(second).getByRole("button", { name: "Envoyer le refus" }).click();
    await expect(card(second).getByRole("alert")).toBeVisible();
    await card(second).getByLabel("Motif").fill("Joindre le relevé");
    expect(await graves(second)).toEqual([]);
    await card(second).getByRole("button", { name: "Envoyer le refus" }).click();
    await expect(card(second)).toContainText(/refusée ou retirée par .* : Joindre le relevé/);
    expect(await balance()).toBe(blocked);

    await propose("Relevé joint, dossier 12");
    await open(second.page, "/staff/payment-mismatches");
    await card(second).getByRole("button", { name: "Confirmer la décision" }).click();
    expect(await graves(second)).toEqual([]);
    await card(second).getByRole("button", { name: "Oui, confirmer" }).click();
    await expect(card(second)).toHaveCount(0);
    await expect(second.page.locator(`[data-testid="mismatch-closed"][data-target-id="${payoutId}"]`)).toContainText("Proposé par");
    expect(await balance()).toBe(before);
  });

  test("PM-N1 membre et modération : page et API introuvables ; saisie invalide refusée", async ({ makeActor }) => {
    const member = await makeActor("Membre curieux");
    const mod = await makeActor("Modération écart", moderatorPhone());
    const staff = await makeActor("Assistance saisie", staffPhone());
    const url = "/api/v1/staff/payment-mismatches";
    const none = "00000000-0000-4000-8000-000000000000";
    for (const a of [member, mod]) {
      expect((await a.request.get(url)).status()).toBe(404);
      expect((await a.request.post(`${url}/${none}/resolve`, { data: { outcome: "refunded", note: "Tentative" } })).status()).toBe(404);
      expect((await a.page.goto("/staff/payment-mismatches"))?.status()).toBe(404);
    }
    await open(mod.page, "/staff");
    await expect(mod.page.getByRole("link", { name: /Écarts de paiement/ })).toHaveCount(0);
    expect((await staff.request.post(`${url}/${none}/resolve`, { data: { outcome: "refunded", note: "ab" } })).status()).toBe(422);
    expect((await member.request.post(`${url}/${none}/review`, { data: { action: "reject", note: "Tentative" } })).status()).toBe(404);
    expect((await staff.request.post(`${url}/${none}/review`, { data: { action: "confirm" } })).status()).toBe(422);
    expect((await staff.request.post(`${url}/${none}/resolve`, { data: { outcome: "autre", note: "Une note" } })).status()).toBe(422);
    expect((await staff.request.post(`${url}/${none}/resolve`, { data: { outcome: "refunded", note: "Une note" } })).status()).toBe(404);
  });
});
