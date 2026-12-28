"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { courierProblem, useDelivery } from "./DeliveryChoice";
import { useI18n } from "@/i18n/client";

export function BuyButton({ itemId, label, offerId }: { itemId: string; label: string; /** Offre affichée (agent U) : le serveur refuse la commande si elle n'est plus utilisable. */ offerId?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const delivery = useDelivery();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buy() {
    if (busy) return;
    const problem = courierProblem(delivery, t);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = delivery.method === "courier"
        ? { itemIds: [itemId], deliveryMethod: "courier", deliveryAreaId: delivery.areaId, deliveryLandmark: delivery.landmark.trim() }
        : { itemIds: [itemId], deliveryMethod: "hand_delivery" };
      const r = await api<{ order: { id: string } }>("/orders", { body: offerId ? { ...body, offerIds: [offerId] } : body });
      router.push(`/orders/${r.order.id}/pay`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "UNAUTHENTICATED") {
        router.push(`/signin?next=${encodeURIComponent(`/items/${itemId}`)}`);
        return;
      }
      setError(e instanceof ApiError ? e.message : t("ui.error_unexpected"));
      setBusy(false);
    }
  }

  return (
    <div className="cta-buy">
      <button className="btn btn-primary btn-lg" onClick={buy} disabled={busy} aria-busy={busy || undefined} aria-describedby={error ? "buy-err" : undefined}>
        {label}
      </button>
      {error && <span id="buy-err" className="error" role="alert">{error}</span>}
    </div>
  );
}
