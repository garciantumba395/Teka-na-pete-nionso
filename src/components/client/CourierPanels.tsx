"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

/** Action simple de la livraison par coursier : un appel, puis rafraîchissement de la page. */
function useAction(orderId: string, path: string) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(body: unknown = {}) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${orderId}/${path}`, { body });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("orders.unexpected"));
      setBusy(false);
    }
  }
  return { busy, error, run };
}

/** Vendeur : renseigne le coursier et marque le colis comme remis. */
export function ShipForm({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const hydrated = useHydrated();
  const [courierName, setCourierName] = useState("");
  const [courierPhone, setCourierPhone] = useState("");
  const [trackingRef, setTrackingRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      await api(`/orders/${orderId}/ship`, { body: { courierName, courierPhone, trackingRef: trackingRef.trim() || null } });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setErrors({ ...(err.details ?? {}), form: err.details ? "" : err.message });
      else setErrors({ form: t("orders.unexpected") });
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate aria-labelledby="ship-title" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
      <h2 id="ship-title" className="h2">{t("courier.ship_title")}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {t("courier.ship_intro")}
      </p>
      <div className="field">
        <label htmlFor="c-name">{t("courier.courier_name")}</label>
        <input id="c-name" className="input" maxLength={80} value={courierName} onChange={(e) => setCourierName(e.target.value)} aria-invalid={errors.courierName ? true : undefined} aria-describedby={errors.courierName ? "c-name-err" : undefined} />
        {errors.courierName && <span id="c-name-err" className="error" role="alert">{errors.courierName}</span>}
      </div>
      <div className="field">
        <label htmlFor="c-phone">{t("courier.courier_phone")}</label>
        <input id="c-phone" className="input" type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={courierPhone} onChange={(e) => setCourierPhone(e.target.value)} aria-invalid={errors.courierPhone ? true : undefined} aria-describedby={errors.courierPhone ? "c-phone-err" : undefined} />
        {errors.courierPhone && <span id="c-phone-err" className="error" role="alert">{errors.courierPhone}</span>}
      </div>
      <div className="field">
        <label htmlFor="c-ref">{t("courier.tracking_optional")}</label>
        <input id="c-ref" className="input" maxLength={60} value={trackingRef} onChange={(e) => setTrackingRef(e.target.value)} />
      </div>
      {errors.form && <span className="error" role="alert">{errors.form}</span>}
      <button className="btn btn-primary" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("courier.ship_submit")}</button>
    </form>
  );
}

/** Vendeur (pour le compte du coursier) : le colis est parti. */
export function InTransitButton({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run } = useAction(orderId, "in-transit");
  return (
    <div className="stack">
      <button className="btn btn-secondary" type="button" onClick={() => run()} disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("courier.in_transit_button")}</button>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

/** Acheteur : « J'ai reçu mon colis ». Démarre le délai de réclamation. */
export function ReceivedButton({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run } = useAction(orderId, "received");
  return (
    <div className="stack">
      <button className="btn btn-primary btn-lg" type="button" onClick={() => run()} disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("courier.received_button")}</button>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

/** Acheteur : accepte l'article, l'argent est libéré au vendeur tout de suite. */
export function AcceptButton({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run } = useAction(orderId, "accept");
  return (
    <div className="stack">
      <button className="btn btn-primary btn-lg" type="button" onClick={() => run()} disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("courier.accept_button")}</button>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

/** « Colis non reçu » : ouvre un litige. Deux temps, pour qu'un clic accidentel ne gèle pas l'argent. */
export function LostButton({ orderId, role }: { orderId: string; role: "buyer" | "seller" }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction(orderId, "lost");
  if (!asking) return <button className="btn btn-ghost" type="button" onClick={() => setAsking(true)} disabled={!hydrated}>{role === "buyer" ? t("courier.lost_buyer") : t("courier.lost_seller")}</button>;
  return (
    <div className="banner warn" role="alertdialog" aria-labelledby="lost-title">
      <div className="stack" style={{ flex: 1 }}>
        <strong id="lost-title">{role === "buyer" ? t("courier.lost_title_buyer") : t("courier.lost_title_seller")}</strong>
        <span>{t("courier.lost_body")}</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-danger btn-sm" type="button" onClick={() => run({})} disabled={busy} aria-busy={busy || undefined}>{t("courier.lost_yes")}</button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setAsking(false)} disabled={busy}>{t("courier.lost_no")}</button>
        </div>
        {error && <span className="error" role="alert">{error}</span>}
      </div>
    </div>
  );
}
