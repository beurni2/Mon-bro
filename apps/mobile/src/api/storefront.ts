// M20 / Aperçu public: what guests will see of a branch, read from the server's own public projection
// (`GET /v1/branches/{id}/storefront-preview`, the contract's `StorefrontPreview`), for whoever holds
// `manage_branches` there (docs/plans/stage-1-app-pro-storefront.md). The app keeps no list of public
// fields of its own that could drift from W03's (T9): the screen shows what `ownPreview` takes of the
// answer, exactly `PublicStorefront`'s fields, and the cache keeps it in memory only (src/api/keys.ts).
// Its photos are left out: their public derivatives come in Stage 2, and F42 draws none.
import { keys } from "./keys.ts";
import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isStorefrontPreview, type PreviewBody } from "./shapes.ts";

export type Standing = "verified" | "restricted" | "closed";

/** The preview as the screen shows it: the projection's own fields, nothing added. */
export type OwnPreview = {
  storefront: {
    public_id: string;
    business_name: string;
    name: string;
    locality: { id: string; name: string };
    zone: { id: string; name: string };
    address: string;
    landmark?: string;
    hours: { day: PreviewBody["storefront"]["hours"][number]["day"]; opens: string; closes: string }[];
    category_ids: string[];
    standing: Standing;
  };
  published: boolean;
};

/** The answer, field by field (a whitelist: a field the server adds later never reaches the screen). */
export function ownPreview(answer: Fetched<PreviewBody>): Fetched<OwnPreview> {
  const front = answer.data.storefront;
  return {
    data: {
      storefront: {
        public_id: front.public_id,
        business_name: front.business_name,
        name: front.name,
        locality: { id: front.locality.id, name: front.locality.name },
        zone: { id: front.zone.id, name: front.zone.name },
        address: front.address,
        ...(front.landmark === undefined ? {} : { landmark: front.landmark }),
        hours: front.hours.map((period) => ({ day: period.day, opens: period.opens, closes: period.closes })),
        category_ids: [...front.category_ids],
        standing: front.standing,
      },
      published: answer.data.published,
    },
    at: answer.at,
  };
}

export const previewKey = (branchId: string) => keys.branch(branchId, "preview");

export const previewQuery = (send: Send, branchId: string) => async (): Promise<Fetched<OwnPreview>> =>
  ownPreview(
    await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/storefront-preview",
        params: { branch_id: branchId },
      },
      isStorefrontPreview,
    ),
  );
