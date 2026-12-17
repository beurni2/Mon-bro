// Reviews as their readers read them (spec §20; FQ44; T8, T9, T13): the buyer's own (`MyReview`, B24, on
// its purchase and as createReview's answer), the branch's (`BranchReview`, listBranchReviews and
// respondToReview's answer) and everyone's (`PublicReview`, listStorefrontReviews; W03, B31). All three
// carry the five ratings apart, the text, "Achat vérifié"'s month and the branch's response; never the
// buyer, the purchase, the reservation, its price or a day (FQ44). Shared by
// ./purchases.ts, ./reviews.ts and ./storefront.ts. docs/plans/stage-2-reviews.md section 2.

import type postgres from "postgres";
import { us } from "./reservations.ts";
import { contractInstant, fromMicros } from "./time/instants.ts";

/** What everyone reads of a review (`publicReviewOf`): its ratings, text, month and response. */
export interface PublicReviewRow {
  readonly id: string;
  readonly price_compliance: number;
  readonly accuracy: number;
  readonly availability: number;
  readonly service: number;
  readonly collection: number;
  readonly text: string | null;
  readonly purchase_month: string;
  readonly response_text: string | null;
  readonly responded_us: string | null;
}

/** A review as stored, with its response and whether its branch's report waits for Studio. */
export interface ReviewRow extends PublicReviewRow {
  readonly purchase_id: string;
  readonly branch_id: string;
  readonly created_us: string;
  readonly hidden: boolean;
  /** The branch reported it and Studio hasn't decided yet. */
  readonly reported: boolean;
}

/** The columns of a `PublicReviewRow`, on the review `v` and its response `rr` (left joined). */
export const publicColumns = (tx: postgres.TransactionSql) => tx`
  v.id, v.price_compliance::int4 AS price_compliance, v.accuracy::int4 AS accuracy,
  v.availability::int4 AS availability, v.service::int4 AS service, v.collection::int4 AS collection, v.text,
  v.purchase_month, rr.text AS response_text,
  CASE WHEN rr.id IS NULL THEN NULL ELSE ${us(tx, tx`rr.created_at`)} END AS responded_us`;

/** The reviews `rest` selects (a fragment after `WHERE`, on the review `v`, with its order and limit). */
export function reviewRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<ReviewRow[]>`
    SELECT ${publicColumns(tx)}, v.purchase_id, v.branch_id, ${us(tx, tx`v.created_at`)} AS created_us,
           v.hidden_at IS NOT NULL AS hidden,
           EXISTS (SELECT 1 FROM app.review_report x
                   WHERE x.review_id = v.id AND x.branch_id = v.branch_id AND x.decided_at IS NULL) AS reported
    FROM app.review v
    LEFT JOIN app.review_response rr ON rr.review_id = v.id
    WHERE ${rest}
  `;
}

const instant = (micros: string) => contractInstant(fromMicros(micros) ?? 0n);

/**
 * What every reader of a review reads (the contract's reviewFields; FQ44), and all anyone reads of a
 * visible one (PublicReview: W03, B31): ./storefront.ts lists only those Studio hasn't hidden.
 */
export function publicReviewOf(row: PublicReviewRow): Record<string, unknown> {
  return {
    id: row.id,
    price_compliance: row.price_compliance,
    accuracy: row.accuracy,
    availability: row.availability,
    service: row.service,
    collection: row.collection,
    ...(row.text === null ? {} : { text: row.text }),
    purchase_month: row.purchase_month,
    ...(row.response_text === null || row.responded_us === null
      ? {}
      : { response: { text: row.response_text, responded_at: instant(row.responded_us) } }),
  };
}

/** The contract's MyReview, for its author: when it was written and whether Studio hid it; never who reported it. */
export const myReviewOf = (row: ReviewRow) => ({
  ...publicReviewOf(row),
  hidden: row.hidden,
  created_at: instant(row.created_us),
});

/**
 * The contract's BranchReview, for the branch reviewed: whether it reported it and whether Studio hid it, and
 * once hidden, without its text, which may be abuse or the buyer's own contact details (FQ91's default; its
 * author still reads it, `myReviewOf`); no time but the month and its own response's (FQ44), so it can't be
 * matched to a handover.
 */
export const branchReviewOf = (row: ReviewRow, branch: Record<string, unknown>) => ({
  ...publicReviewOf(row.hidden ? { ...row, text: null } : row),
  branch,
  hidden: row.hidden,
  reported: row.reported,
});

/** The reviews of `purchaseIds`, by purchase. */
export async function reviewsOfPurchases(
  tx: postgres.TransactionSql,
  purchaseIds: readonly string[],
): Promise<Map<string, ReviewRow>> {
  if (purchaseIds.length === 0) return new Map();
  const rows = await reviewRows(tx, tx`v.purchase_id = ANY (${[...purchaseIds]}::text[])`);
  return new Map(rows.map((row) => [row.purchase_id, row] as const));
}
