"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { ConfirmAction } from "./ModerationForms";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";
import { reportReasons } from "@/lib/copy";

export function ReportForm({ targetType, targetId, targetLabel, back }: { targetType: "item" | "user"; targetId: string; targetLabel: string; back: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!reason) { setError(t("reports.choose_reason")); return; }
    setBusy(true);
    setError(null);
    try {
      await api("/reports", { body: { targetType, targetId, reason, details } });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="stack" role="status">
        <div className="banner ok"><div><strong>{t("reports.done_title")}</strong>{t("reports.done_body")}</div></div>
        <button className="btn btn-secondary" type="button" onClick={() => router.push(back)}>{t("common.back")}</button>
      </div>
    );
  }
  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="reason">{t("reports.why", { label: targetLabel })}</label>
        <select id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">{t("reports.pick_reason")}</option>
          {reportReasons(t).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="details">{t("reports.details")}</label>
        <textarea id="details" className="input" rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </div>
      {error && <span className="error" role="alert">{error}</span>}
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{t("reports.submit")}</button>
    </form>
  );
}

export function ReportActions({ reportId, canHide, canBan = false }: { reportId: string; canHide: boolean; canBan?: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false); // agent V : confirmation du blocage permanent
  async function act(action: "dismiss" | "hide_item" | "suspend_user" | "ban_user") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/reports/${reportId}`, { body: { action } });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("misc_n.error_unexpected"));
      setBusy(false);
    }
  }
  if (asking) {
    return <ConfirmAction id={`ban-${reportId}`} title={t("reports.ban_confirm")} body={t("reports.ban_confirm_body")} yes={t("reports.ban_yes")} busy={busy} error={error} onYes={() => act("ban_user")} onNo={() => { setError(null); setAsking(false); }} />;
  }
  return (
    <div style={{ display: "flex", gap: "var(--space-8)", flexWrap: "wrap" }}>
      <button className="btn btn-ghost" type="button" disabled={busy || !hydrated} onClick={() => act("dismiss")}>{t("reports.act_dismiss")}</button>
      {canHide && <button className="btn btn-secondary" type="button" disabled={busy || !hydrated} onClick={() => act("hide_item")}>{t("reports.act_hide")}</button>}
      <button className="btn btn-secondary" type="button" disabled={busy || !hydrated} onClick={() => act("suspend_user")}>{t("reports.act_suspend")}</button>
      {canBan && <button className="btn btn-secondary" type="button" disabled={busy || !hydrated} onClick={() => setAsking(true)}>{t("reports.act_ban")}</button>}
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}
