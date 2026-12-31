// The poster a shop puts on its wall (the founder's Mes boutiques, §9.3; docs/plans/stage-6-web-boutiques.md), on one
// A4 page: Mon Bro, the shop, its QR code and what it's for. Espace Pro opens it to print. It speaks to buyers (T47),
// and holds only what the shop's public page does (T9). On paper, only the poster: no header, button or footer.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { t } from "../../../../src/strings.ts";
import { SiteHeader } from "../../../site-header.tsx";
import { Unavailable } from "../../../unavailable.tsx";
import { storefrontOf, type Props } from "../read.ts";
import { PrintButton } from "./print-button.tsx";
import "./poster.css";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const read = await storefrontOf((await params).public_id);
  if (read.kind === "missing") return {};
  const robots = { index: false, follow: false };
  if (read.kind === "unavailable") return { title: t("unavailable.title"), robots };
  return { title: t("storefront.poster.title", { name: read.value.name }), robots };
}

export default async function PosterPage({ params }: Props) {
  const { public_id: publicId } = await params;
  const read = await storefrontOf(publicId);
  if (read.kind === "missing") notFound();
  const own = `/boutique/${encodeURIComponent(publicId)}`;
  if (read.kind === "unavailable") {
    return (
      <>
        <SiteHeader context={t("storefront.context")} />
        <Unavailable href={`${own}/affiche`} />
      </>
    );
  }
  const { name, zone, locality } = read.value;
  return (
    <main id="contenu" className="page poster-page">
      <PrintButton label={t("storefront.poster.print")} />
      <div className="poster">
        {/* The founder's SVG as it is, and a picture of this same site: next/image would add nothing. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="wordmark" src="/Mon_Bro_Wordmark_Forest.svg" alt={t("app.brand")} width={126} height={25} />
        <h1>{name}</h1>
        <p>{t("storefront.place", { zone, locality })}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="code"
          src={`${own}/qr`}
          alt={t("storefront.poster.code", { name })}
          width={1200}
          height={1200}
        />
        <p className="scan">{t("storefront.poster.scan")}</p>
      </div>
    </main>
  );
}
