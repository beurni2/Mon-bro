// One more visit to a shop's page (./../visit.tsx), passed on to the API, which adds one to the shop's day and keeps
// nothing of who (ADR-099; T9, T16). The site keeps nothing either, and tells the API nothing of the visitor. The same
// answer whatever came of it: nobody waits for it, and an unknown shop shows by nothing (T7). A page of another site
// can't add to a shop's visits from its own visitors' browsers.
import { recordVisit } from "../../../../src/api.ts";

export async function POST(request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const { public_id: publicId } = await params;
  // Said by every browser of the last years; one that doesn't is counted.
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") === "same-origin") await recordVisit(publicId);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
