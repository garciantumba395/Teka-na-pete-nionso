import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { seedReference } from "../data/pg/seed";
import { CATEGORY_NAMES } from "../data/seed";
import { endTestPool, MIGRATIONS, TEST_URL, testPool } from "./pg-env";

const suite = TEST_URL ? describe : describe.skip;
afterAll(endTestPool);

// ---- agent P : la migration 0013 complète sans écraser et se rejoue sans effet.
suite("PostgreSQL : migration 0013_category_names", () => {
  const sql = () => readFileSync(join(MIGRATIONS, "0013_category_names.sql"), "utf8");
  const names = async (slug: string) => (await (await testPool()).query(`select name from categories where slug = $1`, [slug])).rows[0]?.name;
  const snapshot = async () => (await (await testPool()).query(`select slug, name from categories order by slug`)).rows;

  it("complète les lignes existantes, sans écraser les modifications de l'équipe, et se rejoue sans changement", async () => {
    const p = await testPool();
    await seedReference(p); // ce fichier peut passer en premier sur une base neuve : ne pas dépendre des données d'un autre
    // état « avant » : seulement le français, sauf deux retouches faites à la main
    await p.query(`update categories set name = jsonb_build_object('fr', name->>'fr')`);
    await p.query(`update categories set name = name || '{"en": "Gowns", "sw": "Nguo ndefu"}' where slug = 'robes'`);
    await p.query(`update categories set name = name || '{"ln": "Bilamba ya likolo"}' where slug = 'hauts'`);
    await p.query(sql());
    expect(await names("robes")).toEqual({ fr: "Robes", en: "Gowns", sw: "Nguo ndefu", ln: "Robes" }); // retouches conservées, ln complété
    expect(await names("hauts")).toEqual({ fr: "Hauts", en: "Tops", ln: "Bilamba ya likolo" }); // sw reste absent
    expect(await names("femme")).toEqual({ fr: "Femme", ...CATEGORY_NAMES["cat-femme"] });
    expect(await names("chaussures-f")).toEqual({ fr: "Chaussures femme", ...CATEGORY_NAMES["cat-chaussures-f"] });
    const after1 = await snapshot();
    await p.query(sql()); // rejeu
    expect(await snapshot()).toEqual(after1);
    for (const r of after1) expect(r.name.fr).toBeTruthy();
    // remise en état de référence pour les autres fichiers de test
    await p.query(`update categories set name = jsonb_build_object('fr', name->>'fr')`);
    await p.query(sql());
  });
});
