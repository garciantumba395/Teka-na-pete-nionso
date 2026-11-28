"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { api, ApiError } from "./api";
import { formatMoney } from "@/lib/money";
import type { Area, Currency, ShippingQuote } from "@/lib/types";
import { useI18n } from "@/i18n/client";
import courierNs from "@/i18n/ns/courier";
import type { Translator } from "@/i18n/translate";

// Choix du mode de livraison, partagé entre le sélecteur (dans la page) et le bouton « Acheter » (dans la barre du bas).
// Petit magasin au niveau du module : les deux composants clients sont rendus à des endroits différents de la page.
export interface DeliveryState {
  method: "hand_delivery" | "courier";
  areaId: string;
  landmark: string;
}
const DEFAULT: DeliveryState = { method: "hand_delivery", areaId: "", landmark: "" };
let state: DeliveryState = DEFAULT;
const subs = new Set<() => void>();
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => { subs.delete(cb); };
};
function setDelivery(patch: Partial<DeliveryState>) {
  state = { ...state, ...patch };
  subs.forEach((cb) => cb());
}
export function useDelivery(): DeliveryState {
  return useSyncExternalStore(subscribe, () => state, () => DEFAULT);
}

/** Erreurs de saisie du mode coursier, avant tout appel au serveur (le serveur revalide toujours).
 *  `t` : traducteur de l'appelant (useI18n) ; sans lui, le texte sort en français. */
export function courierProblem(d: DeliveryState, t?: Translator): string | null {
  if (d.method !== "courier") return null;
  if (!d.areaId) return t ? t("courier.problem_area") : courierNs.fr.problem_area;
  if (d.landmark.trim().length < 3) return t ? t("courier.problem_landmark") : courierNs.fr.problem_landmark;
  return null;
}

export function DeliveryPicker({ itemId, currency, protectedPriceMinor }: { itemId: string; currency: Currency; protectedPriceMinor: number }) {
  const { t, locale } = useI18n();
  const d = useDelivery();
  const [communes, setCommunes] = useState<Area[]>([]);
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Nouvelle annonce : on repart du choix par défaut.
  useEffect(() => {
    setDelivery({ ...DEFAULT });
  }, [itemId]);

  useEffect(() => {
    if (d.method !== "courier" || communes.length > 0) return;
    let live = true;
    api<{ areas: Area[] }>("/areas")
      .then((r) => { if (live) setCommunes(r.areas.filter((a) => a.kind === "commune")); })
      .catch(() => { if (live) setQuoteError(t("courier.areas_error")); });
    return () => { live = false; };
  }, [d.method, communes.length, t]);

  useEffect(() => {
    if (d.method !== "courier" || !d.areaId) return;
    let live = true;
    api<{ quote: ShippingQuote }>(`/shipping/quote?itemId=${encodeURIComponent(itemId)}&areaId=${encodeURIComponent(d.areaId)}`)
      .then((r) => { if (live) { setQuote(r.quote); setQuoteError(null); } })
      .catch((e) => { if (live) { setQuote(null); setQuoteError(e instanceof ApiError ? e.message : t("orders.unexpected")); } });
    return () => { live = false; };
  }, [d.method, d.areaId, itemId, t]);

  const radio = (value: DeliveryState["method"], title: string, hint: string) => (
    <label className="row" style={{ display: "flex", gap: "var(--space-12)", alignItems: "flex-start", cursor: "pointer" }}>
      <input type="radio" name="delivery" value={value} checked={d.method === value} onChange={() => setDelivery({ method: value })} style={{ marginTop: 4 }} />
      <span><strong style={{ display: "block" }}>{title}</strong><span className="hint">{hint}</span></span>
    </label>
  );

  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="h2" style={{ marginBottom: "var(--space-8)" }}>{t("courier.delivery_title")}</legend>
      {radio("hand_delivery", t("courier.hand_title"), t("courier.hand_hint"))}
      {radio("courier", t("courier.courier_title"), t("courier.courier_hint"))}
      {d.method === "courier" && (
        <div className="stack">
          <div className="field">
            <label htmlFor="d-area">{t("courier.area_label")}</label>
            <select id="d-area" className="input" value={d.areaId} onChange={(e) => setDelivery({ areaId: e.target.value })}>
              <option value="">{t("courier.area_choose")}</option>
              {communes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="d-landmark">{t("courier.landmark_label")}</label>
            <input id="d-landmark" className="input" maxLength={200} value={d.landmark} onChange={(e) => setDelivery({ landmark: e.target.value })} aria-describedby="d-landmark-hint" />
            <span id="d-landmark-hint" className="hint">{t("courier.landmark_hint")}</span>
          </div>
          <p className="hint" style={{ margin: 0 }} role="status">
            {quote
              ? <>{t("courier.quote_delivery")} <strong className="tnum">{formatMoney(quote.shippingMinor, quote.currency, locale)}</strong>. {t("courier.quote_total")} <strong className="tnum">{formatMoney(protectedPriceMinor + quote.shippingMinor, currency, locale)}</strong>.</>
              : quoteError ?? t("courier.quote_choose")}
          </p>
        </div>
      )}
    </fieldset>
  );
}
