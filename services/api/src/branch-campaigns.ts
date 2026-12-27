// A shop's Plans d'offre, published and followed (the contract's publishBranchCampaign, listBranchCampaigns and
// getBranchCampaign; M13, M14, M18; spec §10, §18, §30; T1, T6, T7, T9, T20, T22 to T24, T31, T54, T55, T64, T65, T71,
// T72; A09, CAT-08; FQ136; docs/plans/stage-6-publish.md).
//
// The draft was judged without a lock, while it was still on the shop's phone (./campaign-drafts.ts). Publishing judges
// it again by the same functions under T24's locks, and publishes only what the shop read, named by its hash: then the
// plan's row, its units set aside (./campaign-pool.ts) and `campaign.published` are one transaction. Nothing changes the
// terms after it (db/migrations/0080).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { mayPublish } from "./authz/campaigns.ts";
import { previewOf, publisher, soldBy } from "./campaign-drafts.ts";
import { fillPool } from "./campaign-pool.ts";
import { unreadable, type Draft } from "./campaign-terms.ts";
import { branchCampaignOf, branchCardOf, campaignRows, type CampaignRow } from "./campaign-view.ts";
import {
  idempotencyKey,
  lockGeography,
  lockSwitches,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { releaseLapsed } from "./reservation-holds.ts";
import { pickupPlace } from "./reservation-making.ts";
import { send } from "./respond.ts";
import { lockLine, lockVariants, type Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

interface Publication {
  readonly registration_id: string;
  readonly terms: Draft;
  readonly terms_hash: string;
}

/** The product a registration of this branch names now, which a merge moves to the one kept (T64). */
async function registered(
  tx: Tx,
  branchId: string,
  registrationId: string,
): Promise<{ readonly variantId: string; readonly condition: Condition } | undefined> {
  const [row] = await tx<{ variantId: string; condition: Condition }[]>`
    SELECT variant_id AS "variantId", condition FROM app.branch_product
    WHERE id = ${registrationId} AND branch_id = ${branchId}
  `;
  return row;
}

/** One plan of the branch's, as it stands at `now`. */
async function campaignAt(tx: Tx, branchId: string, id: string, now: ServerNow): Promise<CampaignRow | undefined> {
  const [row] = await campaignRows(tx, tx`c.id = ${id} AND c.branch_id = ${branchId}`, now);
  return row;
}

/**
 * Publishes a plan (« Publier »), under its key (T54). The policy; then the locks in T24's order: the zones and the
 * switches, shared, whose locks come before any row's; the product, whose lock holds its version too (ADR-051), its
 * registration, its line, its photo, the shop's file and its address; then the policy again, at the clock after them
 * (T1). Nothing the plan is published from moves until it's written, but the shop's payout account: a change of it
 * counts as made just after, and holds the shop's payouts by itself (FQ129). In turn: a shop or an address that may not publish, STATE_CONFLICT;
 * fewer free units than places, with those of lapsed reservations given back, STOCK_CONFLICT (A09); terms with any
 * other problem, or that no longer say what the hash names, PREVIEW_STALE.
 */
export async function publishBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { registration_id: registrationId, terms: draft, terms_hash: read } = request.body as Publication;
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const who = await publisher(deps, tx, request, false);
    return "refusal" in who ? who : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "publishBranchCampaign",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await publisher(deps, tx, request, false);
    if ("refusal" in first) return first;
    const { branchId, merchantId } = first;
    const wrong = unreadable(draft);
    if (wrong !== null) return { refusal: "INVALID_REQUEST", facts: { param: `terms.${wrong}` } };
    const sells = await registered(tx, branchId, registrationId);
    if (sells === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "registration_id" } };

    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const product = (await lockVariants(tx, [sells.variantId], "share")).get(sells.variantId);
    await tx`SELECT 1 FROM app.branch_product WHERE id = ${registrationId} FOR SHARE`;
    const locked = await lockLine(tx, { branchId, ...sells });
    const photo = (await soldBy(tx, branchId, registrationId, first.now))?.version.shown_image?.id;
    if (photo !== undefined) await tx`SELECT 1 FROM app.catalog_image WHERE id = ${photo} FOR SHARE`;
    await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${merchantId} FOR SHARE`;
    await tx`SELECT 1 FROM app.branch WHERE id = ${branchId} FOR SHARE`;
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    const { now } = who;

    if (!(await mayPublish(tx, merchantId, deps.partner, branchId)).allowed) return { refusal: "STATE_CONFLICT" };
    const sold = await soldBy(tx, branchId, registrationId, now);
    // Merged while this waited: its units are on another line, and the shop read another product (T64). Its registration
    // names the product kept, or none at all when the shop sold both.
    if (product?.status === "merged" || sold?.variantId !== sells.variantId) return { refusal: "PREVIEW_STALE" };
    const line = await releaseLapsed(tx, locked, now);
    if (draft.places !== undefined && draft.places > line.free) {
      return { refusal: "STOCK_CONFLICT", facts: { available: line.free } };
    }
    const place = await pickupPlace(tx, branchId);
    const { terms, termsHash } = previewOf(deps, draft, { ...sold, free: line.free }, place, now);
    // A photo taken down while this waited has none in its place, or one this doesn't hold (T71).
    const shown = sold.version.shown_image?.id;
    if (terms === undefined || termsHash !== read || shown === undefined || shown !== photo)
      return { refusal: "PREVIEW_STALE" };

    const campaignId = newId("pl");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.campaign ${tx({
        id: campaignId,
        merchant_id: merchantId,
        branch_id: branchId,
        registration_id: registrationId,
        variant_id: sold.variantId,
        catalog_version: sold.version.number,
        condition: sold.condition,
        image_id: shown,
        simulated: deps.partner?.simulated ?? false,
        places: terms.places,
        minimum: terms.minimum,
        warranty_months: terms.warrantyMonths,
        tiers: tx.json(terms.tiers.map(({ threshold, price }) => ({ threshold, price }))),
        upfront: terms.model.kind === "deposit" ? "deposit" : "full",
        upfront_xof: terms.upfrontXof,
        opens_at: pgInstant(terms.opens ?? now.epochMicroseconds),
        closes_at: pgInstant(terms.closes),
        cancel_before: pgInstant(terms.cancelBefore),
        pickup_from: pgInstant(terms.pickupFrom),
        pickup_until: pgInstant(terms.pickupUntil),
        pickup_address: place.address,
        pickup_landmark: place.landmark,
        pickup_hours: tx.json(place.hours),
        terms_hash: termsHash,
        published_by: receipt.callerId,
        published_at: at,
      })}
    `;
    const filled = await fillPool(
      tx,
      line,
      { campaignId, personId: receipt.callerId, units: terms.places },
      { key, requestId: request.id, now },
    );
    if ("refusal" in filled) throw new Error("branch-campaigns: free units counted under the line's lock went missing");
    await outbox(tx, {
      type: "campaign.published",
      aggregateType: "campaign",
      aggregateId: campaignId,
      aggregateVersion: 1,
      requestId: request.id,
      now,
      payload: { branch_id: branchId },
    });
    const row = await campaignAt(tx, branchId, campaignId, now);
    if (row === undefined) throw new Error("branch-campaigns: a plan went missing in its own transaction");
    return {
      ok: { status: 201, audience: "branch", schema: "BranchCampaign", value: branchCampaignOf(row, deps, now), now },
    };
  });
}

/** Whoever follows the plans of the branch the path names (T20): FORBIDDEN to its other staff, NOT_FOUND to anyone else. */
async function follower(deps: Deps, tx: Tx, request: FastifyRequest): Promise<{ readonly now: ServerNow } | Refused> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  return allowed(deps, tx, request, { action: "branch.campaigns", branch }, false);
}

/** One plan as its shop follows it (getBranchCampaign; M14). Another branch's answers as one that isn't there (T7). */
export async function getBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, campaign_id: id } = request.params as { branch_id: string; campaign_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await follower(deps, tx, request);
    if ("refusal" in who) return who;
    const row = await campaignAt(tx, branchId, id, who.now);
    if (row === undefined) return { refusal: "NOT_FOUND" } as const;
    return { view: branchCampaignOf(row, deps, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "branch", "BranchCampaign", answer.view);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/**
 * The branch's plans (listBranchCampaigns; M14, M18): those not decided yet, the soonest to close first, then id. None
 * is decided or cancelled yet (`api/st6-end`), so `ended` has none. The cursor is the last plan shown; one that names
 * none of the branch's answers INVALID_REQUEST, whatever it names (T7).
 */
export async function listBranchCampaigns(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const { view, cursor, limit = 20 } = request.query as { view?: "running" | "ended"; cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await follower(deps, tx, request);
    if ("refusal" in who) return who;
    let after = tx`true`;
    if (cursor !== undefined) {
      const [from] = ID.test(cursor)
        ? await tx`SELECT 1 FROM app.campaign WHERE id = ${cursor} AND branch_id = ${branchId}`
        : [];
      if (from === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
      after = tx`(c.closes_at, c.id COLLATE "C") > (SELECT f.closes_at, f.id COLLATE "C" FROM app.campaign f WHERE f.id = ${cursor})`;
    }
    const rows = await campaignRows(
      tx,
      tx`c.branch_id = ${branchId} AND ${view !== "ended"} AND ${after}
         ORDER BY c.closes_at, c.id COLLATE "C" LIMIT ${limit + 1}`,
      who.now,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => branchCardOf(row, deps)),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "branch", "BranchCampaignPage", answer.page);
}
