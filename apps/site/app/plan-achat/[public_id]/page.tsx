// W04 · a Plan d'achat's public page (spec §9, §21; ux §21; docs/plans/stage-7-web.md; T7, T9, T12, T16, T29): what
// people want together, at what price, where, and what shops answered, for whoever opens the link, without an account.
// Rendered per request on the server, it reads without JavaScript; « Partager » alone needs a script. Opening it joins
// nobody and writes nothing. Its title and description name no price and no count, since a messenger keeps them longer
// than they stay true: only its image (image/route.tsx) says them, with its hour. An unknown, a removed or a malformed
// address is the site's one missing page, rewritten so by proxy.ts; an API that doesn't answer, « Service indisponible ».
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PROBE_HEADER, readBuyingPlan, readOffers, type Read } from "../../../src/api.ts";
import { buyingPlanImage } from "../../../src/buying-plan-image.ts";
import type { BuyingPlan } from "../../../src/buying-plan.ts";
import { ownAddress } from "../../../src/own-address.ts";
import { titleWords } from "../../../src/product.ts";
import { SIZE } from "../../../src/share-image.ts";
import { t } from "../../../src/strings.ts";
import { SiteHeader } from "../../site-header.tsx";
import { Unavailable } from "../../unavailable.tsx";
import { BuyingPlanPage } from "./parts.tsx";

type Props = { readonly params: Promise<{ public_id: string }> };

/** In no search engine's list, even once the site has its own domain (FQ15): it names a person. */
const UNLISTED = { index: false, follow: false };

/** One read per request, shared by the metadata and the page; none when proxy.ts's own got no usable answer, so
 * « Service indisponible » doesn't wait twice. */
const planOf = cache(async (publicId: string): Promise<Read<BuyingPlan>> => {
  if ((await headers()).get(PROBE_HEADER) === "unavailable") return { kind: "unavailable" };
  return readBuyingPlan(publicId);
});

/** What the link is called, in a messenger and in the browser's tab. */
function titleOf({ title, creator }: BuyingPlan): string {
  const name = titleWords(title);
  return creator === null ? t("wanted.titleSomeone", { name }) : t("wanted.title", { name, creator });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { public_id: publicId } = await params;
  const read = await planOf(publicId);
  if (read.kind === "missing") return {};
  if (read.kind === "unavailable") return { title: t("unavailable.title"), robots: UNLISTED };
  const title = titleOf(read.value);
  const description = t("wanted.description");
  const address = ownAddress(await headers());
  return {
    title,
    description,
    robots: UNLISTED,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "fr_FR",
      siteName: t("app.brand"),
      ...(address === null || buyingPlanImage(read.value) === null
        ? {}
        : {
            images: {
              ...SIZE,
              url: `${address}/plan-achat/${encodeURIComponent(publicId)}/image`,
              type: "image/png",
              alt: t("wanted.image.alt", { name: titleWords(read.value.title) }),
            },
          }),
    },
  };
}

export default async function PlanAchatPage({ params }: Props) {
  const { public_id: publicId } = await params;
  const unavailable = (await headers()).get(PROBE_HEADER) === "unavailable";
  const [read, offers] = await Promise.all([
    planOf(publicId),
    unavailable ? { kind: "unavailable" as const } : readOffers(publicId),
  ]);
  if (read.kind === "missing") notFound();
  return (
    <>
      <SiteHeader context={t("wanted.context")} />
      {read.kind === "unavailable" ? (
        <Unavailable href={`/plan-achat/${encodeURIComponent(publicId)}`} />
      ) : (
        <BuyingPlanPage
          plan={read.value}
          offers={offers.kind === "ok" ? offers.value : null}
          title={titleOf(read.value)}
        />
      )}
    </>
  );
}
