// A Plan d'offre before it's published (the contract's getBranchCampaignReadiness and previewBranchCampaign; M13; spec
// §10.1, §10.2, §18; T6, T9, T20, T31, T65, T71; FQ131 to FQ133, FQ141; docs/plans/stage-6-api.md section 4).
//
// The draft stays on the shop's phone. Here it's judged (./campaign-terms.ts) against what the branch is now: the
// product it registered, its photo, its free units and its hours. Both are reads: nothing is kept, set aside or told,
// and no lock but the caller's own grants, shared, is taken. The answer's hash names what the shop read; the publication
// judges the same draft again under its locks, by the same functions, and publishes only if the hash hasn't moved.

import { createHash } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { attainable } from "@monbro/domain/money";
import { problem } from "./answers.ts";
import { mayPublish } from "./authz/campaigns.ts";
import { dayPrice } from "./authz/prices.ts";
import { judged, LIMITS, unreadable, type Draft, type Facts, type Problem, type Terms } from "./campaign-terms.ts";
import { tiersOf, upfrontOf } from "./campaign-view.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { mainImage } from "./catalog-images.ts";
import { canonicalJson } from "./command.ts";
import type { Deps } from "./deps.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { pickupOf } from "./reservations.ts";
import { freeOn } from "./reservation-holds.ts";
import { pickupPlace, type Place } from "./reservation-making.ts";
import { send } from "./respond.ts";
import type { Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/**
 * The caller, who may publish plans at the branch the path names (T20), with its shop. `hold` as in ./pro.ts `allowed`:
 * false for a check made before a command's locks.
 */
export async function publisher(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  hold = true,
): Promise<{ readonly branchId: string; readonly merchantId: string; readonly now: ServerNow } | Refused> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const branch = await branchFacts(tx, branchId);
  if (branch === null) return { refusal: "NOT_FOUND" };
  const asked = { action: "branch.capability", branch, capability: "publish_offers" } as const;
  const who = await allowed(deps, tx, request, asked, hold);
  return "refusal" in who ? who : { branchId, merchantId: branch.merchantId, now: who.now };
}

export async function getBranchCampaignReadiness(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    const { allowed: can, eligibility, checkState } = await mayPublish(tx, who.merchantId, deps.partner, who.branchId);
    return {
      view: {
        can_publish: can,
        eligibility,
        ...(checkState === null ? {} : { check_state: checkState }),
        limits: LIMITS,
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "CampaignReadiness", answer.view);
}

/** What a plan would sell, as the branch has it now. */
export interface Sold {
  readonly registrationId: string;
  readonly variantId: string;
  readonly condition: Condition;
  readonly version: VersionJson;
  readonly standing: Facts["product"];
  /** The branch's free units of it, in that condition, with those a reservation past its deadline gives back (T1). */
  readonly free: number;
  /** What the branch sells it for today, new; null when it says no price (T2; FQ175). */
  readonly dayPriceXof: number | null;
}

/**
 * The product a registration of this branch names, or null when it never had one. The branch sells it while the
 * registration is active and the shop hasn't said it's out of it, and the catalogue still has it, in that condition
 * (T64, T65: `app.matching_registrations` asks the same of a registration). One plan at a time sells it there: until the
 * last one closes or is cancelled, there's no other (FQ175). A publication asks under the line's lock, so two at once
 * never both find none.
 */
export async function soldBy(tx: Tx, branchId: string, registrationId: string, now: ServerNow): Promise<Sold | null> {
  const [row] = await tx<
    { variant_id: string; condition: Condition; sold: boolean; planned: boolean; version: VersionJson | null }[]
  >`
    SELECT p.variant_id, p.condition, published.version,
           EXISTS (SELECT FROM app.campaign c
                   WHERE c.branch_id = p.branch_id AND c.variant_id = p.variant_id AND c.condition = p.condition
                     AND c.closes_at > ${pgInstant(now.epochMicroseconds)}
                     AND NOT EXISTS (SELECT FROM app.campaign_end e WHERE e.campaign_id = c.id)) AS planned,
           p.state = 'active' AND p.availability <> 'unavailable' AND e.archived_at IS NULL AND v.status = 'active'
             AS sold
    FROM app.branch_product p
    JOIN app.variant v ON v.id = p.variant_id
    JOIN app.catalog_entry e ON e.id = p.variant_id
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    WHERE p.id = ${registrationId} AND p.branch_id = ${branchId}
  `;
  if (row === undefined) return null;
  if (row.version === null) throw new Error("campaign-drafts: a registered variant without a published version");
  const sold = row.sold && (row.version.conditions ?? []).includes(row.condition);
  const photo = mainImage(row.version) !== null;
  return {
    registrationId,
    variantId: row.variant_id,
    condition: row.condition,
    version: row.version,
    standing: !sold ? "not_sold" : row.planned ? "already_planned" : photo ? "ready" : "no_photo",
    free: await freeOn(tx, { branchId, variantId: row.variant_id, condition: row.condition }, now),
    dayPriceXof: row.condition === "new" ? await dayPrice(tx, branchId, row.variant_id, now) : null,
  };
}

/** The contract's CampaignTermsProblem. */
const problemOf = (found: Problem): Record<string, unknown> => ({
  field: found.field,
  ...(found.row === undefined ? {} : { row: found.row }),
  problem: found.problem,
  ...("least" in found ? { least: found.least } : {}),
  ...("most" in found ? { most: found.most } : {}),
  ...("earliest" in found ? { earliest: contractInstant(found.earliest) } : {}),
  ...("latest" in found ? { latest: contractInstant(found.latest) } : {}),
});

/** « Voici ce que l’acheteur verra. » (the contract's CampaignWillSay). */
function willSay(terms: Terms, place: Place): Record<string, unknown> {
  const { places, maxEach, minimum, tiers } = terms;
  const prices = attainable({ tiers, capacity: places, minimum, allocated: places });
  return {
    places,
    max_each: maxEach,
    minimum,
    warranty_months: terms.warrantyMonths,
    tiers: tiersOf(prices, places, prices[0].price),
    upfront: upfrontOf(terms.model.kind === "deposit" ? "deposit" : "full", terms.upfrontXof),
    closes_at: contractInstant(terms.closes),
    cancel_before: contractInstant(terms.cancelBefore),
    pickup: {
      place: pickupOf(place.address, place.landmark, place.hours),
      from: contractInstant(terms.pickupFrom),
      until: contractInstant(terms.pickupUntil),
    },
    ...(terms.opens === null ? {} : { opens_at: contractInstant(terms.opens) }),
  };
}

/** A draft judged at `now`: the contract's preview, and the terms a publication writes when nothing is wrong. */
export interface Previewed {
  readonly view: Record<string, unknown>;
  readonly terms?: Terms;
  readonly termsHash?: string;
}

/** The most `partner` pays a shop at once, on the network that pays least; null when it names no ceiling (FQ21). */
function mostAtOnce(partner: Deps["partner"]): number | null {
  const named = (partner?.payoutNetworks ?? []).flatMap(({ mostXof }) => (mostXof === null ? [] : [mostXof]));
  return named.length === 0 ? null : Math.min(...named);
}

/**
 * `draft` for `sold` at this branch. The hash covers the product, by its version, its condition and the image shown
 * with it, and everything the preview says of the terms: an address that isn't open to the public names nothing else.
 */
export function previewOf(
  deps: Pick<Deps, "storage" | "partner">,
  draft: Draft,
  sold: Sold,
  place: Place,
  now: ServerNow,
): Previewed {
  const found = judged(draft, {
    now: now.epochMicroseconds,
    hours: place.hours,
    free: sold.free,
    product: sold.standing,
    dayPriceXof: sold.dayPriceXof,
    mostAtOnceXof: mostAtOnce(deps.partner),
  });
  const simulated = deps.partner?.simulated ?? false;
  const view = {
    product: {
      variant: variantCard(sold.variantId, sold.version, deps.storage),
      catalog_version: sold.version.number,
      condition: sold.condition,
    },
    simulated,
    currency: "XOF",
    free_units: sold.free,
    problems: found.problems.map(problemOf),
    ...(found.deposit === undefined ? {} : { deposit: found.deposit }),
    yields: found.yields,
    server_time: contractInstant(now.epochMicroseconds),
  };
  if (found.terms === undefined) return { view };
  const said = willSay(found.terms, place);
  const read = {
    registration_id: sold.registrationId,
    variant_id: sold.variantId,
    catalog_version: sold.version.number,
    condition: sold.condition,
    image_id: mainImage(sold.version)?.id ?? null,
    simulated,
    will_say: said,
  };
  const termsHash = createHash("sha256").update(canonicalJson(read)).digest("hex");
  return { view: { ...view, will_say: said, terms_hash: termsHash }, terms: found.terms, termsHash };
}

export async function previewBranchCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { registration_id: registrationId, terms: draft } = request.body as { registration_id: string; terms: Draft };
  const answer = await deps.sql.begin(async (tx): Promise<{ readonly view: Record<string, unknown> } | Refused> => {
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    const wrong = unreadable(draft);
    if (wrong !== null) return { refusal: "INVALID_REQUEST", facts: { param: `terms.${wrong}` } };
    const sold = await soldBy(tx, who.branchId, registrationId, who.now);
    if (sold === null) return { refusal: "INVALID_REQUEST", facts: { param: "registration_id" } };
    return { view: previewOf(deps, draft, sold, await pickupPlace(tx, who.branchId), who.now).view };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "CampaignPreview", answer.view);
}
