// What a Plan d'offre rests on, for the database's own tests (./campaigns.test.ts, ./participations.test.ts): a shop with
// six units of a published product, its line moved by hand, and a plan's row as ../pro/campaign-rows.ts plants it.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { approvedImage, plantCampaign } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

/** A planted plan's places (`published`). */
export const PLACES = 4;
const DAY = 86_400_000;
/** The instant `ahead` days after a planted plan's publication, and `ms` milliseconds. */
export const day = (ahead: number, ms = 0) => new Date(Date.parse(AT) + ahead * DAY + ms).toISOString();

/** A shop's branch and a published product it has six units of, with an approved photo. */
export interface Stand {
  readonly brn: string;
  readonly vrt: string;
  readonly imageId: string;
}

export async function stand(tx: TransactionSql): Promise<Stand> {
  const [{ id: brn }, vrt] = [await branch(tx), await variant(tx)];
  const admin = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${admin}, 1, ${AT}, ${AT})`;
  const imageId = await approvedImage(tx, admin, AT);
  await tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
           VALUES (${brn}, ${vrt}, 'new', 0, 0, 0, 0, 0)`;
  await moved(tx, { brn, vrt }, { reason: "received", delta: [6, 6, 0], after: [6, 6, 0], version: 1 });
  return { brn, vrt, imageId };
}

/** One movement of the line (on hand, free, pooled), and the line after it: the shop's, or `campaign`'s, by `by`. */
export async function moved(
  tx: TransactionSql,
  { brn, vrt }: Pick<Stand, "brn" | "vrt">,
  move: {
    readonly reason: string;
    readonly delta: readonly [number, number, number];
    readonly after: readonly [number, number, number];
    readonly version: number;
    readonly campaign?: string;
    readonly by?: string;
  },
): Promise<void> {
  const [[dh, df, dp], [ah, af, ap]] = [move.delta, move.after];
  const { campaign = null, by = "usr_awa" } = move;
  const note = move.reason === "discrepancy" ? "Pales cassées" : null;
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                                pooled_delta, on_hand_after, free_after, reserved_after, pooled_after, version_after,
                                source, recorder_id, grant_id, campaign_id, note, idempotency_key, request_id,
                                recorded_at)
    VALUES (${id("smv")}, ${brn}, ${vrt}, 'new', ${move.reason}, ${dh}, ${df}, 0, ${dp}, ${ah}, ${af}, 0, ${ap},
            ${move.version}, ${campaign === null ? "branch" : "campaign"}, ${by}, ${campaign === null ? "grt_x" : null},
            ${campaign}, ${note}, ${randomUUID()}, ${`req_${"c".repeat(22)}`}, ${AT})`;
  await tx`UPDATE app.branch_stock SET on_hand = ${ah}, free = ${af}, pooled = ${ap}, version = ${move.version},
                                       updated_at = ${AT}
           WHERE branch_id = ${brn} AND variant_id = ${vrt}`;
}

/** `units` set aside for the plan `campaign`, by `by`. */
export const setAside = (tx: TransactionSql, at: Stand, campaign: string, units = PLACES, by = "usr_awa") =>
  moved(tx, at, {
    reason: "pool",
    delta: [0, -units, units],
    after: [6, 6 - units, units],
    version: 2,
    campaign,
    by,
  });

/** The plan's row as planted, but for `change`. */
export const published = (
  tx: TransactionSql,
  at: Stand,
  change: Readonly<Record<string, unknown>> = {},
  plan = id("pl"),
) =>
  plantCampaign(tx, {
    ...{ id: plan, branchId: at.brn, variantId: at.vrt, imageId: at.imageId, personId: "usr_awa" },
    ...{ places: PLACES, at: AT, change },
  });
