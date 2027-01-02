// The lists of Plans d'achat (the contract's listBuyingPlans and listMyBuyingPlans; B15, B32, Accueil; spec §7, §8;
// docs/plans/stage-7-api.md section 5; T1, T6, T7, T9, T12, T17, T19, T64, T66, T73; FQ182, FQ183). One anyone may read,
// which says nothing of who asks, and one of what somebody is in, theirs alone. What a line says is ./buying-plan-view.ts's,
// and who may read a plan is ./authz/buying-plans.ts's.
//
// A page's cursor holds the place of its last line in the list's order, never the line itself: a plan that ends or is
// removed between two pages takes nothing else with it. One of somebody's own that ends then moves among the ended ones, so
// it may be there twice, never missed.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { buyingPlanPublic } from "./authz/buying-plans.ts";
import { atOneTime } from "./authz/prices.ts";
import { buyingPlanLine, NAME_KEPT_US, planRows, roleOf, type PlanRow } from "./buying-plan-view.ts";
import type { Deps } from "./deps.ts";
import { allowed } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

/** A line's place in a list: its instant there, in microseconds, then its id. */
export interface Place {
  readonly us: bigint;
  readonly id: string;
}
const PLACE = /^(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/;
export const placeIn = (text: string): Place | undefined => {
  const [, us, id] = PLACE.exec(text) ?? [];
  return us === undefined || id === undefined ? undefined : { us: BigInt(us), id };
};
export const placed = ({ us, id }: Place) => `${us.toString()}.${id}`;

/** A plan's place in a list, as SQL: its instant there, and its id (columns). */
export interface At {
  readonly at: Rest;
  readonly id: Rest;
}
/** The newest first, then by id, whatever the database's own alphabet (T73). */
export const newest = (tx: Tx, { at, id }: At): Rest => tx`${at} DESC, ${id} COLLATE "C"`;
/** What comes after `place` in that order. */
export const after = (tx: Tx, { at, id }: At, place: Place): Rest => tx`
  (${at} < ${pgInstant(place.us)} OR (${at} = ${pgInstant(place.us)} AND ${id} COLLATE "C" > ${place.id}))`;

/** The plans `rest` selects, as they stand at one time of the clock, `first` or the next (T1). */
export async function plansAt(
  deps: Deps,
  tx: Tx,
  rest: (now: ServerNow) => Rest,
  first: ServerNow,
  userId?: string,
): Promise<{ readonly rows: readonly PlanRow[]; readonly now: ServerNow }> {
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const rows = await planRows(tx, rest(at), at, userId ?? null);
    return { rows, ahead: rows.some((row) => row.ahead) };
  });
  return { rows: answer.rows, now };
}

/** A page of `limit` lines out of `rows`, read one more than that, and the last of them when another page follows. */
export const cut = <Row>(rows: readonly Row[], limit: number): { shown: readonly Row[]; last: Row | undefined } => {
  const shown = rows.slice(0, limit);
  return { shown, last: rows.length > limit ? shown.at(-1) : undefined };
};

/**
 * The entries whose plans are for the same product as `entryId`, as SQL to read from: what it is now (T64), its family or
 * the variants of it, and the variants merged into one of them, whose plans say what they became. None for an entry that
 * doesn't exist, nor for one never published, which isn't there either (T7).
 */
const sameProduct = (tx: Tx, entryId: string): Rest => tx`
  (WITH RECURSIVE asked AS (
     SELECT e.id, e.family_id FROM app.catalog_entry e
     WHERE e.id = COALESCE(app.variant_now(${entryId}), ${entryId})
       AND EXISTS (SELECT 1 FROM app.catalog_version v WHERE v.entry_id = e.id AND v.state = 'published')
   ), same (id) AS (
     SELECT a.id::text FROM asked a
     UNION SELECT a.family_id::text FROM asked a WHERE a.family_id IS NOT NULL
     UNION SELECT e.id::text FROM asked a JOIN app.catalog_entry e ON e.family_id = a.id
           WHERE NOT EXISTS (SELECT 1 FROM app.variant v WHERE v.id = e.id AND v.merged_into IS NOT NULL)
   ), named (id) AS (
     SELECT same.id FROM same
     UNION SELECT v.id::text FROM named n JOIN app.variant v ON v.merged_into = n.id
   )
   SELECT named.id FROM named)`;

/**
 * « Plans d'achat » in « Bons plans » (listBuyingPlans; B15; public, T19): the open plans with one of these zones, open
 * too, the newest first. With `entry_id`, those for the same product, which the app shows before someone starts another
 * (B32). One that takes nobody for now is among them, and says so.
 */
export async function listBuyingPlans(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const {
    zone_id: zoneIds,
    entry_id: entryId,
    cursor,
    limit = 20,
  } = request.query as { zone_id: string[]; entry_id?: string; cursor?: string; limit?: number };
  const from = cursor === undefined ? undefined : placeIn(cursor);
  if (cursor !== undefined && from === undefined) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const { rows, now } = await deps.sql.begin(async (tx) => {
    // The newest is the one that ends last: each lasts thirty days to the instant (0120), and their index is by that end
    // (0121). The page's own plans are chosen first, once, so what a line says is read for them alone.
    const line: At = { at: tx`p.ends_at`, id: tx`p.id` };
    return plansAt(
      deps,
      tx,
      (at) => tx`b.id = ANY(ARRAY(
          SELECT p.id::text FROM app.buying_plan p
          WHERE p.state = 'open' AND p.ends_at > ${pgInstant(at.epochMicroseconds)} AND ${buyingPlanPublic(tx, tx`p.state`)}
            AND EXISTS (SELECT 1 FROM app.buying_plan_zone pz
                        JOIN app.zone z ON z.id = pz.zone_id JOIN app.locality l ON l.id = z.locality_id
                        WHERE pz.buying_plan_id = p.id AND pz.zone_id = ANY(${zoneIds}) AND z.active AND l.active)
            AND ${entryId === undefined ? tx`true` : tx`p.entry_id IN ${sameProduct(tx, entryId)}`}
            AND ${from === undefined ? tx`true` : after(tx, line, from)}
          ORDER BY ${newest(tx, line)} LIMIT ${limit + 1}))
        ORDER BY ${newest(tx, { at: tx`b.ends_at`, id: tx`b.id` })}`,
      await deps.clock.sample(tx),
    );
  });
  const { shown, last } = cut(rows, limit);
  return send(reply, 200, "everyone", "BuyingPlanPage", {
    items: shown.map((row) => buyingPlanLine(row, deps, now)),
    ...(last === undefined ? {} : { next_cursor: placed({ us: BigInt(last.ends_us), id: last.id }) }),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/**
 * « Mon plan » and « Plan rejoint » in « Bons plans », and Accueil (listMyBuyingPlans; B15; T12): the plans the caller is in,
 * whatever Mes zones are now, one Mon Bro removed among them. The open ones first, then the last started or joined. One
 * stays seven days after its end, or while one of its offers is open if that's longer (FQ183). With when the last shop
 * they could go to answered, so that Accueil says it.
 */
export async function listMyBuyingPlans(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { cursor, limit = 20 } = request.query as { cursor?: string; limit?: number };
  const [half, ...place] = (cursor ?? "").split(".");
  const from = placeIn(place.join("."));
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (cursor !== undefined && (from === undefined || (half !== "open" && half !== "ended")))
      return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
    const { userId } = who.person;
    const line: At = { at: tx`m.joined_at`, id: tx`m.buying_plan_id` };
    const { rows, now } = await plansAt(
      deps,
      tx,
      (at) => {
        const open = tx`(app.buying_plan_state(p.state, p.ends_at, ${pgInstant(at.epochMicroseconds)}) = 'open')`;
        const next =
          from === undefined
            ? tx`true`
            : tx`(NOT ${open} ${half === "open" ? tx`OR` : tx`AND`} ${after(tx, line, from)})`;
        return tx`b.id = ANY(ARRAY(
            SELECT p.id::text FROM app.buying_plan_member m JOIN app.buying_plan p ON p.id = m.buying_plan_id
            WHERE m.user_id = ${userId} AND m.left_at IS NULL AND ${next}
              AND (${open} OR COALESCE(p.ended_at, p.ends_at) > ${pgInstant(at.epochMicroseconds - NAME_KEPT_US)}
                   OR EXISTS (SELECT 1 FROM app.buying_plan_answers(p.id, ${pgInstant(at.epochMicroseconds)})))
            ORDER BY ${open} DESC, ${newest(tx, line)} LIMIT ${limit + 1}))
          ORDER BY (stands.state = 'open') DESC, ${newest(tx, { at: tx`mine.joined_at`, id: tx`b.id` })}`;
      },
      who.now,
      userId,
    );
    return { page: cut(rows, limit), now, userId };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  const { page, now, userId } = answer;
  const { shown, last } = page;
  const joined = last?.joined_us;
  return send(reply, 200, "self", "MyBuyingPlanPage", {
    items: shown.map((row) => {
      const answered = fromMicros(row.answered_us);
      return {
        plan: buyingPlanLine(row, deps, now),
        role: roleOf(row, userId),
        ...(answered === null ? {} : { last_proposal_at: contractInstant(answered) }),
      };
    }),
    ...(last === undefined || joined === undefined || joined === null
      ? {}
      : { next_cursor: `${last.state === "open" ? "open" : "ended"}.${placed({ us: BigInt(joined), id: last.id })}` }),
    server_time: contractInstant(now.epochMicroseconds),
  });
}
