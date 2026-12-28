import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MismatchReviewForm } from "@/components/client/MismatchForm";
import { RefundActions } from "@/components/client/RefundActions";
import { AppBar, Banner, EmptyState } from "@/components/ui";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { MISMATCH_NOTE_MAX, MISMATCH_NOTE_MIN } from "@/lib/mismatch";
import { formatMoney } from "@/lib/money";
import type { RefundView } from "@/lib/refunds";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.rf_title") };
}

/** Remboursements que le fournisseur de paiement n'a pas exécutés (support, admin). */
export default async function StaffRefundsPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff/refunds")}`);
  if (!["support", "admin"].includes(me.role ?? "member")) notFound();
  const { t, locale } = await getT(me.lang);
  const { open, closed, reviewFromUsdMinor } = await getData().listRefundIssues(me.id);
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
  const amount = (r: RefundView) => formatMoney(r.amountMinor, r.currency, locale);
  const heading = (r: RefundView) => t("staff.rf_kind", { name: r.memberName });
  const reason = (r: RefundView) => (r.failure ? t(`staff.rf_f_${r.failure}`) : t("staff.rf_f_none")) + (r.failureCode ? ` (${r.failureCode})` : "");
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.rf_title")} back="/staff" />
      <div className="page stack">
        <Banner kind="info" title={t("staff.rf_help_title")}>{t("staff.rf_help_body")}</Banner>
        <section className="stack" aria-labelledby="rf-open">
          <h2 id="rf-open" className="h2">{t("staff.mm_open", { n: open.length })}</h2>
          {open.length === 0 ? <EmptyState icon="check" title={t("staff.rf_none")} /> : (
            <ul className="mod-list">
              {open.map((r) => (
                <li key={r.id} className="stack mod-card" data-testid="refund" data-order-id={r.orderId}>
                  <h3 style={{ margin: 0, fontSize: "inherit", overflowWrap: "anywhere" }}>{heading(r)}</h3>
                  {r.itemTitle && <span className="hint" style={{ overflowWrap: "anywhere" }}>{t("staff.mm_item", { title: r.itemTitle })}</span>}
                  <dl className="kv">
                    <dt>{t("staff.rf_amount")}</dt><dd className="tnum">{amount(r)}</dd>
                    <dt>{t("staff.rf_reason")}</dt><dd style={{ overflowWrap: "anywhere" }}>{reason(r)}</dd>
                    <dt>{t("staff.rf_attempts")}</dt><dd className="tnum">{r.attempts}</dd>
                    <dt>{t("staff.rf_next")}</dt><dd>{r.proposal ? t("staff.rf_next_paused") : r.nextAttemptAt === null ? t("staff.rf_next_none") : fmt.format(r.nextAttemptAt)}</dd>
                    <dt>{t("staff.rf_ref")}</dt><dd style={{ overflowWrap: "anywhere" }}>{r.providerRef ?? t("staff.mm_unknown")}</dd>
                    <dt>{t("staff.rf_since")}</dt><dd>{fmt.format(r.createdAt)}</dd>
                  </dl>
                  {r.uncertain && !r.proposal && <Banner kind="warn">{t("staff.rf_uncertain")}</Banner>}
                  {r.rejection && <span className="hint" style={{ overflowWrap: "anywhere" }}>{t("staff.mm2_rejected", { name: r.rejection.byName, note: r.rejection.note })}</span>}
                  {r.proposal ? (
                    <MismatchReviewForm
                      id={r.id} path={`/staff/refunds/${r.id}/review`} confirmBody={{ proposedAt: r.proposal.at }} mine={r.proposal.mine} noteMin={MISMATCH_NOTE_MIN} noteMax={MISMATCH_NOTE_MAX}
                      label={t("staff.rf_done_manual")} hint={t("staff.rf_manual_body", { amount: amount(r) })} note={r.proposal.note}
                      by={t("staff.mm2_by", { name: r.proposal.byName, date: fmt.format(r.proposal.at) })}
                      texts={{
                        title: t("staff.mm2_title"), mine: t("staff.mm2_mine"), confirm: t("staff.mm2_confirm"), confirmTitle: t("staff.mm2_confirm_ask"), yes: t("staff.mm2_confirm_yes"),
                        reject: t(r.proposal.mine ? "staff.mm2_withdraw" : "staff.mm2_reject"), reason: t("staff.mm2_reason"), send: t(r.proposal.mine ? "staff.mm2_send_withdraw" : "staff.mm2_send_reject"),
                        cancel: t("staff.mm2_cancel"), noteError: t("validation.mismatch_note"),
                      }}
                    />
                  ) : <>
                  {r.needsSecond && <span className="hint">{t("staff.rf_rule", { amount: formatMoney(reviewFromUsdMinor, "USD", locale) })}</span>}
                  <RefundActions
                    id={r.id} noteMin={MISMATCH_NOTE_MIN} noteMax={MISMATCH_NOTE_MAX}
                    texts={{
                      retry: t("staff.rf_retry"), retryAsk: t("staff.rf_retry_ask"), retryBody: t(r.uncertain ? "staff.rf_uncertain" : "staff.rf_retry_body", { amount: amount(r) }), retryYes: t("staff.rf_retry_yes"), still: t("staff.rf_still"),
                      manual: t("staff.rf_manual"), note: t("staff.mm_note"), noteHint: t("staff.mm_note_hint"), noteError: t("validation.mismatch_note"), submit: t(r.needsSecond ? "staff.mm2_submit" : "staff.rf_submit"),
                      manualAsk: t(r.needsSecond ? "staff.mm2_ask" : "staff.rf_manual_ask"), manualBody: t(r.needsSecond ? "staff.rf_propose_body" : "staff.rf_manual_body", { amount: amount(r) }), manualYes: t(r.needsSecond ? "staff.mm2_ask_yes" : "staff.rf_manual_yes"), cancel: t("staff.mm2_cancel"),
                    }}
                  /></>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {closed.length > 0 && (
          <section className="stack" aria-labelledby="rf-closed">
            <h2 id="rf-closed" className="h2">{t("staff.rf_closed")}</h2>
            <ul className="mod-list">
              {closed.map((r) => (
                <li key={r.id} className="stack mod-card" data-testid="refund-closed" data-order-id={r.orderId}>
                  <strong style={{ overflowWrap: "anywhere" }}>{heading(r)}</strong>
                  <span className="tnum">{amount(r)}</span>
                  <span>{r.status === "manual" ? t("staff.rf_done_manual") : t("staff.rf_done_sent", { n: r.attempts })}</span>
                  {r.note && <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.note}</p>}
                  {r.settledAt !== null && <span className="hint">{r.settledByName ? t(r.proposal ? "staff.mm2_closed_by" : "staff.mm_closed_by", { proposer: r.proposal?.byName ?? "", name: r.settledByName, date: fmt.format(r.settledAt) }) : fmt.format(r.settledAt)}</span>}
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
