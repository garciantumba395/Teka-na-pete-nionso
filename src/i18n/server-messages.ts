import { DEFAULT_LOCALE, type Locale } from "./config";
import { NAMESPACES, translatorFor } from "./catalog";

// Traduction des messages produits CÔTÉ SERVEUR (AppError, validation). Les sites `new AppError("CODE", "texte français", 4xx)` ne changent pas :
// le texte français sert de clé. On le retrouve dans les espaces « errors », « validation », « prohibited » et « misc_o » (table inverse
// « texte français -> clé », construite une fois). Un texte à variables (« {max} ») devient un motif qui capture la valeur, puis la réinjecte
// dans la traduction. Texte inconnu (ou modifié par l'équipe, ex. règle éditée) : renvoyé INCHANGÉ, jamais d'erreur.

const SPACES = new Set(["errors", "validation", "prohibited", "misc_o"]);
const PLURAL = /_(one|other)$/;

interface Entry {
  /** Clé complète « espace.clé » (sans suffixe de pluriel). */
  key: string;
  /** Variable de pluriel (« count »), si la clé est _one/_other. */
  plural: boolean;
}
interface PatternEntry extends Entry {
  re: RegExp;
  names: string[];
  /** Longueur du texte fixe : les motifs les plus précis passent d'abord. */
  fixed: number;
}

let exact: Map<string, Entry> | null = null;
let patterns: PatternEntry[] = [];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function build() {
  exact = new Map();
  patterns = [];
  for (const ns of NAMESPACES) {
    if (!SPACES.has(ns.name)) continue;
    for (const [k, fr] of Object.entries(ns.fr)) {
      const plural = PLURAL.test(k);
      const entry: Entry = { key: `${ns.name}.${k.replace(PLURAL, "")}`, plural };
      const names: string[] = [];
      let fixed = 0;
      let src = "";
      let last = 0;
      for (const m of fr.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
        const lit = fr.slice(last, m.index);
        src += escapeRe(lit);
        fixed += lit.length;
        src += "(.+?)";
        names.push(m[1]);
        last = (m.index ?? 0) + m[0].length;
      }
      if (!names.length) {
        if (!exact.has(fr)) exact.set(fr, entry);
        continue;
      }
      const tail = fr.slice(last);
      src += escapeRe(tail);
      fixed += tail.length;
      patterns.push({ ...entry, re: new RegExp(`^${src}$`, "s"), names, fixed });
    }
  }
  patterns.sort((a, b) => b.fixed - a.fixed);
}

/** Traduit un message serveur français dans la langue demandée ; le texte inconnu (ou déjà traduit) revient inchangé. */
export function translateServerMessage(message: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE || typeof message !== "string" || !message) return message;
  try {
    if (!exact) build();
    const t = translatorFor(locale);
    const hit = exact!.get(message);
    if (hit) return t(hit.key);
    for (const p of patterns) {
      const m = p.re.exec(message);
      if (!m) continue;
      const vars: Record<string, string | number> = {};
      p.names.forEach((n, i) => (vars[n] = m[i + 1]));
      if (p.plural) vars.count = Number(vars.count);
      return t(p.key, vars);
    }
  } catch {
    // Une traduction ne doit jamais faire échouer une réponse d'erreur.
  }
  return message;
}

/** Le texte français est-il connu de la table (exact ou motif) ? Sert au test de couverture. */
export function hasServerMessage(message: string): boolean {
  if (!exact) build();
  return exact!.has(message) || patterns.some((p) => p.re.test(message));
}

/** Traduit chaque valeur d'un objet `details` (messages par champ). */
export function translateDetails(details: Record<string, string> | undefined, locale: Locale): Record<string, string> | undefined {
  if (!details || locale === DEFAULT_LOCALE) return details;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(details)) out[k] = translateServerMessage(v, locale);
  return out;
}

/**
 * Libellé et message d'une règle d'article interdit, traduits PAR IDENTIFIANT DE RÈGLE (jamais de mots-clés ici).
 * Si l'équipe a modifié le texte français de la règle, on garde son texte : la traduction serait périmée.
 */
export function localizeRule<R extends { id: string; label: string; message: string }>(rule: R, locale: Locale): R {
  if (locale === DEFAULT_LOCALE) return rule;
  const t = translatorFor(locale);
  const fr = translatorFor(DEFAULT_LOCALE);
  const pick = (field: "label" | "message") => {
    const key = `prohibited.rule_${rule.id}_${field}`;
    return fr(key) === rule[field] ? t(key) : rule[field];
  };
  return { ...rule, label: pick("label"), message: pick("message") };
}
