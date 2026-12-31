// W01's share image (spec §21; T7, T9, T16, T28, T44): what a messenger shows with a Plan d'offre's link. Made
// on each request from the page's own read and model (app/share-image.tsx).
// An unknown, a private or a malformed plan has no image, 404 without a word, as one whose names it can't
// write (src/plan-image.ts); an API that doesn't answer, 503.
import { readPlan } from "../../../../src/api.ts";
import { planImage } from "../../../../src/plan-image.ts";
import { nothing } from "../../../nothing.ts";
import { shareImage } from "../../../share-image.tsx";
import { Card } from "./card.tsx";

export async function GET(_request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const read = await readPlan((await params).public_id);
  if (read.kind !== "ok") return nothing(read.kind === "missing" ? 404 : 503);
  const image = planImage(read.value);
  return image === null ? nothing(404) : shareImage((wordmark) => <Card image={image} wordmark={wordmark} />);
}
