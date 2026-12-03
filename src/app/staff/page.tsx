import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ReportActions } from "@/components/client/ReportForm";
import { AppBar, EmptyState } from "@/components/ui";
import { getT } from "@/i18n/server";
import { disputeReasonLabel, reportReasonLabel } from "@/lib/copy";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.title") };
}

export default async function StaffPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff")}`);
  if (!["moderator", "support", "admin"].includes(me.role ?? "member")) notFound();
  const { t, locale } = await getT(me.lang);
  const data = getData();
  const canDispute = ["support", "admin"].includes(me.role ?? "member");
  const [reports, disputes] = await Promise.all([data.listReports(me.id), canDispute ? data.listOpenDisputes(me.id) : Promise.resolve([])]);
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.title")} back="/me" />
      <div className="page">
        {canDispute && (
          <section className="stack" aria-labelledby="disputes">
            <h2 id="disputes" className="h2">{t("staff.disputes_open", { n: disputes.length })}</h2>
            {disputes.length === 0 ? <EmptyState icon="check" title={t("staff.no_disputes")} /> : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {disputes.map((d) => (
                  <li key={d.id}>
                    <Link href={`/staff/disputes/${d.id}`} className="row row-link">
                      <span style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.itemTitle}</strong>
                        <span className="hint">{disputeReasonLabel(t, d.reason)}</span>
                      </span>
                      <span className="price tnum">{formatMoney(d.totalMinor, d.currency, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section className="stack" aria-labelledby="reports">
          <h2 id="reports" className="h2">{t("staff.reports_todo", { n: reports.length })}</h2>
          {reports.length === 0 ? <EmptyState icon="check" title={t("staff.no_reports")} /> : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "var(--space-16)" }}>
              {reports.map((r) => (
                <li key={r.id} className="stack" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
                  <strong style={{ overflowWrap: "anywhere" }}>{t("staff.target_line", { kind: r.targetType === "item" ? t("staff.kind_item") : t("staff.kind_user"), label: r.targetLabel })}</strong>
                  <span className="hint">{t("staff.reported_by", { reason: reportReasonLabel(t, r.reason), name: r.reporterName })}</span>
                  {r.details && <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.details}</p>}
                  <ReportActions reportId={r.id} canHide={r.targetType === "item"} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {canDispute && <p><Link href="/staff/courier-fees">{t("staff.courier_fees_link")}</Link></p>}
        <p><Link href="/staff/rules">{t("staff.rules_link")}</Link></p>
      </div>
    </div>
  );
}
