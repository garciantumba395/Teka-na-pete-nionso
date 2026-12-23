import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DisputeEvidencePanel, DisputeForm, DisputeThread } from "@/components/client/DisputeForms";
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
  return { title: t("disputes.meta_title") };
}

export default async function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/orders/${id}/dispute`)}`);
  if (!parseIdOrNull(id)) notFound();
  const { t, locale } = await getT(me.lang);
  const data = getData();
  let order, dispute;
  try {
    order = await data.getOrder(id, me.id);
    dispute = await data.getOrderDispute(id, me.id);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  if (!dispute && !order.actions.includes("issue")) redirect(`/orders/${id}`);
  const reason = dispute ? disputeReasonLabel(t, dispute.reason) : "";

  return (
    <div className="narrow">
      <AppBar title={t("disputes.appbar")} back={`/orders/${id}`} />
      <div className="pad stack-lg">
        {!dispute ? (
          <>
            <Banner kind="info" title={t("disputes.before_title")}>
              {t("disputes.before_a")}<Link href={`/orders/${id}`}>{t("disputes.before_link")}</Link>{t("disputes.before_b")}
            </Banner>
            <DisputeForm orderId={id} />
          </>
        ) : (
          <>
            {dispute.status === "open" && <Banner kind="warn" title={t("disputes.open_title")}>{t("disputes.open_body", { amount: formatMoney(dispute.order.totalMinor, dispute.order.currency, locale) })}</Banner>}
            {dispute.status === "resolved_refund" && <Banner kind="ok" title={t("disputes.refund_title")}>{t("disputes.refund_body")}</Banner>}
            {dispute.status === "resolved_release" && <Banner kind="ok" title={t("disputes.release_title")}>{t("disputes.release_body")}</Banner>}
            <dl className="kv">
              <dt>{t("disputes.kv_reason")}</dt><dd>{reason}</dd>
              <dt>{t("disputes.kv_opened_by")}</dt><dd>{dispute.openedByMe ? t("misc_n.you") : dispute.openedByName}</dd>
              <dt>{t("disputes.kv_item")}</dt><dd style={{ overflowWrap: "anywhere" }}>{dispute.order.itemTitle}</dd>
            </dl>
            <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{dispute.description}</p>
            <DisputeEvidencePanel disputeId={dispute.id} evidence={dispute.evidence} open={dispute.status === "open"} />
            <DisputeThread disputeId={dispute.id} notes={dispute.notes} open={dispute.status === "open"} />
          </>
        )}
      </div>
    </div>
  );
}
