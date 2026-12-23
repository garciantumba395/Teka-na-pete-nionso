"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

/** Bouton « Marquer comme réglé au coursier » : solde les frais de livraison d'une commande (une seule fois). */
export function SettleCourierButton({ orderId, label }: { orderId: string; label: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function settle() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/courier-fees/${orderId}/settle`, { body: {} });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("orders.unexpected"));
      setBusy(false);
    }
  }
  return (
    <span style={{ display: "inline-flex", gap: "var(--space-8)", alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn btn-secondary" type="button" disabled={busy || !hydrated} onClick={settle} aria-label={t("courier.settle_aria", { label })}>
        {t("courier.settle")}
      </button>
      {error && <span className="error" role="alert">{error}</span>}
    </span>
  );
}

/** Administrateur : choisit qui règle le coursier. Ne change que les libérations à venir. */
export function CourierModeForm({ mode }: { mode: "seller" | "platform" }) {
  const { t } = useI18n();
  const router = useRouter();
  const hydrated = useHydrated();
  const [value, setValue] = useState(mode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api("/staff/courier-fee-mode", { method: "PUT", body: { mode: value } });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("orders.unexpected"));
    }
    setBusy(false);
  }
  return (
    <form className="stack" onSubmit={save} aria-labelledby="mode-title">
      <h2 id="mode-title" className="h2">{t("courier.mode_title")}</h2>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack" aria-labelledby="mode-title">
        <label style={{ display: "flex", gap: "var(--space-8)", alignItems: "flex-start" }}>
          <input type="radio" name="mode" value="seller" checked={value === "seller"} onChange={() => setValue("seller")} />
          <span>{t("courier.mode_seller")}</span>
        </label>
        <label style={{ display: "flex", gap: "var(--space-8)", alignItems: "flex-start" }}>
          <input type="radio" name="mode" value="platform" checked={value === "platform"} onChange={() => setValue("platform")} />
          <span>{t("courier.mode_platform")}</span>
        </label>
      </fieldset>
      <p className="hint" style={{ margin: 0 }}>{t("courier.mode_note")}</p>
      <div style={{ display: "flex", gap: "var(--space-8)", alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn btn-primary" type="submit" disabled={busy || !hydrated || value === mode && !saved}>{t("courier.mode_save")}</button>
        {saved && <span role="status">{t("courier.mode_saved")}</span>}
        {error && <span className="error" role="alert">{error}</span>}
      </div>
    </form>
  );
}
