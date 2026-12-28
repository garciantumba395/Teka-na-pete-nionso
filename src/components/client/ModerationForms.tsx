"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

/** Encadré de confirmation avant une action lourde. Le focus y arrive à l'ouverture (sur « retour », le choix sans conséquence). */
export function ConfirmAction({ id, title, body, yes, busy, error, onYes, onNo }: {
  id: string; title: string; body: string; yes: string; busy: boolean; error: string | null; onYes: () => void; onNo: () => void;
}) {
  const { t } = useI18n();
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { noRef.current?.focus(); }, []);
  return (
    <div className="banner warn" role="alertdialog" aria-labelledby={`${id}-t`} aria-describedby={`${id}-b`}>
      <div className="stack" style={{ width: "100%" }}>
        <strong id={`${id}-t`}>{title}</strong>
        <span id={`${id}-b`}>{body}</span>
        {error && <span className="error" role="alert">{error}</span>}
        <div style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
          <button className="btn btn-primary" type="button" onClick={onYes} disabled={busy} aria-busy={busy || undefined}>{yes}</button>
          <button ref={noRef} className="btn btn-ghost" type="button" onClick={onNo} disabled={busy}>{t("reports.confirm_no")}</button>
        </div>
      </div>
    </div>
  );
}

function useAction() {
  const router = useRouter();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(path: string, body: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(path, { body });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(null) };
}

/** Annonce corrigée par son vendeur : remise en ligne, ou retrait après confirmation. */
export function HiddenItemActions({ itemId, title }: { itemId: string; title: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run, clear } = useAction();
  const [asking, setAsking] = useState(false);
  const decide = (decision: "restore" | "remove") => run(`/staff/hidden-items/${itemId}`, { decision });
  if (asking) {
    return <ConfirmAction id={`rm-${itemId}`} title={t("reports.remove_confirm", { title })} body={t("reports.remove_confirm_body")} yes={t("reports.remove_yes")} busy={busy} error={error} onYes={() => decide("remove")} onNo={() => { clear(); setAsking(false); }} />;
  }
  return (
    <div style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
      <button className="btn btn-secondary" type="button" disabled={busy || !hydrated} onClick={() => decide("restore")}>{t("reports.restore")}</button>
      <button className="btn btn-ghost" type="button" disabled={busy || !hydrated} onClick={() => setAsking(true)}>{t("reports.remove")}</button>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

/** Déblocage d'un membre (administration). */
export function UnbanButton({ userId, name }: { userId: string; name: string }) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { busy, error, run, clear } = useAction();
  const [asking, setAsking] = useState(false);
  if (asking) {
    return <ConfirmAction id={`ub-${userId}`} title={t("reports.unban_confirm", { name })} body={t("reports.unban_confirm_body")} yes={t("reports.unban_yes")} busy={busy} error={error} onYes={() => run(`/staff/members/${userId}/unban`, {})} onNo={() => { clear(); setAsking(false); }} />;
  }
  return <button className="btn btn-secondary" type="button" style={{ justifySelf: "start" }} disabled={!hydrated} onClick={() => setAsking(true)} aria-label={t("reports.unban_label", { name })}>{t("reports.unban")}</button>;
}
