"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { OtpInput } from "./OtpInput";
import { Icon } from "../icons";
import { useI18n } from "@/i18n/client";

/** Rafraîchit la page quand le statut de la commande change côté serveur (paiement reçu, remise validée…). */
export function OrderLive({ orderId, status, shipmentStatus = null }: { orderId: string; status: string; shipmentStatus?: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (["completed", "cancelled", "expired", "refunded"].includes(status)) return;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await api<{ order: { status: string; shipment?: { status: string } | null } }>(`/orders/${orderId}`);
        if (r.order.status !== status || (r.order.shipment?.status ?? null) !== shipmentStatus) router.refresh();
      } catch {
        /* on réessaie */
      }
    }, 4000);
    return () => clearInterval(t);
  }, [orderId, status, shipmentStatus, router]);
  return null;
}

/** Code de remise : caché par défaut, affiché à la demande de l'acheteur. */
export function HandoverCodeCard({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const [code, setCode] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (shown) {
      setShown(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ code: string }>(`/orders/${orderId}/handover-code`);
      setCode(r.code);
      setShown(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("orders.unexpected"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="code-title" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
      <h2 id="code-title" className="h2" style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="lock" /> {t("orders.handover_title")}</h2>
      {shown && code ? (
        <div className="code reveal" role="img" aria-label={t("orders.handover_aria", { code: code.split("").join(" ") })}>
          {code.split("").map((d, i) => <span key={i}>{d}</span>)}
        </div>
      ) : (
        <p className="muted" style={{ margin: 0 }}>{t("orders.handover_hidden")}</p>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {t("orders.handover_hint_a")} <strong>{t("orders.handover_hint_b")}</strong>{t("orders.handover_hint_c")}
      </p>
      <button className="btn btn-secondary" type="button" onClick={toggle} aria-expanded={shown} disabled={busy} aria-busy={busy || undefined}>
        <Icon name="eye" /> {shown ? t("orders.hide_code") : t("orders.show_code")}
      </button>
      {error && <span className="error" role="alert">{error}</span>}
    </section>
  );
}

/** Saisie du code par le vendeur, avec compteur d'essais. */
export function ConfirmCodeForm({ orderId, attemptsLeft, lockedUntil }: { orderId: string; attemptsLeft: number; lockedUntil: number | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(!!lockedUntil && lockedUntil > Date.now());

  async function submit(c: string) {
    if (busy || c.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${orderId}/confirm-delivery`, { body: { code: c } });
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === "CODE_LOCKED") setLocked(true);
      setError(e instanceof ApiError ? e.message : t("orders.unexpected"));
      setCode("");
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="confirm-title" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
      <h2 id="confirm-title" className="h2">{t("orders.confirm_title")}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {t("orders.confirm_intro")}
      </p>
      <OtpInput value={code} onChange={setCode} onComplete={submit} label={t("orders.confirm_title")} invalid={!!error} disabled={locked} describedBy={error ? "confirm-err" : undefined} />
      {error && <span id="confirm-err" className="error" role="alert">{error}</span>}
      {locked && <span className="hint">{t("orders.confirm_locked")}</span>}
      {!locked && !error && attemptsLeft < 5 && <span className="hint">{t("orders.attempts_left", { count: attemptsLeft })}</span>}
      <button className="btn btn-primary" type="button" disabled={busy || locked || code.length < 6} aria-busy={busy || undefined} onClick={() => submit(code)}>
        {t("orders.confirm_submit")}
      </button>
    </section>
  );
}

/** Annulation en deux temps : aucun clic accidentel ne rembourse ni n'annule. */
export function CancelOrder({ orderId, intro, confirmLabel }: { orderId: string; intro: string; confirmLabel: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${orderId}/cancel`, { body: {} });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("orders.unexpected"));
      setBusy(false);
    }
  }

  if (!asking) return <button className="btn btn-ghost" type="button" onClick={() => setAsking(true)}>{t("orders.cancel_order")}</button>;
  return (
    <div className="banner warn" role="alertdialog" aria-labelledby="cancel-title">
      <div className="stack" style={{ flex: 1 }}>
        <strong id="cancel-title">{t("orders.cancel_title")}</strong>
        <span>{intro}</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-danger btn-sm" type="button" onClick={run} disabled={busy} aria-busy={busy || undefined}>{confirmLabel}</button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setAsking(false)} disabled={busy}>{t("orders.keep_order")}</button>
        </div>
        {error && <span className="error" role="alert">{error}</span>}
      </div>
    </div>
  );
}
