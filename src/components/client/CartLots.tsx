"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/money";
import type { CartLot } from "@/lib/types";
import { api, ApiError } from "./api";
import { courierProblem, DeliveryPicker, useDelivery } from "./DeliveryChoice";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

// ---- agent J : lots (panier d'un même vendeur)
const REASONS = ["reserved", "sold", "unavailable"] as const;

export function CartLots({ lots }: { lots: CartLot[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const sellerCount = (id: string) => lots.filter((l) => l.sellerId === id).length;
  return (
    <div className="stack-lg">
      {lots.map((lot) => {
        const key = `${lot.sellerId}-${lot.currency}`;
        return (
          <LotCard key={key} lot={lot} lotKey={key} open={openKey === key} onOpen={() => setOpenKey(openKey === key ? null : key)} splitNote={sellerCount(lot.sellerId) > 1} />
        );
      })}
    </div>
  );
}

function LotCard({ lot, lotKey, open, onOpen, splitNote }: { lot: CartLot; lotKey: string; open: boolean; onOpen: () => void; splitNote: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const hydrated = useHydrated();
  const delivery = useDelivery();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unavailable = lot.lines.filter((l) => !l.available);
  const blocked = unavailable.length > 0 || lot.orderableItemIds.length === 0 || lot.overLimit;
  const titleId = `lot-${lotKey}`;
  const errId = `lot-err-${lotKey}`;

  async function remove(itemIds: string[]) {
    if (busy) return;
    setBusy("remove");
    setError(null);
    try {
      for (const itemId of itemIds) await api("/cart/remove", { body: { itemId } });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("ui.error_unexpected"));
    }
    setBusy(null);
  }

  async function order() {
    if (busy) return;
    const problem = courierProblem(delivery, t);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy("order");
    setError(null);
    try {
      const body = delivery.method === "courier"
        ? { itemIds: lot.orderableItemIds, deliveryMethod: "courier", deliveryAreaId: delivery.areaId, deliveryLandmark: delivery.landmark.trim() }
        : { itemIds: lot.orderableItemIds, deliveryMethod: "hand_delivery" };
      const offerIds = lot.lines.flatMap((l) => (l.available && l.offer ? [l.offer.id] : [])); // agent U : prix convenus affichés
      const r = await api<{ order: { id: string } }>("/orders", { body: offerIds.length ? { ...body, offerIds } : body });
      router.push(`/orders/${r.order.id}/pay`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("ui.error_unexpected"));
      setBusy(null);
      router.refresh(); // le panier se met à jour : les articles devenus indisponibles sont signalés
    }
  }

  return (
    <section className="stack" aria-labelledby={titleId} data-testid="cart-lot">
      <h2 id={titleId} className="h2" style={{ overflowWrap: "anywhere" }}>
        {t("cart.lot_of")} <Link href={`/members/${lot.sellerId}`}>{lot.sellerName}</Link> · {lot.currency === "USD" ? t("cart.currency_usd") : t("cart.currency_cdf")}
      </h2>
      {splitNote && <p className="hint" style={{ margin: 0 }}>{t("cart.split_note")}</p>}
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {lot.lines.map((l) => (
          <li key={l.itemId} style={{ display: "flex", gap: 12, alignItems: "center", opacity: l.available ? 1 : 0.75 }}>
            {l.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.photo} alt="" width={56} height={72} style={{ objectFit: "cover", borderRadius: "var(--radius-sm)", flex: "0 0 auto" }} />
            ) : null}
            <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
              <Link href={`/items/${l.itemId}`}>{l.title}</Link>
              {l.offer && <span className="hint" style={{ display: "block" }}>{t("offers.cart_note", { price: formatMoney(l.offer.listPriceMinor, l.currency, locale) })}</span>}
              {!l.available && <span className="error" role="note" style={{ display: "block" }}>{t(`cart.reason_${REASONS.find((r) => r === l.reason) ?? "unavailable"}`)}</span>}
            </span>
            <span className="price tnum">{formatMoney(l.priceMinor, l.currency, locale)}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!hydrated || busy !== null} onClick={() => remove([l.itemId])} aria-label={t("cart.remove_aria", { title: l.title })}>
              {t("cart.remove")}
            </button>
          </li>
        ))}
      </ul>
      {lot.orderableItemIds.length > 0 && (
        <dl className="kv">
          <dt>{t("cart.subtotal", { count: lot.orderableItemIds.length })}</dt><dd className="tnum">{formatMoney(lot.itemsMinor, lot.currency, locale)}</dd>
          <dt>{t("cart.protection")}</dt><dd className="tnum">{formatMoney(lot.protectionFeeMinor, lot.currency, locale)}</dd>
          <dt className="total">{t("cart.total_excl_delivery")}</dt><dd className="total tnum">{formatMoney(lot.totalMinor, lot.currency, locale)}</dd>
        </dl>
      )}
      {lot.overLimit && <p className="error" role="alert" style={{ margin: 0 }}>{t("cart.over_limit")}</p>}
      {unavailable.length > 0 && (
        <div className="stack">
          <p className="hint" style={{ margin: 0 }} role="status">
            {t("cart.unavailable_hint", { count: unavailable.length })}
          </p>
          <button type="button" className="btn btn-secondary" disabled={!hydrated || busy !== null} onClick={() => remove(unavailable.map((l) => l.itemId))}>
            {t("cart.remove_unavailable", { count: unavailable.length })}
          </button>
        </div>
      )}
      {open && lot.quoteItemId && !blocked && (
        <div className="stack">
          <DeliveryPicker itemId={lot.quoteItemId} currency={lot.currency} protectedPriceMinor={lot.totalMinor} />
          <button type="button" className="btn btn-primary btn-lg" onClick={order} disabled={!hydrated || busy !== null} aria-busy={busy === "order" || undefined} aria-describedby={error ? errId : undefined}>
            {t("cart.confirm_order")}
          </button>
        </div>
      )}
      {(!open || blocked) && (
        <button type="button" className="btn btn-primary btn-lg" onClick={onOpen} disabled={!hydrated || blocked}>
          {t("cart.order_lot", { price: formatMoney(lot.totalMinor, lot.currency, locale) })}
        </button>
      )}
      {error && <span id={errId} className="error" role="alert">{error}</span>}
    </section>
  );
}
