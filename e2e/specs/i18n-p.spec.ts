import { apiListing, expect, test } from "../support";

// agent P : noms de catégories traduits, vérifiés par l'API (les écrans appellent categoryLabel).
test.describe("P Noms de catégories", () => {
  test("P-1 GET /api/v1/categories renvoie names ; le français est inchangé ; repli sur le français quand une langue manque", async ({ request }) => {
    const r = await request.get("/api/v1/categories");
    expect(r.status()).toBe(200);
    const { categories } = (await r.json()) as { categories: { slug: string; name: string; names?: Record<string, string> }[] };
    expect(categories.length).toBeGreaterThanOrEqual(19);
    const by = new Map(categories.map((c) => [c.slug, c]));
    expect(by.get("robes")).toMatchObject({ name: "Robes", names: { en: "Dresses", ln: "Robes", sw: "Magauni" } });
    expect(by.get("pagnes")).toMatchObject({ name: "Pagnes et tissus", names: { en: "Pagnes and fabrics" } });
    // « Hauts » n'a que l'anglais : ln et sw absents (le français s'affiche)
    const hauts = by.get("hauts")!;
    expect(hauts.name).toBe("Hauts");
    expect(hauts.names).toEqual({ en: "Tops" });
    for (const c of categories) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.names?.en, `anglais manquant pour ${c.slug}`).toBeTruthy();
      expect(Object.keys(c.names ?? {}).every((k) => ["en", "ln", "sw"].includes(k))).toBe(true);
    }
  });

  test("P-2 la fiche d'annonce renvoie categoryName (français) et categoryNames", async ({ makeActor }) => {
    const seller = await makeActor("Vendeur catégories");
    const item = await apiListing(seller.request);
    const r = await seller.request.get(`/api/v1/items/${item.id}`);
    expect(r.status()).toBe(200);
    const d = (await r.json()).item;
    expect(d.categoryName).toBe("Robes");
    expect(d.categoryNames).toEqual({ en: "Dresses", ln: "Robes", sw: "Magauni" });
  });
});
