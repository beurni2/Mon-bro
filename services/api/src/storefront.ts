// A branch's storefront (W03, B31, M20; spec §18, §20, §21; FQ19, FQ42, FQ44; T1, T7, T9, T16;
// docs/plans/stage-2-storefront.md): what its owner or a manager there previews (getStorefrontPreview,
// moved here from ./pro.ts), and what anyone reads of it once its merchant is published
// (getPublicStorefront, listStorefrontReviews). Both answer the contract's PublicStorefront from one
// function, `storefrontOf`, so the preview and the public page can't disagree on a field (T9).
//
// A storefront is published once its merchant's verification is approved or restricted (spec §18, §32: public
// active storefronts), for a branch judged with it or approved by its own check since (FQ88, FQ146); until then
// it's missing to everyone, its own staff included, the same answer as a `public_id` nobody holds (T7, T16). The
// rule is the database's one function (`app.branch_published`), which the authorization module decides from
// (`storefront.public`), for the public reads, the other branches they list and the preview's `published` alike.
// A published branch stays published when it closes (its zone or locality closed, or the branch or its merchant
// suspended: spec §21), with `standing` closed, so an existing link still explains it.
//
// A public storefront names no member of staff, phone number, document or private id, and says no quantity (T9, T10,
// T16). Its prices are the shop's own in Le Prix du Jour that count now (FQ51), as ./daily-prices.ts reads them by the
// comparison's rule; its products what it has now, new, with or without such a price (ADR-099, by the founder's words over
// ai §1.2); and its Plans d'offre those that take buyers now or will (./campaigns.ts); the preview has none of them. Its photos are their public copies, which the
// worker makes while they're shown and removes once they aren't (ADR-056; ./branch-photo-jobs.ts): shown
// while the storefront is published and neither the branch nor its merchant is suspended (FQ89's
// default, `storefrontPhotosShown`), asked again here on every read, so a suspension takes them off the
// page at once. One not made yet is left out, and none shows the labelled missing-photo state (FQ19). The
// preview signs its owner a read URL of each attached photo's checked copy, published or not.
//
// Its reviews are the branch's visible ones (FQ44: public at once; never one Studio hid), as
// ./review-reads.ts projects them for everyone: the ratings, the text, the purchase's month and the
// branch's response, never the buyer, the purchase, its price or a day (FQ44).

import { ID_PATTERN } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide, storefrontPhotosShown } from "./authz/decide.ts";
import { storefrontPrices, storefrontProducts } from "./daily-prices.ts";
import { storefrontCampaigns } from "./campaigns.ts";
import type { Deps } from "./deps.ts";
import { photosOf, publicCopiesOf, publicPhotos, signPhotos, type PhotoFacts, type StorefrontPhoto } from "./photos.ts";
import { allowed, branchFacts, branchRow, categoriesSold } from "./pro.ts";
import { presentationOf } from "./product-details.ts";
import { send } from "./respond.ts";
import { publicColumns, publicReviewOf, type PublicReviewRow } from "./review-reads.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import { branchLines, standingOf } from "./storefront-facts.ts";
import { contractInstant } from "./time/instants.ts";

/** The contract's ids (a cursor that isn't one is refused, as the path's parameters are). */
const ID = new RegExp(ID_PATTERN, "u");

/**
 * A branch's storefront as guests read it, and whether it's published: its photos' facts before their
 * signed URLs (the preview), or their public copies (the public page).
 */
interface Storefront {
  readonly storefront: Record<string, unknown> & { photos: (PhotoFacts | StorefrontPhoto)[] };
  readonly published: boolean;
  readonly merchantId: string;
  readonly open: boolean;
}

/**
 * The contract's PublicStorefront for the branch, and nothing else (T9, T16), or null when there's no
 * such branch. Its photos: for the preview (`photos` "checked"), every attached photo as the database
 * holds it, for the caller to sign a URL of its checked copy after the transaction; for the public page
 * (a public bucket's address maker), each attached photo's live public copy (ADR-056), a photo whose copy
 * the worker hasn't made yet left out, and none while the branch's photos aren't shown (FQ89). Whether the
 * branch is published is the caller's to ask.
 */
async function storefrontOf(
  tx: postgres.TransactionSql,
  branchId: string,
  photos: "checked" | Pick<StorageAdapter, "publicUrl">,
): Promise<Storefront | null> {
  const row = await branchRow(tx, branchId);
  const [line] = await branchLines(tx, tx`b.id = ${branchId}`);
  const [merchant] = await tx<{ business_name: string }[]>`
    SELECT m.business_name FROM app.merchant m JOIN app.branch b ON b.merchant_id = m.id WHERE b.id = ${branchId}
  `;
  if (row === null || line === undefined || merchant === undefined) return null;
  const categories = (await categoriesSold(tx, [row.merchant_id])).get(row.merchant_id) ?? [];
  // On the public page with its photos, and as they do, off it while the shop is suspended (FQ89).
  const presentation =
    photos === "checked" || storefrontPhotosShown(line) ? await presentationOf(tx, branchId) : undefined;
  return {
    storefront: {
      public_id: row.public_id,
      business_name: merchant.business_name,
      name: row.name,
      locality: { id: row.locality_id, name: row.locality_name },
      zone: { id: row.zone_id, name: row.zone_name },
      address: row.address,
      ...(row.landmark === null ? {} : { landmark: row.landmark }),
      hours: row.hours,
      photos:
        photos === "checked"
          ? ((await photosOf(tx, [branchId])).get(branchId) ?? [])
          : storefrontPhotosShown(line)
            ? publicPhotos(photos, (await publicCopiesOf(tx, [branchId])).get(branchId) ?? [])
            : [],
      ...(presentation === undefined ? {} : { presentation }),
      category_ids: categories.map(({ id }) => id),
      categories,
      standing: standingOf(line.open, line.status),
    },
    published: line.published,
    merchantId: row.merchant_id,
    open: line.open,
  };
}

/**
 * What guests will see of a branch (getStorefrontPreview; M20, Aperçu public; W03), for the owner or a
 * manager there (`branch.manage`): the storefront as it reads, or will read once published, with whether
 * it is; its photos as signed read URLs of their checked copies, made after the transaction (T24), which
 * the projection then strips of the id the shop's own forms use. A read: the caller's grants aren't held.
 */
export async function getStorefrontPreview(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const facts = await branchFacts(tx, branchId);
    if (facts === null) return { refusal: "NOT_FOUND" as const };
    const who = await allowed(deps, tx, request, { action: "branch.manage", branch: facts }, false);
    if ("refusal" in who) return who;
    const shown = await storefrontOf(tx, branchId, "checked");
    if (shown === null) return { refusal: "NOT_FOUND" as const };
    return {
      preview: {
        storefront: shown.storefront,
        published: shown.published,
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  await signPhotos(deps, answer.preview.storefront.photos as unknown as Record<string, unknown>[]);
  return send(reply, 200, "storefront", "StorefrontPreview", answer.preview);
}

/**
 * The branch a `public_id` names, if it's published, after the authorization module's decision
 * (`storefront.public`): a session changes nothing (T16). An unknown or unpublished one is missing (T7).
 */
export async function publicBranch(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  publicId: string,
): Promise<{ readonly branchId: string; readonly merchantId: string } | { readonly refusal: "NOT_FOUND" }> {
  const [line] = await branchLines(tx, tx`b.public_id = ${publicId}`);
  const now = await deps.clock.sample(tx);
  const decision = decide(
    request.authenticated?.actor ?? GUEST,
    { action: "storefront.public", storefront: line ?? null },
    now,
  );
  return decision.allowed && line !== undefined
    ? { branchId: line.id, merchantId: line.merchant_id }
    : { refusal: "NOT_FOUND" };
}

/**
 * A branch's storefront as anyone reads it (getPublicStorefront; W03, B31; spec §18): the same
 * PublicStorefront as the preview (T9), with its attached photos' live public copies while they're shown
 * (ADR-056, FQ89: no URL signed, nothing outside the database asked), the merchant's other published branches (the same
 * rule: FQ88), each with its public id, name, zone and standing, its prices that count, what it has now, its Plans d'offre
 * that take buyers now or will, and the server's time they were read at (T1, T2). Anyone, signed in or not, the same; an unknown or unpublished `public_id` NOT_FOUND
 * alike (T7, T16).
 */
export async function getPublicStorefront(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { public_id: publicId } = request.params as { public_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const found = await publicBranch(deps, tx, request, publicId);
    if ("refusal" in found) return found;
    const shown = await storefrontOf(tx, found.branchId, deps.storage);
    if (shown?.published !== true) return { refusal: "NOT_FOUND" as const };
    const others = await branchLines(
      tx,
      tx`b.merchant_id = ${shown.merchantId} AND b.id <> ${found.branchId}
         ORDER BY b.name COLLATE app.fr, b.public_id COLLATE "C"`,
    );
    const read = async () => {
      const prices = await storefrontPrices(deps, tx, found.branchId);
      const plans = await storefrontCampaigns(deps, tx, found.branchId, prices.now);
      // One that takes no buyers now has nothing to come for: its page says it's closed (FQ42).
      const products = shown.open
        ? await storefrontProducts(deps, tx, found.branchId, prices.now)
        : { shown: { products: [], product_count: 0 }, ahead: false };
      return { prices, plans, products };
    };
    // A plan published, or a price said, as the first were read is of after their time: all are read once more (T1).
    const first = await read();
    const { prices, plans, products } = first.plans.ahead || first.products.ahead ? await read() : first;
    return {
      view: {
        storefront: shown.storefront,
        other_branches: others
          .filter((other) => other.published)
          .map((other) => ({
            public_id: other.public_id,
            name: other.name,
            zone: { id: other.zone_id, name: other.zone_name },
            standing: standingOf(other.open, other.status),
          })),
        ...prices.shown,
        ...products.shown,
        campaigns: plans.cards,
        server_time: contractInstant(prices.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "storefront", "PublicStorefrontView", answer.view);
}

/** A page's row: a visible review (null columns on the one row of an empty page), with the summary's. */
type PageRow = { [K in keyof PublicReviewRow]: PublicReviewRow[K] | null } & {
  readonly reviews: number;
  readonly avg_price_compliance: number | null;
  readonly avg_accuracy: number | null;
  readonly avg_availability: number | null;
  readonly avg_service: number | null;
  readonly avg_collection: number | null;
};

const RATINGS = ["price_compliance", "accuracy", "availability", "service", "collection"] as const;

/**
 * A storefront's reviews as anyone reads them (listStorefrontReviews; W03, B31; spec §20; FQ44): the
 * branch's reviews Studio hasn't hidden, the newest month first, then by id, both descending, as the
 * branch's own list orders them (FQ44: never by the instant written); paged by a review of the branch's
 * as the cursor (a hidden one too, so a review Studio hides between two pages leaves the paging whole),
 * any other cursor INVALID_REQUEST naming it, judged after the storefront (T7); with their summary,
 * read in the page's own statement, so the two agree: the visible reviews counted, and each rating
 * averaged to one decimal (half away from zero, but never up to 5: only a perfect average reads 5),
 * absent with none. Anyone, the same; an unknown or unpublished `public_id` NOT_FOUND alike (T7, T16).
 */
export async function listStorefrontReviews(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { public_id: publicId } = request.params as { public_id: string };
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const found = await publicBranch(deps, tx, request, publicId);
    if ("refusal" in found) return found;
    const { branchId } = found;
    let after: { month: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ purchase_month: string }[]>`
        SELECT v.purchase_month FROM app.review v WHERE v.id = ${query.cursor} AND v.branch_id = ${branchId}
      `;
      if (from === undefined) return { invalid: "cursor" };
      after = { month: from.purchase_month, id: query.cursor };
    }
    // One statement, one snapshot: the summary and the page read the same reviews (READ COMMITTED reads
    // each statement afresh). The page in `review_by_branch`'s order (db/migrations/0030).
    // 4.96 reads 4.9, or a page would show a perfect score for a shop someone rated 4. LEAST skips a NULL,
    // so the no-review case stays outside it.
    const average = (column: (typeof RATINGS)[number]) =>
      tx`(CASE WHEN pg_catalog.avg(${tx(column)}) < 5
               THEN LEAST(pg_catalog.round(pg_catalog.avg(${tx(column)})::numeric, 1), 4.9)
               ELSE pg_catalog.avg(${tx(column)}) END)::float8 AS ${tx(`avg_${column}`)}`;
    const rows = await tx<PageRow[]>`
      SELECT s.*, page.*
      FROM (SELECT pg_catalog.count(*)::int4 AS reviews, ${average("price_compliance")}, ${average("accuracy")},
                   ${average("availability")}, ${average("service")}, ${average("collection")}
            FROM app.review WHERE branch_id = ${branchId} AND hidden_at IS NULL) s
      LEFT JOIN LATERAL (
        SELECT ${publicColumns(tx)}
        FROM app.review v LEFT JOIN app.review_response rr ON rr.review_id = v.id
        WHERE v.branch_id = ${branchId} AND v.hidden_at IS NULL
          AND (${after === null}
               OR (v.purchase_month, v.id COLLATE "C") < (${after?.month ?? ""}::text, ${after?.id ?? ""}::text COLLATE "C"))
        ORDER BY v.purchase_month DESC, v.id COLLATE "C" DESC
        LIMIT ${limit + 1}
      ) page ON true
    `;
    const [first] = rows;
    if (first === undefined) throw new Error("storefront: the reviews' summary returned no row");
    const summary: Record<string, number> = { reviews: first.reviews };
    for (const rating of RATINGS) {
      const value = first[`avg_${rating}`];
      if (value !== null) summary[rating] = value;
    }
    const reviews = rows.filter((row): row is PageRow & PublicReviewRow => row.id !== null);
    const shown = reviews.slice(0, limit);
    const last = reviews.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        summary,
        items: shown.map(publicReviewOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "storefront", "PublicReviewPage", answer.page);
}
