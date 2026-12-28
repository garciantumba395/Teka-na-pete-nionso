"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { PhotoAttach } from "./PhotoAttach";
import { ViewablePhoto } from "./PhotoView";
import { useHydrated } from "./useHydrated";
import { INTL_LOCALE } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { disputeReasons } from "@/lib/copy";
import { MAX_EVIDENCE_PER_MEMBER } from "@/lib/photos";
import type { DisputeEvidence, DisputeView, DisputeNote } from "@/lib/types";

/** Date courte en fuseau fixe Africa/Kinshasa, dans la langue courante. */
function useDateFmt() {
  const { locale } = useI18n();
  return useMemo(() => new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" }), [locale]);
}

/** Ouverture d'un litige : motif guidé, puis description. */
export function DisputeForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string | null>(null); // agent V : preuve obligatoire pour « abîmé »
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      await api(`/orders/${orderId}/dispute`, { body: { reason, description, ...(reason === "damaged" && photo ? { photo } : {}) } });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setErrors({ ...(err.details ?? {}), form: err.details ? "" : err.message });
      else setErrors({ form: t("misc_n.error_unexpected") });
      setBusy(false);
    }
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-8)" }} aria-describedby={errors.reason ? "reason-err" : undefined}>
        <legend className="h2" style={{ marginBottom: "var(--space-8)" }}>{t("disputes.what_happened")}</legend>
        {disputeReasons(t).map((r) => (
          <label key={r.value} className="row" style={{ display: "flex", gap: "var(--space-12)", alignItems: "flex-start", cursor: "pointer" }}>
            <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} style={{ marginTop: 4 }} />
            <span><strong style={{ display: "block" }}>{r.label}</strong><span className="hint">{r.hint}</span></span>
          </label>
        ))}
        {errors.reason && <span id="reason-err" className="error" role="alert">{errors.reason}</span>}
      </fieldset>
      <div className="field">
        <label htmlFor="desc">{t("disputes.describe")}</label>
        <textarea id="desc" className="input" rows={5} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} aria-invalid={errors.description ? true : undefined} aria-describedby={errors.description ? "desc-err" : "desc-hint"} />
        <span id="desc-hint" className="hint">{t("disputes.describe_hint")}</span>
        {errors.description && <span id="desc-err" className="error" role="alert">{errors.description}</span>}
      </div>
      {reason === "damaged" && (
        <div className="stack">
          <PhotoAttach value={photo} onChange={(p) => { setPhoto(p); setErrors(({ photo: _, ...rest }) => rest); }} disabled={busy} label={t("disputes.damaged_photo")} error={errors.photo} />
          <span className="hint">{t("disputes.damaged_photo_hint")}</span>
        </div>
      )}
      {errors.form && <span className="error" role="alert">{errors.form}</span>}
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("disputes.open_button")}</button>
    </form>
  );
}

/** Échanges d'un litige : les deux parties et l'assistance. */
/** Liste reçue de la page, ou celle renvoyée par le serveur après un envoi si elle est plus complète : l'élément s'affiche
 *  sans attendre le rafraîchissement de la page, qui peut être lent ou se perdre. Ces listes ne font que s'allonger. */
function useLatest<T>(fromPage: T[]): [T[], (list: T[]) => void] {
  const [sent, setSent] = useState<T[]>([]);
  return [sent.length > fromPage.length ? sent : fromPage, setSent];
}

export function DisputeThread({ disputeId, notes: pageNotes, open }: { disputeId: string; notes: DisputeNote[]; open: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const fmt = useDateFmt();
  const hydrated = useHydrated();
  const [notes, setNotes] = useLatest(pageNotes);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !note.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { dispute } = await api<{ dispute: DisputeView }>(`/disputes/${disputeId}/notes`, { body: { note } });
      setNotes(dispute.notes);
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="thread">
      <h2 id="thread" className="h2">{t("disputes.exchanges")}</h2>
      {notes.length === 0 ? <p className="hint" style={{ margin: 0 }}>{t("disputes.no_messages")}</p> : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "var(--space-8)" }}>
          {notes.map((n) => (
            <li key={n.id} className={`bubble ${n.staff ? "system" : n.mine ? "mine" : "theirs"}`} style={{ maxWidth: "100%" }}>
              <strong>{n.mine ? t("misc_n.you") : n.authorName}</strong>
              <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.note}</span>
              <time className="bubble-time tnum" dateTime={new Date(n.createdAt).toISOString()}>{fmt.format(n.createdAt)}</time>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <form className="stack" onSubmit={send}>
          <div className="field">
            <label htmlFor="note">{t("disputes.add_message")}</label>
            <textarea id="note" className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            {error && <span className="error" role="alert">{error}</span>}
          </div>
          <button className="btn btn-secondary" type="submit" disabled={busy || !hydrated || !note.trim()}>{t("common.send")}</button>
        </form>
      )}
    </section>
  );
}

/** Décision de l'assistance. Confirmation avant d'agir : l'argent bouge. */
export function ResolveDispute({ disputeId }: { disputeId: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [outcome, setOutcome] = useState<"refund_buyer" | "release_seller" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!outcome || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/disputes/${disputeId}/resolve`, { body: { outcome, note } });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="decide">
      <h2 id="decide" className="h2">{t("disputes.decision")}</h2>
      {!outcome ? (
        <div className="stack">
          <button className="btn btn-secondary" type="button" disabled={!hydrated} onClick={() => setOutcome("refund_buyer")}>{t("disputes.refund_buyer")}</button>
          <button className="btn btn-secondary" type="button" disabled={!hydrated} onClick={() => setOutcome("release_seller")}>{t("disputes.pay_seller")}</button>
        </div>
      ) : (
        <div className="banner warn" role="alertdialog" aria-labelledby="confirm-t">
          <div className="stack" style={{ width: "100%" }}>
            <strong id="confirm-t">{outcome === "refund_buyer" ? t("disputes.confirm_refund") : t("disputes.confirm_pay")}</strong>
            <span>{t("disputes.final_warning")}</span>
            <div className="field">
              <label htmlFor="rnote">{t("disputes.note_both")}</label>
              <textarea id="rnote" className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {error && <span className="error" role="alert">{error}</span>}
            <div style={{ display: "flex", gap: "var(--space-8)" }}>
              <button className="btn btn-primary" type="button" onClick={confirm} disabled={busy}>{t("disputes.confirm_yes")}</button>
              <button className="btn btn-ghost" type="button" onClick={() => setOutcome(null)} disabled={busy}>{t("disputes.go_back")}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ---- agent B : photos de preuve et de messagerie
/** Section « Preuves » : grille de photos des deux parties et de l'assistance, et ajout d'une photo avec une note. */
export function DisputeEvidencePanel({ disputeId, evidence: pageEvidence, open }: { disputeId: string; evidence: DisputeEvidence[]; open: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const fmt = useDateFmt();
  const hydrated = useHydrated();
  const [evidence, setEvidence] = useLatest(pageEvidence);
  const [photo, setPhoto] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mineCount = evidence.filter((e) => e.mine).length;
  const full = mineCount >= MAX_EVIDENCE_PER_MEMBER;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !photo) return;
    setBusy(true);
    setError(null);
    try {
      const { dispute } = await api<{ dispute: DisputeView }>(`/disputes/${disputeId}/evidence`, { body: { photo, note } });
      setEvidence(dispute.evidence);
      setPhoto(null);
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? (err.details?.photo ?? err.message) : t("misc_n.error_unexpected"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="evidence">
      <h2 id="evidence" className="h2">{t("disputes.evidence")}</h2>
      {evidence.length === 0 ? <p className="hint" style={{ margin: 0 }}>{t("disputes.no_photos")}</p> : (
        <ul className="evidence-grid">
          {evidence.map((e) => (
            <li key={e.id}>
              <figure>
                <ViewablePhoto src={e.photoUrl} alt={t("disputes.evidence_alt", { name: e.authorName })} />
                <figcaption>
                  <strong>{e.mine ? t("misc_n.you") : e.authorName}</strong>{" "}
                  <time className="tnum" dateTime={new Date(e.createdAt).toISOString()}>{fmt.format(e.createdAt)}</time>
                  {e.note && <span style={{ display: "block", whiteSpace: "pre-wrap" }}>{e.note}</span>}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
      {open && (full ? (
        <p className="hint" style={{ margin: 0 }}>{t("disputes.evidence_full", { max: MAX_EVIDENCE_PER_MEMBER })}</p>
      ) : (
        <form className="stack" onSubmit={add}>
          <PhotoAttach value={photo} onChange={setPhoto} disabled={busy} label={t("disputes.add_evidence_photo")} />
          <div className="field">
            <label htmlFor="evidence-note">{t("disputes.evidence_note")}</label>
            <textarea id="evidence-note" className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby="evidence-hint" />
            <span id="evidence-hint" className="hint">{t("disputes.evidence_hint", { n: mineCount, max: MAX_EVIDENCE_PER_MEMBER })}</span>
          </div>
          {error && <span className="error" role="alert">{error}</span>}
          <button className="btn btn-secondary" type="submit" disabled={busy || !hydrated || !photo} aria-busy={busy || undefined}>{t("disputes.add_evidence")}</button>
        </form>
      ))}
    </section>
  );
}
