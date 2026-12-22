"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, newKey } from "./api";
import { PAYMENT_METHODS } from "@/lib/copy";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

type Phase = "form" | "pending" | "failed";
interface PaymentState { orderStatus: string; payment: { status: string; failureCode: string | null } | null }

const FAILURE_KEY: Record<string, string> = {
  INSUFFICIENT_FUNDS: "pay.failure_insufficient",
  AMOUNT_MISMATCH: "pay.failure_amount",
};

/** Compte à rebours basé sur la durée restante calculée par le serveur et une horloge monotone :
 *  l'heure du téléphone (souvent fausse) n'entre jamais en jeu. */
function Countdown({ expiresInMs, onExpire }: { expiresInMs: number; onExpire: () => void }) {
  const [left, setLeft] = useState(Math.max(0, expiresInMs));
  useEffect(() => {
    const start = performance.now();
    const t = setInterval(() => {
      const l = Math.max(0, expiresInMs - (performance.now() - start));
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        onExpire();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [expiresInMs, onExpire]);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return (
    <span className="tnum" role="timer" aria-live="off">{m}:{String(s).padStart(2, "0")}</span>
  );
}

export function PayForm({
  orderId, totalLabel, defaultPhone, expiresInMs, initialPending,
}: { orderId: string; totalLabel: string; defaultPhone: string; expiresInMs: number; initialPending: boolean }) {
  const hydrated = useHydrated();
  const { t } = useI18n();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(initialPending ? "pending" : "form");
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0].value);
  const [phone, setPhone] = useState(defaultPhone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(newKey());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const poll = useCallback(async () => {
    try {
      const s = await api<PaymentState>(`/orders/${orderId}/payment`);
      if (s.payment?.status === "succeeded" || (s.orderStatus !== "pending_payment" && s.payment?.status !== "pending_user")) {
        stop();
        router.replace(`/orders/${orderId}`);
        router.refresh();
      } else if (s.payment?.status === "failed") {
        stop();
        keyRef.current = newKey();
        setError(t(FAILURE_KEY[s.payment.failureCode ?? ""] ?? "pay.failure_refused"));
        setPhase("failed");
      }
    } catch {
      /* réseau instable : on réessaie au prochain tour */
    }
  }, [orderId, router, t]);

  useEffect(() => {
    if (phase !== "pending") return;
    timer.current = setInterval(poll, 2000);
    void poll();
    return stop;
  }, [phase, poll]);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${orderId}/pay`, { body: { method, msisdn: phone, idempotencyKey: keyRef.current } });
      setPhase("pending");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("orders.unexpected"));
    } finally {
      setBusy(false);
    }
  }

  const expire = useCallback(() => {
    stop();
    router.refresh();
    router.replace(`/orders/${orderId}`);
  }, [orderId, router]);

  async function cancel() {
    try {
      await api(`/orders/${orderId}/cancel`, { body: {} });
    } finally {
      router.push("/");
      router.refresh();
    }
  }

  if (phase === "pending") {
    return (
      <div className="stack-lg" aria-live="polite">
        <div className="pending" role="status">
          <div className="pulse" aria-hidden="true" />
          <strong>{t("pay.pending_title")}</strong>
          <span className="muted">{t("pay.pending_body")}</span>
        </div>
        <p className="hint" style={{ textAlign: "center", margin: 0 }}>
          {t("pay.reserved")} <Countdown expiresInMs={expiresInMs} onExpire={expire} />
        </p>
      </div>
    );
  }

  return (
    <form className="stack-lg" onSubmit={pay} noValidate>
      {error && (
        <div className="banner danger" role="alert">
          <div><strong>{phase === "failed" ? t("pay.refused_title") : t("pay.cannot_pay")}</strong>{error}</div>
        </div>
      )}

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ font: "600 var(--text-sm-size)/var(--text-sm-line) var(--font-sans)", marginBottom: 8 }}>{t("pay.method")}</legend>
        <div className="momo" role="radiogroup" aria-label={t("pay.method")}>
          {PAYMENT_METHODS.map((m) => (
            <label key={m.value}>
              <input type="radio" name="method" value={m.value} checked={method === m.value} onChange={() => setMethod(m.value)} />
              <span className="name">{m.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="msisdn">{t("pay.number_label")}</label>
        <div className="phone">
          <span className="prefix" aria-hidden="true">+243</span>
          <input id="msisdn" className="input tnum" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} aria-describedby="msisdn-hint" />
        </div>
        <span id="msisdn-hint" className="hint">{t("pay.number_hint")}</span>
      </div>

      <div className="stack">
        <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("pay.pay_button", { total: totalLabel })}</button>
        <button className="btn btn-ghost" type="button" onClick={cancel}>{t("pay.cancel_order")}</button>
      </div>
      <p className="hint" style={{ margin: 0, textAlign: "center" }}>{t("pay.reserved")} <Countdown expiresInMs={expiresInMs} onExpire={expire} /></p>
    </form>
  );
}
