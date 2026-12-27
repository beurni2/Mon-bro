// A shop's own Plans d'offre (Stage 6, slice 7; M13; spec §10, §18, §30; ux §16; T1, T9, T20, T23, T31, T32, T44, T54;
// docs/plans/stage-6-app-editor.md):
// - `readinessQuery`: whether the branch may publish one, what it lacks, and what a plan may be. The app holds none of
//   these limits itself.
// - `checkPlan`: a draft as typed, checked by the server. It keeps nothing, and sets nothing aside. A read sent as a
//   `POST`, so it takes no key.
// - `publishPlan`, « Publier »: the draft, and the hash of what the shop read of it. One key for every try (T54).
// Every call names its branch (T20), and only for `publish_offers` there (src/api/cache.ts `NEEDS`). A draft and its
// check stay out of the phone's cache (src/api/keys.ts); the draft itself is in secure storage (src/pro/planDrafts.ts).
import { commandHeaders } from "./commands.ts";
import { ownCard, type OwnCard } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranchCampaign,
  isCampaignPreview,
  isCampaignReadiness,
  type CampaignPreviewBody,
  type CampaignPublicationBody,
  type CampaignReadinessBody,
  type CampaignTermsBody,
} from "./shapes.ts";

/** What a shop decides of a plan, as typed: anything may be missing. */
export type PlanTerms = CampaignTermsBody;
export type PlanLimits = {
  tiersMin: number;
  tiersMax: number;
  runsDaysMin: number;
  runsDaysMax: number;
  pickupWithinDays: number;
  pickupDaysMin: number;
  pickupDaysMax: number;
  pickupDaysUsual: number;
};
export type PlanReadiness = {
  ready: boolean;
  /** Why it isn't: `address` waits for its own check (FQ146), `suspended`, or `checks`, with what's `missing`. */
  waits: "address" | "suspended" | "checks" | null;
  missing: CampaignReadinessBody["eligibility"]["missing"];
  limits: PlanLimits;
  serverTime: string;
};
/** One thing to correct. `field` and `problem` may be a later version's. */
export type PlanProblem = {
  field: string;
  /** Which price, from 1; null for the field as a whole. */
  row: number | null;
  problem: string;
  least: number | null;
  most: number | null;
  earliest: string | null;
  latest: string | null;
};
/** What buyers will read, and what the shop gets at its lowest price. */
export type PlanEdition = {
  hash: string;
  places: number;
  minimum: number;
  warrantyMonths: number;
  highest: number;
  lowest: number;
  upfront: { kind: "deposit" | "full"; amount: number; fees: number };
  closesAt: string;
  cancelBefore: string;
  pickup: { from: string; until: string };
  /** At the lowest price: what the partner pays out for a piece, and what the counter collects (spec §10.2). */
  online: number;
  counter: number;
};
export type PlanCheck = {
  /** The terms this answer is about. */
  terms: PlanTerms;
  card: OwnCard;
  condition: "new" | "used";
  simulated: boolean;
  /** « 38 libres en stock ». */
  free: number;
  problems: PlanProblem[];
  deposit: { least: number; most: number; step: number } | null;
  /** Null as long as something is to correct. */
  edition: PlanEdition | null;
  serverTime: string;
};
export type PublishedPlan = { id: string; title: string; places: number; closesAt: string; serverTime: string };

/** Two sides may say it can't: the shop's own as a whole, or this address's check, which comes first when the shop lacks
 * nothing. */
function waitsOf({ can_publish, eligibility }: CampaignReadinessBody): PlanReadiness["waits"] {
  if (can_publish) return null;
  if (eligibility.status === "suspended") return "suspended";
  return eligibility.status === "eligible" ? "address" : "checks";
}

const isMissing = (error: unknown) => error instanceof FailureError && error.failure.kind === "missing";

/** `GET /v1/branches/{branch_id}/campaign-readiness`. */
export const readinessQuery = (send: Send, branchId: string) => async (): Promise<Fetched<PlanReadiness>> => {
  const { data, at } = await fetched(
    send,
    { method: "GET", path: "/v1/branches/{branch_id}/campaign-readiness", params: { branch_id: branchId } },
    isCampaignReadiness,
  ).catch((error: unknown) => {
    // A server that doesn't have it yet: the service isn't there, and all that's read of the branch stays
    // (src/api/cache.ts `forget`). A branch that's gone, its products say.
    throw isMissing(error) ? new FailureError({ kind: "unavailable" }) : error;
  });
  const { limits } = data;
  return {
    data: {
      ready: data.can_publish,
      waits: waitsOf(data),
      missing: [...data.eligibility.missing],
      limits: {
        tiersMin: limits.tiers_min,
        tiersMax: limits.tiers_max,
        runsDaysMin: limits.runs_days_min,
        runsDaysMax: limits.runs_days_max,
        pickupWithinDays: limits.pickup_within_days,
        pickupDaysMin: limits.pickup_days_min,
        pickupDaysMax: limits.pickup_days_max,
        pickupDaysUsual: limits.pickup_days_usual,
      },
      serverTime: data.server_time,
    },
    at,
  };
};

function editionOf({ will_say, terms_hash, yields }: CampaignPreviewBody): PlanEdition | null {
  const lowest = yields.at(-1);
  const highest = will_say?.tiers[0];
  if (!will_say || !terms_hash || !lowest || !highest || lowest.unit_xof !== will_say.tiers.at(-1)?.unit_xof)
    return null;
  return {
    hash: terms_hash,
    places: will_say.places,
    minimum: will_say.minimum,
    warrantyMonths: will_say.warranty_months,
    highest: highest.unit_xof,
    lowest: lowest.unit_xof,
    upfront: {
      kind: will_say.upfront.kind,
      amount: will_say.upfront.amount_xof,
      fees: will_say.upfront.fees_xof,
    },
    closesAt: will_say.closes_at,
    cancelBefore: will_say.cancel_before,
    pickup: { from: will_say.pickup.from, until: will_say.pickup.until },
    online: lowest.online_xof,
    counter: lowest.counter_xof,
  };
}

/** `POST /v1/branches/{branch_id}/campaign-previews`. */
export async function checkPlan(
  send: Send,
  branchId: string,
  registration: string,
  terms: PlanTerms,
): Promise<Fetched<PlanCheck>> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/campaign-previews",
      params: { branch_id: branchId },
      body: { registration_id: registration, terms },
    },
    isCampaignPreview,
  );
  const edition = editionOf(data);
  // Nothing wrong, and no edition that holds together: an answer the shop couldn't publish from.
  if (data.problems.length === 0 && edition === null) throw new FailureError({ kind: "unavailable" });
  return {
    data: {
      terms,
      card: ownCard(data.product.variant),
      condition: data.product.condition,
      simulated: data.simulated,
      free: data.free_units,
      problems: data.problems.map((one) => ({
        field: one.field,
        row: one.row ?? null,
        problem: one.problem,
        least: one.least ?? null,
        most: one.most ?? null,
        earliest: one.earliest ?? null,
        latest: one.latest ?? null,
      })),
      deposit: data.deposit
        ? { least: data.deposit.least_xof, most: data.deposit.most_xof, step: data.deposit.step_xof }
        : null,
      edition,
      serverTime: data.server_time,
    },
    at,
  };
}

/** `POST /v1/branches/{branch_id}/campaigns`, idempotent. */
export async function publishPlan(
  send: Send,
  key: string,
  branchId: string,
  body: CampaignPublicationBody,
): Promise<Fetched<PublishedPlan>> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/campaigns",
      params: { branch_id: branchId },
      body,
      headers: commandHeaders(key),
    },
    isBranchCampaign,
  );
  return {
    data: {
      id: data.id,
      title: data.product.variant.title,
      places: data.places,
      closesAt: data.closes_at,
      serverTime: data.server_time,
    },
    at,
  };
}
