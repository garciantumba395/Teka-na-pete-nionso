import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DisputeEvidencePanel, DisputeThread, ResolveDispute } from "@/components/client/DisputeForms";
import { AppBar, Banner } from "@/components/ui";
import { getT } from "@/i18n/server";
import { disputeReasonLabel } from "@/lib/copy";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { parseIdOrNull } from "@/lib/schemas";
import { currentUser } from "@/lib/session";
import { isAppError } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.dispute_meta") };
}

export default async function StaffDisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/staff/disputes/${id}`)}`);
  if (!["support", "admin"].includes(me.role ?? "member") || !parseIdOrNull(id)) notFound();
  const { t, locale } = await getT(me.lang);
  let d;
  try {
    d = await getData().getDisputeById(id, me.id);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="narrow">
      <AppBar title={t("staff.dispute_title")} back="/staff" />
      <div className="pad stack-lg">
        {d.status !== "open" && <Banner kind="ok" title={d.status === "resolved_refund" ? t("staff.closed_refund") : t("staff.closed_release")} />}
        <dl className="kv">
          <dt>{t("staff.kv_item")}</dt><dd style={{ overflowWrap: "anywhere" }}>{d.order.itemTitle}</dd>
          <dt>{t("staff.kv_blocked")}</dt><dd className="tnum">{formatMoney(d.order.totalMinor, d.order.currency, locale)}</dd>
          <dt>{t("staff.kv_buyer")}</dt><dd>{d.order.buyerName}</dd>
          <dt>{t("staff.kv_seller")}</dt><dd>{d.order.sellerName}</dd>
          <dt>{t("staff.kv_reason")}</dt><dd>{disputeReasonLabel(t, d.reason)}</dd>
          <dt>{t("staff.kv_opened_by")}</dt><dd>{d.openedByName}</dd>
        </dl>
        <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{d.description}</p>
        <DisputeEvidencePanel disputeId={d.id} evidence={d.evidence} open={d.status === "open"} />
        <DisputeThread disputeId={d.id} notes={d.notes} open={d.status === "open"} />
        {d.status === "open" && <ResolveDispute disputeId={d.id} />}
      </div>
    </div>
  );
}
