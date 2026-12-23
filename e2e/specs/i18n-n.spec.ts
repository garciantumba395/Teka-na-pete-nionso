import { frenchLeftovers, setLang } from "../i18n-helpers";
import { alerts, apiBuyAndPay, apiComplete, apiListing, expect, noHorizontalScroll, open, scan, staffPhone, test, type Actor, posted } from "../support";

// Agent N : messagerie, notifications, litiges, avis, signalements, assistance, dans les 4 langues.
// Les erreurs console et les erreurs d'hydratation font échouer le test (fixture de ../support).

async function inLang(a: Actor, lang: "fr" | "en" | "ln" | "sw") {
  await setLang(a.page, lang);
}
const serious = (issues: Awaited<ReturnType<typeof scan>>) => issues.filter((i) => i.impact === "critical" || i.impact === "serious");

test.describe("I18N-N Messagerie, notifications, litiges, avis, signalements, assistance", () => {
  test("I18N-N-1 messagerie en anglais : liste, conversation, envoi, états vides, axe", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const seller = await makeActor("Vendeuse Chat");
    const buyer = await makeActor("Acheteur Chat");
    await inLang(buyer, "en");
    await open(buyer.page, "/inbox");
    await expect(buyer.page.getByRole("heading", { name: "Messages" })).toBeVisible();
    await expect(buyer.page.getByText("No conversations")).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "Browse listings" })).toBeVisible();
    expect(await frenchLeftovers(buyer.page)).toEqual([]);

    const item = await apiListing(seller.request);
    const c = await buyer.request.post("/api/v1/conversations", { data: { itemId: item.id } });
    const id = (await c.json()).conversation.id;
    await open(buyer.page, `/inbox/${id}`);
    await expect(buyer.page.getByText("About", { exact: true })).toBeVisible();
    await expect(buyer.page.getByText("No messages yet. Say hello and ask your question about the item.")).toBeVisible();
    await expect(buyer.page.getByText("Enter sends, Shift+Enter adds a new line.")).toBeVisible();
    const send = buyer.page.getByRole("button", { name: "Send" });
    await expect(send).toBeDisabled();
    await buyer.page.getByLabel("Your message").fill("Hello, is it still available?");
    await send.click();
    await expect(buyer.page.getByRole("log", { name: "Messages" }).getByText("Hello, is it still available?")).toBeVisible();
    await expect(buyer.page.getByText("You: ")).toBeAttached();
    expect(await frenchLeftovers(buyer.page)).toEqual([]);
    expect(serious(await scan(buyer.page))).toEqual([]);

    // le vendeur (en anglais aussi) voit « 1 unread » dans la liste
    await inLang(seller, "en");
    await open(seller.page, "/inbox");
    await expect(seller.page.getByLabel("1 unread")).toBeVisible();
    expect(serious(await scan(seller.page))).toEqual([]);
  });

  test("I18N-N-2 pas de défilement horizontal à 320 px en anglais et en swahili (messagerie, notifications)", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const a = await makeActor("Largeur Chat");
    const seller = await makeActor("Vendeur Largeur");
    const item = await apiListing(seller.request);
    const c = await a.request.post("/api/v1/conversations", { data: { itemId: item.id } });
    const id = (await c.json()).conversation.id;
    await a.page.setViewportSize({ width: 320, height: 700 });
    for (const lang of ["en", "sw"] as const) {
      await inLang(a, lang);
      for (const url of ["/inbox", `/inbox/${id}`, "/notifications"]) {
        await open(a.page, url);
        expect(await noHorizontalScroll(a.page), `${lang} ${url}`).toBe(true);
      }
    }
  });

  test("I18N-N-3 notifications en anglais : texte du serveur traduit, actions, lecture", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const seller = await makeActor("Vendeuse Notif");
    const buyer = await makeActor("Acheteur Notif");
    const item = await apiListing(seller.request);
    await apiBuyAndPay(buyer.request, item.id);
    await inLang(seller, "en");
    await open(seller.page, "/notifications");
    await expect(seller.page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await expect(seller.page.getByText("Order paid", { exact: true })).toBeVisible();
    await expect(seller.page.getByText(/is paid\. Arrange the hand-over in person with the buyer\./)).toBeVisible();
    await expect(seller.page.getByText("1 unread", { exact: true })).toBeVisible();
    await expect(seller.page.getByRole("button", { name: "Mark all as read" })).toBeEnabled();
    await expect(seller.page.getByRole("link", { name: "SMS settings" })).toBeVisible();
    expect(await frenchLeftovers(seller.page)).toEqual([]);
    expect(serious(await scan(seller.page))).toEqual([]);
    await seller.page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(seller.page.getByText("All caught up", { exact: true })).toBeVisible();
    await expect(seller.page.getByText("All notifications are marked as read.")).toBeAttached();

    // en swahili
    await inLang(seller, "sw");
    await open(seller.page, "/notifications");
    await expect(seller.page.getByRole("heading", { name: "Arifa" })).toBeVisible();
    await expect(seller.page.getByText("Zote zimesomwa", { exact: true })).toBeVisible();

    // l'API reste en français tant que la langue n'est pas passée (agent O) : on vérifie seulement qu'elle répond
    expect((await seller.request.get("/api/v1/notifications")).status()).toBe(200);
  });

  test("I18N-N-4 signalement en anglais : motifs, erreur produite par le formulaire, confirmation ; puis en swahili", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const seller = await makeActor("Vendeur Signalé");
    const reporter = await makeActor("Signaleur");
    const item = await apiListing(seller.request);
    await inLang(reporter, "en");
    await open(reporter.page, `/report?type=item&id=${item.id}`);
    await expect(reporter.page.getByRole("heading", { name: "Report" })).toBeVisible();
    await expect(reporter.page.getByLabel(/Why are you reporting/)).toBeVisible();
    expect(await reporter.page.getByLabel(/Why are you reporting/).locator("option").allInnerTexts()).toEqual([
      "Choose a reason", "Prohibited item", "Counterfeit", "Scam or payment outside the app", "Offensive content", "Harassment or threats", "Other reason",
    ]);
    expect(serious(await scan(reporter.page))).toEqual([]);
    await reporter.page.getByRole("button", { name: "Send the report" }).click();
    await expect(alerts(reporter.page).filter({ hasText: "Choose a reason." })).toBeVisible();
    expect(await frenchLeftovers(reporter.page, { ignore: [/Robe/] })).toEqual([]);
    await reporter.page.getByLabel(/Why are you reporting/).selectOption({ label: "Scam or payment outside the app" });
    await reporter.page.getByRole("button", { name: "Send the report" }).click();
    await expect(reporter.page.getByText("Thanks, it's been reported.")).toBeVisible();
    await expect(reporter.page.getByRole("button", { name: "Back" })).toBeVisible();

    // swahili : un autre signalement (même annonce, autre membre)
    const other = await makeActor("Signaleur Deux");
    await inLang(other, "sw");
    await open(other.page, `/report?type=item&id=${item.id}`);
    await expect(other.page.getByRole("heading", { name: "Ripoti" })).toBeVisible();
    await other.page.getByRole("button", { name: "Tuma ripoti" }).click();
    await expect(alerts(other.page).filter({ hasText: "Chagua sababu." })).toBeVisible();

    // l'assistance classe le signalement (la file reste propre pour les autres tests), en anglais
    const staff = await makeActor("Assistance", staffPhone());
    await inLang(staff, "en");
    await open(staff.page, "/staff");
    await expect(staff.page.getByRole("heading", { name: "Support" }).first()).toBeVisible();
    await expect(staff.page.getByRole("heading", { name: /^Reports to handle \(\d+\)$/ })).toBeVisible();
    const card = staff.page.getByRole("listitem").filter({ hasText: item.title });
    await expect(card.first()).toContainText("Listing: ");
    await expect(card.first()).toContainText("Scam or payment outside the app · reported by Signaleur");
    await card.first().getByRole("button", { name: "Close with no action" }).click();
    await expect(staff.page.getByRole("listitem").filter({ hasText: item.title })).toHaveCount(0);
  });

  test("I18N-N-5 litige en anglais : formulaire, motifs, bannière, preuves, échanges, décision de l'assistance", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const seller = await makeActor("Vendeur Litige");
    const buyer = await makeActor("Acheteur Litige");
    const item = await apiListing(seller.request);
    const orderId = await apiBuyAndPay(buyer.request, item.id);
    await inLang(buyer, "en");
    await open(buyer.page, `/orders/${orderId}/dispute`);
    await expect(buyer.page.getByText("What happened?", { exact: true })).toBeVisible();
    await expect(buyer.page.getByText("Before you continue")).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "cancel the order" })).toBeVisible();
    await expect(buyer.page.getByRole("radio", { name: /The item doesn't match the listing/ })).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: [/Robe/] })).toEqual([]);
    expect(serious(await scan(buyer.page))).toEqual([]);
    await buyer.page.getByRole("radio", { name: /The item doesn't match the listing/ }).check();
    await buyer.page.getByLabel("Describe the situation").fill("The dress is much smaller than in the listing.");
    await buyer.page.getByRole("button", { name: "Open the dispute" }).click();
    await expect(buyer.page.getByText("Dispute in progress").first()).toBeVisible();
    await expect(buyer.page.getByText(/stays held in escrow/).first()).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Evidence" })).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Messages" })).toBeVisible();
    await expect(buyer.page.getByText("No photos yet.")).toBeVisible();
    await expect(buyer.page.getByText("0/3 photos. Only the two parties and support can see them.").or(buyer.page.getByText(/\d\/\d photos\. Only the two parties/))).toBeVisible();
    await expect(buyer.page.getByText("Opened by")).toBeVisible();
    await buyer.page.getByLabel("Add a message").fill("Please check the photos.");
    await buyer.page.getByRole("button", { name: "Send" }).click();
    await expect(posted(buyer.page, "Please check the photos.")).toBeVisible();
    await expect(buyer.page.getByText("You", { exact: true }).first()).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: [/Robe/] })).toEqual([]);
    expect(serious(await scan(buyer.page))).toEqual([]);

    // l'assistance décide, en anglais, puis le litige clos s'affiche en anglais pour l'acheteur
    const staff = await makeActor("Assistance", staffPhone());
    await inLang(staff, "en");
    await open(staff.page, "/staff");
    await expect(staff.page.getByRole("heading", { name: /^Open disputes \(\d+\)$/ })).toBeVisible();
    await staff.page.getByRole("link", { name: new RegExp(item.title) }).first().click();
    await expect(staff.page.getByRole("heading", { name: "Dispute" }).first()).toBeVisible();
    await expect(staff.page.getByText("Amount held")).toBeVisible();
    await staff.page.getByRole("button", { name: "Refund the buyer" }).click();
    await expect(staff.page.getByText("This decision is final: the money moves right away.")).toBeVisible();
    await staff.page.getByRole("button", { name: "Yes, confirm" }).click();
    await expect(staff.page.getByText("Closed: buyer refunded")).toBeVisible();
    await open(buyer.page, `/orders/${orderId}/dispute`);
    await expect(buyer.page.getByText("Dispute closed: the buyer is refunded")).toBeVisible();
    await expect(buyer.page.getByText("Reason", { exact: true })).toBeVisible();
    // le vendeur (en swahili) voit le litige clos sans clé brute
    await inLang(seller, "sw");
    await open(seller.page, `/orders/${orderId}/dispute`);
    await expect(seller.page.getByText("Ushahidi")).toBeVisible();
    await expect(seller.page.getByText(/disputes\.|misc_n\./)).toHaveCount(0);
  });

  test("I18N-N-6 avis en anglais : erreur du formulaire, publication, confirmation ; l'état « déjà noté » aussi", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const seller = await makeActor("Vendeuse Avis");
    const buyer = await makeActor("Acheteur Avis");
    const item = await apiListing(seller.request);
    const orderId = await apiComplete(buyer.request, seller.request, item.id);
    await inLang(buyer, "en");
    await open(buyer.page, `/orders/${orderId}/review`);
    await expect(buyer.page.getByRole("heading", { name: "Your review" }).first()).toBeVisible();
    await expect(buyer.page.getByText(/^Your review of /)).toBeVisible();
    await expect(buyer.page.getByText("1 = very disappointed, 5 = perfect.")).toBeVisible();
    expect(await frenchLeftovers(buyer.page)).toEqual([]);
    expect(serious(await scan(buyer.page))).toEqual([]);
    await buyer.page.getByRole("button", { name: "Post my review" }).click();
    await expect(alerts(buyer.page).filter({ hasText: "Choose a rating from 1 to 5." })).toBeVisible();
    await buyer.page.getByRole("radio", { name: /^4/ }).check({ force: true });
    await buyer.page.getByLabel(/A word for others/).fill("Great seller.");
    await buyer.page.getByRole("button", { name: "Post my review" }).click();
    await expect(buyer.page.getByText("Thanks for your review")).toBeVisible();
    await expect(buyer.page.getByText(/It appears on .+'s profile\./)).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "Back to the order" })).toBeVisible();
    await expect(buyer.page).toHaveTitle(/\S/); // la page se rafraîchit après l'envoi : son titre doit revenir avant l'analyse
    expect(serious(await scan(buyer.page))).toEqual([]);

    // le vendeur reçoit la notification d'avis, décrite en anglais avec la note
    await inLang(seller, "en");
    await open(seller.page, "/notifications");
    await expect(seller.page.getByText("New review received")).toBeVisible();
    await expect(seller.page.getByText(/left a review \(4 out of 5\) after the order for/)).toBeVisible();
  });

  test("I18N-N-7 assistance en anglais : frais de livraison et règles d'articles interdits", async ({ makeActor }) => {
    test.setTimeout(150_000);
    const staff = await makeActor("Assistance", staffPhone());
    await inLang(staff, "en");
    await open(staff.page, "/staff/courier-fees");
    await expect(staff.page.getByRole("heading", { name: /^Fees to pay to the courier \(\d+\)$/ })).toBeVisible();
    await expect(staff.page.getByText(/^Current mode: /)).toBeVisible();
    await open(staff.page, "/staff/rules");
    await expect(staff.page.getByText("List to be validated by a local lawyer")).toBeVisible();
    await expect(staff.page.getByText(/^\d+ active rules\./)).toBeVisible();
    await open(staff.page, "/staff");
    await expect(staff.page.getByRole("link", { name: "Prohibited item rules" })).toBeVisible();
    expect(serious(await scan(staff.page))).toEqual([]);
  });

  test("I18N-N-8 en français, le texte reste celui d'avant (garde de non-régression)", async ({ makeActor }) => {
    const a = await makeActor("Membre Français");
    await open(a.page, "/notifications");
    await expect(a.page.getByText("Aucune notification")).toBeVisible();
    await expect(a.page.getByText("Tu seras prévenu ici d'un nouveau message, d'une commande payée, d'un litige ou d'un avis.")).toBeVisible();
    await open(a.page, "/inbox");
    await expect(a.page.getByText("Aucune conversation")).toBeVisible();
  });
});
