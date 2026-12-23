"use client";

// Annulation encadrée après paiement (agent A). Côté acheteur : demander / suivre / retirer. Côté vendeur : accepter / refuser.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";
import { Banner } from "../ui";
import { useI18n } from "@/i18n/client";
import { formatDateTime } from "@/lib/datetime"; // fuseau fixe Africa/Kinshasa : sinon la date rendue côté serveur diffère de celle du navigateur (erreur d'hydratation)

type CancelRequestState = { status: "pending" | "accepted" | "declined" | "expired"; requestedAt: number; expiresAt: number } | null;
type Path = "cancel-request" | "cancel-request/withdraw" | "cancel-request/accept" | "cancel-request/decline";

/** Appelle une action d'annulation encadrée, puis rafraîchit la page. Un seul envoi à la fois (double clic). */
function useCancelAction(orderId: string) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false); // verrou synchrone : un double clic part avant que « busy » ait eu le temps d'être rendu
  async function run(path: Path, then?: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(path);
    setError(null);
    try {
      await api(`/orders/${orderId}/${path}`, { body: {} });
      then?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("orders.unexpected"));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }
  return { busy, error, run };
}

/** Côté acheteur, commande payée et pas encore remise : demander l'annulation (le vendeur doit accepter), suivre ou retirer sa demande. */
export function BuyerCancelRequest({ orderId, request, canRequest, canWithdraw }: { orderId: string; request: CancelRequestState; canRequest: boolean; canWithdraw: boolean }) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run } = useCancelAction(orderId);
  const [asking, setAsking] = useState(false);

  if (request && request.status === "pending" && canWithdraw) {
    return (
      <div className="stack">
        <Banner kind="info" title={t("orders.creq_sent_title")} role="status">
          {" "}{t("orders.creq_sent_body", { date: formatDateTime(request.expiresAt, locale) })}
        </Banner>
        <button className="btn btn-secondary" type="button" disabled={!hydrated || !!busy} aria-busy={!!busy || undefined} onClick={() => run("cancel-request/withdraw")}>
          {t("orders.creq_withdraw")}
        </button>
        {error && <span className="error" role="alert">{error}</span>}
      </div>
    );
  }
  if (request && (request.status === "declined" || request.status === "expired")) {
    return (
      <Banner kind="warn" title={request.status === "declined" ? t("orders.creq_declined_title") : t("orders.creq_expired_title")}>
        {" "}{t("orders.creq_declined_body")}
      </Banner>
    );
  }
  if (!canRequest) return null;
  if (!asking) {
    return <button className="btn btn-ghost" type="button" disabled={!hydrated} onClick={() => setAsking(true)}>{t("orders.creq_ask")}</button>;
  }
  return (
    <div className="banner warn" role="alertdialog" aria-labelledby="creq-title" aria-describedby="creq-desc">
      <div className="stack" style={{ flex: 1 }}>
        <strong id="creq-title">{t("orders.creq_title")}</strong>
        <span id="creq-desc">
          {t("orders.creq_desc")}
        </span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-danger btn-sm" type="button" onClick={() => run("cancel-request", () => setAsking(false))} disabled={!hydrated || !!busy} aria-busy={!!busy || undefined}>
            {t("orders.creq_yes")}
          </button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setAsking(false)} disabled={!!busy}>{t("orders.creq_no")}</button>
        </div>
        {error && <span className="error" role="alert">{error}</span>}
      </div>
    </div>
  );
}

/** Côté vendeur : la demande de l'acheteur, à accepter (remboursement intégral) ou refuser. */
export function SellerCancelRequest({ orderId, request, canAnswer }: { orderId: string; request: CancelRequestState; canAnswer: boolean }) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run } = useCancelAction(orderId);
  const [confirming, setConfirming] = useState(false);
  if (!request) return null;
  if (request.status === "declined" || request.status === "expired") {
    return (
      <Banner kind="info" title={request.status === "declined" ? t("orders.sreq_declined_title") : t("orders.sreq_expired_title")}>
        {" "}{t("orders.sreq_closed_body")}
      </Banner>
    );
  }
  if (request.status !== "pending" || !canAnswer) return null;
  return (
    <section className="stack" aria-labelledby="sreq-title" style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
      <h2 id="sreq-title" className="h2">{t("orders.sreq_title")}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {t("orders.sreq_desc", { received: formatDateTime(request.requestedAt, locale), deadline: formatDateTime(request.expiresAt, locale) })}
      </p>
      {confirming ? (
        <div className="banner warn" role="alertdialog" aria-labelledby="sreq-confirm">
          <div className="stack" style={{ flex: 1 }}>
            <strong id="sreq-confirm">{t("orders.sreq_confirm_title")}</strong>
            <span>{t("orders.sreq_confirm_body")}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-danger btn-sm" type="button" disabled={!hydrated || !!busy} aria-busy={!!busy || undefined} onClick={() => run("cancel-request/accept")}>{t("orders.sreq_confirm_yes")}</button>
              <button className="btn btn-secondary btn-sm" type="button" disabled={!!busy} onClick={() => setConfirming(false)}>{t("orders.sreq_confirm_no")}</button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-primary" type="button" disabled={!hydrated || !!busy} onClick={() => setConfirming(true)}>{t("orders.sreq_accept")}</button>
          <button className="btn btn-secondary" type="button" disabled={!hydrated || !!busy} aria-busy={busy === "cancel-request/decline" || undefined} onClick={() => run("cancel-request/decline")}>{t("orders.sreq_decline")}</button>
        </div>
      )}
      {error && <span className="error" role="alert">{error}</span>}
    </section>
  );
}
