"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { MismatchOutcome } from "@/lib/mismatch";
import { api, ApiError } from "./api";
import { ConfirmAction } from "./ModerationForms";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

export interface MismatchChoice { value: MismatchOutcome; label: string; hint: string }
/** Textes traduits par la page : ils ne servent qu'à l'assistance, inutile de les envoyer à tous les membres. */
export interface MismatchTexts { legend: string; note: string; noteHint: string; noteError: string; choiceError: string; submit: string; confirmTitle: string; yes: string }

/** Décision sur un écart de montant : choix, justification obligatoire, puis confirmation. */
export function MismatchForm({ id, choices, texts, noteMin, noteMax }: { id: string; choices: MismatchChoice[]; texts: MismatchTexts; noteMin: number; noteMax: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [outcome, setOutcome] = useState<MismatchOutcome | null>(null);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "choice" | "note" | "form"; message: string } | null>(null);
  const chosen = choices.find((c) => c.value === outcome);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) return setError({ field: "choice", message: texts.choiceError });
    if (note.trim().length < noteMin) return setError({ field: "note", message: texts.noteError });
    setError(null);
    setAsking(true);
  }
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/payment-mismatches/${id}/resolve`, { body: { outcome, note } });
      router.refresh();
    } catch (err) {
      setError({ field: "form", message: err instanceof ApiError ? err.message : t("misc_n.error_unexpected") });
      setBusy(false);
    }
  }

  if (asking && chosen) {
    return <ConfirmAction id={`mm-${id}`} title={texts.confirmTitle} body={`${chosen.label}. ${chosen.hint}`} yes={texts.yes} busy={busy} error={error?.message ?? null} onYes={confirm} onNo={() => { setError(null); setAsking(false); }} />;
  }
  const noteError = error?.field === "note" ? error.message : null;
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }} aria-describedby={error?.field === "choice" ? `mm-${id}-ce` : undefined}>
        <legend style={{ fontWeight: 600, padding: 0 }}>{texts.legend}</legend>
        {choices.map((c) => (
          <label key={c.value} style={{ display: "flex", gap: "var(--space-8)", alignItems: "start" }}>
            <input type="radio" name={`mm-${id}`} value={c.value} checked={outcome === c.value} disabled={!hydrated} onChange={() => { setOutcome(c.value); setError(null); }} />
            <span>{c.label}<br /><span className="hint">{c.hint}</span></span>
          </label>
        ))}
        {error?.field === "choice" && <span id={`mm-${id}-ce`} className="error" role="alert">{error.message}</span>}
      </fieldset>
      <div className="field">
        <label htmlFor={`mm-${id}-n`}>{texts.note}</label>
        <textarea id={`mm-${id}-n`} className="input" rows={3} maxLength={noteMax} value={note} disabled={!hydrated} onChange={(e) => setNote(e.target.value)} aria-invalid={!!noteError || undefined} aria-describedby={`mm-${id}-${noteError ? "ne" : "nh"}`} />
        {noteError ? <span id={`mm-${id}-ne`} className="error" role="alert">{noteError}</span> : <span id={`mm-${id}-nh`} className="hint">{texts.noteHint}</span>}
      </div>
      <button className="btn btn-secondary" type="submit" disabled={!hydrated} style={{ justifySelf: "start" }}>{texts.submit}</button>
    </form>
  );
}

export interface MismatchReviewTexts { title: string; mine: string; confirm: string; confirmTitle: string; yes: string; reject: string; reason: string; send: string; cancel: string; noteError: string }

/** Décision proposée par une personne : une autre la confirme ou la refuse ; son auteur peut seulement la retirer. */
export function MismatchReviewForm({ id, outcome, mine, label, hint, note: proposedNote, by, texts, noteMin, noteMax }: {
  id: string; outcome: MismatchOutcome; mine: boolean; label: string; hint: string; note: string; by: string; texts: MismatchReviewTexts; noteMin: number; noteMax: number;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"idle" | "confirm" | "reject">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(body: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/payment-mismatches/${id}/review`, { body });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }
  function reject(e: FormEvent) {
    e.preventDefault();
    if (note.trim().length < noteMin) return setError(texts.noteError);
    void send({ action: "reject", note });
  }
  const back = () => { setError(null); setMode("idle"); };

  return (
    <div className="stack">
      <strong>{texts.title}</strong>
      <span>{label}<br /><span className="hint">{hint}</span></span>
      <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{proposedNote}</p>
      <span className="hint">{by}</span>
      {mine && <span>{texts.mine}</span>}
      {mode === "confirm" && <ConfirmAction id={`mr-${id}`} title={texts.confirmTitle} body={`${label}. ${hint}`} yes={texts.yes} busy={busy} error={error} onYes={() => send({ action: "confirm", outcome })} onNo={back} />}
      {mode === "reject" && (
        <form className="stack" onSubmit={reject} noValidate>
          <div className="field">
            <label htmlFor={`mr-${id}-n`}>{texts.reason}</label>
            <textarea id={`mr-${id}-n`} className="input" rows={3} maxLength={noteMax} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error ? `mr-${id}-e` : undefined} />
            {error && <span id={`mr-${id}-e`} className="error" role="alert">{error}</span>}
          </div>
          <div style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
            <button className="btn btn-secondary" type="submit" disabled={busy}>{texts.send}</button>
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={back}>{texts.cancel}</button>
          </div>
        </form>
      )}
      {mode === "idle" && (
        <div style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
          {!mine && <button className="btn btn-primary" type="button" disabled={!hydrated} onClick={() => setMode("confirm")}>{texts.confirm}</button>}
          <button className="btn btn-secondary" type="button" disabled={!hydrated} onClick={() => setMode("reject")}>{texts.reject}</button>
        </div>
      )}
    </div>
  );
}
