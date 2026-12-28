// The plans of a shop's branch (M14, M18) or of every shop (S06), page by page: those still running, the soonest to close
// first, then id; then those that have ended, the last to end first, then id (T1, T7).

import type postgres from "postgres";
import { bySoonest, campaignsAt, laterThan, type CampaignRow } from "./campaign-view.ts";
import type { Clock, ServerNow } from "./time/clock.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

/** The last plan a page showed: `r` while it ran, `e` once it had ended, then its id. */
const CURSOR = /^([re])\.([A-Za-z0-9_-]{1,64})$/u;

interface Asked {
  /** Whose: a condition on the plan `c`. */
  readonly of: Rest;
  /** One of the two alone. */
  readonly view: "running" | "ended" | undefined;
  readonly cursor: string | undefined;
  readonly limit: number;
}
interface Page {
  readonly rows: readonly CampaignRow[];
  readonly next: string | undefined;
  readonly now: ServerNow;
}

/**
 * One page of the plans asked for, as they stand at one time (`campaignsAt`). A plan's close never moves, nor does its
 * end, so the cursor finds its place even when its plan ended since: none is missed, and one that ended between two pages
 * may be there twice. Null for a cursor that names none of them, whatever it names (T7).
 */
export async function campaignPage(clock: Clock, tx: Tx, first: ServerNow, asked: Asked): Promise<Page | null> {
  const { of, view, cursor, limit } = asked;
  let after = tx`true`;
  if (cursor !== undefined) {
    const [, kind, id = ""] = CURSOR.exec(cursor) ?? [];
    const [from] = await tx<{ ended: boolean }[]>`
      SELECT e.campaign_id IS NOT NULL AS ended
      FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
      WHERE c.id = ${id} AND ${of}`;
    if (from === undefined || (kind === "e" && !from.ended)) return null;
    const last = tx`(SELECT f.ended_at FROM app.campaign_end f WHERE f.campaign_id = ${id})`;
    after =
      kind === "r"
        ? tx`(e.campaign_id IS NOT NULL OR ${laterThan(tx, id)})`
        : tx`(e.ended_at < ${last} OR (e.ended_at = ${last} AND c.id COLLATE "C" > ${id} COLLATE "C"))`;
  }
  const kept = view === undefined ? tx`true` : tx`(e.campaign_id IS NOT NULL) = ${view === "ended"}`;
  const order =
    view === "running"
      ? bySoonest(tx)
      : view === "ended"
        ? tx`e.ended_at DESC, e.campaign_id COLLATE "C"`
        : tx`e.ended_at DESC NULLS FIRST, CASE WHEN e.campaign_id IS NULL THEN c.closes_at END, c.id COLLATE "C"`;
  const { rows, now } = await campaignsAt(
    clock,
    tx,
    first,
    // Chosen first, then read by their ids: a plan's numbers are counted for those shown alone.
    () => tx`c.id = ANY (ARRAY(
        SELECT c.id FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
        WHERE ${of} AND ${kept} AND ${after} ORDER BY ${order} LIMIT ${limit + 1}))
      ORDER BY ${order}`,
  );
  const shown = rows.slice(0, limit);
  const last = rows.length > limit ? shown.at(-1) : undefined;
  return {
    rows: shown,
    next: last === undefined ? undefined : `${last.ended_us === null ? "r" : "e"}.${last.id}`,
    now,
  };
}
