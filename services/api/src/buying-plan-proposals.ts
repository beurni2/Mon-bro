// « Propositions de boutiques » (the contract's listBuyingPlanProposals and listMyBuyingPlanProposals; B33, B34, W04; spec
// §7, §8, §29; T1, T6, T7, T9, T10, T16, T18, T34, T73; FQ61, FQ181; docs/plans/stage-7-api.md section 5): the Plans
// d'offre that answer a Plan d'achat, open or about to open, in the order the shops answered, the same for everyone. Each
// is a line of « Bons plans », as everyone reads it there (./campaign-view.ts). Someone signed in reads beside it whether
// they can collect there, and where their own place in it stands. Once the plan has ended its offers go on, and so does
// this list. Which ones answer it is one definition, the database's (`app.buying_plan_answers`, 0122).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { buyingPlanPublic, buyingPlanSeenBy } from "./authz/buying-plans.ts";
import { atOneTime } from "./authz/prices.ts";
import { cut, placed, placeIn, type Place } from "./buying-plan-lists.ts";
import { planRows, type PlanRow } from "./buying-plan-view.ts";
import { campaignCardOf, campaignRows, type CampaignRow } from "./campaign-view.ts";
import { micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { placesAt, stateOf } from "./participations.ts";
import { allowed } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

interface Asked {
  readonly id: string;
  /** The place the page comes after; `nowhere` for a cursor that holds none. */
  readonly from: Place | "nowhere" | undefined;
  readonly limit: number;
}
interface Page {
  readonly plan: PlanRow;
  readonly offers: readonly CampaignRow[];
  readonly total: number;
  readonly next: string | undefined;
  readonly now: ServerNow;
}

/** What the query asks: a page after the cursor's offer. */
function askedIn(request: FastifyRequest): Asked {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const { cursor, limit = 20 } = request.query as { cursor?: string; limit?: number };
  return { id, from: cursor === undefined ? undefined : (placeIn(cursor) ?? "nowhere"), limit };
}

const NOT_THERE = { refusal: "NOT_FOUND", facts: undefined } as const;
const BAD_CURSOR = { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;

/**
 * The offers that answer the plan, if `seen` (a condition on it) lets its reader, from the first answer to the last, then
 * by id; with how many there are in all. NOT_FOUND when the plan isn't there for them, before anything is said of their
 * cursor (T7). They're all counted, then those of the page are read: one that ended between the two has the clock read once more, so that the count and the lines agree.
 */
async function offersOf(
  deps: Deps,
  tx: Tx,
  { id, from, limit }: Asked,
  seen: Rest,
  first: ServerNow,
  userId: string | null = null,
): Promise<Page | typeof NOT_THERE | typeof BAD_CURSOR> {
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const [plan] = await planRows(tx, tx`b.id = ${id} AND ${seen}`, at, userId);
    if (plan === undefined) return { ahead: false as const, page: NOT_THERE };
    if (from === "nowhere") return { ahead: false as const, page: BAD_CURSOR };
    const given = await tx<{ id: string; us: string }[]>`
      SELECT a.campaign_id AS id, ${micros(tx, tx`a.answered_at`)} AS us
      FROM app.buying_plan_answers(${id}, ${pgInstant(at.epochMicroseconds)}) a
      ORDER BY a.answered_at, a.campaign_id COLLATE "C"`;
    const rest =
      from === undefined
        ? given
        : given.filter((one) => BigInt(one.us) > from.us || (BigInt(one.us) === from.us && one.id > from.id));
    const { shown, last } = cut(rest, limit);
    const rows = await campaignRows(tx, tx`c.id = ANY(${shown.map((one) => one.id)})`, at);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const offers = shown.flatMap((one) => byId.get(one.id) ?? []);
    const ended = offers.some((row) => row.ended_us !== null);
    const next = last === undefined ? undefined : placed({ us: BigInt(last.us), id: last.id });
    return { ahead: plan.ahead || ended, page: { plan, offers, total: given.length, next } };
  });
  return "refusal" in answer.page ? answer.page : { ...answer.page, now };
}

/** The offers that answer a plan, for everyone (listBuyingPlanProposals; B33, W04; public). */
export async function listBuyingPlanProposals(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const page = await deps.sql.begin(async (tx) =>
    offersOf(deps, tx, askedIn(request), buyingPlanPublic(tx, tx`b.state`), await deps.clock.sample(tx)),
  );
  if ("refusal" in page) return problem(reply, page.refusal, page.facts);
  return send(reply, 200, "everyone", "BuyingPlanProposalPage", {
    items: page.offers.map((row) => campaignCardOf(row, deps)),
    total: page.total,
    ...(page.next === undefined ? {} : { next_cursor: page.next }),
    server_time: contractInstant(page.now.epochMicroseconds),
  });
}

/**
 * The same offers for someone signed in (listMyBuyingPlanProposals; B34): for whoever is in the plan, whether the shop is
 * in one of their open zones for it (T18); and for everyone, where their own place in the offer stands, however they came
 * to it, until it ends. Nobody else's is ever here (T9, T10).
 */
export async function listMyBuyingPlanProposals(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    const seen = buyingPlanSeenBy(tx, { id: tx`b.id`, state: tx`b.state` }, userId);
    const page = await offersOf(deps, tx, askedIn(request), seen, who.now, userId);
    if ("refusal" in page) return page;
    const places = await placesAt(
      tx,
      tx`r.user_id = ${userId} AND r.ended_at IS NULL AND r.campaign_id = ANY(${page.offers.map((row) => row.id)})`,
      page.now,
    );
    return { page, states: new Map(places.map((place) => [place.campaign_id, stateOf(place)])) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  const { page, states } = answer;
  const mine = page.plan.my_zones?.map((zone) => zone.id);
  return send(reply, 200, "self", "MyBuyingPlanProposalPage", {
    items: page.offers.map((row) => {
      const state = states.get(row.id);
      return {
        campaign: campaignCardOf(row, deps),
        ...(mine === undefined ? {} : { in_my_zones: mine.includes(row.zone_id) }),
        ...(state === undefined || state === "ended" ? {} : { participation_state: state }),
      };
    }),
    total: page.total,
    ...(page.next === undefined ? {} : { next_cursor: page.next }),
    server_time: contractInstant(page.now.epochMicroseconds),
  });
}
