import { headers } from "next/headers";
import { cache } from "react";

import { PROBE_HEADER, readStorefront, type Read } from "../../../src/api.ts";
import type { Storefront } from "../../../src/storefront.ts";

export type Props = { readonly params: Promise<{ public_id: string }> };

/** One read of the shop per request, shared by the metadata and the page; none when proxy.ts's own read of
 * this request got no usable answer, so "Service indisponible" doesn't wait twice. */
export const storefrontOf = cache(async (publicId: string): Promise<Read<Storefront>> => {
  if ((await headers()).get(PROBE_HEADER) === "unavailable") return { kind: "unavailable" };
  return readStorefront(publicId);
});
