// W01's model (spec §10 to §13, §21; ux §21; T7, T9, T16, T28, T31, T36, T37): what a Plan d'offre's public
// page shows, picked one by one from `getCampaign`'s answer and checked. An answer that breaks the contract,
// or whose prices disagree with each other, shows "Service indisponible" rather than a false price. Every
// amount and every count is the server's (T38): nothing here adds, subtracts or works one out.
import type { Campaign, CampaignSummary, CampaignTier, CatalogVariantSummary } from "@monbro/contracts";
import type { Static } from "typebox";

import { field, isInstant, isPublicId, isSize, microseconds, record, refName, words, type Fields } from "./answer.ts";
import { packWords, productPhotoOf, states, type ProductPhoto } from "./product.ts";

type PlanBody = Static<typeof Campaign>;
type SummaryBody = Static<typeof CampaignSummary>;
type TierBody = Static<typeof CampaignTier>;
type UpfrontBody = PlanBody["upfront"];
type ProductBody = PlanBody["product"];
type VariantBody = Static<typeof CatalogVariantSummary>;
type ShopBody = PlanBody["shop"];
type PickupBody = PlanBody["pickup"];

/** One price of the ladder: what everyone pays for a piece, from that many reserved to that many (T31, ADR-095). */
export interface PlanStep {
  readonly from: number;
  readonly to: number;
  readonly priceXof: number;
  readonly current: boolean;
}

export const PLAN_STATES = ["scheduled", "open", "verifying", "successful", "unsuccessful", "cancelled"] as const;
export type PlanState = (typeof PLAN_STATES)[number];

export const CONDITIONS = ["new", "used"] as const;
export type Condition = (typeof CONDITIONS)[number];

export interface Plan {
  readonly serverTime: string;
  /** The simulated partner's money: always said (T44). */
  readonly simulated: boolean;
  readonly title: string;
  /** "sac de 25 kg", where the title doesn't state it (T4). */
  readonly pack: string | null;
  /** One to five, the main one first (ADR-084); none where the catalog's can't be shown. */
  readonly photos: readonly ProductPhoto[];
  readonly condition: Condition;
  /** Null for none. */
  readonly warrantyMonths: number | null;
  readonly shop: { readonly publicId: string; readonly name: string; readonly zone: string };
  readonly state: PlanState;
  /** Why nobody new can take part now, when the plan is open: no free place, which may come back (T37), or
   * anything else, never said which (A14). */
  readonly closedToNew: "full" | "stopped" | null;
  /** The pieces reserved, out of the plan's: a buyer of two counts for two (ADR-095). */
  readonly confirmed: number;
  readonly places: number;
  /** 1 for a new plan, which then never speaks of one: only a plan published before ADR-095 may ask for more. */
  readonly minimum: number;
  /** The most pieces one buyer may take, where it's more than one: null for one each. */
  readonly maxEach: number | null;
  /** From the highest price to the lowest. */
  readonly steps: readonly PlanStep[];
  /** The most anyone pays, and the least: the first step's price and the last one's. */
  readonly maximumXof: number;
  readonly lowestXof: number;
  /** « Prix de départ », the shop's price without the plan: shown for comparison, never to pay. Null for none. */
  readonly startingXof: number | null;
  /** Before the decision, the price for the payments confirmed now (T28, T37); after a success, the final
   * one (T36); null for a plan that failed or was cancelled, which has none. */
  readonly priceXof: number | null;
  readonly next: { readonly missing: number; readonly priceXof: number } | null;
  /** For one piece, as every price here: a buyer of several pays it for each. */
  readonly payment: {
    readonly kind: "deposit" | "full";
    readonly nowXof: number;
    readonly feesXof: number;
    /** Both: what the partner asks for one piece. The fees are paid once, whatever the pieces. */
    readonly totalXof: number;
    /** The most that can be left to pay at pickup; null once the plan is decided. */
    readonly leftAtMostXof: number | null;
  };
  readonly opensAt: string;
  readonly closesAt: string;
  /** Until when a buyer may leave: the close, or earlier. */
  readonly cancelBefore: string;
  readonly priceExpectedAt: string;
  readonly decidedAt: string | null;
  readonly pickup: {
    readonly address: string | null;
    readonly landmark: string | null;
    readonly from: string;
    readonly until: string;
  };
}

const oneOf = <T extends string>(all: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (all as readonly string[]).includes(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** The plan's states before its decision, when its price can still move. */
export const isRunning = (state: PlanState): boolean =>
  state === "scheduled" || state === "open" || state === "verifying";

/** Whether someone can take part now: the page invites only then. */
export const takesPeople = (plan: Plan): boolean => plan.state === "open" && plan.closedToNew === null;

/** What's said of a plan that ended without a price. One that asks for no minimum missed none: nobody reserved. */
export const endedKey = ({ state, minimum }: Pick<Plan, "state" | "minimum">) =>
  state === "cancelled" ? "plan.cancelled" : minimum === 1 ? "plan.ended" : "plan.failed";

function stepOf(value: unknown): PlanStep | null {
  const tier = record(value);
  if (tier === null) return null;
  const read = (key: Extract<keyof TierBody, string>) => field(tier, key);
  const from = read("from");
  const to = read("to");
  const priceXof = read("unit_xof");
  const current = read("current");
  if (!isSize(from) || !isSize(to) || !isSize(priceXof) || typeof current !== "boolean") return null;
  return { from, to, priceXof, current };
}

/** The whole ladder, from the plan's minimum to the last place, each price lower than the one before (T31), or
 * null. A plan paid in full that was published before ADR-085 keeps its terms: its first price is from 1. */
function stepsOf(value: unknown, places: number, minimum: number): readonly PlanStep[] | null {
  if (!Array.isArray(value)) return null;
  const steps = value.map(stepOf).filter((one): one is PlanStep => one !== null);
  const [first] = steps;
  const last = steps.at(-1);
  if (first === undefined || last === undefined || steps.length !== value.length) return null;
  if (
    (first.from !== minimum && first.from !== 1) ||
    last.to !== places ||
    steps.filter((one) => one.current).length > 1
  )
    return null;
  const follows = steps.every((one, index) => {
    const before = steps[index - 1];
    return (
      one.to >= one.from && (before === undefined || (one.from === before.to + 1 && one.priceXof < before.priceXof))
    );
  });
  return follows ? steps : null;
}

/** The plan's price where its state gives one, said the same by the ladder; undefined when the answer
 * contradicts itself. */
function priceOf(plan: Fields, state: PlanState, steps: readonly PlanStep[]): number | null | undefined {
  const read = (key: Extract<keyof PlanBody, string>) => field(plan, key);
  const provisional = read("provisional_xof");
  const final = read("final_xof");
  const said = isRunning(state) ? provisional : state === "successful" ? final : null;
  const other = isRunning(state) ? final : provisional;
  if (other !== undefined || (said === null && final !== undefined)) return undefined;
  if (said === null) return null;
  const current = steps.find((one) => one.current);
  return isSize(said) && current?.priceXof === said ? said : undefined;
}

/** « Encore 3 pièces pour passer à… », or null at the last price and once nobody can join; undefined when it
 * isn't the ladder's next step, or an open plan leaves it out. */
function nextOf(
  value: unknown,
  steps: readonly PlanStep[],
  confirmed: number,
  open: boolean,
): Plan["next"] | undefined {
  if (value === undefined) return open && steps.at(-1)?.current === false ? undefined : null;
  const next = record(value);
  if (next === null) return undefined;
  const missing = field(next, "missing" satisfies keyof NonNullable<PlanBody["next"]>);
  const priceXof = field(next, "unit_xof" satisfies keyof NonNullable<PlanBody["next"]>);
  if (!isSize(missing) || !isSize(priceXof)) return undefined;
  const step = steps[steps.findIndex((one) => one.current) + 1];
  return step?.priceXof === priceXof && step.from === confirmed + missing ? { missing, priceXof } : undefined;
}

type PaidNow = Omit<Plan["payment"], "leftAtMostXof">;

/** What is paid online, the same for everyone: all of the highest price, or a part of it (T32). */
function upfrontOf(value: unknown, maximumXof: number): PaidNow | null {
  const upfront = record(value);
  if (upfront === null) return null;
  const read = (key: Extract<keyof UpfrontBody, string>) => field(upfront, key);
  const [kind, nowXof, feesXof, totalXof] = [read("kind"), read("amount_xof"), read("fees_xof"), read("total_xof")];
  if (!oneOf(["deposit", "full"] as const, kind)) return null;
  if (!isSize(nowXof) || !isCount(feesXof) || !isSize(totalXof) || nowXof + feesXof !== totalXof) return null;
  if (kind === "full" ? nowXof !== maximumXof : nowXof >= maximumXof) return null;
  return { kind, nowXof, feesXof, totalXof };
}

function paymentOf(plan: Fields, running: boolean, maximumXof: number): Plan["payment"] | null {
  const upfront = upfrontOf(field(plan, "upfront" satisfies keyof PlanBody), maximumXof);
  if (upfront === null) return null;
  if (!running) return { ...upfront, leftAtMostXof: null };
  const balance = record(field(plan, "balance" satisfies keyof PlanBody));
  if (balance === null) return null;
  const leftAtMostXof = field(balance, "most_xof" satisfies keyof NonNullable<PlanBody["balance"]>);
  if (!isCount(leftAtMostXof) || upfront.nowXof + leftAtMostXof !== maximumXof) return null;
  return { ...upfront, leftAtMostXof };
}

/** Whether the state is the one the server's own clock gives (T1): never a plan said open once its last
 * instant has come. */
function isTimely(state: PlanState, now: string, opensAt: string, closesAt: string): boolean {
  const [at, opens, closes] = [now, opensAt, closesAt].map(microseconds) as [bigint, bigint, bigint];
  if (state === "scheduled") return at < opens;
  if (state === "open") return at >= opens && at < closes;
  return state !== "verifying" || at >= closes;
}

/** Whether the pieces counted are those of the price said (T31), the first until its number is there, and of
 * the outcome (T36). */
function isCounted(state: PlanState, confirmed: number, minimum: number, steps: readonly PlanStep[]): boolean {
  if (state === "unsuccessful") return confirmed < minimum;
  if (state === "cancelled") return true;
  const current = steps.find((one) => one.current);
  const [first] = steps;
  if (current === undefined || first === undefined) return false;
  if (confirmed > current.to || Math.max(confirmed, first.from) < current.from) return false;
  return state !== "successful" || confirmed >= minimum;
}

/** How wide a photo is asked for, in pixels: across a phone's page, or at the top of a plan's card on its shop's. */
const LARGE = { least: 640 };

function productOf(
  value: unknown,
  storage: string | null,
): (Pick<Plan, "title" | "pack" | "condition"> & { readonly photo: ProductPhoto | null }) | null {
  const product = record(value);
  if (product === null) return null;
  const variant = record(field(product, "variant" satisfies keyof ProductBody));
  const condition = field(product, "condition" satisfies keyof ProductBody);
  if (variant === null || !oneOf(CONDITIONS, condition)) return null;
  const title = words(field(variant, "title" satisfies keyof VariantBody));
  const pack = packWords(field(variant, "pack" satisfies keyof VariantBody));
  if (title === null || pack === null) return null;
  const photo = productPhotoOf(field(variant, "image" satisfies keyof VariantBody), storage, LARGE);
  return { title, pack: states(title, pack) ? null : pack, photo, condition };
}

/** The photos of the version the plan sells, in their order (T72); its main one alone from an API that lists
 * none. */
function photosOf(images: unknown, main: ProductPhoto | null, storage: string | null): readonly ProductPhoto[] {
  const listed = Array.isArray(images) ? images.map((image) => productPhotoOf(image, storage, LARGE)) : [];
  return (listed.length === 0 ? [main] : listed).filter((photo) => photo !== null);
}

function shopOf(value: unknown): Plan["shop"] | null {
  const shop = record(value);
  if (shop === null) return null;
  const publicId = words(field(shop, "public_id" satisfies keyof ShopBody));
  const name = words(field(shop, "name" satisfies keyof ShopBody));
  const zone = refName(field(shop, "zone" satisfies keyof ShopBody));
  return publicId === null || name === null || zone === null ? null : { publicId, name, zone };
}

function pickupOf(value: unknown): Plan["pickup"] | null {
  const pickup = record(value);
  if (pickup === null) return null;
  const place = record(field(pickup, "place" satisfies keyof PickupBody));
  const from = field(pickup, "from" satisfies keyof PickupBody);
  const until = field(pickup, "until" satisfies keyof PickupBody);
  if (place === null || !isInstant(from) || !isInstant(until)) return null;
  const read = (key: Extract<keyof PickupBody["place"], string>) => words(field(place, key));
  return { address: read("address"), landmark: read("landmark"), from, until };
}

/** The page's model from `getCampaign`'s answer, or null when the answer breaks the contract where the page
 * needs it. */
export function pickedPlan(answer: unknown, storage: string | null): Plan | null {
  const plan = record(answer);
  if (plan === null) return null;
  const read = (key: Extract<keyof PlanBody, string>) => field(plan, key);
  const state = read("state");
  const simulated = read("simulated");
  const confirmed = read("confirmed");
  const places = read("places");
  const minimum = read("minimum");
  // An API from before ADR-095 says nothing of it: one each.
  const maxEach = read("max_each") ?? 1;
  const warranty = read("warranty_months");
  const full = read("full_for_now");
  const suspended = read("suspended");
  if (!oneOf(PLAN_STATES, state) || typeof simulated !== "boolean") return null;
  if (typeof full !== "boolean" || typeof suspended !== "boolean") return null;
  if (!isCount(confirmed) || !isSize(places) || !isSize(minimum) || !isCount(warranty)) return null;
  if (confirmed > places || !isSize(maxEach) || maxEach > places) return null;
  const [serverTime, opensAt, closesAt] = [read("server_time"), read("opens_at"), read("closes_at")];
  const [cancelBefore, priceExpectedAt] = [read("cancel_before"), read("result_expected_at")];
  const decidedAt = read("decided_at");
  if (!isInstant(serverTime) || !isInstant(opensAt) || !isInstant(closesAt)) return null;
  if (!isInstant(cancelBefore) || !isInstant(priceExpectedAt)) return null;
  if (decidedAt !== undefined && !isInstant(decidedAt)) return null;
  if (state === "successful" && decidedAt === undefined) return null;
  const product = productOf(read("product"), storage);
  const shop = shopOf(read("shop"));
  const pickup = pickupOf(read("pickup"));
  const steps = stepsOf(read("tiers"), places, minimum);
  const maximumXof = steps?.[0]?.priceXof;
  const lowestXof = steps?.at(-1)?.priceXof;
  if (product === null || shop === null || pickup === null || steps === null) return null;
  if (maximumXof === undefined || lowestXof === undefined || lowestXof !== read("lowest_xof")) return null;
  // A price never goes without its maximum (T28): the ladder's first says it, so it must be the plan's.
  if (maximumXof !== read("maximum_xof") || !isTimely(state, serverTime, opensAt, closesAt)) return null;
  if (!isCounted(state, confirmed, minimum, steps)) return null;
  const startingXof = startingOf(plan, maximumXof);
  if (startingXof === undefined) return null;
  const payment = paymentOf(plan, isRunning(state), maximumXof);
  const next = nextOf(read("next"), steps, confirmed, state === "open");
  if (payment === null || next === undefined) return null;
  const priceXof = priceOf(plan, state, steps);
  if (priceXof === undefined) return null;
  return {
    serverTime,
    simulated,
    title: product.title,
    pack: product.pack,
    photos: photosOf(read("images"), product.photo, storage),
    condition: product.condition,
    warrantyMonths: warranty === 0 ? null : warranty,
    shop,
    state,
    closedToNew: suspended ? "stopped" : full ? "full" : null,
    confirmed,
    places,
    minimum,
    maxEach: maxEach === 1 ? null : maxEach,
    // What the plan can end at: a price for fewer pieces than its minimum is nobody's.
    steps: steps.filter(({ to }) => to >= minimum).map((step) => ({ ...step, from: Math.max(step.from, minimum) })),
    maximumXof,
    lowestXof,
    startingXof,
    priceXof,
    next,
    payment,
    opensAt,
    closesAt,
    cancelBefore,
    priceExpectedAt,
    decidedAt: decidedAt ?? null,
    pickup,
  };
}

/** The price of a piece a plan says in large before its decision, with what goes with it (T28). */
export interface PriceSaid {
  readonly xof: number;
  /** The plan's minimum, for « dès 3 pièces réservées »: said while the price is the one it brings. Null when one piece is
   * enough, or where it isn't known: the price is then said « maximum ». */
  readonly from: number | null;
  /** Whether that many are reserved: the price is the one of the moment, « prix provisoire ». */
  readonly provisional: boolean;
  /** The most anyone pays, when it's above the price in large; null when it's that price. */
  readonly mostXof: number | null;
  /** The least it can become; null once it's there, once the plan takes nobody new, or where the API doesn't say it. */
  readonly lowestXof: number | null;
  /** « Prix de départ ». */
  readonly startingXof: number | null;
  /** Whether the buyer pays fees beside the price: « Maximum » alone would be false. */
  readonly fees: boolean;
}

/** A plan's « Prix de départ »: null where the answer has none, undefined when it isn't above the most anyone pays,
 * since a price struck out beside a dearer one would be false. */
function startingOf(plan: Fields, maximumXof: number): number | null | undefined {
  const starting = field(plan, "starting_xof" satisfies keyof PlanBody & keyof SummaryBody) ?? null;
  if (starting === null) return null;
  return isSize(starting) && starting > maximumXof ? starting : undefined;
}

interface Priced extends Pick<Plan, "state" | "closedToNew" | "confirmed" | "minimum" | "maximumXof" | "startingXof"> {
  readonly priceXof: number;
  readonly lowestXof: number | null;
  readonly feesXof: number;
  /** The price at the minimum: the maximum, but for a plan paid in full published before ADR-085, whose maximum may be
   * a price that no success brings. Null where the API doesn't say it. */
  readonly successXof: number | null;
}

/** Below the minimum and before the opening, the price at the minimum: the plan has no other to promise. */
export function priceSaid(plan: Priced): PriceSaid {
  const { state, closedToNew, confirmed, minimum, priceXof, maximumXof, lowestXof, successXof } = plan;
  const provisional = state !== "scheduled" && confirmed >= minimum;
  const xof = provisional ? priceXof : (successXof ?? maximumXof);
  const falls = state !== "verifying" && closedToNew !== "stopped" && lowestXof !== null && lowestXof < xof;
  return {
    xof,
    from: successXof === null || minimum === 1 ? null : minimum,
    provisional,
    mostXof: maximumXof > xof ? maximumXof : null,
    lowestXof: falls ? lowestXof : null,
    startingXof: plan.startingXof,
    fees: plan.feesXof > 0,
  };
}

/** A plan's own, on its page and its picture; null once it's decided or cancelled. */
export const planPrice = (plan: Plan): PriceSaid | null =>
  !isRunning(plan.state) || plan.priceXof === null
    ? null
    : priceSaid({
        ...plan,
        priceXof: plan.priceXof,
        successXof: plan.steps[0]?.priceXof ?? plan.maximumXof,
        feesXof: plan.payment.feesXof,
      });

/** A plan on its shop's page (W03): enough to choose it, the rest on its own. */
export interface ShopPlan {
  readonly publicId: string;
  readonly simulated: boolean;
  readonly title: string;
  readonly pack: string | null;
  readonly photo: ProductPhoto | null;
  readonly condition: Condition;
  readonly price: PriceSaid;
  readonly confirmed: number;
  readonly places: number;
  readonly closedToNew: Plan["closedToNew"];
  /** When it opens, before that; null after. */
  readonly opensAt: string | null;
  readonly closesAt: string;
}

/** One plan of `getPublicStorefront`'s, or null when it breaks the contract. */
export function pickedShopPlan(value: unknown, storage: string | null): ShopPlan | null {
  const plan = record(value);
  if (plan === null) return null;
  const read = (key: Extract<keyof SummaryBody, string>) => field(plan, key);
  const [publicId, state, simulated] = [read("id"), read("state"), read("simulated")];
  const [full, suspended] = [read("full_for_now"), read("suspended")];
  const [now, maximumXof, lowest] = [read("provisional_xof"), read("maximum_xof"), read("lowest_xof")];
  const [confirmed, places, minimum] = [read("confirmed"), read("places"), read("minimum")];
  const [opensAt, closesAt] = [read("opens_at"), read("closes_at")];
  if (typeof publicId !== "string" || !isPublicId(publicId) || typeof simulated !== "boolean") return null;
  if (!oneOf(["scheduled", "open"] as const, state)) return null;
  if (typeof full !== "boolean" || typeof suspended !== "boolean") return null;
  if (!isSize(now) || !isSize(maximumXof) || now > maximumXof) return null;
  if (lowest !== undefined && (!isSize(lowest) || lowest > now)) return null;
  if (!isCount(confirmed) || !isSize(places) || !isSize(minimum) || confirmed > places) return null;
  if (!isInstant(opensAt) || !isInstant(closesAt)) return null;
  const product = productOf(read("product"), storage);
  // How it's paid is on the plan's own page: here it's only checked, since a plan never goes without it (T28).
  const upfront = upfrontOf(read("upfront"), maximumXof);
  if (product === null || upfront === null) return null;
  const closedToNew = suspended ? "stopped" : full ? "full" : null;
  const lowestXof = lowest ?? null;
  const startingXof = startingOf(plan, maximumXof);
  if (startingXof === undefined) return null;
  return {
    publicId,
    simulated,
    title: product.title,
    pack: product.pack,
    photo: product.photo,
    condition: product.condition,
    price: priceSaid({
      state,
      closedToNew,
      confirmed,
      minimum,
      priceXof: now,
      maximumXof,
      lowestXof,
      startingXof,
      feesXof: upfront.feesXof,
      // The list doesn't say the plan's prices.
      successXof: upfront.kind === "full" ? null : maximumXof,
    }),
    confirmed,
    places,
    closedToNew,
    opensAt: state === "scheduled" ? opensAt : null,
    closesAt,
  };
}
