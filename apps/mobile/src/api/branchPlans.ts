// A shop's own Plans d'offre (Stage 6, slice 7; M13; spec §10, §18, §30; ux §16; T1, T9, T20, T23, T31, T32, T44, T54;
// docs/plans/stage-6-app-editor.md):
// - `readinessQuery`: whether the branch may publish one, what it lacks, and what a plan may be. The app holds none of
//   these limits itself.
// - `checkPlan`: a draft as typed, checked by the server. It keeps nothing, and sets nothing aside. A read sent as a
//   `POST`, so it takes no key.
// - `publishPlan`, « Publier »: the draft, and the hash of what the shop read of it. One key for every try (T54).
// - `branchPlansQuery`, `branchPlanQuery`: the branch's plans, and one of them (slice 8; M14, M15), with never a buyer (T9),
//   for `publish_offers` or `view_settlements`. `cancelPlan`, « Annuler le plan », and `confirmPlanAddress`, « Confirmer
//   cette adresse » (FQ176), for `publish_offers`.
// Every call names its branch (T20; src/api/cache.ts `NEEDS`), and what it answers is that branch's. A draft and its
// check stay out of the phone's cache (src/api/keys.ts); the draft itself is in secure storage (src/pro/planDrafts.ts).
import { commandHeaders } from "./commands.ts";
import { spotNow, type Spot } from "./pickup.ts";
import { ownCard, type OwnCard } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  atMostEach,
  isBranchCampaign,
  isBranchPlan,
  isBranchPlanPage,
  isCampaignPreview,
  isCampaignReadiness,
  type BranchCampaignBody,
  type BranchCampaignPageBody,
  type CampaignPreviewBody,
  type CampaignPublicationBody,
  type CampaignReadinessBody,
  type CampaignTermsBody,
} from "./shapes.ts";

/** What a shop decides of a plan, as typed: anything may be missing. */
export type PlanTerms = CampaignTermsBody;
export type PlanLimits = {
  /** The most pieces one buyer may take, whatever the plan's (ADR-095). */
  maxEach: number;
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
  /** The most pieces one buyer may take. */
  each: number;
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
        maxEach: limits.max_each,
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
    each: will_say.max_each,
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

/** One of the branch's plans, as its line in Produits has it. */
export type ShopPlanCard = {
  id: string;
  state: BranchCampaignBody["state"];
  simulated: boolean;
  card: OwnCard;
  condition: "new" | "used";
  /** Pieces paid, being paid and free: three figures, never one for another (T37). */
  confirmed: number;
  beingPaid: number;
  free: number;
  places: number;
  /** The most pieces one buyer may take (ADR-095). */
  maxEach: number;
  /** The fewest pieces it needs: 1, but for one published before ADR-098. */
  minimum: number;
  /** « Prix provisoire »; null once it's decided or cancelled. */
  price: number | null;
  maximum: number;
  /** « Prix final »: of a plan that succeeded, alone (T36). */
  finalPrice: number | null;
  opensAt: string;
  closesAt: string;
  /** Why it takes nobody new; a later version's word among them. */
  stops: string[];
};
/** What a plan that succeeded brings, as of the read: what ended without a sale is in no amount. */
export type PlanResult = {
  /** The pieces its count decided it by, and the buyers who have them. What follows is counted by buyer. */
  pieces: number;
  buyers: number;
  online: number;
  /** « À encaisser au comptoir », now. */
  left: number;
  toHandOver: number;
  handedOver: number;
  late: number;
  onHold: number;
  ended: number;
};
export type ShopPlan = ShopPlanCard & {
  registration: string;
  warrantyMonths: number;
  tiers: { from: number; price: number }[];
  upfront: { kind: "deposit" | "full"; amount: number; fees: number };
  pickup: { from: string; until: string };
  /** Its branch's address now: the one new buyers wait for the shop to confirm, when `stops` says so (FQ176). */
  spot: Spot;
  next: { missing: number; price: number } | null;
  /** About when the price should be known (FQ137). */
  resultAt: string;
  /** What cancelling now gives back, together; null once it can't be. */
  ifCancelled: { buyers: number; back: number } | null;
  /** What goes back, and to how many buyers, for one that stopped. */
  back: { buyers: number; back: number } | null;
  result: PlanResult | null;
  /** Why Mon Bro stopped new places, in its own words to the shop: said once it's over too. */
  stoppedWhy: string | null;
  /** `why`: Mon Bro's words to the shop, when it's the one that cancelled. */
  cancelled: { at: string; byShop: boolean; why: string | null } | null;
  serverTime: string;
};

function planCardOf(body: BranchCampaignPageBody["items"][number]): ShopPlanCard {
  return {
    id: body.id,
    state: body.state,
    simulated: body.simulated,
    card: ownCard(body.product.variant),
    condition: body.product.condition,
    confirmed: body.confirmed,
    beingPaid: body.being_paid,
    free: body.free,
    places: body.places,
    maxEach: atMostEach(body),
    minimum: body.minimum,
    price: body.provisional_xof ?? null,
    maximum: body.maximum_xof,
    finalPrice: body.final_xof ?? null,
    opensAt: body.opens_at,
    closesAt: body.closes_at,
    stops: [...body.stops],
  };
}

/** A cancellation's answer from before ADR-095 doesn't count the buyers: they had one piece each. */
const backOf = ({ back_xof, back_buyers, upfront }: BranchCampaignBody): ShopPlan["back"] =>
  back_xof === undefined ? null : { buyers: back_buyers ?? back_xof / upfront.amount_xof, back: back_xof };

function shopPlanOf(body: BranchCampaignBody): ShopPlan {
  const { upfront, pickup, next, if_cancelled: ifCancelled, result, stopped, cancelled } = body;
  return {
    ...planCardOf(body),
    registration: body.registration_id,
    warrantyMonths: body.warranty_months,
    tiers: body.tiers.map(({ from, unit_xof: price }) => ({ from, price })),
    upfront: { kind: upfront.kind, amount: upfront.amount_xof, fees: upfront.fees_xof },
    pickup: { from: pickup.from, until: pickup.until },
    spot: spotNow(pickup.place),
    next: next ? { missing: next.missing, price: next.unit_xof } : null,
    resultAt: body.result_expected_at,
    ifCancelled: ifCancelled ? { buyers: ifCancelled.buyers, back: ifCancelled.back_xof } : null,
    back: backOf(body),
    result: result
      ? {
          pieces: result.pieces,
          buyers: result.buyers,
          online: result.online_xof,
          left: result.left_to_collect_xof,
          toHandOver: result.to_hand_over,
          handedOver: result.handed_over,
          late: result.late,
          onHold: result.on_hold,
          ended: result.ended,
        }
      : null,
    stoppedWhy: stopped?.reason ?? null,
    cancelled: cancelled ? { at: cancelled.at, byShop: cancelled.by === "shop", why: cancelled.reason ?? null } : null,
    serverTime: body.server_time,
  };
}

/** The most pages read of the branch's plans. */
const MOST_PAGES = 10;
export type ShopPlans = { items: ShopPlanCard[]; serverTime: string };

/** `GET /v1/branches/{branch_id}/campaigns`: every one, in the server's order, those not decided yet first. A server
 * that has no such list has no plan to show: none is answered, since a list that fails as missing would empty all
 * that's read of the branch (src/api/cache.ts `forget`); whether it's gone, Espace Pro's context says. */
export const branchPlansQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopPlans>> => {
  try {
    return await everyPlan(send, branchId);
  } catch (error) {
    if (isMissing(error)) return { data: { items: [], serverTime: "" }, at: null };
    throw error;
  }
};

async function everyPlan(send: Send, branchId: string): Promise<Fetched<ShopPlans>> {
  const items = new Map<string, ShopPlanCard>();
  let cursor: string | undefined;
  let at: string | null = null;
  let serverTime = "";
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchCampaignPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/campaigns",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchPlanPage,
    );
    at ??= answer.at;
    serverTime ||= answer.data.server_time;
    for (const one of answer.data.items) if (!items.has(one.id)) items.set(one.id, planCardOf(one));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items: [...items.values()], serverTime }, at };
}

/** The plan asked for: another is taken as no answer. */
function ownPlan(body: BranchCampaignBody, planId: string): ShopPlan {
  if (body.id !== planId) throw new FailureError({ kind: "unavailable" });
  return shopPlanOf(body);
}

/** `GET /v1/branches/{branch_id}/campaigns/{campaign_id}`; null when the branch has none by that id (T7). */
export const branchPlanQuery =
  (send: Send, branchId: string, planId: string) => async (): Promise<Fetched<ShopPlan | null>> => {
    try {
      const { data, at } = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/branches/{branch_id}/campaigns/{campaign_id}",
          params: { branch_id: branchId, campaign_id: planId },
        },
        isBranchPlan,
      );
      return { data: ownPlan(data, planId), at };
    } catch (error) {
      if (isMissing(error)) return { data: null, at: null };
      throw error;
    }
  };

/** `POST …/{campaign_id}/address`, idempotent: the plan, whose new buyers collect at `address`, its branch's as read. */
export async function confirmPlanAddress(
  send: Send,
  key: string,
  branchId: string,
  planId: string,
  address: string,
): Promise<Fetched<ShopPlan>> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/campaigns/{campaign_id}/address",
      params: { branch_id: branchId, campaign_id: planId },
      body: { address },
      headers: commandHeaders(key),
    },
    isBranchPlan,
  );
  return { data: ownPlan(data, planId), at };
}

/** `POST …/{campaign_id}/cancellation`, idempotent: the plan as it's cancelled. */
export async function cancelPlan(
  send: Send,
  key: string,
  branchId: string,
  planId: string,
): Promise<Fetched<ShopPlan>> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/campaigns/{campaign_id}/cancellation",
      params: { branch_id: branchId, campaign_id: planId },
      headers: commandHeaders(key),
    },
    isBranchPlan,
  );
  return { data: ownPlan(data, planId), at };
}
