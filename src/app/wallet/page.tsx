import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PayoutForm, PayoutsLive } from "@/components/client/PayoutForm";
import { AppBar, EmptyState } from "@/components/ui";
import { PAYMENT_METHODS } from "@/lib/copy";
import { formatDateTimeShort } from "@/lib/datetime";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("misc_m.wallet_title") };
}

const PAYOUT_STATUSES = ["requested", "processing", "paid", "failed", "cancelled"];

export default async function WalletPage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/wallet");
  const { t, locale } = await getT(me.lang);
  const data = getData();
  const [wallet, payouts] = await Promise.all([data.getWallet(me.id), data.listPayouts(me.id)]);
  const inProgress = payouts.some((p) => p.status === "requested" || p.status === "processing");

  return (
    <div className="narrow">
      <AppBar title={t("misc_m.wallet_title")} back="/me" />
      <PayoutsLive active={inProgress} />
      <div className="pad stack-lg">
        <section aria-labelledby="balance" className="stack">
          <h2 id="balance" className="h2">{t("misc_m.wallet_balance")}</h2>
          {wallet.balances.length === 0 ? (
            <EmptyState icon="info" title={t("misc_m.wallet_empty_title")}>{t("misc_m.wallet_empty_body")}</EmptyState>
          ) : (
            wallet.balances.map((b) => (
              <div key={b.currency} style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
                <span className="hint">{t("misc_m.wallet_available_in", { currency: b.currency })}</span>
                <div className="price tnum" style={{ fontSize: 32, lineHeight: "38px" }} data-testid={`balance-${b.currency}`}>{formatMoney(b.availableMinor, b.currency, locale)}</div>
                {b.pendingMinor > 0 && <span className="hint">{t("misc_m.wallet_pending", { amount: formatMoney(b.pendingMinor, b.currency, locale) })}</span>}
              </div>
            ))
          )}
        </section>

        <section aria-labelledby="withdraw" className="stack">
          <h2 id="withdraw" className="h2">{t("misc_m.wallet_withdraw")}</h2>
          <PayoutForm balances={wallet.balances} defaultPhone={me.phone.replace(/^\+243/, "")} />
        </section>

        {payouts.length > 0 && (
          <section aria-labelledby="payouts" className="stack">
            <h2 id="payouts" className="h2">{t("misc_m.wallet_payouts")}</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {payouts.map((p) => (
                <li key={p.id} className="row" style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <span>
                    <strong className="tnum">{formatMoney(p.amountMinor, p.currency, locale)}</strong>
                    <span className="hint" style={{ display: "block" }}>{PAYMENT_METHODS.find((m) => m.value === p.method)?.label} · {formatDateTimeShort(p.requestedAt, locale)}</span>
                  </span>
                  <span className="chip" style={p.status === "paid" ? { cursor: "default", background: "var(--color-accent-subtle)", borderColor: "var(--color-accent)", color: "var(--color-accent-strong)" } : { cursor: "default" }}>{PAYOUT_STATUSES.includes(p.status) ? t(`wallet.payout_${p.status}`) : undefined}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {wallet.entries.length > 0 && (
          <section aria-labelledby="history" className="stack">
            <h2 id="history" className="h2">{t("misc_m.wallet_history")}</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {wallet.entries.map((e) => (
                <li key={e.id} className="row" style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <span><strong>{e.label}</strong><span className="hint" style={{ display: "block" }}>{formatDateTimeShort(e.at, locale)}</span></span>
                  <span className="tnum" style={{ fontWeight: 700, color: e.amountMinor >= 0 ? "var(--color-success)" : "var(--color-text)" }}>
                    {e.amountMinor >= 0 ? "+" : ""}{formatMoney(e.amountMinor, e.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
