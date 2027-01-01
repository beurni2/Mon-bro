// The Plans d'offre as buyers and guests read them (the contract's listCampaigns, getCampaign, getMyCampaign and
// listMyParticipations, and a shop's plans in getPublicStorefront; B04, B15, B16, B31, W01, W03; spec §10, §30; FQ134,
// FQ143; T1, T7, T9, T10, T16, T18, T19, T28, T37, T66, T72; A14; docs/plans/stage-6-reads.md). ./campaign-view.ts says
// what each one shows.
//
// A plan has a page from its publication, for good, while its shop's page is public (`campaignPublic`): its id is random,
// so knowing it is how one is opened (T7, T16), and there's no draft here to answer for. The lists hold those that take
// buyers now or will, with those that take nobody new, said so and never why (A14).

import { ID_PATTERN } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { campaignPublic, campaignSeenBy } from "./authz/campaigns.ts";
import {
  asAgreed,
  bySoonest,
  campaignCardOf,
  campaignOf,
  campaignRows,
  campaignsAt,
  laterThan,
  takingBuyers,
} from "./campaign-view.ts";
import type { Deps } from "./deps.ts";
import { lastPlace, participationOf, placesAt } from "./participations.ts";
import { allowed } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The contract's ids (a cursor that isn't one is refused, as the path's parameters are). */
const ID = new RegExp(ID_PATTERN, "u");

/** The plans a shop's page lists, at most (the contract's PublicStorefrontView). */
const LISTED = 100;

/**
 * « Bons plans » (listCampaigns; B15, B04; public): the plans of the zones named that take buyers now or will, the
 * soonest to close first, then id (FQ134), the same for everyone. A zone that isn't open, or isn't there, has none. The
 * cursor is the last plan's id: its close never moves, so the next page starts after it even once it has ended. Any
 * other cursor is INVALID_REQUEST.
 */
export async function listCampaigns(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const {
    zone_id: zoneIds,
    cursor,
    limit = 20,
  } = request.query as { zone_id: string[]; cursor?: string; limit?: number };
  const list = await deps.sql.begin(async (tx) => {
    if (cursor !== undefined) {
      const [last] = ID.test(cursor)
        ? await tx`SELECT 1 FROM app.campaign c WHERE c.id = ${cursor} AND ${campaignPublic(tx, tx`c.branch_id`)}`
        : [];
      if (last === undefined) return null;
    }
    return campaignsAt(
      deps.clock,
      tx,
      await deps.clock.sample(tx),
      (now) => tx`shop.zone_id = ANY(${zoneIds}) AND place.active
        AND EXISTS (SELECT FROM app.locality l WHERE l.id = shop.locality_id AND l.active)
        AND ${campaignPublic(tx, tx`c.branch_id`)}
        AND ${takingBuyers(tx, now)} AND ${cursor === undefined ? tx`true` : laterThan(tx, cursor)}
        ORDER BY ${bySoonest(tx)} LIMIT ${limit + 1}`,
    );
  });
  if (list === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const shown = list.rows.slice(0, limit);
  const last = list.rows.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "everyone", "CampaignPage", {
    items: shown.map((row) => campaignCardOf(row, deps)),
    ...(last === undefined ? {} : { next_cursor: last.id }),
    server_time: contractInstant(list.now.epochMicroseconds),
  });
}

/** The plan `id`, if `seen` (a condition on it) lets its reader, as it stands at `first` (`campaignsAt`). */
async function pageOf(deps: Deps, tx: Tx, id: string, seen: postgres.PendingQuery<postgres.Row[]>, first: ServerNow) {
  const { rows, now } = await campaignsAt(deps.clock, tx, first, () => tx`c.id = ${id} AND ${seen}`);
  const [row] = rows;
  return row === undefined ? undefined : { row, now };
}

/** A plan's page (getCampaign; B16, W01; public): one that has ended too (T16). No such plan, NOT_FOUND (T7). */
export async function getCampaign(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { campaign_id: id } = request.params as { campaign_id: string };
  const page = await deps.sql.begin(async (tx) =>
    pageOf(deps, tx, id, campaignPublic(tx, tx`c.branch_id`), await deps.clock.sample(tx)),
  );
  if (page === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "Campaign", campaignOf(page.row, deps, page.now));
}

/**
 * The same plan for someone signed in (getMyCampaign; B16, B20, B21): with whether its shop is outside their zones (T18)
 * and their own place, or the last they had, alone (T9). Whoever has one reads the plan whatever becomes of its shop's
 * page (`campaignSeenBy`), and where they agreed to collect (`asAgreed`).
 */
export async function getMyCampaign(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { campaign_id: id } = request.params as { campaign_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    const seen = campaignSeenBy(tx, { id: tx`c.id`, branch: tx`c.branch_id` }, userId);
    const page = await pageOf(deps, tx, id, seen, who.now);
    if (page === undefined) return { refusal: "NOT_FOUND" as const };
    const place = await lastPlace(tx, id, userId, page.now);
    const [mine] = await tx`SELECT 1 FROM app.buyer_zone WHERE user_id = ${userId} AND zone_id = ${page.row.zone_id}`;
    const agreed = place === null || place.ended_because !== null ? page.row : await asAgreed(tx, page.row, place.id);
    return {
      view: {
        campaign: campaignOf(agreed, deps, page.now),
        ...(place === null ? {} : { participation: participationOf(place) }),
        outside_my_zones: mine === undefined,
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "self", "MyCampaign", answer.view);
}

/**
 * The running plans someone signed in has a place in (listMyParticipations; B04, B15), whatever their zones are now and
 * whatever became of the shop's page: the soonest to close first, then id. The cursor is the last plan's id, one they have
 * or had a place in; any other is INVALID_REQUEST. One that ends while this is read, or whose place does, is left out.
 */
export async function listMyParticipations(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { cursor, limit = 20 } = request.query as { cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const mine = tx`r.user_id = ${who.person.userId}`;
    if (cursor !== undefined) {
      const [last] = ID.test(cursor)
        ? await tx`SELECT 1 FROM app.participation r WHERE r.campaign_id = ${cursor} AND ${mine} LIMIT 1`
        : [];
      if (last === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
    }
    const { rows, now } = await campaignsAt(
      deps.clock,
      tx,
      who.now,
      () => tx`e.campaign_id IS NULL
        AND c.id IN (SELECT r.campaign_id FROM app.participation r WHERE ${mine} AND r.ended_at IS NULL)
        AND ${cursor === undefined ? tx`true` : laterThan(tx, cursor)}
        ORDER BY ${bySoonest(tx)} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const held = await placesAt(
      tx,
      tx`${mine} AND r.ended_at IS NULL AND e.campaign_id IS NULL AND r.campaign_id = ANY(${shown.map((row) => row.id)})`,
      now,
    );
    const places = new Map(held.map((place) => [place.campaign_id, place]));
    return {
      page: {
        items: shown.flatMap((row) => {
          const place = places.get(row.id);
          return place === undefined
            ? []
            : [{ campaign: campaignCardOf(row, deps), participation: participationOf(place) }];
        }),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "self", "MyParticipationPage", answer.page);
}

/**
 * A shop's plans on its public page (B31, W03; FQ143), its page's caller having found it public: those « Bons plans »
 * lists, and where its zone is closed, there too, as plans that take nobody new. `ahead` when one was published after
 * `now` (`campaignsAt`).
 */
export async function storefrontCampaigns(deps: Deps, tx: Tx, branchId: string, now: ServerNow) {
  const rows = await campaignRows(
    tx,
    tx`c.branch_id = ${branchId} AND ${takingBuyers(tx, now)} ORDER BY ${bySoonest(tx)} LIMIT ${LISTED}`,
    now,
  );
  return { cards: rows.map((row) => campaignCardOf(row, deps)), ahead: rows.some((row) => row.ahead) };
}
