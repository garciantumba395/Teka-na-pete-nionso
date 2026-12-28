import { frenchLeftovers, setLang } from "../i18n-helpers";
import {
  CRON_SECRET, OTP, PHOTO, adminPhone, alerts, apiBuyAndPay, apiComplete, apiListing, expect, file, jpegBuffer, moderatorPhone, money, noHorizontalScroll,
  open, orderStatus, scan, staffPhone, test, uniqueTitle, type Actor,
} from "../support";

type Make = (n?: string, p?: string) => Promise<Actor>;

const report = async (by: Actor, targetType: "item" | "user", targetId: string, reason = "scam", details = "") => {
  const r = await by.request.post("/api/v1/reports", { data: { targetType, targetId, reason, details } });
  expect(r.status()).toBe(201);
  return (await r.json()).report.id as string;
};
const act = (staff: Actor, reportId: string, action: string) => staff.request.post(`/api/v1/staff/reports/${reportId}`, { data: { action } });
const itemOf = async (a: Actor, id: string) => (await (await a.request.get(`/api/v1/items/${id}`)).json()).item;
const kinds = async (a: Actor, kind: string) => ((await (await a.request.get("/api/v1/notifications")).json()).notifications as { kind: string; body: string }[]).filter((n) => n.kind === kind);
const job = (a: Actor, asOf?: Date) => a.request.post(`/api/internal/jobs/remove_expired_hidden_listings${asOf ? `?asOf=${asOf.getTime()}` : ""}`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
const uniqueName = (base: string) => uniqueTitle(base);

async function hiddenItem(makeActor: Make, details = "") {
  const seller = await makeActor("Vendeur Masqué MP");
  const reporter = await makeActor("Signaleur MP");
  const moderator = await makeActor("Modération MP", moderatorPhone());
  const item = await apiListing(seller.request);
  expect((await act(moderator, await report(reporter, "item", item.id, "counterfeit", details), "hide_item")).status()).toBe(200);
  return { seller, reporter, moderator, item };
}

test.describe("Modération et preuves", () => {
  test("MP-1 blocage permanent : confirmation, sessions coupées, reconnexion refusée, acheteur remboursé, solde dû, déblocage par l'admin", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const name = uniqueName("Vendeur");
    const seller = await makeActor(name);
    const buyer = await makeActor("Acheteur MP");
    const sold = await apiListing(seller.request);
    await apiComplete(buyer.request, seller.request, sold.id); // 25 $ sur le solde du vendeur
    const paidItem = await apiListing(seller.request);
    const paid = await apiBuyAndPay(buyer.request, paidItem.id);
    const live = await apiListing(seller.request);
    await report(buyer, "user", seller.userId, "scam", "Il propose de payer autrement.");

    const staff = await makeActor("Assistance MP", staffPhone());
    await open(staff.page, "/staff");
    const card = staff.page.getByRole("listitem").filter({ hasText: name });
    await card.getByRole("button", { name: "Bloquer définitivement" }).click();
    const dialog = card.getByRole("alertdialog");
    await expect(dialog).toContainText("Son solde lui reste dû");
    await expect(dialog.getByRole("button", { name: "Non, revenir" })).toBeFocused();
    expect(await scan(staff.page)).toEqual([]);
    await dialog.getByRole("button", { name: "Non, revenir" }).click(); // renoncer ne fait rien
    expect((await seller.request.get("/api/v1/conversations")).status()).toBe(200);
    await card.getByRole("button", { name: "Bloquer définitivement" }).click();
    await card.getByRole("button", { name: "Oui, bloquer" }).click();
    await expect(staff.page.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);

    // effets
    expect((await seller.request.get("/api/v1/conversations")).status()).toBe(401);
    expect((await buyer.request.get(`/api/v1/items/${live.id}`)).status()).toBe(404);
    expect(await orderStatus(buyer.request, paid)).toBe("cancelled");
    expect((await kinds(buyer, "order_cancelled")).some((n) => n.body.includes("Tu es remboursé"))).toBe(true);
    expect((await buyer.request.get(`/api/v1/items/${paidItem.id}`)).status()).toBe(404); // jamais remis en vente

    // reconnexion par l'écran : message clair
    await seller.page.context().clearCookies();
    await open(seller.page, "/signin");
    await seller.page.keyboard.type(seller.phone);
    await seller.page.keyboard.press("Enter");
    await seller.page.getByText("Code reçu par SMS").waitFor();
    await seller.page.keyboard.type(OTP, { delay: 30 });
    await expect(alerts(seller.page).filter({ hasText: "bloqué définitivement" })).toContainText("il te reste dû");
    expect((await seller.request.get("/api/v1/conversations")).status()).toBe(401);

    // l'assistance voit le solde dû, sans pouvoir débloquer ; l'admin débloque
    await open(staff.page, "/staff/banned");
    const row = staff.page.getByRole("listitem").filter({ hasText: name });
    expect(money(await row.innerText())).toContain("Solde dû : 25 $");
    await expect(row.getByRole("button")).toHaveCount(0);
    expect((await staff.request.post(`/api/v1/staff/members/${seller.userId}/unban`, { data: {} })).status()).toBe(404);
    expect(await noHorizontalScroll(staff.page)).toBe(true);
    const admin = await makeActor("Admin MP", adminPhone());
    await open(admin.page, "/staff/banned");
    expect(await scan(admin.page)).toEqual([]);
    await admin.page.getByRole("button", { name: `Débloquer ${name}` }).click();
    await admin.page.getByRole("button", { name: "Oui, débloquer" }).click();
    await expect(admin.page.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
    const back = await seller.request.post("/api/v1/auth/otp", { data: { phone: seller.phone } });
    expect(back.status()).toBe(200);
    expect((await seller.request.post("/api/v1/auth/otp/verify", { data: { phone: seller.phone, code: OTP } })).status()).toBe(200);
    expect((await itemOf(seller, live.id)).status).toBe("removed");
  });

  test("MP-2 droits : un modérateur ne peut ni bloquer, ni décider d'une annonce corrigée, ni voir les membres bloqués ; l'équipe ne se bloque pas", async ({ makeActor }) => {
    const { seller, reporter, moderator, item } = await hiddenItem(makeActor);
    const name = uniqueName("Cible");
    const target = await makeActor(name);
    const r = await report(reporter, "user", target.userId, "harassment");
    await open(moderator.page, "/staff");
    const card = moderator.page.getByRole("listitem").filter({ hasText: name });
    await expect(card.getByRole("button", { name: /Suspendre le membre/ })).toBeVisible();
    await expect(card.getByRole("button", { name: "Bloquer définitivement" })).toHaveCount(0);
    expect((await act(moderator, r, "ban_user")).status()).toBe(404);
    expect((await act(reporter, r, "ban_user")).status()).toBe(404);
    expect((await target.request.get("/api/v1/conversations")).status()).toBe(200);
    expect((await moderator.page.goto("/staff/banned"))?.status()).toBe(404);
    expect((await seller.request.post(`/api/v1/items/${item.id}/fix`, { data: { title: "Robe", description: "", categoryId: (await itemOf(seller, item.id)).categoryId, condition: "good", priceMinor: 2500, currency: "USD", photos: [PHOTO] } })).status()).toBe(200);
    for (const a of [moderator, seller, reporter]) expect((await a.request.post(`/api/v1/staff/hidden-items/${item.id}`, { data: { decision: "restore" } })).status()).toBe(404);

    const staff = await makeActor("Assistance MP2", staffPhone());
    const team = await report(reporter, "user", moderator.userId, "other");
    const refused = await act(staff, team, "ban_user");
    expect(refused.status()).toBe(409);
    expect((await refused.json()).error.code).toBe("TEAM_MEMBER");
    // file d'assistance remise au propre
    expect((await act(staff, team, "dismiss")).status()).toBe(200);
    expect((await act(staff, r, "dismiss")).status()).toBe(200);
    expect((await staff.request.post(`/api/v1/staff/hidden-items/${item.id}`, { data: { decision: "remove" } })).status()).toBe(200);
  });

  test("MP-3 annonce masquée : le vendeur voit le motif, un article interdit est refusé, il corrige et renvoie, l'assistance remet en ligne", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const { seller, reporter, item } = await hiddenItem(makeActor, "Détail privé du signalement.");
    await open(seller.page, `/items/${item.id}`);
    await expect(seller.page.getByText("Annonce masquée")).toBeVisible();
    await expect(seller.page.getByRole("note").filter({ hasText: "Annonce masquée" })).toContainText(/Motif : .*jusqu'au|jusqu'au .*Motif : /);
    expect(await seller.page.content()).not.toMatch(/Signaleur MP|Détail privé/);
    expect(await scan(seller.page)).toEqual([]);
    await seller.page.getByRole("link", { name: "Corriger l'annonce" }).click();
    await expect(seller.page).toHaveURL(new RegExp(`/items/${item.id}/edit$`));
    await expect(seller.page.getByLabel("Titre")).toHaveValue(item.title);
    await expect(seller.page.getByRole("img", { name: "Photo 1" })).toHaveCount(1);
    expect(await scan(seller.page)).toEqual([]);
    expect(await noHorizontalScroll(seller.page)).toBe(true);
    await expect(seller.page.getByRole("button", { name: "Renvoyer en vérification" })).toBeEnabled();
    await seller.page.getByLabel("Titre").fill("Pistolet 9 mm");
    await seller.page.getByRole("button", { name: "Renvoyer en vérification" }).click();
    await expect(alerts(seller.page).first()).toBeVisible();
    expect((await itemOf(seller, item.id)).title).toBe(item.title); // rien n'a changé
    const fixed = uniqueTitle("Robe corrigée");
    await seller.page.getByLabel("Titre").fill(fixed);
    await seller.page.getByRole("button", { name: "Renvoyer en vérification" }).click();
    await expect(seller.page.getByText("Vérification en cours")).toBeVisible();
    await expect(seller.page.getByRole("link", { name: "Corriger l'annonce" })).toHaveCount(0);
    expect((await reporter.request.get(`/api/v1/items/${item.id}`)).status()).toBe(404);

    const staff = await makeActor("Assistance MP3", staffPhone());
    await open(staff.page, "/staff");
    const card = staff.page.getByRole("listitem").filter({ hasText: fixed });
    await expect(card).toContainText("vendeur : Vendeur Masqué MP");
    expect(await scan(staff.page)).toEqual([]);
    await card.getByRole("button", { name: "Remettre en ligne" }).click();
    await expect(staff.page.getByRole("listitem").filter({ hasText: fixed })).toHaveCount(0);
    expect((await itemOf(reporter, item.id)).status).toBe("active");
    expect(await kinds(seller, "listing_restored")).toHaveLength(1);
  });

  test("MP-4 délai de correction dépassé : la tâche retire l'annonce une seule fois ; annonce corrigée puis retirée par l'assistance", async ({ makeActor }) => {
    const { seller, reporter, moderator, item } = await hiddenItem(makeActor);
    const kept = await apiListing(seller.request);
    expect((await act(moderator, await report(reporter, "item", kept.id, "other"), "hide_item")).status()).toBe(200);
    await open(seller.page, `/items/${kept.id}/edit`);
    const fixed = uniqueTitle("Robe renvoyée");
    await seller.page.getByLabel("Titre").fill(fixed);
    await expect(seller.page.getByRole("button", { name: "Renvoyer en vérification" })).toBeEnabled();
    await seller.page.getByRole("button", { name: "Renvoyer en vérification" }).click();
    await expect(seller.page.getByText("Vérification en cours")).toBeVisible();

    expect((await job(seller)).status()).toBe(200);
    expect((await itemOf(seller, item.id)).status).toBe("hidden"); // encore dans le délai
    const later = new Date(Date.now() + 25 * 3_600_000);
    expect((await job(seller, later)).status()).toBe(200);
    expect((await job(seller, later)).status()).toBe(200);
    expect((await itemOf(seller, item.id)).status).toBe("removed");
    expect(await kinds(seller, "listing_removed")).toHaveLength(1);
    await open(seller.page, `/items/${item.id}`);
    await expect(seller.page.getByText("Annonce retirée")).toBeVisible();
    expect((await itemOf(seller, kept.id)).status).toBe("hidden"); // renvoyée à temps : épargnée

    const staff = await makeActor("Assistance MP4", staffPhone());
    await open(staff.page, "/staff");
    const card = staff.page.getByRole("listitem").filter({ hasText: fixed });
    await card.getByRole("button", { name: "Retirer l'annonce" }).click();
    await card.getByRole("button", { name: "Oui, retirer" }).click();
    await expect(staff.page.getByRole("listitem").filter({ hasText: fixed })).toHaveCount(0);
    expect((await itemOf(seller, kept.id)).status).toBe("removed");
  });

  test("MP-5 litige « abîmé » : photo exigée à l'écran et par le serveur, enregistrée avec l'ouverture ; autres motifs inchangés", async ({ makeActor }) => {
    const seller = await makeActor("Vendeur MP5");
    const buyer = await makeActor("Acheteur MP5");
    const item = await apiListing(seller.request);
    const orderId = await apiBuyAndPay(buyer.request, item.id);
    const none = await buyer.request.post(`/api/v1/orders/${orderId}/dispute`, { data: { reason: "damaged", description: "Le talon est cassé depuis la remise." } });
    expect(none.status()).toBe(422);
    expect((await none.json()).error.details).toHaveProperty("photo");

    await open(buyer.page, `/orders/${orderId}/dispute`);
    await buyer.page.getByRole("radio", { name: "Autre problème" }).check();
    await expect(buyer.page.getByRole("button", { name: "Ajouter une photo de l'article abîmé" })).toHaveCount(0);
    await buyer.page.getByRole("radio", { name: "L'article est abîmé" }).check();
    await buyer.page.getByLabel("Décris la situation").fill("Le talon est cassé depuis la remise.");
    await buyer.page.getByRole("button", { name: "Ouvrir le litige" }).click();
    await expect(alerts(buyer.page).filter({ hasText: "au moins une photo" })).toBeVisible();
    expect(await scan(buyer.page)).toEqual([]);
    expect(await orderStatus(buyer.request, orderId)).toBe("paid");
    expect((await (await buyer.request.get(`/api/v1/orders/${orderId}/dispute`)).json()).dispute).toBeNull();
    await buyer.page.getByLabel("Choisir une photo").setInputFiles(file(await jpegBuffer(buyer.page)));
    await expect(buyer.page.getByRole("button", { name: "Retirer la photo" })).toBeVisible();
    await expect(alerts(buyer.page).filter({ hasText: "au moins une photo" })).toHaveCount(0);
    await buyer.page.getByRole("button", { name: "Ouvrir le litige" }).click();
    await expect(buyer.page.getByText("Litige en cours").first()).toBeVisible();
    const d = (await (await seller.request.get(`/api/v1/orders/${orderId}/dispute`)).json()).dispute;
    expect(d.evidence).toHaveLength(1);
    expect((await seller.request.get(d.evidence[0].photoUrl)).status()).toBe(200);
    const staff = await makeActor("Assistance MP5", staffPhone());
    expect((await staff.request.post(`/api/v1/staff/disputes/${d.id}/resolve`, { data: { outcome: "refund_buyer", note: "Article abîmé." } })).status()).toBe(200);
  });

  test("MP-6 en anglais : annonce masquée, correction, litige et confirmation du blocage", async ({ makeActor }) => {
    const seller = await makeActor("Seller MP");
    const buyer = await makeActor("Buyer MP");
    const staff = await makeActor("Support MP", staffPhone());
    for (const a of [seller, buyer, staff]) await setLang(a.page, "en");
    const item = await apiListing(seller.request, { title: uniqueTitle("Blue dress"), description: "Nice fabric" });
    expect((await act(staff, await report(buyer, "item", item.id, "counterfeit"), "hide_item")).status()).toBe(200);
    const ignore = [/Français/, /Kinshasa|Gombe/];
    await open(seller.page, `/items/${item.id}`);
    await expect(seller.page.getByText("Listing hidden")).toBeVisible();
    expect(await frenchLeftovers(seller.page, { ignore })).toEqual([]);
    await open(seller.page, `/items/${item.id}/edit`);
    await expect(seller.page.getByRole("button", { name: "Send back for review" })).toBeEnabled();
    expect(await frenchLeftovers(seller.page, { ignore })).toEqual([]);
    await seller.page.getByRole("button", { name: "Send back for review" }).click();
    await expect(seller.page.getByText("Review in progress")).toBeVisible();

    const second = await apiListing(seller.request, { title: uniqueTitle("Red dress"), description: "Nice fabric" });
    const orderId = await apiBuyAndPay(buyer.request, second.id);
    await open(buyer.page, `/orders/${orderId}/dispute`);
    await buyer.page.locator('input[name="reason"][value="damaged"]').check();
    await buyer.page.locator("#desc").fill("The heel is broken since we met.");
    await buyer.page.getByRole("button", { name: "Open the dispute" }).click();
    await expect(alerts(buyer.page).filter({ hasText: "Add at least one photo of the damaged item." })).toBeVisible();

    const r = await report(buyer, "user", seller.userId, "other");
    await open(staff.page, "/staff");
    await expect(staff.page.getByRole("heading", { name: /Fixed listings to review/ })).toBeVisible();
    await staff.page.getByRole("listitem").filter({ hasText: "Seller MP" }).getByRole("button", { name: "Block permanently" }).first().click();
    await expect(staff.page.getByRole("alertdialog")).toContainText("Their balance is still owed to them.");
    await staff.page.getByRole("button", { name: "No, go back" }).click();
    await open(staff.page, "/staff/banned");
    await expect(staff.page.getByRole("heading", { name: "Blocked members" })).toBeVisible();
    // file d'assistance remise au propre
    expect((await act(staff, r, "dismiss")).status()).toBe(200);
    expect((await staff.request.post(`/api/v1/staff/hidden-items/${item.id}`, { data: { decision: "remove" } })).status()).toBe(200);
  });
});
