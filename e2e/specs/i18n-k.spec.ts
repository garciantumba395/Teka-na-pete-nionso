import { apiListing, apiOrder, expect, noHorizontalScroll, open, scan, test, uniquePhone } from "../support";
import { frenchLeftovers, setLang } from "../i18n-helpers";

const grave = async (page: import("@playwright/test").Page) => (await scan(page)).filter((i) => i.impact === "serious" || i.impact === "critical");

test.describe("I18N-K Connexion, compte, pages juridiques, erreurs, hors ligne", () => {
  test("I18N-K-1 /signin en anglais : textes, sélecteur de langue, étape du code, aucun résidu français, axe", async ({ page }) => {
    await setLang(page, "en");
    await open(page, "/signin");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByText("Welcome to")).toBeVisible();
    await expect(page.getByLabel("Phone number")).toBeVisible();
    await expect(page.getByText("We'll send you a code by SMS.")).toBeVisible();
    await expect(page.locator("main").getByLabel("Language")).toBeEnabled(); // le sélecteur (non compact) est sur la page de connexion
    expect(await frenchLeftovers(page)).toEqual([]);
    expect(await grave(page)).toEqual([]);
    await page.getByLabel("Phone number").fill(uniquePhone());
    await page.getByRole("button", { name: "Get the code" }).click();
    await expect(page.getByText("Code sent by SMS")).toBeVisible();
    await expect(page.getByText(/^Sent to /)).toBeVisible();
    await expect(page.getByRole("group", { name: "6-digit code" })).toBeVisible();
    await expect(page.getByLabel("6-digit code, digit 1 of 6")).toBeVisible();
    await expect(page.getByText("Demo mode")).toBeVisible();
    await expect(page.getByText("No SMS is sent.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Change number" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Resend in \d+ s$/ })).toBeDisabled();
    expect(await frenchLeftovers(page)).toEqual([]);
    expect(await grave(page)).toEqual([]);
  });

  test("I18N-K-2 /signin : le sélecteur change la langue de la page (anglais puis swahili)", async ({ page }) => {
    await open(page, "/signin");
    await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
    await page.locator("main").getByLabel("Langue").selectOption("en");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await page.locator("main").getByLabel("Language").selectOption("sw");
    await expect(page.getByRole("heading", { level: 1, name: "Ingia" })).toBeVisible();
    await expect(page.getByLabel("Namba ya simu")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pata msimbo" })).toBeVisible();
  });

  test("I18N-K-3 /me en anglais : navigation, commandes (statut traduit), sélecteur, déconnexion", async ({ makeActor }) => {
    const seller = await makeActor("Vendeur Langue K");
    const buyer = await makeActor("Acheteur Langue K");
    const item = await apiListing(seller.request, { priceMinor: 2500 });
    await apiOrder(buyer.request, item.id);
    const p = buyer.page;
    await setLang(p, "en");
    await open(p, "/me");
    await expect(p.getByRole("heading", { level: 1, name: "My profile" })).toBeVisible();
    const nav = p.getByRole("navigation", { name: "My account" });
    for (const label of ["Notifications", "My basket", "Wallet", "Sell an item", "Favourites", "My preferences (brands and sizes)", "My public profile"]) {
      await expect(nav.getByRole("link", { name: label })).toBeVisible();
    }
    await expect(p.getByRole("heading", { name: "My orders" })).toBeVisible();
    await expect(p.getByText("Purchase · Waiting for payment")).toBeVisible();
    await expect(p.locator("main").getByLabel("Language")).toBeEnabled();
    await expect(p.getByRole("button", { name: "Log out" })).toBeVisible();
    expect(await frenchLeftovers(p, { ignore: [/Vendeur|Acheteur|Robe/] })).toEqual([]);
    expect(await grave(p)).toEqual([]);
  });

  test("I18N-K-4 /me sans commande, en anglais ; en swahili : titres traduits", async ({ makeActor }) => {
    const a = await makeActor("Membre Vide K");
    await setLang(a.page, "en");
    await open(a.page, "/me");
    await expect(a.page.getByText("No orders")).toBeVisible();
    await expect(a.page.getByText("Your purchases and sales will show up here.")).toBeVisible();
    await expect(a.page.getByRole("link", { name: "Browse listings" })).toBeVisible();
    await setLang(a.page, "sw");
    await open(a.page, "/me");
    await expect(a.page.getByRole("heading", { level: 1, name: "Wasifu wangu" })).toBeVisible();
    await expect(a.page.getByRole("heading", { name: "Maagizo yangu" })).toBeVisible();
    await expect(a.page.getByRole("button", { name: "Toka" })).toBeVisible();
  });

  test("I18N-K-5 /me/preferences : textes anglais, erreur produite côté client, ajout et retrait avec annonces vocales traduites", async ({ makeActor }) => {
    const a = await makeActor("Membre Préférences K");
    const p = a.page;
    await setLang(p, "en");
    await open(p, "/me/preferences");
    await expect(p.getByRole("heading", { level: 1, name: "My preferences" })).toBeVisible();
    await expect(p.getByRole("heading", { name: "Followed brands" })).toBeVisible();
    await expect(p.getByRole("heading", { name: "Followed sizes" })).toBeVisible();
    await expect(p.getByText("No brand followed yet.")).toBeVisible();
    await expect(p.getByText("0 of 10").first()).toBeVisible();
    expect(await frenchLeftovers(p)).toEqual([]);
    expect(await grave(p)).toEqual([]);
    const addBrand = p.getByRole("button", { name: "Follow" }).first();
    await expect(addBrand).toBeEnabled();
    await addBrand.click(); // champ vide : message écrit par le composant lui-même
    await expect(p.getByRole("alert").filter({ hasText: "Enter a brand." })).toBeVisible();
    await p.getByLabel("Add a brand").fill("Zara");
    await addBrand.click();
    await expect(p.getByRole("status").filter({ hasText: "Brand added: Zara." })).toHaveCount(1);
    await expect(p.getByRole("button", { name: "Unfollow Zara" })).toBeVisible();
    await p.getByRole("button", { name: "Unfollow Zara" }).click();
    await expect(p.getByRole("status").filter({ hasText: "You no longer follow Zara." })).toHaveCount(1);
    await p.getByLabel("Add a size").fill("38");
    await p.getByRole("button", { name: "Follow" }).nth(1).click();
    await expect(p.getByRole("status").filter({ hasText: "Size added: 38." })).toHaveCount(1);
    await p.getByRole("button", { name: "Unfollow 38" }).click();
  });

  test("I18N-K-6 /me/notifications : textes anglais, libellés des SMS, enregistrement annoncé en anglais", async ({ makeActor }) => {
    const a = await makeActor("Membre Notifs K");
    const p = a.page;
    await setLang(p, "en");
    await open(p, "/me/notifications");
    await expect(p.getByRole("heading", { level: 1, name: "Notification settings" })).toBeVisible();
    await expect(p.getByText("In-app notifications are always on")).toBeVisible();
    await expect(p.getByRole("switch", { name: "Orders" })).toBeVisible();
    await expect(p.getByRole("switch", { name: "Disputes" })).toBeVisible();
    expect(await frenchLeftovers(p)).toEqual([]);
    expect(await grave(p)).toEqual([]);
    const sw = p.getByRole("switch", { name: "Disputes" });
    await expect(sw).toBeEnabled();
    await sw.click();
    await expect(p.getByText("Preference saved.")).toBeVisible();
    await sw.click(); // on remet l'état initial
    await expect(p.getByText("Preference saved.")).toBeVisible();
  });

  test("I18N-K-7 pages juridiques, 404 et page d'erreur d'article en anglais", async ({ page }) => {
    await setLang(page, "en");
    await open(page, "/legal");
    await expect(page.getByRole("heading", { level: 1, name: "Terms and privacy" })).toBeVisible();
    await expect(page.getByText("Coming soon")).toBeVisible();
    await expect(page.getByText("Local legal advice is needed before the public launch.")).toBeVisible();
    expect(await frenchLeftovers(page)).toEqual([]);
    expect(await grave(page)).toEqual([]);
    await open(page, "/legal/articles-interdits");
    await expect(page.getByRole("heading", { level: 1, name: "What you can't sell" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Banned items" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the sell form" })).toBeVisible();
    expect(await grave(page)).toEqual([]);
    await open(page, "/items/inexistant");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
    expect(await frenchLeftovers(page)).toEqual([]);
  });

  test("I18N-K-8 la page 404 en swahili", async ({ page }) => {
    await setLang(page, "sw");
    await open(page, "/items/inexistant");
    await expect(page.getByRole("heading", { name: "Ukurasa haupatikani" })).toBeVisible();
  });

  test("I18N-K-9 /offline : les quatre langues empilées, quel que soit le cookie, document en français, axe", async ({ page }) => {
    for (const lang of ["fr", "en", "sw"] as const) {
      await setLang(page, lang);
      await open(page, "/offline");
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
      await expect(page.getByRole("heading", { level: 1, name: "Pas de connexion" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "No connection" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Réseau ezali te" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Hakuna muunganisho" })).toBeVisible();
      await expect(page.locator('section[lang="en"]')).toHaveCount(1);
      await expect(page.locator('section[lang="sw"]')).toHaveCount(1);
      await expect(page.locator('section[lang="ln"]')).toHaveCount(1);
    }
    const retry = page.getByRole("button", { name: /Réessayer/ });
    await expect(retry).toContainText("Try again");
    await expect(retry).toContainText("Meka lisusu");
    await expect(retry).toContainText("Jaribu tena");
    expect(await grave(page)).toEqual([]);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test("I18N-K-10 l'invitation à installer s'affiche en anglais et se ferme", async ({ page }) => {
    await setLang(page, "en");
    await open(page, "/");
    await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })));
    const banner = page.getByRole("region", { name: "Install the app" });
    await expect(banner).toBeVisible();
    await expect(banner.getByText("Install the app on your phone")).toBeVisible();
    await expect(banner.getByRole("button", { name: "Install", exact: true })).toBeVisible();
    await banner.getByRole("button", { name: "Close the install prompt" }).click();
    await expect(banner).toHaveCount(0);
  });

  test("I18N-K-11 pas de défilement horizontal à 320 px en anglais et en swahili (connexion, profil)", async ({ makeActor, page }) => {
    const a = await makeActor("Membre Étroit K");
    await page.setViewportSize({ width: 320, height: 700 });
    await a.page.setViewportSize({ width: 320, height: 700 });
    for (const lang of ["en", "sw"] as const) {
      await setLang(a.page, lang);
      for (const url of ["/me", "/me/preferences", "/me/notifications", "/legal", "/items/inexistant"]) {
        await open(a.page, url);
        expect(await noHorizontalScroll(a.page), `${lang} ${url}`).toBe(true);
      }
      await setLang(page, lang);
      await open(page, "/signin");
      expect(await noHorizontalScroll(page), `${lang} /signin`).toBe(true);
    }
  });
});
