import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { categoryLabel } from "../categories";
import { CATEGORY_NAMES, seedCategories } from "../data/seed";

describe("categoryLabel", () => {
  const c = { name: "Hauts", names: { en: "Tops" } };
  it("français = nom de référence", () => expect(categoryLabel(c, "fr")).toBe("Hauts"));
  it("langue présente", () => expect(categoryLabel(c, "en")).toBe("Tops"));
  it("langue absente : repli sur le français", () => {
    expect(categoryLabel(c, "ln")).toBe("Hauts");
    expect(categoryLabel(c, "sw")).toBe("Hauts");
  });
  it("names absent ou vide : repli sur le français", () => {
    expect(categoryLabel({ name: "Robes" }, "en")).toBe("Robes");
    expect(categoryLabel({ name: "Robes", names: {} }, "sw")).toBe("Robes");
  });
});

describe("noms de catégories du seed", () => {
  const cats = seedCategories();
  it("toutes les catégories ont l'anglais ; clés du tableau = catégories du seed", () => {
    expect(Object.keys(CATEGORY_NAMES).sort()).toEqual(cats.map((c) => `cat-${c.slug}`).sort());
    for (const c of cats) expect(c.names?.en).toBeTruthy();
  });
  it("noms français inchangés", () => {
    expect(cats.map((c) => c.name)).toEqual([
      "Femme", "Robes", "Hauts", "Pagnes et tissus", "Chaussures femme", "Sacs", "Homme", "Chemises", "Pantalons", "Chaussures homme",
      "Enfant", "Vêtements enfant", "Jouets", "Maison", "Cuisine", "Décoration", "Électronique", "Téléphones et accessoires", "Audio",
    ]);
  });
  it("la migration 0013 contient exactement les mêmes valeurs que le seed", () => {
    const sql = readFileSync(join(__dirname, "..", "..", "..", "db", "migrations", "0013_category_names.sql"), "utf8");
    const rows = [...sql.matchAll(/^\s*\('([a-z-]+)', '(\{.*\})'\),?$/gm)].map((m) => [m[1], JSON.parse(m[2].replace(/''/g, "'"))] as const);
    expect(rows).toHaveLength(cats.length);
    for (const [slug, names] of rows) expect(names).toEqual(CATEGORY_NAMES[`cat-${slug}`]);
  });
  it("aucune valeur avec espaces en bordure", () => {
    for (const n of Object.values(CATEGORY_NAMES)) for (const v of Object.values(n)) expect(v).toBe(v.trim());
  });
});
