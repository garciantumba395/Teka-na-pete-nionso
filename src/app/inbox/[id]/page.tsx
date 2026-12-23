import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChatThread } from "@/components/client/ChatThread";
import { AppBar, Avatar } from "@/components/ui";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { currentUser } from "@/lib/session";
import { isAppError } from "@/lib/types";
import { parseIdOrNull } from "@/lib/schemas";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("messages.conversation") };
}

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ offer?: string | string[] }> }) {
  const { id } = await params;
  const offerOpen = (await searchParams).offer === "1"; // agent U : lien « Proposer un prix » de la fiche annonce
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/inbox/${id}`)}`);
  if (!parseIdOrNull(id)) notFound();
  const { t } = await getT(me.lang);
  let conv;
  try {
    conv = await getData().getConversation(id, me.id);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  const gone = conv.counterpart.displayName === "Membre supprimé";
  return (
    <div className="narrow">
      <AppBar title={conv.counterpart.displayName} back="/inbox" />
      <div className="pad stack">
        <Link href={`/items/${conv.itemId}`} className="row row-link">
          <span className="lead" style={{ minWidth: 0 }}>
            <Avatar name={conv.counterpart.displayName} />
            <span style={{ minWidth: 0 }}>
              <span className="hint" style={{ display: "block" }}>{t("messages.about")}</span>
              <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{conv.itemTitle}</strong>
            </span>
          </span>
        </Link>
        <ChatThread conversationId={conv.id} initial={conv.messages} canWrite={!gone} initialOfferForm={conv.offerForm} offerOpen={offerOpen} />
      </div>
    </div>
  );
}
