// A branch's storefront (W03, B31, M20; spec §18, §20, §21; FQ19, FQ42, FQ44; T1, T7, T9, T16;
// docs/plans/stage-2-storefront.md): what its owner or a manager there previews (getStorefrontPreview,
// moved here from ./pro.ts), and what anyone reads of it once its merchant is published
// (getPublicStorefront, listStorefrontReviews). Both answer the contract's PublicStorefront from one
// function, `storefrontOf`, so the preview and the public page can't disagree on a field (T9).
//
// A storefront is published once its merchant's verification is approved or restricted (spec §18,
// §32: public active storefronts); until then it's missing to everyone, its own staff included, the
// same answer as a `public_id` nobody holds (T7, T16; the authorization module's `storefront.public`).
// A published branch stays published when it closes (its zone or locality closed, or the branch or its
// merchant suspended: spec §21), with `standing` closed, so an existing link still explains it.
//
// A public storefront lists no registered product, stock or price (ai §1.2) and names no member of
// staff, phone number, document or private id (T9, T16). Its photos are public derivatives, which part
// 2 makes (`docs/plans/stage-2-storefront.md` section 5); until then it shows none, the labelled
// missing-photo state (FQ19), where the preview signs its owner a read URL of each checked copy.
//
// Its reviews are the branch's visible ones (FQ44: public at once; never one Studio hid), as
// ./review-reads.ts projects them for everyone: the ratings, the text, the purchase's month and the
// branch's response, never the buyer, the purchase, its price or a day (FQ44).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { photosOf, signPhotos, type PhotoFacts } from "./photos.ts";
import { allowed, branchFacts, branchRow, categoriesOf } from "./pro.ts";
import { send } from "./respond.ts";
import { publicReviewOf, reviewRows } from "./review-reads.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant } from "./time/instants.ts";

/** A review's or a page's id, as the contract's ids are written (a cursor that isn't one is refused). */
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** What guests read of a branch, in a merchant's light: its standing (the contract's `standing`). */
type Standing = "verified" | "restricted" | "closed";

/** Whether guests can open a merchant's storefronts (spec §18, §32): its verification approved or restricted. */
const isPublished = (status: string) => status === "approved" || status === "restricted";

/**
 * A branch's standing: closed when its zone or locality is closed, or the branch or its merchant is
 * suspended (every feature switched off at either from S14: db/migrations/0013 `app.branch_suspended`);
 * restricted when its merchant's verification is; otherwise verified, as it reads once approved.
 */
const standingOf = (open: boolean, status: string): Standing =>
  !open ? "closed" : status === "restricted" ? "restricted" : "verified";

/** A branch's storefront as guests read it, with its photos' facts before their URLs, and whether it's published. */
interface Storefront {
  readonly storefront: Record<string, unknown> & { photos: PhotoFacts[] };
  readonly published: boolean;
  readonly merchantId: string;
  readonly status: string;
}

/**
 * The contract's PublicStorefront for the branch, and nothing else (T9, T16), or null when there's no
 * such branch: its photos as the database holds them, for the caller to give URLs or leave out.
 */
async function storefrontOf(tx: postgres.TransactionSql, branchId: string): Promise<Storefront | null> {
  const row = await branchRow(tx, branchId);
  if (row === null) return null;
  const [merchant] = await tx<{ business_name: string; status: string; suspended: boolean }[]>`
    SELECT m.business_name, v.status, app.branch_suspended(${branchId}) AS suspended
    FROM app.merchant m JOIN app.verification v ON v.merchant_id = m.id
    WHERE m.id = ${row.merchant_id}
  `;
  if (!merchant) return null;
  const open = row.zone_active && row.locality_active && !merchant.suspended;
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
      photos: (await photosOf(tx, [branchId])).get(branchId) ?? [],
      category_ids: await categoriesOf(tx, row.merchant_id),
      standing: standingOf(open, merchant.status),
    },
    published: isPublished(merchant.status),
    merchantId: row.merchant_id,
    status: merchant.status,
  };
}

/**
 * What guests will see of a branch (getStorefrontPreview; M20, Aperçu public; W03), for the owner or a
 * manager there (`branch.manage`): the storefront as it reads, or will read once its merchant is
 * published, with whether it is; its photos as signed read URLs of their checked copies, made after the
 * transaction (T24), which the projection then strips of the id the shop's own forms use.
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
    const who = await allowed(deps, tx, request, { action: "branch.manage", branch: facts });
    if ("refusal" in who) return who;
    const shown = await storefrontOf(tx, branchId);
    if (shown === null) return { refusal: "NOT_FOUND" as const };
    return {
      preview: {
        storefront: shown.storefront,
        published: shown.published,
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signPhotos(deps, answer.preview.storefront.photos as unknown as Record<string, unknown>[]);
  return send(reply, 200, "storefront", "StorefrontPreview", answer.preview);
}

/**
 * The branch a `public_id` names, if it's published, after the authorization module's decision
 * (`storefront.public`): a session changes nothing (T16). An unknown or unpublished one is missing (T7).
 */
async function publicBranch(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  publicId: string,
): Promise<{ readonly branchId: string; readonly now: ServerNow } | { readonly refusal: "NOT_FOUND" }> {
  const [row] = await tx<{ id: string; status: string }[]>`
    SELECT b.id, v.status
    FROM app.branch b JOIN app.verification v ON v.merchant_id = b.merchant_id
    WHERE b.public_id = ${publicId}
  `;
  const now = await deps.clock.sample(tx);
  const decision = decide(
    request.authenticated?.actor ?? GUEST,
    { action: "storefront.public", published: row !== undefined && isPublished(row.status) },
    now,
  );
  return decision.allowed && row !== undefined ? { branchId: row.id, now } : { refusal: "NOT_FOUND" };
}

/**
 * A branch's storefront as anyone reads it (getPublicStorefront; W03, B31; spec §18): the same
 * PublicStorefront as the preview (T9), its photos left out until part 2 makes their public
 * derivatives (FQ19's labelled state), the merchant's other branches, each with its public id, name,
 * zone and standing, and the server's time (T1). Anyone, signed in or not, the same; an unknown or
 * unpublished `public_id` NOT_FOUND alike (T7, T16).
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
    const shown = await storefrontOf(tx, found.branchId);
    if (shown === null) return { refusal: "NOT_FOUND" as const };
    // A merchant's branches are published together, with their merchant (spec §18).
    const others = await tx<{ public_id: string; name: string; zone_id: string; zone_name: string; open: boolean }[]>`
      SELECT b.public_id, b.name, z.id AS zone_id, z.name AS zone_name,
             (z.active AND l.active AND NOT app.branch_suspended(b.id)) AS open
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
      WHERE b.merchant_id = ${shown.merchantId} AND b.id <> ${found.branchId}
      ORDER BY b.name COLLATE app.fr, b.public_id COLLATE "C"
    `;
    return {
      view: {
        storefront: { ...shown.storefront, photos: [] },
        other_branches: others.map((other) => ({
          public_id: other.public_id,
          name: other.name,
          zone: { id: other.zone_id, name: other.zone_name },
          standing: standingOf(other.open, shown.status),
        })),
        server_time: contractInstant(found.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "storefront", "PublicStorefrontView", answer.view);
}

/** The summary's row: the visible reviews counted, and each rating's average to one decimal, if any. */
interface SummaryRow {
  readonly reviews: number;
  readonly price_compliance: number | null;
  readonly accuracy: number | null;
  readonly availability: number | null;
  readonly service: number | null;
  readonly collection: number | null;
}

/**
 * A storefront's reviews as anyone reads them (listStorefrontReviews; W03, B31; spec §20; FQ44): the
 * branch's reviews Studio hasn't hidden, the newest month first, then by id, both descending, as the
 * branch's own list orders them (FQ44: never by the instant written); paged by a review of the branch's
 * as the cursor (a hidden one too, so a review Studio hides between two pages leaves the paging whole),
 * any other cursor INVALID_REQUEST naming it, judged after the storefront (T7); with their summary as of
 * this read: the visible reviews counted, and each rating averaged to one decimal (half away from zero),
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
    const rows = await reviewRows(
      tx,
      tx`v.branch_id = ${branchId} AND v.hidden_at IS NULL
         AND (${after === null}
              OR (v.purchase_month COLLATE "C", v.id COLLATE "C")
                 < (${after?.month ?? ""}::text COLLATE "C", ${after?.id ?? ""}::text COLLATE "C"))
         ORDER BY v.purchase_month COLLATE "C" DESC, v.id COLLATE "C" DESC
         LIMIT ${limit + 1}`,
    );
    const average = (column: string) =>
      tx`pg_catalog.round(pg_catalog.avg(${tx(column)})::numeric, 1)::float8 AS ${tx(column)}`;
    const [summary] = await tx<SummaryRow[]>`
      SELECT pg_catalog.count(*)::int4 AS reviews, ${average("price_compliance")}, ${average("accuracy")},
             ${average("availability")}, ${average("service")}, ${average("collection")}
      FROM app.review WHERE branch_id = ${branchId} AND hidden_at IS NULL
    `;
    if (summary === undefined) throw new Error("storefront: the reviews' summary returned no row");
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        summary: Object.fromEntries(Object.entries(summary).filter(([, value]) => value !== null)),
        items: shown.map(publicReviewOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "storefront", "PublicReviewPage", answer.page);
}
