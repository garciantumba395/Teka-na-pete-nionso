"use client";

// ---- agent U : offres de prix (bulle de la conversation et formulaire)
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { formatDateTime } from "@/lib/datetime"; // fuseau fixe Africa/Kinshasa : même texte au serveur et au navigateur
import { formatMoney, parseMoneyInput } from "@/lib/money";
import type { ChatMessage, OfferForm, OfferView } from "@/lib/types";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";

/** Contenu d'une bulle d'offre : montant, état, délai et actions du membre qui consulte. `onChange` recharge la conversation. */
export function OfferBubble({ offer, mine, onChange }: { offer: OfferView; mine: boolean; onChange: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false); // verrou synchrone : un double clic part avant que « busy » soit rendu
  const amount = formatMoney(offer.amountMinor, offer.currency, locale);
  const date = formatDateTime(offer.expiresAt, locale);

  async function act(action: "accept" | "decline" | "withdraw") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setError(null);
    try {
      await api(`/offers/${offer.id}/${action}`, { body: {} });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("offers.action_failed"));
    }
    await onChange(); // aussi après un refus : l'état affiché redevient celui du serveur
    inFlight.current = false;
    setBusy(null);
  }

  const can = (a: OfferView["actions"][number]) => offer.actions.includes(a);
  const live = offer.status === "pending" || offer.status === "accepted";
  const note = offer.status === "pending" ? t(mine ? "offers.pending_buyer" : "offers.pending_seller", { date })
    : offer.status === "accepted" ? t(mine ? "offers.accepted_buyer" : "offers.accepted_seller", { date })
    : offer.status === "lapsed" ? t("offers.lapsed_note") : null;
  const props = (a: string) => ({ type: "button" as const, disabled: !hydrated || busy !== null, "aria-busy": busy === a || undefined });

  return (
    <div className="offer" data-testid="offer" data-status={offer.status}>
      <span className="offer-head">
        <span>{t("offers.label")}</span>
        <span className="offer-status">{t(`offers.status_${offer.status}`)}</span>
      </span>
      <strong className="offer-amount tnum">{amount}</strong>
      {note && <span className="offer-note">{note}</span>}
      {live && !offer.itemAvailable && <span className="offer-note">{t("offers.unavailable")}</span>}
      {(offer.actions.length > 0 || offer.orderId) && (
        <span className="offer-actions">
          {can("accept") && <button {...props("accept")} className="btn btn-primary btn-sm" aria-label={t("offers.accept_aria", { amount })} onClick={() => act("accept")}>{t("offers.accept")}</button>}
          {can("decline") && <button {...props("decline")} className="btn btn-secondary btn-sm" aria-label={t("offers.decline_aria", { amount })} onClick={() => act("decline")}>{t("offers.decline")}</button>}
          {can("withdraw") && <button {...props("withdraw")} className="btn btn-secondary btn-sm" onClick={() => act("withdraw")}>{t("offers.withdraw")}</button>}
          {can("order") && <Link className="btn btn-primary btn-sm" href={`/items/${offer.itemId}`}>{t("offers.order")}</Link>}
          {offer.orderId && <Link className="btn btn-secondary btn-sm" href={`/orders/${offer.orderId}`}>{t("offers.see_order")}</Link>}
        </span>
      )}
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

/** Bouton « Proposer un prix » puis formulaire. Les bornes viennent du serveur, qui les revérifie à l'envoi. */
export function OfferComposer({ conversationId, form, startOpen, onSent }: { conversationId: string; form: OfferForm; startOpen: boolean; onSent: (m: ChatMessage) => void }) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(startOpen);
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Le focus suit l'ouverture et la fermeture du formulaire (clavier et lecteur d'écran).
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const range = { min: formatMoney(form.minMinor, form.currency, locale), max: formatMoney(form.maxMinor, form.currency, locale) };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const amountMinor = parseMoneyInput(raw, form.currency);
    const problem = amountMinor === null ? t("offers.invalid", { example: form.currency === "USD" ? "20" : "50000" })
      : amountMinor < form.minMinor || amountMinor > form.maxMinor ? t("offers.out_of_range", range) : null;
    if (problem) {
      setError(problem);
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ message: ChatMessage }>(`/conversations/${conversationId}/offers`, { body: { amountMinor, currency: form.currency } });
      onSent(r.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("offers.action_failed"));
      setBusy(false);
    }
  }

  if (!open) {
    return <button ref={opener} type="button" className="btn btn-secondary" disabled={!hydrated} onClick={() => setOpen(true)}>{t("offers.propose")}</button>;
  }
  return (
    <form className="offer-form" onSubmit={submit} aria-labelledby="offer-title" noValidate>
      <strong id="offer-title">{t("offers.form_title")}</strong>
      <div className="field">
        <label htmlFor="offer-amount">{t(form.currency === "USD" ? "offers.amount_usd" : "offers.amount_cdf")}</label>
        <input
          ref={input} id="offer-amount" className="input tnum" inputMode="decimal" autoComplete="off" maxLength={15} value={raw} onChange={(e) => setRaw(e.target.value)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "offer-hint offer-err" : "offer-hint"}
        />
        <span id="offer-hint" className="hint">{t("offers.hint", { price: formatMoney(form.priceMinor, form.currency, locale), ...range })}</span>
        {error && <span id="offer-err" className="error" role="alert">{error}</span>}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t("offers.rules")}</p>
      <div className="offer-actions">
        <button className="btn btn-primary" type="submit" disabled={!hydrated || busy || raw.trim() === ""} aria-busy={busy || undefined}>{t("offers.send")}</button>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => { setOpen(false); setError(null); }}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}
// ---- fin agent U
