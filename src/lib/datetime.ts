import { INTL_LOCALE, type Locale } from "@/i18n/config";

// Heures affichées dans un fuseau fixe (Africa/Kinshasa), identique côté serveur et côté navigateur :
// le fuseau du téléphone ou du serveur n'entre jamais en jeu. La langue (3ᵉ paramètre) est celle de l'interface ; français par défaut.
const TZ = "Africa/Kinshasa";
const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(locale: Locale, month: "long" | "short"): Intl.DateTimeFormat {
  const key = `${locale}:${month}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month, hour: "2-digit", minute: "2-digit", timeZone: TZ });
    cache.set(key, f);
  }
  return f;
}

export const formatDateTime = (ms: number, locale: Locale = "fr"): string => formatter(locale, "long").format(new Date(ms));
export const formatDateTimeShort = (ms: number, locale: Locale = "fr"): string => formatter(locale, "short").format(new Date(ms));
