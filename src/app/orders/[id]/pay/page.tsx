import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/client/PayForm";
import { AppBar } from "@/components/ui";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";
import { isAppError, type Currency } from "@/lib/types";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("misc_m.pay_title") };
}

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/orders/${id}/pay`)}`);
  const { t, locale } = await getT(me.lang);
  const money = (minor: number, currency: Currency) => formatMoney(minor, currency, locale);
  const data = getData();
  let order;
  try {
    order = await data.getOrder(id, me.id);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  if (order.viewerRole !== "buyer" || order.status !== "pending_payment") redirect(`/orders/${id}`);
  const pay = await data.getPayment(id, me.id);
  const pending = pay?.status === "pending_user" || pay?.status === "initiated";

  return (
    <div className="narrow">
      <AppBar title={t("misc_m.pay_title")} back={order.items.length > 1 ? "/cart" : `/items/${order.items[0]?.id ?? ""}`} />
      <div className="pad stack-lg">
        <section className="stack" aria-labelledby="recap">
          <h2 id="recap" className="h2">{t("misc_m.pay_recap")}</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
            {order.items.map((it) => (
              <li key={it.id} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                {it.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.photo} alt="" width={56} height={72} style={{ objectFit: "cover", borderRadius: "var(--radius-sm)" }} />
                ) : null}
                <span style={{ flex: 1, overflowWrap: "anywhere" }}>{it.title}</span>
                <span className="price tnum">{money(it.priceMinor, it.currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="kv">
            <dt>{t("misc_m.order_items")}</dt><dd className="tnum">{money(order.itemsMinor, order.currency)}</dd>
            {order.shippingMinor > 0 && <><dt>{t("misc_m.order_shipping")}</dt><dd className="tnum">{money(order.shippingMinor, order.currency)}</dd></>}
            <dt>{t("misc_m.order_buyer_protection")}</dt><dd className="tnum">{money(order.protectionFeeMinor, order.currency)}</dd>
            <dt className="total">{t("misc_m.pay_total")}</dt><dd className="total tnum">{money(order.totalMinor, order.currency)}</dd>
          </dl>
          <p className="hint" style={{ margin: 0 }}>
            {t("misc_m.pay_seller")} <strong>{order.counterpart.displayName}</strong>.{" "}
            {order.deliveryMethod === "courier"
              ? t("misc_m.pay_note_courier")
              : t("misc_m.pay_note_hand")}
          </p>
        </section>

        <PayForm
          orderId={id}
          totalLabel={money(order.totalMinor, order.currency)}
          defaultPhone={me.phone.replace(/^\+243/, "")}
          expiresInMs={order.paymentExpiresAt ? Math.max(0, order.paymentExpiresAt - Date.now()) : 0}
          initialPending={pending}
        />
      </div>
    </div>
  );
}
