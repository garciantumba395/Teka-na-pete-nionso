"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, newKey } from "./api";
import { PAYMENT_METHODS } from "@/lib/copy";
import { FEES, payoutFee } from "@/lib/fees";
import { formatMoney, parseMoneyInput } from "@/lib/money";
import type { Currency } from "@/lib/types";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

export function PayoutForm({ balances, defaultPhone }: { balances: { currency: Currency; availableMinor: number }[]; defaultPhone: string }) {
  const hydrated = useHydrated();
  const { t, locale } = useI18n();
  const router = useRouter();
  const usable = balances.filter((b) => b.availableMinor > 0);
  const [currency, setCurrency] = useState<Currency>(usable[0]?.currency ?? "USD");
  const [amountRaw, setAmountRaw] = useState("");
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0].value);
  const [phone, setPhone] = useState(defaultPhone);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(newKey());

  const available = balances.find((b) => b.currency === currency)?.availableMinor ?? 0;
  const amount = parseMoneyInput(amountRaw, currency);
  const fee = amount ? payoutFee(amount) : 0;
  const min = FEES.payout.minMinor[currency];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!amount) return setError(t(currency === "CDF" ? "wallet.err_amount_cdf" : "wallet.err_amount_invalid"));
    if (amount < min) return setError(t("wallet.err_min", { min: formatMoney(min, currency, locale) }));
    if (amount + fee > available) return setError(t("wallet.err_balance"));
    setBusy(true);
    try {
      await api("/payouts", { body: { amountMinor: amount, currency, method, msisdn: phone, idempotencyKey: keyRef.current } });
      keyRef.current = newKey();
      setAmountRaw("");
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("orders.unexpected"));
    } finally {
      setBusy(false);
    }
  }

  if (usable.length === 0) {
    return <p className="muted" style={{ margin: 0 }}>{t("wallet.none_to_withdraw")}</p>;
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {done && <div className="banner ok" role="status"><div><strong>{t("wallet.requested_title")}</strong>{t("wallet.requested_body")}</div></div>}
      {error && <div className="banner danger" role="alert"><div>{error}</div></div>}
      {usable.length > 1 && (
        <div className="segmented" role="group" aria-label={t("wallet.currency")}>
          {usable.map((b) => <button key={b.currency} type="button" aria-pressed={currency === b.currency} onClick={() => setCurrency(b.currency)}>{b.currency}</button>)}
        </div>
      )}
      <div className="field">
        <label htmlFor="amount">{t("wallet.amount_label", { currency })}</label>
        <input id="amount" className="input tnum" inputMode="decimal" value={amountRaw} onChange={(e) => { setAmountRaw(e.target.value); setDone(false); }} aria-describedby="amount-hint" />
        <span id="amount-hint" className="hint">
          {t("wallet.amount_hint", { available: formatMoney(available, currency, locale), fee: formatMoney(fee, currency, locale), min: formatMoney(min, currency, locale) })}
        </span>
      </div>
      <div className="field">
        <label htmlFor="method">{t("wallet.to")}</label>
        <select id="method" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
          {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="payout-phone">{t("wallet.phone_label")}</label>
        <div className="phone">
          <span className="prefix" aria-hidden="true">+243</span>
          <input id="payout-phone" className="input tnum" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{amount ? t("wallet.withdraw_button_amount", { amount: formatMoney(amount, currency, locale) }) : t("wallet.withdraw_button")}</button>
    </form>
  );
}

/** Rafraîchit la page tant qu'un retrait est en cours. */
export function PayoutsLive({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
