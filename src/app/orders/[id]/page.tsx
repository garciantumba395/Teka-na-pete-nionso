import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BuyerCancelRequest, SellerCancelRequest } from "@/components/client/CancelRequest";
import { AcceptButton, InTransitButton, LostButton, ReceivedButton, ShipForm } from "@/components/client/CourierPanels";
import { CancelOrder, ConfirmCodeForm, HandoverCodeCard, OrderLive } from "@/components/client/OrderPanels";
import { Avatar, AppBar, Banner, OrderStepper, ShipmentTimeline } from "@/components/ui";
import { orderStatusLabel } from "@/lib/copy";
import { courierOrderStatusLabel, shipmentStatusLabel } from "@/lib/copy-courier";
import { formatDateTime } from "@/lib/datetime";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";
import { isAppError } from "@/lib/types";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("misc_m.order_title") };
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/orders/${id}`)}`);
  const { t, locale } = await getT(me.lang);
  let order;
  try {
    order = await getData().getOrder(id, me.id);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  const buyer = order.viewerRole === "buyer";
  const a = (x: string) => order.actions.includes(x as never);
  const money = (minor: number, currency = order.currency) => formatMoney(minor, currency, locale);
  const name = order.counterpart.displayName;
  // ---- agent D : livraison par coursier
  const courier = order.deliveryMethod === "courier";
  const ship = order.shipment;
  const deliveryArea = courier && order.deliveryAreaId ? (await getData().listAreas()).find((x) => x.id === order.deliveryAreaId)?.name ?? null : null;
  const statusLabel = (courier && courierOrderStatusLabel(t, order.status)) || orderStatusLabel(t, order.status);

  return (
    <div className="narrow">
      <AppBar title={t("misc_m.order_title")} back="/me" />
      <OrderLive orderId={id} status={order.status} shipmentStatus={ship?.status ?? null} />
      <div className="pad stack-lg">
        <div className="stack">
          <span className="chip" style={{ justifySelf: "start", cursor: "default" }}>
            {statusLabel}
          </span>
          <OrderStepper status={order.status} method={order.deliveryMethod} shipment={ship} />
        </div>

        {order.status === "pending_payment" && buyer && (
          <div className="stack">
            <Banner kind="warn" title={t("misc_m.order_pending_title")}>{t("misc_m.order_pending_body")}</Banner>
            <Link className="btn btn-primary btn-lg" href={`/orders/${id}/pay`}>{t("misc_m.order_pay_cta", { total: money(order.totalMinor) })}</Link>
            <CancelOrder orderId={id} intro={t("misc_m.order_cancel_intro_buyer")} confirmLabel={t("misc_m.order_cancel_yes")} />
          </div>
        )}
        {order.status === "pending_payment" && !buyer && (
          <Banner kind="info" title={t("misc_m.order_unpaid_title")}>{t("misc_m.order_unpaid_body")}</Banner>
        )}

        {buyer && a("reveal_code") && (
          <>
            <Banner kind="ok" title={t("misc_m.order_received_title")}>{t("misc_m.order_received_buyer", { name })}</Banner>
            <HandoverCodeCard orderId={id} />
            <BuyerCancelRequest orderId={id} request={order.cancelRequest} canRequest={a("request_cancel")} canWithdraw={a("withdraw_cancel")} />
            <Link className="btn btn-ghost" href={`/orders/${id}/dispute`}>{t("misc_m.order_problem")}</Link>
          </>
        )}

        {!buyer && a("confirm_delivery") && (
          <>
            <Banner kind="ok" title={t("misc_m.order_received_title")}>{t("misc_m.order_received_seller", { name })}</Banner>
            <SellerCancelRequest orderId={id} request={order.cancelRequest} canAnswer={a("accept_cancel")} />
            <ConfirmCodeForm orderId={id} attemptsLeft={order.handover?.attemptsLeft ?? 5} lockedUntil={order.handover?.lockedUntil ?? null} />
            <CancelOrder orderId={id} intro={t("misc_m.order_seller_cancel_intro")} confirmLabel={t("misc_m.order_seller_cancel_yes")} />
            <Link className="btn btn-ghost" href={`/orders/${id}/dispute`}>{t("misc_m.order_problem")}</Link>
          </>
        )}

        {courier && order.status === "paid" && (
          <>
            <Banner kind="ok" title={t("misc_m.order_received_title")}>
              {buyer ? t("misc_m.order_courier_paid_buyer", { name }) : t("misc_m.order_courier_paid_seller")}
            </Banner>
            {!buyer && a("ship") && <ShipForm orderId={id} />}
            {a("cancel") && <CancelOrder orderId={id} intro={buyer ? t("misc_m.order_courier_cancel_buyer_intro") : t("misc_m.order_seller_cancel_intro")} confirmLabel={buyer ? t("misc_m.order_courier_cancel_buyer_yes") : t("misc_m.order_seller_cancel_yes")} />}
            {a("issue") && <Link className="btn btn-ghost" href={`/orders/${id}/dispute`}>{t("misc_m.order_problem")}</Link>}
          </>
        )}
        {courier && order.status === "in_delivery" && ship && (
          <>
            <Banner kind="info" title={ship.status === "in_transit" ? t("misc_m.order_parcel_transit") : t("misc_m.order_parcel_handed")}>
              {buyer ? t("misc_m.order_parcel_buyer_info") : t("misc_m.order_parcel_seller_info")}
            </Banner>
            <section className="stack" aria-labelledby="courier-title" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
              <h2 id="courier-title" className="h2">{t("misc_m.order_courier_section")}</h2>
              <dl className="kv">
                <dt>{t("misc_m.order_courier_name")}</dt><dd>{ship.courierName}</dd>
                <dt>{t("misc_m.order_courier_phone")}</dt><dd>{ship.courierPhone ? <a href={`tel:${ship.courierPhone}`}>{ship.courierPhone}</a> : t("misc_m.order_not_given")}</dd>
                <dt>{t("misc_m.order_tracking")}</dt><dd>{ship.trackingRef ?? t("misc_m.order_none")}</dd>
                <dt>{t("misc_m.order_parcel_state")}</dt><dd>{shipmentStatusLabel(t, ship.status)}</dd>
              </dl>
            </section>
            {buyer && a("confirm_received") && <ReceivedButton orderId={id} />}
            {!buyer && a("mark_in_transit") && <InTransitButton orderId={id} />}
            {a("report_lost") && <LostButton orderId={id} role={order.viewerRole} />}
            {a("issue") && <Link className="btn btn-ghost" href={`/orders/${id}/dispute`}>{t("misc_m.order_problem")}</Link>}
          </>
        )}
        {courier && order.status === "delivered" && (
          <>
            {buyer ? (
              <Banner kind="ok" title={t("misc_m.order_got_title")}>
                {t("misc_m.order_got_buyer", { date: order.autoReleaseAt ? formatDateTime(order.autoReleaseAt, locale) : t("misc_m.order_got_buyer_fallback") })}
              </Banner>
            ) : (
              <Banner kind="info" title={t("misc_m.order_got_seller_title")}>
                {t("misc_m.order_got_seller", { date: order.autoReleaseAt ? formatDateTime(order.autoReleaseAt, locale) : t("misc_m.order_got_seller_fallback") })}
              </Banner>
            )}
            {buyer && a("accept") && <AcceptButton orderId={id} />}
            {buyer && a("issue") && <Link className="btn btn-ghost" href={`/orders/${id}/dispute`}>{t("misc_m.order_problem")}</Link>}
          </>
        )}

        {order.status === "disputed" && (
          <div className="stack">
            <Banner kind="warn" title={t("misc_m.order_dispute_title")}>{t("misc_m.order_dispute_body")}</Banner>
            <Link className="btn btn-primary" href={`/orders/${id}/dispute`}>{t("misc_m.order_dispute_view")}</Link>
          </div>
        )}
        {order.status === "completed" && (
          <Banner kind="ok" title={buyer ? t("misc_m.order_done_buyer_title") : t("misc_m.order_done_seller_title")}>
            {buyer ? t("misc_m.order_done_buyer") : <>{t("misc_m.order_done_seller_a")} <Link href="/wallet">{t("misc_m.order_done_seller_link")}</Link>.</>}
          </Banner>
        )}
        {order.status === "completed" && a("review") && (
          <Link className="btn btn-secondary" href={`/orders/${id}/review`}>{t("misc_m.order_review_cta", { name })}</Link>
        )}
        {(order.status === "cancelled" || order.status === "refunded") && (
          <Banner kind="info" title={order.dispute?.status === "resolved_refund" ? t("misc_m.order_closed_refunded_title") : t("misc_m.order_cancelled_title")}>
            {order.cancelRequest?.status === "accepted"
              ? buyer ? t("misc_m.order_cancel_accepted_buyer") : t("misc_m.order_cancel_accepted_seller")
              : buyer && order.paidAt ? t("misc_m.order_refunded_full") : t("misc_m.order_no_payment")}
          </Banner>
        )}
        {order.status === "expired" && (
          <Banner kind="warn" title={t("misc_m.order_expired_title")}>
            {t("misc_m.order_expired_body")} {order.payment?.status === "refunded" ? t("misc_m.order_expired_refund") : ""}{" "}
            {buyer && order.items[0] ? <Link href={`/items/${order.items[0].id}`}>{t("misc_m.order_expired_relist")}</Link> : null}
          </Banner>
        )}

        <section className="stack" aria-labelledby="detail">
          <h2 id="detail" className="h2">{order.items.length > 1 ? t("misc_m.order_detail_lot", { count: order.items.length }) : t("misc_m.order_detail")}</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
            {order.items.map((it) => (
              <li key={it.id} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                {it.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.photo} alt="" width={56} height={72} style={{ objectFit: "cover", borderRadius: "var(--radius-sm)" }} />
                ) : null}
                <Link href={`/items/${it.id}`} style={{ flex: 1, overflowWrap: "anywhere" }}>{it.title}</Link>
                <span className="price tnum">{money(it.priceMinor, it.currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="kv">
            <dt>{t("misc_m.order_items")}</dt><dd className="tnum">{money(order.itemsMinor)}</dd>
            {buyer && order.shippingMinor > 0 && <><dt>{t("misc_m.order_shipping")}</dt><dd className="tnum">{money(order.shippingMinor)}</dd></>}
            {buyer && <><dt>{t("misc_m.order_buyer_protection")}</dt><dd className="tnum">{money(order.protectionFeeMinor)}</dd></>}
            {!buyer && order.shippingMinor > 0 && order.shippingToSellerMinor > 0 && (
              <><dt>{t("misc_m.order_courier_fee_to_hand")}</dt><dd className="tnum" data-testid="seller-shipping">{money(order.shippingToSellerMinor)}</dd></>
            )}
            {!buyer && order.shippingMinor > 0 && order.shippingToSellerMinor === 0 && order.status !== "cancelled" && order.status !== "refunded" && order.status !== "expired" && (
              <><dt>{t("misc_m.order_shipping")}</dt><dd data-testid="seller-shipping-platform">{t("misc_m.order_platform_settled")}</dd></>
            )}
            <dt className="total">{buyer ? t("misc_m.order_total_paid") : t("misc_m.order_you_receive")}</dt>
            <dd className="total tnum">{money(buyer ? order.totalMinor : order.itemsMinor + order.shippingToSellerMinor)}</dd>
          </dl>
          {!buyer && order.shippingToSellerMinor > 0 && (
            <p className="hint" data-testid="seller-receives" style={{ margin: 0 }}>
              {t("misc_m.order_seller_receives", { items: money(order.itemsMinor), shipping: money(order.shippingToSellerMinor) })}
            </p>
          )}
        </section>

        {courier && (
          <section className="stack" aria-labelledby="address-title">
            <h2 id="address-title" className="h2">{t("misc_m.order_courier_delivery")}</h2>
            <dl className="kv">
              <dt>{t("misc_m.order_commune")}</dt><dd>{deliveryArea ?? t("misc_m.order_not_specified_f")}</dd>
              <dt>{t("misc_m.order_landmark")}</dt><dd style={{ overflowWrap: "anywhere" }}>{order.deliveryLandmark ?? t("misc_m.order_not_specified_m")}</dd>
            </dl>
          </section>
        )}
        {courier && ship && <ShipmentTimeline shipment={ship} />}

        <Link href={`/members/${order.counterpart.id}`} className="seller row-link" style={{ padding: 0, color: "inherit", textDecoration: "none" }}>
          <Avatar name={name} />
          <div className="who"><span className="hint">{buyer ? t("misc_m.order_seller_role") : t("misc_m.order_buyer_role")}</span><strong>{name}</strong></div>
        </Link>
      </div>
    </div>
  );
}
