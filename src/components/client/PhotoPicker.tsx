"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "../icons";
import { FEES } from "@/lib/fees";
import { compressImage } from "./image";
import { useI18n } from "@/i18n/client";

export function PhotoPicker({ photos, onChange, error }: { photos: string[]; onChange: (p: string[]) => void; error?: string }) {
  const { t } = useI18n();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const remaining = FEES.maxPhotos - photos.length;

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return;
    setProblem(null);
    const list = Array.from(files).slice(0, Math.max(0, remaining));
    if (files.length > list.length) setProblem(t("sell.photos_max", { max: FEES.maxPhotos }));
    setBusy((b) => b + list.length);
    const added: string[] = [];
    for (const f of list) {
      try {
        if (!f.type.startsWith("image/")) throw new Error("type");
        added.push(await compressImage(f));
      } catch {
        setProblem(t("sell.photo_unreadable"));
      } finally {
        setBusy((b) => b - 1);
      }
    }
    if (added.length) onChange([...photos, ...added]);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t("sell.photos")} <span className="hint">({photos.length}/{FEES.maxPhotos})</span></label>
      <div className="photos-strip">
        {photos.map((src, i) => (
          <div className="thumb" key={i}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={t("sell.photo", { n: i + 1 })} />
            <button type="button" aria-label={t("sell.photo_remove", { n: i + 1 })} onClick={() => onChange(photos.filter((_, j) => j !== i))}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
        {Array.from({ length: busy }, (_, i) => (
          <div className="thumb skeleton" key={`b${i}`} role="status" aria-label={t("sell.photo_preparing")} />
        ))}
        {remaining > 0 && (
          <label className="add" htmlFor={id}>
            <Icon name="cam" size={28} />
            {t("sell.photo_add")}
            <input
              id={id} ref={inputRef} className="sr-only" type="file" accept="image/*" multiple
              onChange={(e) => add(e.target.files)} aria-describedby={`${id}-hint`}
            />
          </label>
        )}
      </div>
      <span id={`${id}-hint`} className="hint">
        {t("sell.photos_hint")}
      </span>
      {(error || problem) && <span className="error" role="alert">{error ?? problem}</span>}
    </div>
  );
}
