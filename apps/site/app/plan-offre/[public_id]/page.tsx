// W01 · a Plan d'offre's public page (spec §10 to §13, §21; ux §21; handoff 8's B16 and B21; T7, T9, T16,
// T28, T44): what's sold, by which shop, at what price now and at most, until when, for whoever opens the
// link, without an account. Rendered per request on the server, it reads without JavaScript; « Partager »
// alone needs a script. Its title and description name no price: a messenger keeps them longer than they
// stay true, and only its image (image/route.tsx) says one, with its hour. An unknown, a private or a
// malformed address is the site's one missing page, rewritten so by proxy.ts; an API that doesn't answer,
// "Service indisponible".
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PROBE_HEADER, readPlan, type Read } from "../../../src/api.ts";
import { ownAddress } from "../../../src/own-address.ts";
import { planImage } from "../../../src/plan-image.ts";
import type { Plan } from "../../../src/plan.ts";
import { titleWords } from "../../../src/product.ts";
import { SIZE } from "../../../src/share-image.ts";
import { t } from "../../../src/strings.ts";
import { SiteHeader } from "../../site-header.tsx";
import { Unavailable } from "../../unavailable.tsx";
import { PlanPage } from "./parts.tsx";

type Props = { readonly params: Promise<{ public_id: string }> };

/** One read per request, shared by the metadata and the page; none when proxy.ts's own got no usable
 * answer, so "Service indisponible" doesn't wait twice. */
const planOf = cache(async (publicId: string): Promise<Read<Plan>> => {
  if ((await headers()).get(PROBE_HEADER) === "unavailable") return { kind: "unavailable" };
  return readPlan(publicId);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { public_id: publicId } = await params;
  const read = await planOf(publicId);
  if (read.kind === "missing") return {};
  if (read.kind === "unavailable") {
    return { title: t("unavailable.title"), robots: { index: false, follow: false } };
  }
  const { title: product, shop, simulated, maximumXof, lowestXof } = read.value;
  const title = t("plan.title", { name: titleWords(product), shop: shop.name, zone: shop.zone });
  const plain = t(maximumXof === lowestXof ? "plan.descriptionOnePrice" : "plan.description");
  // A messenger shows these words, not the page's: they say it too when no money is real (T44).
  const description = simulated ? t("plan.descriptionSimulated", { description: plain }) : plain;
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
      ...(address === null || planImage(read.value) === null
        ? {}
        : {
            images: {
              ...SIZE,
              url: `${address}/plan-offre/${encodeURIComponent(publicId)}/image`,
              type: "image/png",
              alt: t("plan.image.alt", { name: titleWords(product), shop: shop.name }),
            },
          }),
    },
  };
}

export default async function PlanOffrePage({ params }: Props) {
  const { public_id: publicId } = await params;
  const read = await planOf(publicId);
  if (read.kind === "missing") notFound();
  return (
    <>
      <SiteHeader context={t("plan.context")} />
      {read.kind === "unavailable" ? (
        <Unavailable href={`/plan-offre/${encodeURIComponent(publicId)}`} />
      ) : (
        <PlanPage plan={read.value} />
      )}
    </>
  );
}
