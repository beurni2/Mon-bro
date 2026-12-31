// A shop's QR code as a picture, for Espace Pro to show and for its poster (../affiche/page.tsx): the way to its public
// page, at the address this site was reached by. A shop the public can't see has none, 404 without a word (T7); an API
// that doesn't answer, 503.
import { readStorefront } from "../../../../src/api.ts";
import { ownAddress } from "../../../../src/own-address.ts";
import { shopCode } from "../../../../src/shop-code.ts";
import { nothing } from "../../../nothing.ts";

export async function GET(request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const { public_id: publicId } = await params;
  const site = ownAddress(request.headers);
  if (site === null) return nothing(404);
  const read = await readStorefront(publicId);
  if (read.kind !== "ok") return nothing(read.kind === "missing" ? 404 : 503);
  return new Response(new Uint8Array(await shopCode(site, publicId)), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
