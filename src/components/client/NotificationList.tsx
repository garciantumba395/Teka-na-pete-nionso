"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useI18n } from "@/i18n/client";
import { useHydrated } from "./useHydrated";

export interface NotificationRow {
  id: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  /** Date déjà formatée par le serveur (fuseau Africa/Kinshasa) : le rendu serveur et le rendu client sont identiques. */
  dateLabel: string;
}

export function NotificationList({ rows, unreadCount }: { rows: NotificationRow[]; unreadCount: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function markRead(id: string) {
    setBusy(id);
    setError(null);
    try {
      await api(`/notifications/${id}/read`, { method: "POST" });
      setStatus(t("notifications.marked"));
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("misc_n.error_unexpected"));
    } finally {
      setBusy(null);
    }
  }

  async function markAll() {
    setBusy("all");
    setError(null);
    try {
      await api("/notifications/read-all", { method: "POST" });
      setStatus(t("notifications.marked_all"));
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("misc_n.error_unexpected"));
    } finally {
      setBusy(null);
    }
  }

  /** Ouvrir l'objet concerné vaut lecture : on la valide AVANT de naviguer, pour que la pastille de la page suivante soit juste. */
  async function open(e: React.MouseEvent<HTMLAnchorElement>, row: NotificationRow) {
    if (row.read || !row.href || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    try {
      await api(`/notifications/${row.id}/read`, { method: "POST" });
    } catch {
      // Sans importance : l'utilisateur arrive quand même sur l'objet, la notification reste simplement non lue.
    }
    router.push(row.href);
  }

  return (
    <div className="stack">
      <div className="notif-actions">
        <p className="muted" style={{ margin: 0 }} aria-live="polite">
          {unreadCount > 0 ? t("notifications.unread", { count: unreadCount }) : t("notifications.all_read")}
        </p>
        <button className="btn btn-secondary" type="button" disabled={unreadCount === 0 || busy !== null || !hydrated} aria-busy={busy === "all" || undefined} onClick={markAll}>
          {t("notifications.mark_all")}
        </button>
      </div>
      {error && <span className="error" role="alert">{error}</span>}
      <p className="sr-only" role="status">{status}</p>
      <ul className="notif-list" aria-label={t("notifications.list_label")}>
        {rows.map((r) => (
          <li key={r.id} className="notif" data-unread={!r.read}>
            {r.href ? (
              <Link href={r.href} className="notif-main" onClick={(e) => open(e, r)}>
                <Content row={r} />
              </Link>
            ) : (
              <div className="notif-main"><Content row={r} /></div>
            )}
            {!r.read && (
              <button className="btn btn-ghost" type="button" disabled={busy !== null || !hydrated} onClick={() => markRead(r.id)} aria-label={t("notifications.mark_read_aria", { title: r.title })}>
                {t("notifications.mark_read")}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Content({ row }: { row: NotificationRow }) {
  const { t } = useI18n();
  return (
    <>
      <span className="notif-title">
        <strong>{row.title}</strong>
        {!row.read && <span className="notif-new">{t("notifications.new_badge")}</span>}
      </span>
      <span className="notif-body">{row.body}</span>
      <span className="hint">{row.dateLabel}</span>
    </>
  );
}
