import { cleanLine } from "./text";
import { NextResponse } from "next/server";
import { AppError, isAppError } from "./types";
import { getLocale } from "@/i18n/server";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { translateDetails, translateServerMessage } from "@/i18n/server-messages";

/** Langue de la requête en cours (cookie > en-tête) ; français hors contexte de requête. Jamais d'exception. */
async function requestLocale(): Promise<Locale> {
  try {
    return await getLocale();
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, { status, headers });
}

/** Enveloppe commune : erreurs métier -> JSON stable { error: { code, message, details } }. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (isAppError(e)) {
      const headers: Record<string, string> = {};
      if (e.code === "RATE_LIMITED" && e.details?.retryAfter) headers["Retry-After"] = e.details.retryAfter;
      const locale = await requestLocale();
      return json({ error: { code: e.code, message: translateServerMessage(e.message, locale), details: e.code === "RATE_LIMITED" ? undefined : translateDetails(e.details, locale) } }, e.status, headers);
    }
    // Jamais de détail interne dans la réponse.
    console.error("[api] erreur inattendue", e);
    return json({ error: { code: "INTERNAL", message: translateServerMessage("Une erreur est survenue. Réessaie dans un instant.", await requestLocale()) } }, 500);
  }
}

const MAX_BODY = 15 * 1024 * 1024; // 15 Mo : 20 photos compressées + marge

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) throw new AppError("PAYLOAD_TOO_LARGE", "Les données envoyées sont trop volumineuses.", 413);
  // Un formulaire HTML d'un autre site ne peut envoyer que text/plain, urlencoded ou multipart : exiger du JSON coupe cette voie (CSRF).
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Format de requête non pris en charge.", 415);
  try {
    return (await req.json()) as T;
  } catch {
    throw new AppError("BAD_JSON", "Requête illisible.", 400);
  }
}

export const asString = (v: unknown, max = 5000): string => (typeof v === "string" ? cleanLine(v).slice(0, max) : "");
export const asNumber = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

export function num(v: string | null): number | undefined {
  if (v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
