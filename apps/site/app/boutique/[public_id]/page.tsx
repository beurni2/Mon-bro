// W03 · the public storefront (spec §18, §21; ux §21, §27; FQ42, FQ44; T7, T9, T16): a branch's page
// at its stable opaque id, as handoff 6's F20 draws it with its current prices, its photos as handoff 4's
// part 8 (F44 to F47) and « Service indisponible » as its F49, rendered per request on the server with
// no script of its own, so it reads without JavaScript, and a closure or a price's 24th hour shows on
// the next load. Its title, description and share data name no price: a messenger keeps a preview
// longer than a day. An unknown, an unpublished or a malformed id is the site's one missing page (F14),
// rewritten so by proxy.ts; an API that doesn't answer, "Service indisponible".
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PROBE_HEADER, readReviews, readStorefront, type Read } from "../../../src/api.ts";
import type { Storefront } from "../../../src/storefront.ts";
import { t } from "../../../src/strings.ts";
import { SiteHeader } from "../../site-header.tsx";
import { StatusCard } from "../../status-card.tsx";
import { Details, EmptySection, Photos, PricesSection, Refreshed, ReviewsSection, Standing } from "./parts.tsx";

type Props = { readonly params: Promise<{ public_id: string }> };

/** One read per request, shared by the metadata and the page; none when proxy.ts's own read of
 * this request got no usable answer, so "Service indisponible" doesn't wait twice. */
const storefrontOf = cache(async (publicId: string): Promise<Read<Storefront>> => {
  if ((await headers()).get(PROBE_HEADER) === "unavailable") return { kind: "unavailable" };
  return readStorefront(publicId);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const read = await storefrontOf((await params).public_id);
  // A missing storefront's page is the site's not-found page, its metadata included: the page
  // itself calls notFound(), inside the root's not-found boundary, so it renders on the server.
  if (read.kind === "missing") return {};
  if (read.kind === "unavailable") {
    return { title: t("storefront.unavailableTitle"), robots: { index: false, follow: false } };
  }
  const shop = read.value;
  const title = t("storefront.title", { name: shop.name, zone: shop.zone });
  const description = t("storefront.description", {
    standing: t(`storefront.standing.${shop.standing}.title`),
    place: t("storefront.place", { zone: shop.zone, locality: shop.locality }),
  });
  return {
    title,
    description,
    // The share image comes with Stage 5's share cards (docs/plans/stage-2-web.md, slice 5).
    openGraph: { title, description, type: "website", locale: "fr_FR", siteName: t("app.brand") },
  };
}

export default async function StorefrontPage({ params }: Props) {
  const { public_id: publicId } = await params;
  const read = await storefrontOf(publicId);
  if (read.kind === "missing") notFound();
  if (read.kind === "unavailable") {
    return (
      <>
        <SiteHeader context={t("storefront.context")} />
        <main id="contenu" className="page">
          <StatusCard icon="info" title={t("storefront.unavailableTitle")}>
            <p>{t("storefront.unavailableBody")}</p>
            {/* A plain link: it reloads the page without JavaScript. */}
            <a className="secondary-button" href={`/boutique/${encodeURIComponent(publicId)}`}>
              {t("storefront.retry")}
            </a>
          </StatusCard>
        </main>
      </>
    );
  }
  const shop = read.value;
  const closed = shop.standing === "closed";
  // A closed branch offers nothing (FQ42; F13): no photo, no price, no section, so its reviews aren't read.
  const reviews = closed ? null : await readReviews(publicId);
  return (
    <>
      <SiteHeader context={t("storefront.context")} />
      <main id="contenu" className="page storefront">
        <div className="major">
          <h1>{shop.name}</h1>
          <p className="sub">{t("storefront.place", { zone: shop.zone, locality: shop.locality })}</p>
          {shop.businessName === null ? null : <p className="sub">{shop.businessName}</p>}
        </div>
        <Standing standing={shop.standing} />
        {closed ? null : <Photos photos={shop.photos} name={shop.name} />}
        <Details shop={shop} />
        {closed || reviews === null ? null : (
          <>
            <PricesSection prices={shop.prices} now={shop.serverTime} />
            <EmptySection
              heading={t("storefront.plansTitle")}
              title={t("storefront.plansNone")}
              body={t("storefront.plansNoneBody")}
            />
            <ReviewsSection read={reviews} />
          </>
        )}
        <Refreshed at={shop.serverTime} />
      </main>
    </>
  );
}
