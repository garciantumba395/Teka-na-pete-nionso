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
