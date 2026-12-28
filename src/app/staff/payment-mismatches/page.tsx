import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MismatchForm, MismatchReviewForm } from "@/components/client/MismatchForm";
import { AppBar, Banner, EmptyState } from "@/components/ui";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { MISMATCH_NOTE_MAX, MISMATCH_NOTE_MIN, type PaymentMismatch } from "@/lib/mismatch";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.mm_title") };
}

/** Écarts entre le montant attendu et le montant annoncé par le fournisseur de paiement (support, admin). */
export default async function StaffMismatchesPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff/payment-mismatches")}`);
  if (!["support", "admin"].includes(me.role ?? "member")) notFound();
  const { t, locale } = await getT(me.lang);
  const { open, closed, reviewFromUsdMinor } = await getData().listPaymentMismatches(me.id);
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
  const expected = (m: PaymentMismatch) => formatMoney(m.expectedMinor, m.expectedCurrency, locale);
  const received = (m: PaymentMismatch) => (m.receivedMinor === null || m.receivedCurrency === null ? t("staff.mm_unknown") : formatMoney(m.receivedMinor, m.receivedCurrency, locale));
  const heading = (m: PaymentMismatch) => t(m.kind === "payment" ? "staff.mm_kind_payment" : "staff.mm_kind_payout", { name: m.memberName });
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.mm_title")} back="/staff" />
      <div className="page stack">
        <Banner kind="info" title={t("staff.mm_help_title")}>{t("staff.mm_help_body")}</Banner>
        <section className="stack" aria-labelledby="mm-open">
          <h2 id="mm-open" className="h2">{t("staff.mm_open", { n: open.length })}</h2>
          {open.length === 0 ? <EmptyState icon="check" title={t("staff.mm_none")} /> : (
            <ul className="mod-list">
              {open.map((m) => (
                <li key={m.id} className="stack mod-card" data-testid="mismatch" data-target-id={m.targetId}>
                  <h3 style={{ margin: 0, fontSize: "inherit", overflowWrap: "anywhere" }}>{heading(m)}</h3>
                  {m.itemTitle && <span className="hint" style={{ overflowWrap: "anywhere" }}>{t("staff.mm_item", { title: m.itemTitle })}</span>}
                  <dl className="kv">
                    <dt>{t("staff.mm_expected")}</dt><dd className="tnum">{expected(m)}</dd>
                    <dt>{t("staff.mm_received")}</dt><dd className="tnum">{received(m)}</dd>
                    <dt>{t("staff.mm_ref")}</dt><dd style={{ overflowWrap: "anywhere" }}>{m.providerRef ?? t("staff.mm_unknown")}</dd>
                    <dt>{t("staff.mm_date")}</dt><dd>{fmt.format(m.createdAt)}</dd>
                  </dl>
                  {m.occurrences > 1 && <span className="hint">{t("staff.mm_occurrences", { n: m.occurrences })}</span>}
                  {m.rejection && <span className="hint" style={{ overflowWrap: "anywhere" }}>{t("staff.mm2_rejected", { name: m.rejection.byName, note: m.rejection.note })}</span>}
                  {m.proposal ? (
                    <MismatchReviewForm
                      id={m.id} path={`/staff/payment-mismatches/${m.id}/review`} confirmBody={{ outcome: m.proposal.outcome }} mine={m.proposal.mine} noteMin={MISMATCH_NOTE_MIN} noteMax={MISMATCH_NOTE_MAX}
                      label={t(`staff.mm_o_${m.proposal.outcome}`)} hint={t(`staff.mm_h_${m.proposal.outcome}`, { amount: expected(m) })} note={m.proposal.note}
                      by={t("staff.mm2_by", { name: m.proposal.byName, date: fmt.format(m.proposal.at) })}
                      texts={{
                        title: t("staff.mm2_title"), mine: t("staff.mm2_mine"), confirm: t("staff.mm2_confirm"), confirmTitle: t("staff.mm2_confirm_ask"), yes: t("staff.mm2_confirm_yes"),
                        reject: t(m.proposal.mine ? "staff.mm2_withdraw" : "staff.mm2_reject"), reason: t("staff.mm2_reason"), send: t(m.proposal.mine ? "staff.mm2_send_withdraw" : "staff.mm2_send_reject"),
                        cancel: t("staff.mm2_cancel"), noteError: t("validation.mismatch_note"),
                      }}
                    />
                  ) : <>
                  {m.needsSecond && <Banner kind="warn">{t("staff.mm2_rule", { amount: formatMoney(reviewFromUsdMinor, "USD", locale) })}</Banner>}
                  <MismatchForm
                    id={m.id} noteMin={MISMATCH_NOTE_MIN} noteMax={MISMATCH_NOTE_MAX}
                    choices={m.outcomes.map((o) => ({ value: o, label: t(`staff.mm_o_${o}`), hint: t(`staff.mm_h_${o}`, { amount: expected(m) }) }))}
                    texts={{
                      legend: t("staff.mm_decision"), note: t("staff.mm_note"), noteHint: t("staff.mm_note_hint"), noteError: t("validation.mismatch_note"), choiceError: t("validation.decision"),
                      submit: t(m.needsSecond ? "staff.mm2_submit" : "staff.mm_submit"), confirmTitle: t(m.needsSecond ? "staff.mm2_ask" : "staff.mm_confirm"), yes: t(m.needsSecond ? "staff.mm2_ask_yes" : "staff.mm_yes"),
                    }}
                  /></>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {closed.length > 0 && (
          <section className="stack" aria-labelledby="mm-closed">
            <h2 id="mm-closed" className="h2">{t("staff.mm_closed")}</h2>
            <ul className="mod-list">
              {closed.map((m) => (
                <li key={m.id} className="stack mod-card" data-testid="mismatch-closed" data-target-id={m.targetId}>
                  <strong style={{ overflowWrap: "anywhere" }}>{heading(m)}</strong>
                  <span className="tnum">{t("staff.mm_closed_amounts", { expected: expected(m), received: received(m) })}</span>
                  {m.outcome && <span>{t(`staff.mm_o_${m.outcome}`)}</span>}
                  <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.note}</p>
                  {m.resolvedAt !== null && <span className="hint">{t(m.proposal ? "staff.mm2_closed_by" : "staff.mm_closed_by", { proposer: m.proposal?.byName ?? "", name: m.resolvedByName ?? t("staff.mm_unknown"), date: fmt.format(m.resolvedAt) })}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p><Link href="/staff">{t("staff.mm_back")}</Link></p>
      </div>
    </div>
  );
}
