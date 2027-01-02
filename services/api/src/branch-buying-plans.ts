// The Plans d'achat a shop could answer, and its answer (the contract's listBranchBuyingPlans, getBranchBuyingPlan and
// proposeBranchCampaign, and publishBranchCampaign's `buying_plan_id`; M23; spec §7, §8, §13; P02, P07; T1, T6, T7, T9,
// T10, T12, T20, T24, T31, T54, T65, T66, T73; ADR-111, ADR-112; FQ175, FQ185; docs/plans/stage-7-api.md sections 3 to 5
// and 7).
//
// Which plans a branch may read here is the predicate's to say, at each read and again under the locks of an answer
// (./authz/eligibility.ts); any other answers as one that isn't there. The branch reads how many still want the product,
// and where they can collect, all from one statement on one definition (`app.buying_plan_wanting`, 0122): never who, and
// never another shop's offer. It answers with a Plan d'offre of its own, new or running already (./buying-plan-answers.ts).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { buyingPlanPublic } from "./authz/buying-plans.ts";
import type { Stop } from "./authz/campaigns.ts";
import { admittedBuyingPlans, buyingPlanMatches } from "./authz/eligibility.ts";
import { atOneTime } from "./authz/prices.ts";
import { follower, keyless, receiptOf } from "./branch-campaigns.ts";
import { answered, answerWith, lockBuyingPlan } from "./buying-plan-answers.ts";
import { after, cut, newest, placed, placeIn, plansAt, type At } from "./buying-plan-lists.ts";
import { planRows, wantedOf, type PlanRow } from "./buying-plan-view.ts";
import { publisher } from "./campaign-drafts.ts";
import { lockCampaign } from "./campaign-end.ts";
import { campaignRows, sellingThere, type CampaignRow } from "./campaign-view.ts";
import { imagesField, variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { lockGeography, lockSwitches, runCommand, type Outcome, type Refusing } from "./command.ts";
import { micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import { lockVariants } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Storage = Pick<Deps, "storage">;

const NOT_FOUND = { refusal: "NOT_FOUND" } as const;
const instantOf = (now: ServerNow) => pgInstant(now.epochMicroseconds);

interface Zone {
  readonly id: string;
  readonly name: string;
}

/** How many still want a plan's product, and where the branch stands in it, from one statement. */
interface Figures {
  readonly id: string;
  /** The branch's zone. */
  readonly here: string;
  readonly interested: number;
  /** Each of the plan's open zones, in its order: its creator is counted in every one, so none is missing. */
  readonly zones: readonly { readonly zone: Zone; readonly interested: number }[];
  /** The branch's own answer, while that offer is open or about to open. */
  readonly answer_id: string | null;
  readonly answered_us: string | null;
}

/** Those of the plans `ids`, for a branch the predicate admits to them. */
async function figuresOf(tx: Tx, branchId: string, ids: readonly string[], now: ServerNow) {
  const at = instantOf(now);
  const rows = await tx<Figures[]>`
    SELECT p.id, shop.zone_id AS here, wanted.interested, wanted.zones, own.campaign_id AS answer_id,
           ${micros(tx, tx`own.answered_at`)} AS answered_us
    FROM app.branch shop
    JOIN app.buying_plan p ON p.id = ANY(${[...ids]})
    CROSS JOIN LATERAL (
      WITH wanting AS MATERIALIZED (SELECT w.user_id, w.zone_id FROM app.buying_plan_wanting(p.id, ${at}) w)
      SELECT (SELECT pg_catalog.count(DISTINCT w.user_id)::int4 FROM wanting w) AS interested,
             (SELECT COALESCE(pg_catalog.jsonb_agg(
                       pg_catalog.jsonb_build_object('zone', pg_catalog.jsonb_build_object('id', z.id, 'name', z.name),
                                                     'interested', there.people) ORDER BY pz.position), '[]'::jsonb)
              FROM (SELECT w.zone_id, pg_catalog.count(*) AS people FROM wanting w GROUP BY w.zone_id) there
              JOIN app.zone z ON z.id = there.zone_id
              JOIN app.buying_plan_zone pz ON pz.buying_plan_id = p.id AND pz.zone_id = there.zone_id) AS zones
    ) wanted
    LEFT JOIN LATERAL (
      SELECT a.campaign_id, a.answered_at FROM app.buying_plan_answers(p.id, ${at}) a WHERE a.branch_id = shop.id
    ) own ON true
    WHERE shop.id = ${branchId}`;
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * What the plan says to a shop on a line and on its page alike: nothing of who wants it. Undefined once the branch's own
 * zone has closed or moved since the predicate was asked: the plan isn't there any more for it.
 */
function askedOf(row: PlanRow, figures: Figures | undefined, deps: Storage, now: ServerNow) {
  const here = figures?.zones.find(({ zone }) => zone.id === figures.here);
  const ends = fromMicros(row.ends_us);
  if (here === undefined || ends === null) return undefined;
  return {
    ...wantedOf(row, deps, now),
    zone: here.zone,
    interested_here: here.interested,
    ends_at: contractInstant(ends),
  };
}

/**
 * The open plans this branch could answer now (listBranchBuyingPlans; Espace Pro's Accueil, M23), the newest first, then
 * by id (T73), each with how many people who still want it can collect in the branch's zone.
 */
export async function listBranchBuyingPlans(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const { cursor, limit = 20 } = request.query as { cursor?: string; limit?: number };
  const from = cursor === undefined ? undefined : placeIn(cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await follower(deps, tx, request, "branch.buying_plans");
    if ("refusal" in who) return who;
    if (cursor !== undefined && from === undefined)
      return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
    // The newest is the one that ends last (0121).
    const line: At = { at: tx`a.ends_at`, id: tx`a.id` };
    const { rows, now } = await plansAt(
      deps,
      tx,
      (at) => tx`b.id = ANY(ARRAY(
          SELECT a.id::text FROM ${admittedBuyingPlans(tx, branchId, instantOf(at))} a
          WHERE ${from === undefined ? tx`true` : after(tx, line, from)}
          ORDER BY ${newest(tx, line)} LIMIT ${limit + 1}))
        ORDER BY ${newest(tx, { at: tx`b.ends_at`, id: tx`b.id` })}`,
      who.now,
    );
    const { shown, last } = cut(rows, limit);
    const figures = await figuresOf(
      tx,
      branchId,
      shown.map((row) => row.id),
      now,
    );
    return { shown, last, figures, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  const { shown, last, figures, now } = answer;
  return send(reply, 200, "branch", "BranchBuyingPlanPage", {
    items: shown.flatMap((row) => {
      const its = figures.get(row.id);
      const asked = askedOf(row, its, deps, now);
      return asked === undefined ? [] : [{ ...asked, answered: its?.answer_id !== null }];
    }),
    ...(last === undefined ? {} : { next_cursor: placed({ us: BigInt(last.ends_us), id: last.id }) }),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/** What keeps an offer that runs from answering a plan: Mon Bro stopped it or its shop, or its shop has moved (FQ185). */
const HELD: readonly Stop[] = ["stopped", "shop_restricted", "address_changed"];
const mayPropose = (row: CampaignRow): boolean =>
  (row.state === "scheduled" || row.state === "open") && !row.stops.some((stop) => HELD.includes(stop));

interface Match {
  readonly id: string;
  readonly variant_id: string;
  readonly condition: "new" | "used";
  readonly version: VersionJson;
  /** The branch's offer of it that hasn't closed: one at a time (FQ175). */
  readonly campaign: CampaignRow | undefined;
}

/** The branch's products `ids`, by title, then id, each with the offer of it that runs there. */
async function productsOf(tx: Tx, ids: readonly string[], now: ServerNow): Promise<readonly Match[]> {
  const line = { branch: tx`r.branch_id`, variant: tx`r.variant_id`, condition: tx`r.condition` };
  const rows = await tx<(Omit<Match, "campaign"> & { readonly campaign_id: string | null })[]>`
    SELECT r.id, r.variant_id, r.condition, published.version,
           (SELECT c.id FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
            WHERE ${sellingThere(tx, line, now)} LIMIT 1) AS campaign_id
    FROM app.branch_product r
    JOIN LATERAL (${versionOf(tx, tx`r.variant_id`, "published")}) published ON true
    WHERE r.id = ANY(${[...ids]})
    ORDER BY published.version->>'title' COLLATE app.fr, r.id COLLATE "C"`;
  const running = rows.flatMap((row) => row.campaign_id ?? []);
  const offers = running.length === 0 ? [] : await campaignRows(tx, tx`c.id = ANY(${running})`, now);
  return rows.map(({ campaign_id: campaignId, ...row }) => ({
    ...row,
    campaign: offers.find((offer) => offer.id === campaignId),
  }));
}

/** The plan as the branch opens it (the contract's BranchBuyingPlan), or undefined when the predicate doesn't admit it. */
async function pageAt(deps: Storage, tx: Tx, branchId: string, id: string, now: ServerNow) {
  const ids = await buyingPlanMatches(tx, branchId, id, instantOf(now));
  if (ids.length === 0) return { ahead: false };
  const [row] = await planRows(tx, tx`b.id = ${id}`, now);
  const figures = (await figuresOf(tx, branchId, [id], now)).get(id);
  const matches = await productsOf(tx, ids, now);
  const asked = row === undefined ? undefined : askedOf(row, figures, deps, now);
  if (row === undefined || figures === undefined || asked === undefined || matches.length === 0)
    return { ahead: false };
  const { answer_id: answerId } = figures;
  const since = fromMicros(figures.answered_us);
  return {
    ahead: row.ahead,
    view: {
      ...asked,
      ...imagesField(row.product, deps.storage),
      interested: figures.interested,
      zones: figures.zones,
      matches: matches.map(({ id: registrationId, variant_id: variantId, condition, version, campaign }) => ({
        registration_id: registrationId,
        variant: variantCard(variantId, version, deps.storage),
        condition,
        ...(campaign === undefined
          ? {}
          : { campaign: { id: campaign.id, can_answer: answerId === null && mayPropose(campaign) } }),
      })),
      ...(answerId === null || since === null
        ? {}
        : { answer: { campaign_id: answerId, answered_at: contractInstant(since) } }),
      server_time: contractInstant(now.epochMicroseconds),
    },
  };
}

/** « Répondre à un Plan d'achat » (getBranchBuyingPlan; M23). One this branch couldn't answer isn't there (T7, T65). */
export async function getBranchBuyingPlan(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, buying_plan_id: id } = request.params as { branch_id: string; buying_plan_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await follower(deps, tx, request, "branch.buying_plans");
    if ("refusal" in who) return who;
    const { answer: page } = await atOneTime(deps.clock, tx, who.now, (now) => pageAt(deps, tx, branchId, id, now));
    return page.view === undefined ? NOT_FOUND : { view: page.view };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "branch", "BranchBuyingPlan", answer.view);
}

/**
 * « Proposer mon plan en cours » (proposeBranchCampaign; M23; FQ185; ADR-111), under its key (T54): a Plan d'offre of the
 * branch's that runs answers the plan from now, and nothing of it changes (T31). The policy and the predicate; then the
 * locks in T24's order: the zones and the switches, shared, the plan, the offer, then what the predicate reads of the
 * shop, shared; then both again at the clock after them (T1). In turn: a plan this branch can't answer, NOT_FOUND; an
 * offer that isn't the branch's, NOT_FOUND naming it; one of something else, that has closed or is stopped,
 * STATE_CONFLICT naming it; an answer already there, STATE_CONFLICT.
 */
export async function proposeBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const { campaign_id: campaignId } = request.body as { campaign_id: string };
  // Whoever answered may read what their answer said again, for as long as anyone may read the plan.
  const unseen = async (tx: Tx, branchId: string): Promise<Refusing> => {
    const [given] = await tx`
      SELECT 1 FROM app.buying_plan_proposal q
      JOIN app.campaign c ON c.id = q.campaign_id AND c.branch_id = ${branchId}
      JOIN app.buying_plan p ON p.id = q.buying_plan_id AND ${buyingPlanPublic(tx, tx`p.state`)}
      WHERE q.buying_plan_id = ${id} LIMIT 1`;
    if (given !== undefined) return undefined;
    const now = instantOf(await deps.clock.sample(tx));
    return (await buyingPlanMatches(tx, branchId, id, now)).length === 0 ? NOT_FOUND : undefined;
  };
  const receipt = receiptOf(deps, request, "proposeBranchCampaign", unseen);
  if (receipt.key === undefined) return keyless(deps, reply, receipt.mayReplay);
  return runCommand(deps, reply, { ...receipt, key: receipt.key }, async (tx): Promise<Outcome> => {
    const first = await publisher(deps, tx, request, false);
    if ("refusal" in first) return first;
    const { branchId, merchantId } = first;
    if ((await buyingPlanMatches(tx, branchId, id, instantOf(first.now))).length === 0) return NOT_FOUND;
    const facts = { param: "campaign_id" };
    const [its] = await tx<{ variant_id: string }[]>`
      SELECT variant_id FROM app.campaign WHERE id = ${campaignId} AND branch_id = ${branchId}`;
    if (its === undefined) return { refusal: "NOT_FOUND", facts };

    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    await lockBuyingPlan(tx, id);
    await lockCampaign(tx, campaignId);
    await lockVariants(tx, [its.variant_id], "share");
    await tx`
      SELECT 1 FROM app.branch_product WHERE branch_id = ${branchId} AND variant_id = ${its.variant_id}
      ORDER BY id COLLATE "C" FOR SHARE`;
    await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${merchantId} FOR SHARE`;
    await tx`SELECT 1 FROM app.branch WHERE id = ${branchId} FOR SHARE`;
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    const { now } = who;

    const ids = await buyingPlanMatches(tx, branchId, id, instantOf(now));
    if (ids.length === 0) return NOT_FOUND;
    const offer = (await productsOf(tx, ids, now)).find(({ campaign }) => campaign?.id === campaignId)?.campaign;
    if (offer === undefined || !mayPropose(offer)) return { refusal: "STATE_CONFLICT", facts };
    if (await answered(tx, branchId, id, now)) return { refusal: "STATE_CONFLICT" };
    await answerWith(tx, { id, campaignId, branchId, personId: receipt.callerId }, request.id, now);
    const { view } = await pageAt(deps, tx, branchId, id, now);
    // Its family archived this instant, say, which waits for no lock here: nothing is written.
    if (view === undefined) return NOT_FOUND;
    return { ok: { status: 201, audience: "branch", schema: "BranchBuyingPlan", value: view, now } };
  });
}
