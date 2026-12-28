// A shop's Plans d'offre, published, followed and cancelled (the contract's publishBranchCampaign, listBranchCampaigns,
// getBranchCampaign and cancelBranchCampaign; M13, M14, M18; spec §10, §12, §18, §30; T1, T6, T7, T9, T20, T22 to T24,
// T31, T36, T54, T55, T64, T65, T71, T72; A09, CAT-08; FQ136; docs/plans/stage-6-publish.md, stage-6-end.md).
//
// The draft was judged without a lock, while it was still on the shop's phone (./campaign-drafts.ts). Publishing judges
// it again by the same functions under T24's locks, and publishes only what the shop read, named by its hash: then the
// plan's row, its units set aside (./campaign-pool.ts), the job of its close and `campaign.published` are one transaction.
// Nothing changes the terms after it (db/migrations/0080), and it ends once (./campaign-end.ts).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { mayPublish } from "./authz/campaigns.ts";
import { previewOf, publisher, soldBy } from "./campaign-drafts.ts";
import { closeAt, endCampaign, lockCampaign } from "./campaign-end.ts";
import { fillPool } from "./campaign-pool.ts";
import { resultOf } from "./campaign-result.ts";
import { unreadable, type Draft } from "./campaign-terms.ts";
import { branchCampaignOf, branchCardOf, campaignRows, campaignsAt, type CampaignRow } from "./campaign-view.ts";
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

type MayReplay = (tx: Tx) => Promise<Refusing>;

/**
 * What a command on the branch's plans is known by (T54): its caller, its key if it has one, and who may read its answer
 * again: whoever may publish there, once `unseen`, for a command about one plan or one purchase, finds it at the branch
 * (T7).
 */
export function receiptOf(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  unseen?: (tx: Tx, branchId: string) => Promise<Refusing>,
) {
  const actor = request.authenticated?.actor;
  const mayReplay: MayReplay = async (tx) => {
    const who = await publisher(deps, tx, request, false);
    return "refusal" in who ? who : unseen?.(tx, who.branchId);
  };
  return {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId,
    key: idempotencyKey(request.headers["idempotency-key"]),
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
}

/** A command without its key: refused as any other of the caller's, then for the key. */
export async function keyless(deps: Deps, reply: FastifyReply, mayReplay: MayReplay): Promise<FastifyReply> {
  const refused = await deps.sql.begin(mayReplay);
  if (refused) return problem(reply, refused.refusal, refused.facts);
  return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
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
  const receipt = receiptOf(deps, request, "publishBranchCampaign");
  const { key } = receipt;
  if (key === undefined) return keyless(deps, reply, receipt.mayReplay);
  return runCommand(deps, reply, { ...receipt, key }, async (tx): Promise<Outcome> => {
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
    await closeAt(tx, campaignId, terms.closes, now);
    return pageOf(deps, tx, branchId, campaignId, now);
  });
}

/** A command's answer: the plan's page, as the command leaves it. */
async function pageOf(deps: Deps, tx: Tx, branchId: string, campaignId: string, now: ServerNow): Promise<Outcome> {
  const row = await campaignAt(tx, branchId, campaignId, now);
  if (row === undefined) throw new Error("branch-campaigns: a plan went missing in its own transaction");
  return {
    ok: { status: 201, audience: "branch", schema: "BranchCampaign", value: branchCampaignOf(row, deps, now), now },
  };
}

/**
 * Cancels a plan (« Annuler le plan », cancelBranchCampaign; M14; spec §12), under its key (T54), until it's decided:
 * the policy, the plan's lock, the policy again at the clock after it (T1). One already decided or cancelled,
 * STATE_CONFLICT; another branch's, NOT_FOUND, with a key or without (T7). A shop that may publish no more may still
 * cancel. Whoever has a place in it gets back all they paid for the product. Its units go back by a job, and each of its
 * places ends by one (./campaign-end.ts `returnUnits`, `finishPlace`).
 */
export async function cancelBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { campaign_id: id } = request.params as { campaign_id: string };
  const unseen = async (tx: Tx, branchId: string): Promise<Refusing> => {
    const [its] = await tx`SELECT 1 FROM app.campaign WHERE id = ${id} AND branch_id = ${branchId}`;
    return its === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const receipt = receiptOf(deps, request, "cancelBranchCampaign", unseen);
  if (receipt.key === undefined) return keyless(deps, reply, receipt.mayReplay);
  return runCommand(deps, reply, { ...receipt, key: receipt.key }, async (tx): Promise<Outcome> => {
    const first = await publisher(deps, tx, request, false);
    if ("refusal" in first) return first;
    const { branchId } = first;
    const missing = await unseen(tx, branchId);
    if (missing) return missing;
    const plan = await lockCampaign(tx, id);
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    if (plan === undefined || plan.ended) return { refusal: "STATE_CONFLICT" };
    const end = { outcome: "cancelled", cancelledBy: receipt.callerId } as const;
    await endCampaign(tx, { id, branchId }, end, request.id, who.now);
    return pageOf(deps, tx, branchId, id, who.now);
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

/** One plan as its shop follows it (getBranchCampaign; M14, M15). Another branch's answers as one that isn't there (T7). */
export async function getBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, campaign_id: id } = request.params as { branch_id: string; campaign_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await follower(deps, tx, request);
    if ("refusal" in who) return who;
    const { rows, now } = await campaignsAt(
      deps.clock,
      tx,
      who.now,
      () => tx`c.id = ${id} AND c.branch_id = ${branchId}`,
    );
    const [row] = rows;
    if (row === undefined) return { refusal: "NOT_FOUND" } as const;
    return { view: branchCampaignOf(row, deps, now, await resultOf(tx, row, now)) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "branch", "BranchCampaign", answer.view);
}

/** The last plan a page showed: `r` while it ran, `e` once it had ended, then its id. */
const CURSOR = /^([re])\.([A-Za-z0-9_-]{1,64})$/u;

/**
 * The branch's plans (listBranchCampaigns; M14, M18): those still running, the soonest to close first, then id; then those
 * that have ended, the last first, then id. `view` keeps one of the two. A plan's close never moves, nor does its end,
 * so the cursor finds its place even when its plan ended since: none is missed, and one that ended between two pages may
 * be there twice. A cursor that names none of the branch's answers INVALID_REQUEST, whatever it names (T7).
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
      const [, kind, id = ""] = CURSOR.exec(cursor) ?? [];
      const [from] = await tx<{ ended: boolean }[]>`
        SELECT e.campaign_id IS NOT NULL AS ended
        FROM app.campaign c LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
        WHERE c.id = ${id} AND c.branch_id = ${branchId}`;
      if (from === undefined || (kind === "e" && !from.ended)) {
        return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
      }
      const running = tx`(c.closes_at, c.id COLLATE "C") >
        (SELECT f.closes_at, f.id COLLATE "C" FROM app.campaign f WHERE f.id = ${id})`;
      const last = tx`(SELECT f.ended_at FROM app.campaign_end f WHERE f.campaign_id = ${id})`;
      after =
        kind === "r"
          ? tx`(e.campaign_id IS NOT NULL OR ${running})`
          : tx`(e.ended_at < ${last} OR (e.ended_at = ${last} AND c.id COLLATE "C" > ${id} COLLATE "C"))`;
    }
    const kept = view === undefined ? tx`true` : tx`(e.campaign_id IS NOT NULL) = ${view === "ended"}`;
    const { rows, now } = await campaignsAt(
      deps.clock,
      tx,
      who.now,
      () => tx`c.branch_id = ${branchId} AND ${kept} AND ${after}
        ORDER BY e.ended_at DESC NULLS FIRST, CASE WHEN e.campaign_id IS NULL THEN c.closes_at END, c.id COLLATE "C"
        LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => branchCardOf(row, deps)),
        ...(last === undefined ? {} : { next_cursor: `${last.ended_us === null ? "r" : "e"}.${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "branch", "BranchCampaignPage", answer.page);
}
