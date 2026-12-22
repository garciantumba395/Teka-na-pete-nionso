import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAMESPACES } from "../catalog";
import { hasServerMessage, localizeRule, translateDetails, translateServerMessage } from "../server-messages";
import { DEFAULT_RULES } from "@/lib/prohibited";
import { cleanFollowValue, followLimitError } from "@/lib/discovery";
import { validateListing } from "@/lib/validation";
import { parse, itemCreate, parseId } from "@/lib/schemas";
import { AppError } from "@/lib/types";
import type { Category } from "@/lib/types";

// ---------------------------------------------------------------------------------------------------------------- balayage du code source

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    if (f === "__tests__" || f === "node_modules") continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

interface Lit {
  value: string; // texte avec « § » à la place de chaque ${expression}
  dynamic: boolean;
}

/** Littéraux de chaîne d'une portion de code, en sautant les commentaires ; les ${…} des gabarits deviennent « § ». */
function literals(code: string): Lit[] {
  const out: Lit[] = [];
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") { while (i < code.length && code[i] !== "\n") i++; continue; }
    if (c === "/" && code[i + 1] === "*") { i = code.indexOf("*/", i + 2) + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1; let s = "";
      while (j < code.length && code[j] !== c) { if (code[j] === "\\") { s += code[j + 1]; j += 2; } else s += code[j++]; }
      out.push({ value: s, dynamic: false });
      i = j + 1; continue;
    }
    if (c === "`") {
      let j = i + 1; let s = ""; let dynamic = false;
      while (j < code.length && code[j] !== "`") {
        if (code[j] === "\\") { s += code[j + 1]; j += 2; }
        else if (code[j] === "$" && code[j + 1] === "{") {
          let depth = 1; j += 2;
          while (j < code.length && depth) { if (code[j] === "{") depth++; else if (code[j] === "}") depth--; else if (code[j] === "`") { j = code.indexOf("`", j + 1); } j++; }
          s += "§"; dynamic = true;
        } else s += code[j++];
      }
      out.push({ value: s, dynamic });
      i = j + 1; continue;
    }
    i++;
  }
  return out;
}

/** Corps (arguments) de chaque `new AppError(` : de la parenthèse ouvrante à la fermante, en respectant chaînes et gabarits. */
function appErrorCalls(src: string): string[] {
  const calls: string[] = [];
  for (const m of src.matchAll(/new AppError\(/g)) {
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    let depth = 1;
    while (i < src.length && depth) {
      const c = src[i];
      if (c === '"' || c === "'") { i++; while (src[i] !== c) { if (src[i] === "\\") i++; i++; } }
      else if (c === "`") {
        i++;
        while (src[i] !== "`") {
          if (src[i] === "\\") i++;
          else if (src[i] === "$" && src[i + 1] === "{") {
            let d = 1; i += 2;
            while (d) { if (src[i] === "{") d++; else if (src[i] === "}") d--; else if (src[i] === "`") { i++; while (src[i] !== "`") i++; } i++; }
            continue;
          }
          i++;
        }
      } else if (c === "(") depth++;
      else if (c === ")") depth--;
      i++;
    }
    calls.push(src.slice(start, i - 1));
  }
  return calls;
}

const isCode = (s: string) => /^[A-Z][A-Z0-9_]*$/.test(s);
/** Un littéral est un « texte » s'il contient une lettre et une espace (ou finit par un point) : exclut codes, clés d'objet, valeurs techniques. */
const isText = (s: string) => !isCode(s) && /[A-Za-zÀ-ÿ]/.test(s) && (/\s/.test(s) || /[.!?]$/.test(s)) && !/^[a-z_]+(,[a-z_]+)*$/.test(s);

/** Gabarits dont la partie dynamique est composée par le code : on vérifie les messages réels qu'ils produisent (voir plus bas). */
const COMPOSED = [
  "§ introuvable.", // notFound(what) / parseId(raw, what)
  "Écris une §.", // cleanFollowValue
  "Une § est limitée à § caractères.",
  "Tu peux suivre § § au maximum. Retire-en une avant d'en ajouter.", // followLimitError
  "Maximum § §.",
  "Commande impossible, § : §. Retire-§ du lot pour continuer.", // cart.ts : deux variantes écrites en dur dans errors
  "Code incorrect. Il te reste § essai§.",
  "Transaction § déséquilibrée de §",
];

const SRC = join(process.cwd(), "src");
const FILES = walk(SRC).filter((f) => !f.includes("/src/i18n/"));

describe("messages serveur : couverture du code source", () => {
  it("chaque AppError(…, \"texte\", …) du code source a une entrée française dans errors/validation/prohibited", () => {
    const missing: string[] = [];
    const seen = new Set<string>();
    let sites = 0;
    for (const f of FILES) {
      const src = readFileSync(f, "utf8");
      for (const call of appErrorCalls(src)) {
        sites++;
        for (const lit of literals(call).slice(1)) {
          if (!isText(lit.value)) continue;
          if (lit.dynamic) {
            // Gabarit à valeurs numériques : on teste un exemple réel ; les gabarits composés sont vérifiés par le test suivant.
            if (!COMPOSED.includes(lit.value) && !/^Commande impossible,/.test(lit.value) && !hasServerMessage(lit.value.replace(/§/g, "7"))) missing.push(`${f.replace(SRC, "src")}: gabarit non couvert « ${lit.value} »`);
            continue;
          }
          seen.add(lit.value);
          if (!hasServerMessage(lit.value)) missing.push(`${f.replace(SRC, "src")}: « ${lit.value} »`);
        }
      }
    }
    expect(sites).toBeGreaterThan(200); // le balayage voit bien les centaines de sites
    expect(seen.size).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  });

  it("les messages de validation (schemas.ts, validation.ts, constantes de message) ont une entrée française", () => {
    const missing: string[] = [];
    for (const f of ["lib/schemas.ts", "lib/validation.ts", "lib/photos.ts", "lib/cart.ts", "lib/session.ts", "lib/ratelimit.ts", "lib/jobs.ts"]) {
      const src = readFileSync(join(SRC, f), "utf8");
      for (const lit of literals(src)) {
        if (lit.dynamic || !isText(lit.value)) continue;
        // On ne garde que les phrases (majuscule initiale, ponctuation finale) : exclut libellés de condition, regex, commentaires de code.
        if (!/^[A-ZÉ].*[.!?]$/.test(lit.value) || /^[A-Z]{2,}/.test(lit.value)) continue;
        if (!hasServerMessage(lit.value)) missing.push(`${f}: « ${lit.value} »`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("les gabarits composés par le code produisent des messages reconnus (vérifiés sur les vraies fonctions)", () => {
    const msgs: string[] = [];
    for (const kind of ["brand", "size"] as const) {
      for (const raw of ["", "x".repeat(300)]) {
        try { cleanFollowValue(kind, raw); } catch (e) { const a = e as AppError; msgs.push(a.message, ...Object.values(a.details ?? {})); }
      }
      const le = followLimitError(kind);
      msgs.push(le.message, ...Object.values(le.details ?? {}));
    }
    try { parseId("inexistant", "Commande"); } catch (e) { msgs.push((e as AppError).message); }
    try { parse(itemCreate, { title: "x" }); } catch (e) { const a = e as AppError; msgs.push(a.details?.title ?? ""); }
    // Tous les noms passés à notFound("…") et parseId(…, "…") dans le code.
    for (const f of FILES) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/notFound\("([^"]+)"\)|parseId\([^)]*, "([^"]+)"\)/g)) msgs.push(`${m[1] ?? m[2]} introuvable.`);
    }
    expect(msgs.length).toBeGreaterThan(10);
    const unknown = [...new Set(msgs)].filter((m) => !hasServerMessage(m));
    expect(unknown).toEqual([]);
  });

  it("validateListing : chaque message possible est connu", () => {
    const cat: Category = { id: "c", name: "x", slug: "x", isSellable: false } as unknown as Category;
    const bad = validateListing({ title: "x", description: "d".repeat(2001), categoryId: "zz", condition: "?", priceMinor: 0, currency: "EUR", photos: [], brand: "b".repeat(41), sizeLabel: "s".repeat(21) }, [cat]);
    const bad2 = validateListing({ title: "ok titre", description: "", categoryId: "c", condition: "good", priceMinor: 150, currency: "CDF", photos: Array(30).fill("p") }, [cat]);
    const bad3 = validateListing({ title: "ok titre", description: "", categoryId: "c", condition: "good", priceMinor: 999_999_999, currency: "USD", photos: ["p"] }, [cat]);
    const all = [...Object.values(bad), ...Object.values(bad2), ...Object.values(bad3)].filter(Boolean) as string[];
    expect(all.length).toBeGreaterThan(8);
    expect(all.filter((m) => !hasServerMessage(m))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------- traduction

describe("translateServerMessage", () => {
  it("laisse le français inchangé, au caractère près", () => {
    for (const m of ["Annonce introuvable.", "Code incorrect. Il te reste 2 essais.", "texte inconnu"]) expect(translateServerMessage(m, "fr")).toBe(m);
  });
  it("traduit un texte exact", () => {
    expect(translateServerMessage("Annonce introuvable.", "en")).toBe("Listing not found.");
    expect(translateServerMessage("Annonce introuvable.", "sw")).toBe("Tangazo halipatikani.");
    expect(translateServerMessage("Connecte-toi pour continuer.", "ln")).toBe("Kota mpo na kokoba.");
  });
  it("capture les variables par motif et les réinjecte", () => {
    expect(translateServerMessage("Ton panier est plein (20 articles au plus).", "en")).toBe("Your basket is full (20 items at most).");
    expect(translateServerMessage("Tu peux ajouter 8 photos au maximum.", "en")).toBe("You can add up to 8 photos.");
    expect(translateServerMessage("Maximum 40 caractères.", "sw")).toBe("Herufi 40 kwa upeo.");
    expect(translateServerMessage("Transaction t1 déséquilibrée de -5", "en")).toBe("Transaction t1 unbalanced by -5");
    expect(translateServerMessage("Commande impossible, cet article n'est plus disponible : « Robe ». Retire-le du lot pour continuer.", "en")).toBe(
      "Can't place the order, this item is no longer available: « Robe ». Remove it from the bundle to continue.",
    );
  });
  it("gère le pluriel (essai / essais)", () => {
    expect(translateServerMessage("Code incorrect. Il te reste 1 essai.", "en")).toBe("Incorrect code. You have 1 attempt left.");
    expect(translateServerMessage("Code incorrect. Il te reste 2 essais.", "en")).toBe("Incorrect code. You have 2 attempts left.");
  });
  it("renvoie le texte inchangé s'il est inconnu, et le français quand ln n'a pas la clé (argent, sécurité)", () => {
    expect(translateServerMessage("Un message que personne n'a prévu.", "en")).toBe("Un message que personne n'a prévu.");
    expect(translateServerMessage("", "en")).toBe("");
    expect(translateServerMessage("Ton solde disponible est insuffisant (frais de retrait inclus).", "ln")).toBe("Ton solde disponible est insuffisant (frais de retrait inclus).");
    expect(translateServerMessage("Ton solde disponible est insuffisant (frais de retrait inclus).", "sw")).toBe("Salio lako halitoshi (pamoja na ada ya kutoa pesa).");
    expect(translateServerMessage("Ton solde disponible est insuffisant (frais de retrait inclus).", "en")).toBe("Your available balance is too low (withdrawal fee included).");
    expect(translateServerMessage("Ton compte est suspendu suite à un signalement. Contacte l'assistance.", "ln")).toContain("suspendu");
  });
  it("traduit chaque valeur de details", () => {
    expect(translateDetails({ title: "Choisis une catégorie.", x: "inconnu" }, "en")).toEqual({ title: "Choose a category.", x: "inconnu" });
    expect(translateDetails(undefined, "en")).toBeUndefined();
    const d = { a: "Requête illisible." };
    expect(translateDetails(d, "fr")).toBe(d);
  });
});

// ---------------------------------------------------------------------------------------------------------------- articles interdits

describe("articles interdits : traduction par identifiant de règle", () => {
  const fr = NAMESPACES.find((n) => n.name === "prohibited")!;
  it("chaque règle du jeu par défaut a libellé et message identiques en français, et traduits en anglais", () => {
    for (const r of DEFAULT_RULES) {
      expect(fr.fr[`rule_${r.id}_label`], r.id).toBe(r.label);
      expect(fr.fr[`rule_${r.id}_message`], r.id).toBe(r.message);
      expect(fr.en[`rule_${r.id}_label`], r.id).toBeTruthy();
      expect(fr.en[`rule_${r.id}_message`], r.id).toBeTruthy();
    }
  });
  it("l'espace ne contient que des clés de libellé et de message, et jamais un mot-clé", () => {
    for (const k of Object.keys(fr.fr)) expect(k).toMatch(/^rule_[a-z]+_(label|message)$/);
    const text = JSON.stringify([fr.fr, fr.en, fr.ln, fr.sw]).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    for (const r of DEFAULT_RULES) {
      // Un mot-clé de 6 lettres ou plus ne doit apparaître nulle part (les mots courts sont des mots ordinaires : « arme », « or »).
      const fold = (x: string) => x.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
      const own = fold(`${r.label} ${r.message}`);
      for (const kw of r.keywords.filter((k) => k.length >= 8 && !/\s/.test(k) && !own.includes(k))) expect(text.includes(kw), `${r.id}: ${kw}`).toBe(false);
    }
  });
  it("localizeRule traduit le libellé et le message, et garde le texte d'une règle modifiée par l'équipe", () => {
    const r = DEFAULT_RULES.find((x) => x.id === "armes")!;
    const en = localizeRule({ id: r.id, label: r.label, message: r.message }, "en");
    expect(en.label).toBe("Weapons and ammunition");
    expect(en.message).toContain("can't be sold here");
    const edited = localizeRule({ id: r.id, label: "Libellé édité", message: r.message }, "en");
    expect(edited.label).toBe("Libellé édité");
    expect(localizeRule({ id: "nouvelle", label: "Autre", message: "Autre." }, "en").label).toBe("Autre");
    const same = { id: r.id, label: r.label, message: r.message };
    expect(localizeRule(same, "fr")).toBe(same);
  });
  it("le message d'un refus (PROHIBITED_ITEM) est traduit comme n'importe quel message serveur", () => {
    const r = DEFAULT_RULES.find((x) => x.id === "drogues")!;
    expect(translateServerMessage(r.message, "en")).toBe("Drugs, narcotics and their derivatives are banned from sale. This listing can't be published.");
  });
});

describe("espaces errors / validation : qualité", () => {
  it("textes français uniques (sinon la table inverse serait ambiguë) et variables identiques dans toutes les langues", () => {
    const seen = new Map<string, string>();
    const problems: string[] = [];
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const ns of NAMESPACES.filter((n) => ["errors", "validation", "prohibited", "misc_o"].includes(n.name))) {
      for (const [k, v] of Object.entries(ns.fr)) {
        if (seen.has(v)) problems.push(`doublon « ${v} » : ${seen.get(v)} / ${ns.name}.${k}`);
        seen.set(v, `${ns.name}.${k}`);
        for (const l of ["en", "ln", "sw"] as const) if (ns[l][k] !== undefined && vars(ns[l][k]) !== vars(v)) problems.push(`${ns.name}.${k} (${l}) : variables différentes`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("AppError : exemple de bout en bout", () => {
  it("une AppError française est traduite sans changer le site qui la lève", () => {
    const e = new AppError("NOT_FOUND", "Commande introuvable.", 404);
    expect(translateServerMessage(e.message, "en")).toBe("Order not found.");
    expect(e.message).toBe("Commande introuvable.");
  });
});
