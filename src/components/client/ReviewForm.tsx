"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useI18n } from "@/i18n/client";
import { useHydrated } from "./useHydrated";

export function ReviewForm({ orderId, targetName }: { orderId: string; targetName: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (rating < 1) { setError(t("reviews.choose_rating")); return; }
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${orderId}/review`, { body: { rating, comment } });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-8)" }}>
        <legend className="h2" style={{ marginBottom: "var(--space-8)" }}>{t("reviews.legend", { name: targetName })}</legend>
        <div role="radiogroup" aria-label={t("reviews.rating_group")} style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="chip" style={{ cursor: "pointer", minWidth: "var(--size-touch-min)", justifyContent: "center", outline: rating === n ? "2px solid var(--color-accent)" : undefined }}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
              {n} <span className="sr-only">{t("reviews.out_of_five")}</span>
            </label>
          ))}
        </div>
        <span className="hint">{t("reviews.scale_hint")}</span>
      </fieldset>
      <div className="field">
        <label htmlFor="comment">{t("reviews.comment_label")}</label>
        <textarea id="comment" className="input" rows={4} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error && <span className="error" role="alert">{error}</span>}
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("reviews.publish")}</button>
    </form>
  );
}
