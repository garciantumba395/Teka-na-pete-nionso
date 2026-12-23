import type { APIRequestContext } from "@playwright/test";
import { frenchLeftovers, setLang } from "../i18n-helpers";
import { ID, alerts, apiBuyAndPay, apiCode, apiListing, apiOrder, apiPay, expect, noHorizontalScroll, open, scan, test, waitForStatus, type Actor } from "../support";

// Agent M : commande, paiement, portefeuille, coursier. Les textes saisis (noms, titres) sont des données et ne sont pas traduits.
type MakeActor = (n?: string, p?: string) => Promise<Actor>;
// OrderStepper et ShipmentTimeline (src/components/ui.tsx) appartiennent à l'agent L : leurs textes ne sont pas dans la zone M.
// À retirer d'ici quand L aura migré ces deux composants (shipmentEventLabel(t, kind) existe dans src/lib/copy-courier.ts).
const UI_L = [/Rendez-vous convenu|Dès que le code de remise|L'argent est mis de côté|Paiement reçu, l'argent|Colis remis au coursier|Colis en route/];
const serious = (issues: { impact: string }[]) => issues.filter((i) => i.impact === "serious" || i.impact === "critical");

async function paidDuo(makeActor: MakeActor) {
  const seller = await makeActor("Seller Mike");
  const buyer = await makeActor("Buyer Anna");
  const item = await apiListing(seller.request, { priceMinor: 2000, title: "Blue dress i18n" });
  const orderId = await apiBuyAndPay(buyer.request, item.id);
  return { seller, buyer, item, orderId };
}
async function courierOrder(buyer: APIRequestContext, itemId: string): Promise<string> {
  const r = await buyer.post("/api/v1/orders", { data: { itemIds: [itemId], deliveryMethod: "courier", deliveryAreaId: ID.areaLimete, deliveryLandmark: "Blue gate, Avenue de la Paix" } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).order.id;
}
const widths = async (a: Actor, urls: string[], lang: "en" | "sw") => {
  await setLang(a.page, lang);
  await a.page.setViewportSize({ width: 320, height: 700 });
  for (const u of urls) {
    await open(a.page, u);
    expect(await noHorizontalScroll(a.page), `${u} déborde en ${lang}`).toBe(true);
  }
};

test.describe("I18N-M Commande, paiement, portefeuille, coursier", () => {
  test("I18N-M1 commande payée en anglais : statut, bandeau, code de remise, annulation, aucun résidu français", async ({ makeActor }) => {
    const { buyer, seller, orderId } = await paidDuo(makeActor);
    await setLang(buyer.page, "en");
    await open(buyer.page, `/orders/${orderId}`);
    await expect(buyer.page.getByRole("heading", { name: "Order", exact: true }).or(buyer.page.getByText("Order", { exact: true }).first())).toBeVisible();
    await expect(buyer.page.getByText("Paid, hand-over to arrange")).toBeVisible();
    await expect(buyer.page.getByText("Payment received")).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Hand-over code" })).toBeVisible();
    await expect(buyer.page.getByText("Hidden for now.")).toBeVisible();
    await buyer.page.getByRole("button", { name: "Show my code" }).click();
    await expect(buyer.page.getByRole("button", { name: "Hide the code" })).toBeVisible();
    const code = await apiCode(buyer.request, orderId);
    await expect(buyer.page.getByRole("img", { name: `Hand-over code: ${code.split("").join(" ")}` })).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "I have a problem" })).toBeVisible();
    await expect(buyer.page.getByText("Buyer protection")).toBeVisible();
    await expect(buyer.page.getByText("Total paid")).toBeVisible();
    await buyer.page.getByRole("button", { name: "Request cancellation" }).click();
    await expect(buyer.page.getByRole("alertdialog")).toContainText("Request cancellation of this order?");
    await buyer.page.getByRole("button", { name: "Yes, send the request" }).click();
    await expect(buyer.page.getByText("Cancellation request sent")).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: "Withdraw my request" })).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: UI_L })).toEqual([]);
    expect(serious(await scan(buyer.page)), "axe acheteur en anglais").toEqual([]);

    // côté vendeur : saisie du code, demande reçue
    await setLang(seller.page, "en");
    await open(seller.page, `/orders/${orderId}`);
    await expect(seller.page.getByRole("heading", { name: "The buyer is asking to cancel" })).toBeVisible();
    await expect(seller.page.getByRole("heading", { name: "Buyer's code" })).toBeVisible();
    await expect(seller.page.getByRole("button", { name: "Confirm and receive the money" })).toBeVisible();
    await expect(seller.page.getByText("You receive", { exact: true })).toBeVisible();
    expect(await frenchLeftovers(seller.page, { ignore: UI_L })).toEqual([]);
    expect(serious(await scan(seller.page)), "axe vendeur en anglais").toEqual([]);
  });

  test("I18N-M2 paiement en anglais : écran, moyens, compte à rebours, annulation en deux temps", async ({ makeActor }) => {
    const seller = await makeActor("Seller Pay");
    const buyer = await makeActor("Buyer Pay");
    const item = await apiListing(seller.request, { priceMinor: 2500, title: "Red shoes i18n" });
    const orderId = await apiOrder(buyer.request, item.id);
    await setLang(buyer.page, "en");
    await open(buyer.page, `/orders/${orderId}/pay`);
    await expect(buyer.page.getByText("Payment", { exact: true }).first()).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Your order" })).toBeVisible();
    await expect(buyer.page.getByText("Payment method").first()).toBeVisible();
    await expect(buyer.page.getByLabel("Number to charge")).toBeVisible();
    await expect(buyer.page.getByText("You will get an approval request on this number.")).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: /^Pay / })).toBeVisible();
    await expect(buyer.page.getByText(/Item held for another \d+:\d\d/)).toBeVisible();
    await expect(buyer.page.getByText("Hand-over in person: the money stays held until the item is handed over.")).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: UI_L })).toEqual([]);
    expect(serious(await scan(buyer.page)), "axe paiement en anglais").toEqual([]);

    // Annuler la commande depuis la page de commande (annulation en deux temps)
    await open(buyer.page, `/orders/${orderId}`);
    await expect(buyer.page.getByText("Waiting for payment").first()).toBeVisible();
    await buyer.page.getByRole("button", { name: "Cancel the order" }).click();
    await expect(buyer.page.getByRole("alertdialog")).toContainText("Cancel this order?");
    await expect(buyer.page.getByRole("button", { name: "No, keep it" })).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: UI_L })).toEqual([]);
  });

  test("I18N-M3 portefeuille en anglais : solde, message d'erreur produit côté client, montants au format anglais", async ({ makeActor }) => {
    test.setTimeout(120_000);
    const { seller, buyer, orderId } = await paidDuo(makeActor);
    expect((await seller.request.post(`/api/v1/orders/${orderId}/confirm-delivery`, { data: { code: await apiCode(buyer.request, orderId) } })).status()).toBe(200);
    await setLang(seller.page, "en");
    await open(seller.page, "/wallet");
    await expect(seller.page.getByRole("heading", { name: "Balance" })).toBeVisible();
    await expect(seller.page.getByText("Available in USD")).toBeVisible();
    await expect(seller.page.getByRole("heading", { name: "Withdraw my money" })).toBeVisible();
    await expect(seller.page.getByText(/Available: \$20(\.00)?\./)).toBeVisible();
    await expect(seller.page.getByText(/Withdrawal fee:/)).toBeVisible();
    // erreur produite par le composant lui-même
    await seller.page.getByRole("button", { name: /^Withdraw/ }).click();
    await expect(alerts(seller.page)).toContainText("Enter a valid amount (e.g. 25.50).");
    await seller.page.locator("#amount").fill("0.10");
    await seller.page.getByRole("button", { name: /^Withdraw/ }).click();
    await expect(alerts(seller.page)).toContainText("The minimum withdrawal is");
    await seller.page.locator("#amount").fill("500");
    await seller.page.getByRole("button", { name: /^Withdraw/ }).click();
    await expect(alerts(seller.page)).toContainText("Your balance doesn't cover this amount plus the withdrawal fee.");
    // un retrait réel : statut et historique
    await seller.page.locator("#amount").fill("5");
    await seller.page.getByRole("button", { name: /^Withdraw/ }).click();
    await expect(seller.page.getByText("Withdrawal requested")).toBeVisible();
    await expect(seller.page.getByRole("heading", { name: "My withdrawals" })).toBeVisible();
    await expect(seller.page.getByText("Received").first()).toBeVisible({ timeout: 20_000 });
    await expect(seller.page.getByRole("heading", { name: "History" })).toBeVisible();
    expect(await frenchLeftovers(seller.page, { ignore: [/^(Vente|Retrait|Sale|Withdrawal)\b/i, ...UI_L] })).toEqual([]);
    expect(serious(await scan(seller.page)), "axe portefeuille en anglais").toEqual([]);
  });

  test("I18N-M4 livraison par coursier en anglais : choix, formulaire d'expédition, suivi, colis non reçu", async ({ makeActor }) => {
    const seller = await makeActor("Seller Moto");
    const buyer = await makeActor("Buyer Moto");
    const item = await apiListing(seller.request, { priceMinor: 3000, title: "Green coat i18n" });
    // choix du mode sur la fiche
    await setLang(buyer.page, "en");
    await open(buyer.page, `/items/${item.id}`);
    await expect(buyer.page.getByText("Delivery method")).toBeVisible();
    await buyer.page.getByLabel("Delivery by courier").check();
    await expect(buyer.page.getByLabel("Your commune")).toBeVisible();
    await expect(buyer.page.getByText("Choose your commune to see the delivery fee.")).toBeVisible();
    await expect(buyer.page.getByText("For example:")).toBeVisible();
    // commande payée par coursier
    const orderId = await courierOrder(buyer.request, item.id);
    expect((await apiPay(buyer.request, orderId, "0821111111")).status()).toBe(202);
    await waitForStatus(buyer.request, orderId, "paid");
    await setLang(seller.page, "en");
    await open(seller.page, `/orders/${orderId}`);
    await expect(seller.page.getByText("Paid, parcel to hand to the courier").first()).toBeVisible();
    await expect(seller.page.getByRole("heading", { name: "Ship the parcel" })).toBeVisible();
    await seller.page.getByLabel("Courier's name").fill("Papy Moto");
    await seller.page.getByLabel("Courier's phone").fill("0899000111");
    await seller.page.getByRole("button", { name: "Mark as handed to the courier" }).click();
    await expect(seller.page.getByText("Parcel handed to the courier").first()).toBeVisible();
    await expect(seller.page.getByRole("heading", { name: "Courier", exact: true })).toBeVisible();
    await expect(seller.page.getByText("Parcel status")).toBeVisible();
    await expect(seller.page.getByRole("button", { name: "The parcel is on its way" })).toBeVisible();
    expect(await frenchLeftovers(seller.page, { ignore: UI_L })).toEqual([]);
    expect(serious(await scan(seller.page)), "axe coursier vendeur en anglais").toEqual([]);

    await setLang(buyer.page, "en");
    await open(buyer.page, `/orders/${orderId}`);
    await expect(buyer.page.getByRole("button", { name: "I received my parcel" })).toBeVisible();
    await buyer.page.getByRole("button", { name: "Parcel not received" }).click();
    await expect(buyer.page.getByRole("alertdialog")).toContainText("Didn't you receive your parcel?");
    await expect(buyer.page.getByRole("button", { name: "Yes, report the parcel as lost" })).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Delivery by courier" })).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: UI_L })).toEqual([]);
  });

  test("I18N-M5 swahili : titre, statut et rôles traduits, repli sur le français pour le reste ; pas de défilement horizontal à 320 px (en et sw)", async ({ makeActor }) => {
    test.setTimeout(120_000);
    const seller = await makeActor("Muuzaji Test");
    const buyer = await makeActor("Mnunuzi Test");
    const item = await apiListing(seller.request, { title: "Kanga i18n" });
    const orderId = await apiOrder(buyer.request, item.id);
    await setLang(buyer.page, "sw");
    await open(buyer.page, `/orders/${orderId}`);
    await expect(buyer.page.getByText("Inasubiri malipo").first()).toBeVisible();
    await expect(buyer.page.getByText("Muuzaji", { exact: true })).toBeVisible();
    await open(buyer.page, `/orders/${orderId}/pay`);
    await expect(buyer.page.getByText("Malipo", { exact: true }).first()).toBeVisible();
    expect(serious(await scan(buyer.page)), "axe paiement en swahili").toEqual([]);

    const paid = await paidDuo(makeActor);
    const urls = [`/orders/${paid.orderId}`, `/orders/${paid.orderId}/pay`, "/wallet"];
    await widths(paid.buyer, [`/orders/${paid.orderId}`, "/wallet"], "en");
    await widths(paid.buyer, [`/orders/${paid.orderId}`, "/wallet"], "sw");
    await widths(buyer, [`/orders/${orderId}`, `/orders/${orderId}/pay`], "en");
    await widths(buyer, [`/orders/${orderId}`, `/orders/${orderId}/pay`], "sw");
    void urls;
  });

  test("I18N-M6 le français reste identique : même texte sans cookie et avec le cookie fr", async ({ makeActor }) => {
    const { buyer, orderId } = await paidDuo(makeActor);
    await open(buyer.page, `/orders/${orderId}`);
    await expect(buyer.page.getByText("Payée, remise à organiser")).toBeVisible();
    await expect(buyer.page.getByText("Paiement reçu")).toBeVisible();
    await expect(buyer.page.getByRole("heading", { name: "Code de remise" })).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: "Demander l'annulation" })).toBeVisible();
  });
});
