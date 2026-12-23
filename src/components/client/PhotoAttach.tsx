"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "../icons";
import { useI18n } from "@/i18n/client";
import { compressImage } from "./image";
import { useHydrated } from "./useHydrated";

/**
 * Choix d'UNE photo à joindre (message, preuve de litige) : bouton accessible au clavier, aperçu, retrait.
 * La photo est réduite et nettoyée de ses métadonnées (GPS compris) avant l'envoi, comme pour les annonces.
 */
export function PhotoAttach({
  value, onChange, disabled = false, label, error,
}: { value: string | null; onChange: (photo: string | null) => void; disabled?: boolean; label?: string; error?: string | null }) {
  const { t } = useI18n();
  const id = useId();
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function pick(files: FileList | null) {
    const f = files?.[0];
    if (inputRef.current) inputRef.current.value = ""; // permet de rechoisir le même fichier
    if (!f) return;
    setProblem(null);
    setBusy(true);
    try {
      if (!f.type.startsWith("image/")) throw new Error("type");
      onChange(await compressImage(f));
    } catch {
      setProblem(t("misc_n.photo_unreadable"));
    } finally {
      setBusy(false);
    }
  }

  const shown = error ?? problem;
  return (
    <div className="attach">
      <input
        id={id} ref={inputRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label={t("misc_n.photo_choose")}
        onChange={(e) => void pick(e.target.files)}
      />
      {value ? (
        <div className="attach-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt={t("misc_n.photo_preview_alt")} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)} disabled={disabled}>{t("misc_n.photo_remove")}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || busy || !hydrated} onClick={() => inputRef.current?.click()} aria-describedby={shown ? `${id}-err` : undefined}>
          <Icon name="cam" size={20} />
          {busy ? t("misc_n.photo_preparing") : (label ?? t("misc_n.photo_attach"))}
        </button>
      )}
      {busy && <span className="sr-only" role="status">{t("misc_n.photo_preparing_sr")}</span>}
      {shown && <span id={`${id}-err`} className="error" role="alert">{shown}</span>}
    </div>
  );
}
