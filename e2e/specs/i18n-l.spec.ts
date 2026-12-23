import type { Page } from "@playwright/test";
import { frenchLeftovers, setLang } from "../i18n-helpers";
import { alerts, apiBuyAndPay, apiListing, apiOrder, expect, noHorizontalScroll, open, scan, test, uniqueTitle } from "../support";

// Agent L : catalogue, fiche annonce, vente, favoris, profil public, panier, primitives d'interface, en anglais et en swahili.

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lignes venant de données saisies ou semées (titres, marques, descriptions) : ignorées par le contrôle des résidus français. */
async function dataLines(page: Page): Promise<RegExp[]> {
  const blocks = await page.locator(".card, .gallery, [data-testid='cart-lot'] li a, .seller .who strong").allInnerTexts();
  const lines = new Set(blocks.flatMap((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)));
  return [...lines].map((l) => new RegExp(`^\\s*${escapeRe(l)}\\s*$`));
}

const noSevere = async (page: Page, label: string) => {
  const serious = (await scan(page)).filter((i) => i.impact === "serious" || i.impact === "critical");
  expect(serious, `axe : ${label}`).toEqual([]);
};

test.describe("I18N-L Catalogue, vente, panier (agent L)", () => {
  test("I18N-L-1 accueil et recherche en anglais : titres, filtres, puces, résultats, aucun résidu français, axe", async ({ page, makeActor }) => {
    const seller = await makeActor("Seller English");
    const title = uniqueTitle("Wax dress");
    await apiListing(seller.request, { title, brand: "Zara", sizeLabel: "M", condition: "very_good", description: "Lovely dress" });

    await setLang(page, "en");
    await open(page, "/");
    await expect(page.getByRole("heading", { name: "Latest listings" })).toBeVisible();
    await expect(page.getByPlaceholder("Search for an item")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Categories" }).getByRole("link", { name: "Near me" })).toBeVisible();
    expect(await frenchLeftovers(page, { ignore: await dataLines(page) })).toEqual([]);
    await noSevere(page, "accueil en");

    await open(page, `/search?q=${encodeURIComponent(title)}&brand=Zara&size=M&condition=very_good&max=50&sort=price_asc`);
    await expect(page.getByRole("heading", { name: "Search", level: 1 })).toBeVisible();
    await expect(page.getByRole("form", { name: "Search filters" })).toBeVisible();
    await expect(page.getByLabel("Max price (USD)")).toBeVisible();
    await expect(page.getByLabel("Sort by")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Very good condition" })).toBeChecked();
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible();
    await expect(page.getByText("1 result", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Brand: Zara/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Size: M/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Condition: Very good condition/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Sort: Price: low to high/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /≤ \$50/ })).toBeVisible();
    // l'état affiché sur la carte est retraduit (la couche de données le compose en français)
    await expect(page.locator(".card .meta").nth(1)).toContainText("Very good condition");
    expect(await frenchLeftovers(page, { ignore: await dataLines(page) })).toEqual([]);
    await noSevere(page, "recherche en");

    await open(page, "/search?q=zzzzzzzz-introuvable");
    await expect(page.getByText("No results", { exact: true })).toBeVisible();
    await expect(page.getByText("Try a wider radius or remove a filter.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Clear filters" })).toBeVisible();
    expect(await frenchLeftovers(page)).toEqual([]);
  });

  test("I18N-L-2 fiche annonce en anglais : acheteur (faits, protection, boutons), vendeur, article vendu", async ({ makeActor }) => {
    const seller = await makeActor("Seller Item");
    const buyer = await makeActor("Buyer Item");
    const other = await makeActor("Other Buyer");
    const item = await apiListing(seller.request, { title: uniqueTitle("Jacket"), brand: "Levis", priceMinor: 4000, condition: "new" });
    await setLang(buyer.page, "en");
    await open(buyer.page, `/items/${item.id}`);
    await expect(buyer.page.getByRole("heading", { name: "Listing" })).toBeVisible();
    const facts = buyer.page.getByRole("list", { name: "Item details" }).or(buyer.page.locator("dl.kv").first());
    await expect(facts).toContainText("Condition");
    await expect(facts).toContainText("New without tags");
    await expect(facts).toContainText("Size");
    await expect(facts).toContainText("Not specified");
    await expect(buyer.page.getByText(/Buyer protection \(\$\d/)).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: "Add to favourites" })).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "Report this listing" })).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: "Message" })).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: "Add to basket" })).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: /^Buy · \$/ })).toBeVisible();
    await buyer.page.getByRole("button", { name: "Add to favourites" }).click();
    await expect(buyer.page.getByRole("button", { name: "Remove from favourites" })).toBeVisible();
    await expect(buyer.page.getByText("1 favourite", { exact: true })).toBeAttached();
    await noSevere(buyer.page, "fiche annonce en");

    // le vendeur voit son annonce
    await setLang(seller.page, "en");
    await open(seller.page, `/items/${item.id}`);
    await expect(seller.page.getByText("This is your listing")).toBeVisible();
    await expect(seller.page.getByText("1 favourite", { exact: true })).toBeVisible();

    // un autre acheteur la réserve : bandeau « Reserved »
    await apiOrder(other.request, item.id);
    await open(buyer.page, `/items/${item.id}`);
    await expect(buyer.page.getByText("A buyer is paying for it right now. Come back in a few minutes.")).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: await dataLines(buyer.page) })).toEqual([]);
  });

  test("I18N-L-3 vente en anglais : formulaire, devises, photo illisible (message d'erreur du composant), axe", async ({ makeActor }) => {
    const a = await makeActor("Seller Form");
    await setLang(a.page, "en");
    await open(a.page, "/sell");
    await expect(a.page.getByRole("heading", { name: "Sell an item", level: 1 })).toBeVisible();
    await expect(a.page.getByText("Before you publish:")).toBeVisible();
    for (const label of ["Title", "Description", "Category", "Condition", "Size (optional)", "Brand (optional)", "Where will you hand it over?"]) {
      await expect(a.page.getByLabel(label, { exact: true })).toBeVisible();
    }
    await expect(a.page.getByRole("option", { name: "New with tags" })).toBeAttached();
    await expect(a.page.getByRole("button", { name: "Dollars (USD)" })).toBeVisible();
    await a.page.getByRole("button", { name: "Francs (CDF)" }).click();
    await expect(a.page.getByLabel("Price in Congolese francs")).toBeVisible();
    await expect(a.page.getByRole("button", { name: "Publish the listing" })).toBeEnabled();
    // un fichier qui n'est pas une image : message du composant, en anglais
    await a.page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("pas une image") });
    await expect(alerts(a.page).filter({ hasText: "A photo couldn't be read. Try a JPEG or PNG image." })).toBeVisible();
    await expect(a.page.locator("label", { hasText: /^Photos/ }).first()).toBeVisible();
    expect(await frenchLeftovers(a.page, { ignore: [/Ex\./] })).toEqual([]);
    await noSevere(a.page, "vente en");
  });

  test("I18N-L-4 panier en anglais : lot, sous-total, article indisponible, favoris, profil public", async ({ makeActor }) => {
    const seller = await makeActor("Seller Cart");
    const buyer = await makeActor("Buyer Cart");
    const other = await makeActor("Rival Buyer");
    const i1 = await apiListing(seller.request, { title: uniqueTitle("Bag"), priceMinor: 3000 });
    const i2 = await apiListing(seller.request, { title: uniqueTitle("Shoes"), priceMinor: 2000 });
    for (const it of [i1, i2]) expect((await buyer.request.post("/api/v1/cart", { data: { itemId: it.id } })).status()).toBe(201);
    await buyer.request.post("/api/v1/favourites", { data: { itemId: i1.id } });
    await setLang(buyer.page, "en");

    await open(buyer.page, "/cart");
    await expect(buyer.page.getByRole("heading", { name: "My basket", level: 1 })).toBeVisible();
    await expect(buyer.page.getByText(/^2 items\. A bundle groups/)).toBeVisible();
    const lot = buyer.page.getByTestId("cart-lot");
    await expect(lot.getByRole("heading", { name: /^Bundle from Seller Cart · dollars$/ })).toBeVisible();
    await expect(lot.getByText("Subtotal (2 items)")).toBeVisible();
    await expect(lot.getByText("Buyer protection")).toBeVisible();
    await expect(lot.getByText("Total (excluding delivery)")).toBeVisible();
    await expect(lot.getByRole("button", { name: /^Order the bundle · \$/ })).toBeVisible();
    await expect(lot.getByRole("button", { name: /^Remove / }).first()).toBeVisible();
    await noSevere(buyer.page, "panier en");

    // un autre acheteur réserve un article : il est signalé indisponible
    await apiOrder(other.request, i1.id);
    await open(buyer.page, "/cart");
    await expect(lot.getByText("Another buyer is paying for it right now.")).toBeVisible();
    await expect(lot.getByText("Some items are no longer available", { exact: false }).or(lot.getByText("One item is no longer available. Remove it to order the rest of the bundle."))).toBeVisible();
    await expect(lot.getByRole("button", { name: "Remove the unavailable item" })).toBeVisible();
    expect(await frenchLeftovers(buyer.page, { ignore: await dataLines(buyer.page) })).toEqual([]);

    // favoris
    await open(buyer.page, "/favourites");
    await expect(buyer.page.getByRole("heading", { name: "Favourites", level: 1 })).toBeVisible();
    await expect(buyer.page.getByText("1 favourited listing", { exact: true })).toBeVisible();
    await noSevere(buyer.page, "favoris en");
    await open(buyer.page, "/cart");

    // panier vide + favoris vides
    const fresh = await makeActor("Fresh Member");
    await setLang(fresh.page, "en");
    await open(fresh.page, "/cart");
    await expect(fresh.page.getByText("Your basket is empty")).toBeVisible();
    await open(fresh.page, "/favourites");
    await expect(fresh.page.getByText("No favourites yet")).toBeVisible();
    await expect(fresh.page.getByText("Tap the heart on a listing to find it here.")).toBeVisible();

    // profil public (visiteur d'un autre membre)
    await open(buyer.page, `/members/${seller.userId}`);
    await expect(buyer.page.getByRole("heading", { name: "Reviews (0)" })).toBeVisible();
    await expect(buyer.page.getByText("No reviews yet.", { exact: true })).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: "Report this member" })).toBeVisible();
    await expect(buyer.page.getByRole("link", { name: /^See my basket \(2\)$/ })).toBeVisible();
    await noSevere(buyer.page, "profil public en");
  });

  test("I18N-L-5 frise de commande en anglais (primitive OrderStepper)", async ({ makeActor }) => {
    const seller = await makeActor("Seller Steps");
    const buyer = await makeActor("Buyer Steps");
    const item = await apiListing(seller.request, { title: uniqueTitle("Lamp") });
    const orderId = await apiBuyAndPay(buyer.request, item.id);
    await setLang(buyer.page, "en");
    await open(buyer.page, `/orders/${orderId}`);
    const steps = buyer.page.getByRole("list", { name: "Order progress" });
    await expect(steps).toContainText("Paid");
    await expect(steps).toContainText("Hand-over in person");
    await expect(steps).toContainText("Money released to the seller");
    await expect(steps).toContainText("Step completed");
    await expect(steps).toContainText("Step in progress");
    await expect(steps).toContainText("Upcoming step");
  });

  test("I18N-L-6 swahili : accueil, recherche, fiche annonce, panier ; mots absents retombent sur le français sans erreur", async ({ makeActor }) => {
    const seller = await makeActor("Muuzaji");
    const buyer = await makeActor("Mnunuzi");
    const item = await apiListing(seller.request, { title: uniqueTitle("Gauni"), condition: "good" });
    await setLang(buyer.page, "sw");
    await open(buyer.page, "/");
    await expect(buyer.page.getByRole("heading", { name: "Matangazo ya hivi karibuni" })).toBeVisible();
    await expect(buyer.page.getByPlaceholder("Tafuta bidhaa")).toBeVisible();
    await open(buyer.page, "/search");
    await expect(buyer.page.getByRole("button", { name: "Tafuta", exact: true })).toBeVisible();
    await expect(buyer.page.getByRole("checkbox", { name: "Hali nzuri", exact: true })).toBeVisible();
    await open(buyer.page, `/items/${item.id}`);
    await expect(buyer.page.getByRole("button", { name: "Weka kwenye kikapu" })).toBeVisible();
    await expect(buyer.page.getByRole("button", { name: /^Nunua · / })).toBeVisible();
    await open(buyer.page, "/cart");
    await expect(buyer.page.getByText("Kikapu chako ni tupu")).toBeVisible();
    // une clé swahili absente s'affiche en français (jamais la clé brute)
    await expect(buyer.page.locator("body")).not.toContainText(/\b(catalog|cart|sell|ui)\.[a-z_]+/);
  });

  test("I18N-L-7 pas de défilement horizontal à 320 px en anglais et en swahili", async ({ makeActor }) => {
    const seller = await makeActor("Seller Narrow");
    const buyer = await makeActor("Buyer Narrow");
    const item = await apiListing(seller.request, { title: uniqueTitle("Narrow"), priceMinor: 3000 });
    await buyer.request.post("/api/v1/cart", { data: { itemId: item.id } });
    await buyer.page.setViewportSize({ width: 320, height: 700 });
    for (const lang of ["en", "sw"] as const) {
      await setLang(buyer.page, lang);
      for (const url of ["/", "/search", `/items/${item.id}`, "/sell", "/cart", "/favourites", `/members/${seller.userId}`]) {
        await open(buyer.page, url);
        expect(await noHorizontalScroll(buyer.page), `${lang} ${url} à 320 px`).toBe(true);
      }
    }
  });
});
