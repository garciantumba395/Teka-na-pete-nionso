"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";

/** Ouvre (ou retrouve) la conversation avec le vendeur d'une annonce. */
export function StartChatButton({ itemId, label, className = "btn btn-secondary btn-lg", query = "" }: { itemId: string; label?: string; className?: string; /** Suffixe d'adresse, ex. « ?offer=1 » : ouvre le formulaire d'offre. */ query?: string }) {
  const { t } = useI18n();
  const errId = useId(); // plusieurs boutons de ce type sur la fiche annonce
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ conversation: { id: string } }>("/conversations", { body: { itemId } });
      router.push(`/inbox/${r.conversation.id}${query}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "UNAUTHENTICATED") return; // api() renvoie déjà vers la connexion
      setError(e instanceof ApiError ? e.message : t("ui.error_unexpected"));
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 4 }}>
      <button type="button" className={className} onClick={start} disabled={busy || !hydrated} aria-busy={busy || undefined} aria-describedby={error ? errId : undefined}>
        {label ?? t("catalog.write_seller")}
      </button>
      {error && <span id={errId} className="error" role="alert">{error}</span>}
    </div>
  );
}
