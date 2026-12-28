import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCartButton } from "@/components/client/AddToCartButton";
import { BuyButton } from "@/components/client/BuyButton";
import { DeliveryPicker } from "@/components/client/DeliveryChoice";
import { FavouriteButton } from "@/components/client/FavouriteButton";
import { StartChatButton } from "@/components/client/StartChatButton";
import { Icon } from "@/components/icons";
import { AppBar, Avatar, Banner, PriceTag, Stars } from "@/components/ui";
import { getData } from "@/lib/data";
import { formatDateTime } from "@/lib/datetime";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { reportReasonLabel } from "@/lib/copy";
import { categoryLabel } from "@/lib/categories";
import type { Category } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const me = await currentUser();
  const { t } = await getT(me?.lang);
  const item = await getData().getItem(id, me?.id);
  return { title: item ? item.title : t("catalog.item_not_found") };
}

export default async function ItemPage({ params }: Props) {
  const { id } = await params;
  const me = await currentUser();
  const { t, locale } = await getT(me?.lang);
  const item = await getData().getItem(id, me?.id);
  if (!item) notFound();
  const inCart = me ? (await getData().getCart(me.id)).lots.some((l) => l.lines.some((x) => x.itemId === item.id)) : false; // ---- agent J

  const own = me?.id === item.sellerId;
  const offer = me && !own ? await getData().getUsableOffer(item.id, me.id) : null; // ---- agent U : prix convenu de CE membre
  const payPriceMinor = offer?.protectedPriceMinor ?? item.protectedPriceMinor;
  const mod = own ? item.moderation : null; // agent V
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
  const available = item.status === "active";
  const condition = t(`catalog.condition_${item.condition}`);
  const categoryNames = (item as { categoryNames?: Category["names"] }).categoryNames; // renseigné par la couche de données (agent P)
  const facts: [string, string][] = [
    [t("catalog.condition"), condition],
    [t("catalog.category"), categoryLabel({ name: item.categoryName, names: categoryNames }, locale)],
[t("catalog.brand"), item.brand ?? t("catalog.fact_not_specified")],
    [t("catalog.size"), item.sizeLabel ?? t("catalog.fact_not_specified")],
  ];

  return (
    <div style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("catalog.item_title")} back="/" />
      <div className="page">
        <div className="split">
          <div className="stack">
            {item.photos.length > 0 ? (
              <div className="gallery" role="group" aria-roledescription="carrousel" aria-label={t("catalog.photos_of", { title: item.title })} tabIndex={0}>
                {item.photos.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt={t("catalog.photo_alt", { n: i + 1, total: item.photos.length, title: item.title })} width={300} height={400} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
                ))}
              </div>
            ) : (
              <div className="empty"><span className="muted">{t("catalog.no_photo")}</span></div>
            )}
            {item.photos.length > 1 && <span className="hint">{t("catalog.photos_scroll", { count: item.photos.length })}</span>}
            {item.status === "sold" && <Banner kind="ok" title={t("ui.sold")}>{t("catalog.sold_body")}</Banner>}
            {item.status === "reserved" && <Banner kind="warn" title={t("ui.reserved")}>{t("catalog.reserved_body")}</Banner>}
            {/* ---- agent V : annonce masquée ou retirée, vue par son vendeur */}
            {own && mod && item.status === "hidden" && (
              <Banner kind="warn" title={mod.reviewRequestedAt ? t("catalog.review_title") : t("catalog.hidden_title")}>
                {mod.reviewRequestedAt ? t("catalog.review_body") : !mod.canFix ? t("catalog.hidden_over") : mod.fixUntil ? t("catalog.hidden_fix_until", { date: fmt.format(mod.fixUntil) }) : t("catalog.hidden_fix_any")}
                {" "}{t("catalog.hidden_reason", { reason: reportReasonLabel(t, mod.reason) })}
              </Banner>
            )}
            {own && mod?.canFix && <Link href={`/items/${item.id}/edit`} className="btn btn-primary">{t("catalog.hidden_fix_link")}</Link>}
            {own && item.status === "removed" && <Banner kind="warn" title={t("catalog.removed_title")}>{t("catalog.removed_body")}{mod && <> {t("catalog.hidden_reason", { reason: reportReasonLabel(t, mod.reason) })}</>}</Banner>}
            {/* ---- fin agent V */}
            {own && !["sold", "hidden", "removed"].includes(item.status) && <Banner kind="info" title={t("catalog.own_title")}>{t("catalog.own_body")}</Banner>}
          </div>

          <div className="stack-lg">
            <div className="stack">
              <h1 className="h1" style={{ overflowWrap: "anywhere" }}>{item.title}</h1>
              <PriceTag item={item} large />
              {!own && (item.status === "active" || item.status === "reserved" || item.status === "sold") && (
                <FavouriteButton itemId={item.id} favourited={item.favourited} count={item.favouriteCount} variant="detail" />
              )}
              {own && item.favouriteCount > 0 && <span className="hint">{t("catalog.favourites_count", { count: item.favouriteCount })}</span>}
              {item.protectedPriceMinor > item.priceMinor && (
                <p className="hint" style={{ margin: 0 }}>
                  {t("catalog.protection_note", { amount: formatMoney(item.protectedPriceMinor - item.priceMinor, item.currency, locale) })}
                </p>
              )}
            </div>

            {offer && (
              <Banner kind="ok" title={t("offers.item_title", { amount: formatMoney(offer.amountMinor, offer.currency, locale) })}>
                {" "}{t("offers.item_body", { date: formatDateTime(offer.expiresAt, locale), total: formatMoney(offer.protectedPriceMinor, offer.currency, locale) })}
              </Banner>
            )}
            {available && !own && !offer && <div style={{ justifySelf: "start" }}><StartChatButton itemId={item.id} label={t("offers.propose")} className="btn btn-secondary" query="?offer=1" /></div>}

            <dl className="kv" aria-label={t("catalog.details_label")}>
              {facts.map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
              {item.areaName && <><dt>{t("catalog.fact_place")}</dt><dd><Icon name="pin" size={14} /> {item.areaName}</dd></>}
            </dl>

            {item.description && <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.description}</p>}

            <Link href={`/members/${item.seller.id}`} className="seller row-link" style={{ padding: "var(--space-8) 0", color: "inherit", textDecoration: "none" }}>
              <Avatar name={item.seller.displayName} />
              <div className="who">
                <strong>{item.seller.displayName}</strong>
                <Stars value={item.seller.ratingAvg} count={item.seller.ratingCount} />
              </div>
              <Icon name="chev" />
            </Link>

            {!own && <Link href={`/report?type=item&id=${item.id}`} className="btn btn-ghost" style={{ justifySelf: "start" }}>{t("catalog.report_listing")}</Link>}
            {available && !own ? (
              <DeliveryPicker itemId={item.id} currency={item.currency} protectedPriceMinor={payPriceMinor} />
            ) : (
              <Banner kind="info" title={t("catalog.handover_title")}>
                {t("catalog.handover_body")}
              </Banner>
            )}
          </div>
        </div>
      </div>

      {!own && (item.status === "active" || item.status === "reserved") && !available && (
        <div className="cta-bar"><StartChatButton itemId={item.id} className="btn btn-secondary btn-lg" /></div>
      )}
      {available && !own && (
        <div className="cta-bar cta-bar-3">
          <div className="cta-sec"><StartChatButton itemId={item.id} label={t("catalog.write")} /></div>
          <div className="cta-sec"><AddToCartButton itemId={item.id} inCart={inCart} /></div>
          <BuyButton itemId={item.id} offerId={offer?.id} label={t("catalog.buy", { price: formatMoney(payPriceMinor, item.currency, locale) })} />
        </div>
      )}
    </div>
  );
}
