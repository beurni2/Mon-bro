// W04's share image (spec §21; T7, T9, T12, T16, T29): what a messenger shows with a Plan d'achat's link. Made on each
// request from the page's own read and model (app/share-image.tsx).
// An unknown, a removed or a malformed plan has no image, 404 without a word, as one whose product it can't write
// (src/buying-plan-image.ts); an API that doesn't answer, 503.
import { readBuyingPlan } from "../../../../src/api.ts";
import { buyingPlanImage } from "../../../../src/buying-plan-image.ts";
import { nothing } from "../../../nothing.ts";
import { shareImage } from "../../../share-image.tsx";
import { Card } from "./card.tsx";

/** In no search engine's list, even once the site's other pages are in them (FQ15): it names a person. */
function unlisted(response: Response): Response {
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export async function GET(_request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const read = await readBuyingPlan((await params).public_id);
  if (read.kind !== "ok") return unlisted(nothing(read.kind === "missing" ? 404 : 503));
  const image = buyingPlanImage(read.value);
  return unlisted(
    image === null ? nothing(404) : await shareImage((wordmark) => <Card image={image} wordmark={wordmark} />),
  );
}
