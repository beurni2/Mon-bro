// W03 · the public storefront (the founder's Mes boutiques of 31 December 2026, §4 and §9.3; ADR-101; spec §18, §21;
// ux §21, §27; FQ42, FQ44; T7, T9, T16): a branch's page at its stable opaque id, which its link and its QR code
// open, with « Service indisponible » as handoff 4's F49, rendered per request on the server,
// so it reads without JavaScript (its script plays the shop's recording and says it was opened), and a closure or a price's 24th hour shows on
// the next load. Its title, description and share data name no price: a messenger keeps a preview
// longer than a day. An unknown, an unpublished or a malformed id is the site's one missing page (F14),
// rewritten so by proxy.ts; an API that doesn't answer, "Service indisponible".
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { readReviews } from "../../../src/api.ts";
import { ownAddress } from "../../../src/own-address.ts";
import { SIZE } from "../../../src/share-image.ts";
import { storefrontImage } from "../../../src/storefront-image.ts";
import { t } from "../../../src/strings.ts";
import { SiteHeader } from "../../site-header.tsx";
import { Unavailable } from "../../unavailable.tsx";
import { Identity, PlansSection, Practical, Presented, ProductsSection, Refreshed, ReviewsSection } from "./parts.tsx";
import { storefrontOf, type Props } from "./read.ts";
import { Visit } from "./visit.tsx";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { public_id: publicId } = await params;
  const read = await storefrontOf(publicId);
  // A missing storefront's page is the site's not-found page, its metadata included: the page
  // itself calls notFound(), inside the root's not-found boundary, so it renders on the server.
  if (read.kind === "missing") return {};
  if (read.kind === "unavailable") {
    return { title: t("unavailable.title"), robots: { index: false, follow: false } };
  }
  const shop = read.value;
  const title = t("storefront.title", { name: shop.name, zone: shop.zone });
  const place = t("storefront.place", { zone: shop.zone, locality: shop.locality });
  const description = t("storefront.description", {
    standing: t(`storefront.standing.${shop.standing}.title`),
    place,
  });
  const address = ownAddress(await headers());
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "fr_FR",
      siteName: t("app.brand"),
      ...(address === null || storefrontImage(shop) === null
        ? {}
        : {
            images: {
              ...SIZE,
              url: `${address}/boutique/${encodeURIComponent(publicId)}/image`,
              alt: t("storefront.image.alt", { name: shop.name, place }),
            },
          }),
    },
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
        <Unavailable href={`/boutique/${encodeURIComponent(publicId)}`} />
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
        <Identity shop={shop} />
        <Practical shop={shop} />
        <Presented says={shop.presentation} at={`/boutique/${encodeURIComponent(publicId)}/voix`} />
        {closed || reviews === null ? null : (
          <>
            <PlansSection plans={shop.plans} />
            <ProductsSection products={shop.products} now={shop.serverTime} />
            <ReviewsSection read={reviews} />
          </>
        )}
        <Refreshed at={shop.serverTime} />
        <Visit to={`/boutique/${encodeURIComponent(publicId)}/visite`} />
      </main>
    </>
  );
}
