import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Un composant du navigateur qui importe un catalogue, même par un module intermédiaire, envoie quatre langues sur chaque page.
// Seul « common » (secours hors composant, dans api.ts) est admis. Les textes arrivent par I18nProvider, dans la langue du membre.
const SRC = resolve(__dirname, "../..");
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
const find = (base: string) => [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((p) => existsSync(p));
function deps(file: string): string[] {
  const text = readFileSync(file, "utf8").replace(/^(import|export) type [^;]*;/gm, "");
  return [...text.matchAll(/(?:from|import)\s*\(?"([^"]+)"/g)].flatMap(([, s]) => {
    const base = s.startsWith("@/") ? join(SRC, s.slice(2)) : s.startsWith(".") ? resolve(dirname(file), s) : null;
    const hit = base && find(base);
    return hit ? [hit] : [];
  });
}

describe("poids envoyé au navigateur", () => {
  it("aucun composant client n'importe un catalogue de textes", () => {
    const leaks: string[] = [];
    const clients = files(SRC).filter((f) => readFileSync(f, "utf8").trimStart().startsWith('"use client"'));
    expect(clients.length).toBeGreaterThan(20);
    for (const root of clients) {
      const seen = new Set<string>();
      const walk = (f: string, path: string[]) => {
        if (seen.has(f)) return;
        seen.add(f);
        const rel = relative(SRC, f);
        if (/^i18n\/(ns\/|catalog)/.test(rel) && rel !== "i18n/ns/common.ts") leaks.push([...path, rel].join(" → "));
        else for (const d of deps(f)) walk(d, [...path, rel]);
      };
      walk(root, []);
    }
    expect(leaks).toEqual([]);
  });
});
