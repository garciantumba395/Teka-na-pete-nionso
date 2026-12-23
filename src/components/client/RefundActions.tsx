"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { RefundView } from "@/lib/refunds";
import { api, ApiError } from "./api";
import { ConfirmAction } from "./ModerationForms";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

/** Textes traduits par la page : ils ne servent qu'à l'assistance. */
export interface RefundTexts {
  retry: string; retryAsk: string; retryBody: string; retryYes: string; still: string;
  manual: string; note: string; noteHint: string; noteError: string; submit: string; manualAsk: string; manualBody: string; manualYes: string; cancel: string;
}

/** Remboursement non exécuté : relancer chez le fournisseur, ou noter un remboursement fait à la main. */
export function RefundActions({ id, texts, noteMin, noteMax }: { id: string; texts: RefundTexts; noteMin: number; noteMax: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"idle" | "retry" | "form" | "manual">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (m: typeof mode) => { setError(null); setMode(m); };
  async function send(path: "retry" | "settle", body: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { refund } = await api<{ refund: RefundView }>(`/staff/refunds/${id}/${path}`, { body });
      if (refund.status === "failed") { setMode("idle"); setError(texts.still); setBusy(false); }
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (note.trim().length < noteMin) return setError(texts.noteError);
    go("manual");
  }

  if (mode === "retry") return <ConfirmAction id={`rf-${id}`} title={texts.retryAsk} body={texts.retryBody} yes={texts.retryYes} busy={busy} error={error} onYes={() => send("retry", {})} onNo={() => go("idle")} />;
  if (mode === "manual") return <ConfirmAction id={`rf-${id}`} title={texts.manualAsk} body={texts.manualBody} yes={texts.manualYes} busy={busy} error={error} onYes={() => send("settle", { note })} onNo={() => go("form")} />;
  if (mode === "form") {
    return (
      <form className="stack" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor={`rf-${id}-n`}>{texts.note}</label>
          <textarea id={`rf-${id}-n`} className="input" rows={3} maxLength={noteMax} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={`rf-${id}-${error ? "e" : "h"}`} />
          {error ? <span id={`rf-${id}-e`} className="error" role="alert">{error}</span> : <span id={`rf-${id}-h`} className="hint">{texts.noteHint}</span>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-8)" }}>
          <button className="btn btn-primary" type="submit">{texts.submit}</button>
          <button className="btn btn-secondary" type="button" onClick={() => go("idle")}>{texts.cancel}</button>
        </div>
      </form>
    );
  }
  return (
    <div className="stack">
      {error && <span className="error" role="alert">{error}</span>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-8)" }}>
        <button className="btn btn-primary" type="button" disabled={!hydrated} onClick={() => go("retry")}>{texts.retry}</button>
        <button className="btn btn-secondary" type="button" disabled={!hydrated} onClick={() => go("form")}>{texts.manual}</button>
      </div>
    </div>
  );
}
