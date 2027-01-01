// Who may hear a shop's own details on a product, or on itself, and who may report them (ADR-092, ADR-099; T6 to T9, T14,
// T27; docs/plans/stage-6-shop-details.md). The lists show a set of details to whoever reads the price or the offer it's
// on, and a shop's page its presentation; this module answers the same question for one set, named by its id alone: the
// address of a recording is asked for when someone presses it, and a report names what was read or heard. So its terms
// are the lists' own, asked of the same modules: a price that counts (./prices.ts), an offer within its buyer's budget, a
// page guests read (../storefront-facts.ts), the branch's grants (./decide.ts).
//
// `now` is always the server's time, as the time module sampled it (T1). It takes no lock.

import type postgres from "postgres";
import type { ServerNow } from "../time/clock.ts";
import { branchLines } from "../storefront-facts.ts";
import { fromMicros } from "../time/instants.ts";
import type { Actor } from "./actor.ts";
import { decide, presentationShown } from "./decide.ts";
import { pricesAhead, pricesCounted } from "./prices.ts";

type Tx = postgres.TransactionSql;

/** One set of details, and what it's on. */
export interface DetailsFacts {
  readonly id: string;
  readonly branchId: string;
  readonly merchantId: string;
  /** The product it's on; null for what the branch says of itself, its presentation. */
  readonly product: { readonly variantId: string; readonly condition: "new" | "used" } | null;
  /** Its recording's upload and length, when it has one. */
  readonly sound: { readonly uploadId: string; readonly ms: number } | null;
  /** When the product or the branch stopped having them, in microseconds since the epoch; null while it has them. */
  readonly endedUs: bigint | null;
  /** Studio took them off. */
  readonly hidden: boolean;
}

export async function detailsFacts(tx: Tx, detailsId: string): Promise<DetailsFacts | undefined> {
  const [row] = await tx<
    {
      branch_id: string;
      merchant_id: string;
      variant_id: string | null;
      condition: "new" | "used" | null;
      upload_id: string | null;
      sound_ms: number | null;
      ended_us: string | null;
      hidden: boolean;
    }[]
  >`
    SELECT b.id AS branch_id, b.merchant_id, p.variant_id, p.condition, d.upload_id, u.sound_ms,
           (EXTRACT(EPOCH FROM d.ended_at) * 1000000)::int8::text AS ended_us, d.hidden_at IS NOT NULL AS hidden
    FROM app.product_details d
    LEFT JOIN app.branch_product p ON p.id = d.registration_id
    JOIN app.branch b ON b.id = COALESCE(d.branch_id, p.branch_id)
    LEFT JOIN app.upload u ON u.id = d.upload_id
    WHERE d.id = ${detailsId}
  `;
  if (row === undefined) return undefined;
  return {
    id: detailsId,
    branchId: row.branch_id,
    merchantId: row.merchant_id,
    product:
      row.variant_id === null || row.condition === null
        ? null
        : { variantId: row.variant_id, condition: row.condition },
    sound: row.upload_id === null || row.sound_ms === null ? null : { uploadId: row.upload_id, ms: row.sound_ms },
    endedUs: fromMicros(row.ended_us),
    hidden: row.hidden,
  };
}

/** The shop's price of the day of the product they're on, as one of `./prices.ts`'s lines. */
const lineOf = (tx: Tx, branchId: string, variantId: string) => ({
  branches: tx`ARRAY[${branchId}]`,
  variants: tx`ARRAY[${variantId}]`,
});

/**
 * Whether anyone reads them now: beside a price of the day that counts (T2, T19; B11), or, for a presentation, on the
 * shop's page, while guests can open it and it takes buyers (FQ166; ./decide.ts `presentationShown`).
 */
async function inPublic(tx: Tx, { product, endedUs, branchId }: DetailsFacts, now: ServerNow): Promise<boolean> {
  if (endedUs !== null) return false;
  if (product === null) {
    const [line] = await branchLines(tx, tx`b.id = ${branchId}`);
    return line !== undefined && presentationShown(line);
  }
  if (product.condition !== "new") return false;
  const [price] = await tx`SELECT 1 FROM ${pricesCounted(tx, lineOf(tx, branchId, product.variantId), now)} q`;
  return price !== undefined;
}

/** Whether the shop said that price again after `now`, so that a read at `now` finds none (`atOneTime`). */
export async function priceSaidSince(tx: Tx, { product, branchId }: DetailsFacts, now: ServerNow): Promise<boolean> {
  if (product === null) return false;
  const line = lineOf(tx, branchId, product.variantId);
  const [row] = await tx<[{ ahead: boolean }]>`SELECT ${pricesAhead(tx, line, now)} AS ahead`;
  return row.ahead;
}

/**
 * Whether the actor is the buyer of a request with an offer sent with them, at that offer's current version (T27) and
 * within the budget now (T8): the offers `getOffer` gives them, in any state. One above the budget doesn't exist for them.
 */
async function onTheirOffer(tx: Tx, actor: Actor, detailsId: string, now: ServerNow): Promise<boolean> {
  if (actor.kind !== "person" || !decide(actor, { action: "intent.own", buyerId: actor.userId }, now).allowed) {
    return false;
  }
  const [offer] = await tx`
    SELECT 1 FROM app.offer_version ov
    JOIN app.offer o ON o.id = ov.offer_id AND o.version = ov.version
    JOIN app.intent i ON i.id = o.intent_id
    WHERE ov.details_id = ${detailsId} AND i.user_id = ${actor.userId} AND ov.total_xof <= i.max_total_xof
    LIMIT 1
  `;
  return offer !== undefined;
}

/** Whether the actor is the branch's staff who read them: on the product's page or the branch's now, or on an offer. */
async function atTheirBranch(tx: Tx, actor: Actor, details: DetailsFacts, now: ServerNow): Promise<boolean> {
  const branch = { id: details.branchId, merchantId: details.merchantId };
  if (details.endedUs === null && decide(actor, { action: "branch.read", branch }, now).allowed) return true;
  if (!decide(actor, { action: "branch.capability", branch, capability: "answer_requests" }, now).allowed) return false;
  const [offer] = await tx`
    SELECT 1 FROM app.offer_version ov JOIN app.offer o ON o.id = ov.offer_id AND o.version = ov.version
    WHERE ov.details_id = ${details.id} AND o.branch_id = ${details.branchId}
    LIMIT 1
  `;
  return offer !== undefined;
}

/**
 * Whether an answer gives these details to the actor now, so that they may hear the recording (getShopRecording): anyone,
 * while they stand beside a price that counts, or on the shop's page; their buyer, on an offer; the branch's staff.
 * Nobody, once Studio took them off. Asked through `atOneTime`, as every read of a price that counts (`priceSaidSince`).
 */
export async function mayHearDetails(tx: Tx, actor: Actor, details: DetailsFacts, now: ServerNow): Promise<boolean> {
  if (details.hidden) return false;
  return (
    (await atTheirBranch(tx, actor, details, now)) ||
    (await onTheirOffer(tx, actor, details.id, now)) ||
    (await inPublic(tx, details, now))
  );
}

/** Whether guests can open the shop's page. What it says of itself there follows `presentationShown`. */
async function pageOpens(tx: Tx, actor: Actor, branchId: string, now: ServerNow): Promise<boolean> {
  const [storefront] = await branchLines(tx, tx`b.id = ${branchId}`);
  return decide(actor, { action: "storefront.public", storefront: storefront ?? null }, now).allowed;
}

/** How long what a product or a branch had can still be reported, from when it stopped having it. */
export const REPORTED_WITHIN_US = 86_400_000_000n;

/**
 * Whether the actor, signed in, may report these details (reportShopDetails): `yes` for the ones the product has now,
 * those it had until a day ago, and those of an offer they read; a presentation the same way, once the shop's page is
 * published, a suspension since or not; `own` for the shop's staff, at any of its branches; `no` for any others, and for ones Studio took off.
 */
export async function mayReportDetails(
  tx: Tx,
  actor: Actor,
  details: DetailsFacts,
  now: ServerNow,
): Promise<"yes" | "own" | "no"> {
  if (details.hidden) return "no";
  const lately =
    (details.endedUs === null || now.epochMicroseconds < details.endedUs + REPORTED_WITHIN_US) &&
    (details.product !== null || (await pageOpens(tx, actor, details.branchId, now)));
  // The owner may read the merchant; its other staff see that it's there, FORBIDDEN; to anyone else it isn't (T7).
  const works = decide(actor, { action: "merchant.read", merchantId: details.merchantId }, now);
  const own = works.allowed || works.refusal === "FORBIDDEN";
  // Staff read theirs whatever their age, on the branch's offers: one they can see is refused as theirs.
  const reads =
    lately ||
    (await onTheirOffer(tx, actor, details.id, now)) ||
    (own && (await atTheirBranch(tx, actor, details, now)));
  if (!reads) return "no";
  return own ? "own" : "yes";
}
