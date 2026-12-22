"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { FOLLOW_MAX, FOLLOW_VALUE_MAX, type Follows, type FollowKind } from "@/lib/discovery";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";

/** Ajout et retrait des marques OU des tailles suivies (un éditeur par type). Alimente la section « Pour toi » de l'accueil. */
export function FollowEditor({ kind, initial }: { kind: FollowKind; initial: string[] }) {
  const hydrated = useHydrated();
  const { t } = useI18n();
  const [list, setList] = useState(initial);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const field = `follow-${kind}`;
  const atMax = list.length >= FOLLOW_MAX;

  async function call(method: "POST" | "DELETE", v: string, done: string) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setStatus("");
    try {
      const r = await api<{ follows: Follows }>("/me/follows", { method, body: { kind, value: v } });
      setList(kind === "brand" ? r.follows.brands : r.follows.sizes);
      setStatus(done);
      return true;
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "UNAUTHENTICATED")) setError(e instanceof ApiError ? e.message : t("misc_k.error_unexpected"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) {
      setError(t(`account.follow_need_${kind}`));
      return;
    }
    if (await call("POST", v, t(`account.follow_added_${kind}`, { value: v }))) setValue("");
  }

  return (
    <div className="stack">
      {list.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>{t(`account.follow_empty_${kind}`)}</p>
      ) : (
        <ul className="follow-list" aria-label={t(`account.follow_list_${kind}`)}>
          {list.map((v) => (
            <li key={v}>
              <button type="button" className="chip" disabled={!hydrated} onClick={() => call("DELETE", v, t("account.follow_removed", { value: v }))} aria-label={t("account.unfollow", { value: v })}>
                {v} <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint" style={{ margin: 0 }}>{t("account.follow_count", { n: list.length, max: FOLLOW_MAX })}</p>
      <form className="follow-add" onSubmit={add} noValidate>
        <div className="field">
          <label htmlFor={field}>{t(`account.follow_add_${kind}`)}</label>
          <input
            id={field} className="input" value={value} maxLength={FOLLOW_VALUE_MAX[kind]} autoComplete="off"
            onChange={(e) => setValue(e.target.value)} disabled={atMax}
            aria-invalid={error ? true : undefined} aria-describedby={error ? `${field}-err` : undefined}
            placeholder={t(`account.follow_placeholder_${kind}`)}
          />
        </div>
        <button type="submit" className="btn btn-secondary" disabled={!hydrated || busy || atMax}>{t("account.follow_submit")}</button>
      </form>
      {atMax && <p className="hint" style={{ margin: 0 }}>{t(`account.follow_max_${kind}`, { max: FOLLOW_MAX })}</p>}
      {error && <span id={`${field}-err`} className="error" role="alert">{error}</span>}
      <span className="sr-only" role="status" aria-live="polite">{status}</span>
    </div>
  );
}
