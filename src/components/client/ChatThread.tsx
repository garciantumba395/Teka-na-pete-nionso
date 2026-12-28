"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { INTL_LOCALE } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "./api";
import { OfferBubble, OfferComposer } from "./OfferPanel";
import { PhotoAttach } from "./PhotoAttach";
import { ViewablePhoto } from "./PhotoView";
import { useHydrated } from "./useHydrated";
import type { ChatMessage, OfferForm } from "@/lib/types";

const POLL_MS = 4000;

function merge(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of [...a, ...b]) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => x.createdAt - y.createdAt);
}

export function ChatThread({ conversationId, initial, canWrite = true, initialOfferForm = null, offerOpen = false }: { conversationId: string; initial: ChatMessage[]; canWrite?: boolean; initialOfferForm?: OfferForm | null; offerOpen?: boolean }) {
  const hydrated = useHydrated();
  const { t, locale } = useI18n();
  // Fuseau fixe : le serveur et le navigateur doivent afficher la même heure (sinon erreur d'hydratation).
  const timeFmt = useMemo(() => new Intl.DateTimeFormat(INTL_LOCALE[locale], { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" }), [locale]);
  const dayFmt = useMemo(() => new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", timeZone: "Africa/Kinshasa" }), [locale]);
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [offerForm, setOfferForm] = useState<OfferForm | null>(initialOfferForm); // agent U
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const count = useRef(initial.length);

  const load = useCallback(async () => {
    try {
      const r = await api<{ conversation: { messages: ChatMessage[]; offerForm: OfferForm | null } }>(`/conversations/${conversationId}`);
      setMessages((cur) => merge(cur, r.conversation.messages));
      setOfferForm(r.conversation.offerForm);
    } catch {
      /* réseau instable : on réessaie au prochain tour */
    }
  }, [conversationId]);

  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (messages.length !== count.current) {
      count.current = messages.length;
      endRef.current?.scrollIntoView({ block: "end" });
    }
  }, [messages]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (busy || (!body && !photo)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ message: ChatMessage }>(`/conversations/${conversationId}/messages`, { body: photo ? { body, photo } : { body } });
      setMessages((cur) => merge(cur, [r.message]));
      setText("");
      setPhoto(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("messages.send_failed"));
    } finally {
      setBusy(false);
    }
  }

  let lastDay = "";
  return (
    <div className="chat">
      <div className="chat-log" role="log" aria-label={t("messages.log_label")} aria-live="polite" tabIndex={0}>
        {messages.length === 0 && <p className="hint" style={{ textAlign: "center" }}>{t("messages.empty_thread")}</p>}
        {messages.map((m) => {
          const day = dayFmt.format(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {showDay && <div className="chat-day">{day}</div>}
              <div className={`bubble ${m.kind === "system" ? "system" : m.mine ? "mine" : "theirs"}${m.offer ? " has-offer" : ""}`}>
                <span className="sr-only">{m.mine ? t("messages.from_me") : t("messages.from_them")}</span>
                {m.photoUrl && <ViewablePhoto src={m.photoUrl} alt={t("messages.photo_alt", { name: m.senderName ?? t("messages.member_fallback") })} />}
                {m.offer && <OfferBubble offer={m.offer} mine={m.mine} onChange={load} />}
                {m.body && <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</span>}
                <time className="bubble-time tnum" dateTime={new Date(m.createdAt).toISOString()}>{timeFmt.format(m.createdAt)}</time>
                {m.flagged && (
                  <span className="bubble-warn">{t("messages.flagged")}</span>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {canWrite && offerForm && (
        <OfferComposer
          conversationId={conversationId} form={offerForm} startOpen={offerOpen}
          onSent={(m) => { setMessages((cur) => merge(cur, [m])); setOfferForm(null); }}
        />
      )}
      {canWrite ? (
        <form className="chat-form" onSubmit={send}>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="msg" className="sr-only">{t("messages.your_message")}</label>
            <textarea
              id="msg" className="input" rows={2} maxLength={2000} value={text} placeholder={t("messages.placeholder")}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
              aria-describedby={error ? "msg-err" : "msg-hint"}
            />
            <span id="msg-hint" className="hint">{t("messages.keys_hint")}</span>
            <PhotoAttach value={photo} onChange={setPhoto} disabled={busy} />
            {error && <span id="msg-err" className="error" role="alert">{error}</span>}
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy || !hydrated || (text.trim().length === 0 && !photo)} aria-busy={busy || undefined}>{t("common.send")}</button>
        </form>
      ) : (
        <p className="hint" style={{ textAlign: "center" }}>{t("messages.deleted_member")}</p>
      )}
    </div>
  );
}
