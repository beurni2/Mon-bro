// W03's share image: what a messenger shows with a shop's link (the founder's Mes boutiques, §9.3; T7, T9, T16). Made
// on each request from the page's own read and model (app/share-image.tsx). A shop the public can't see, one that
// welcomes no buyer and one whose name it can't write have none, 404 without a word; an API that doesn't answer, 503.
import { readStorefront } from "../../../../src/api.ts";
import { storefrontImage } from "../../../../src/storefront-image.ts";
import { nothing } from "../../../nothing.ts";
import { shareImage } from "../../../share-image.tsx";
import { Card } from "./card.tsx";

export async function GET(_request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const read = await readStorefront((await params).public_id);
  if (read.kind !== "ok") return nothing(read.kind === "missing" ? 404 : 503);
  const image = storefrontImage(read.value);
  if (image === null) return nothing(404);
  return shareImage((wordmark, photo) => <Card image={image} photo={photo} wordmark={wordmark} />, image.photoUrl);
}
