// What a shop says of itself, heard: the way from its page's button (./voice.tsx) to the recording, at an address the API
// signs for ten minutes when someone presses it (T14). It's asked for anew each time and kept by nobody, and the API
// learns nothing of who listens (T9).
// A shop the public can't see, one that's closed or that recorded nothing, and a recording Studio took off since: 404
// without a word (T7). An API that doesn't answer: 503.
import { readRecording, readStorefront } from "../../../../src/api.ts";
import { nothing } from "../../../nothing.ts";

export async function GET(_request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const { public_id: publicId } = await params;
  const shop = await readStorefront(publicId);
  if (shop.kind !== "ok") return nothing(shop.kind === "missing" ? 404 : 503);
  const voice = shop.value.presentation?.voice ?? null;
  if (voice === null) return nothing(404);
  const heard = await readRecording(voice.id);
  if (heard.kind !== "ok") return nothing(heard.kind === "missing" ? 404 : 503);
  return new Response(null, { status: 302, headers: { Location: heard.value, "Cache-Control": "no-store" } });
}
