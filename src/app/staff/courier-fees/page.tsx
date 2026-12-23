import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CourierModeForm, SettleCourierButton } from "@/components/client/CourierFees";
import { AppBar, Banner, EmptyState } from "@/components/ui";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.fees_meta") };
}

export default async function StaffCourierFeesPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff/courier-fees")}`);
  if (!["support", "admin"].includes(me.role ?? "member")) notFound();
  const { t, locale } = await getT(me.lang);
  const data = getData();
  const [dues, mode] = await Promise.all([data.listCourierDues(me.id), data.getCourierFeeMode()]);
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.fees_title")} back="/staff" />
      <div className="page stack">
        {mode === "seller" ? (
          <Banner kind="info" title={t("staff.fees_seller_title")}>
            {t("staff.fees_seller_body")}
          </Banner>
        ) : (
          <Banner kind="warn" title={t("staff.fees_platform_title")}>
            {t("staff.fees_platform_body")}
          </Banner>
        )}
        <section className="stack" aria-labelledby="dues-title">
          <h2 id="dues-title" className="h2">{t("staff.dues_title", { n: dues.length })}</h2>
          {dues.length === 0 ? <EmptyState icon="check" title={t("staff.no_dues")} /> : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "var(--space-16)" }}>
              {dues.map((d) => (
                <li key={d.orderId} data-testid="courier-due" data-order-id={d.orderId} className="stack" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
                  <strong style={{ overflowWrap: "anywhere" }}>{d.itemTitle}</strong>
                  <span className="price tnum">{formatMoney(d.amountMinor, d.currency, locale)}</span>
                  <span className="hint" style={{ overflowWrap: "anywhere" }}>
                    {t("staff.courier_line", { name: d.courierName ?? t("staff.courier_unspecified") })}{d.courierPhone ? ` · ${d.courierPhone}` : ""}
                  </span>
                  <SettleCourierButton orderId={d.orderId} label={d.itemTitle} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {me.role === "admin" && <CourierModeForm mode={mode} />}
      </div>
    </div>
  );
}
