import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar, EmptyState } from "@/components/ui";
import { AppBar } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("messages.title") };
}

export default async function InboxPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/inbox")}`);
  const { t } = await getT(me.lang);
  const list = await getData().listConversations(me.id);
  return (
    <div className="narrow">
      <AppBar title={t("messages.title")} />
      <div className="pad stack">
        {list.length === 0 ? (
          <EmptyState icon="msg" title={t("messages.empty_title")} action={<Link className="btn btn-secondary" href="/">{t("messages.empty_action")}</Link>}>
            {t("messages.empty_body")}
          </EmptyState>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/inbox/${c.id}`} className="row row-link">
                  <span className="lead" style={{ minWidth: 0, flex: 1 }}>
                    <Avatar name={c.counterpart.displayName} />
                    <span style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.counterpart.displayName}</strong>
                      <span className="hint" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.itemTitle}</span>
                      <span className="muted" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.lastMessageKind === "offer" ? t("offers.label") : c.lastMessage ?? t("messages.no_message_yet")}</span>
                    </span>
                  </span>
                  {c.unread > 0 ? <span className="chip" aria-label={t("messages.unread_aria", { count: c.unread })}>{c.unread}</span> : <Icon name="chev" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
