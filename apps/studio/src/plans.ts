// S06's Plans d'offre on Studio's server and in its pages (spec §9 to §13, §19, §33; ux §20; studio §8.5;
// FQ135, FQ140, FQ142, FQ143; T1, T7, T9, T13, T22, T31, T36, T37, T38, T44, T72): what the list and one plan's
// page show, picked field by field from the contract's answers (listStudioCampaigns, getStudioCampaign), and
// which acts Studio offers on it (decideStudioCampaign). A plan
// counts pieces, of which one buyer may take several (ADR-095); its purchases count buyers. Counts alone: nobody who takes part is named, nor any payment. Nothing is worked out here, but the answer's figures
// must agree as the contract says they do, and its prices with its state: one that doesn't is refused whole,
// never shown in part. src/plans.test.ts tests it.
import { packBeside } from "./catalog.ts";
import { pickPack } from "./intents.ts";
import {
  agree,
  amount,
  count,
  each,
  flag,
  idOf,
  instant,
  may,
  must,
  oneOf,
  operatorOf,
  pickPage,
  record,
  text,
  whole,
  yourPartIn,
  type YourPart,
} from "./reading.ts";
import { t } from "./page-strings.ts";

export const PLAN_STATES = ["scheduled", "open", "verifying", "successful", "unsuccessful", "cancelled"] as const;
export type PlanState = (typeof PLAN_STATES)[number];
/** Why a plan takes nobody new (the contract's CampaignStop). */
export const STOPS = ["units_missing", "stopped", "address_changed", "shop_restricted", "not_open"] as const;
export type Stop = (typeof STOPS)[number];
/** Why a place on the last list didn't count (ParticipationEnd). */
export const PLACE_ENDS = [
  "payment_failed",
  "not_confirmed",
  "no_place",
  "amount_mismatch",
  "buyer_cancelled",
  "payment_taken_back",
  "minimum_not_met",
  "plan_cancelled",
  "not_supplied",
  "dispute",
] as const;
export type PlaceEnd = (typeof PLACE_ENDS)[number];
export const PLAN_ACTS = ["stop", "resume", "cancel"] as const;
export type PlanAct = (typeof PLAN_ACTS)[number];

/** A plan's line in the list. */
export interface PlanLine {
  readonly id: string;
  readonly state: PlanState;
  /** The simulated partner's money (T44). */
  readonly simulated: boolean;
  /** The exact product, as it was when the plan was published (T72), and its pack when the title doesn't say it and
   * it isn't a single item. */
  readonly title: string;
  readonly pack: string | null;
  readonly shop: string;
  readonly zone: string;
  /** The pieces whose payment is confirmed; once the plan ended, how many there were. */
  readonly confirmed: number;
  /** The pieces being paid now; once the plan has closed, those whose payment is still without an answer. */
  readonly beingPaid: number;
  /** Neither paid nor being paid; none once the plan has closed or been cancelled. */
  readonly free: number;
  readonly places: number;
  /** 1 for a new plan, which then never speaks of one: only a plan published before ADR-095 may ask for more. */
  readonly minimum: number;
  /** « Prix final »: a plan that succeeded alone has one (T36). */
  readonly finalXof: number | null;
  readonly opensAt: string;
  readonly closesAt: string;
  /** Every reason it takes nobody new, before its end. */
  readonly stops: readonly Stop[];
  /** Its result is awaited past the time its last payments take to check (spec §33). */
  readonly late: boolean;
  readonly cancelledAt: string | null;
}

/** One price of the plan: what everyone pays for a piece, from that many reserved to that many (T31, ADR-095). */
export interface PlanPrice {
  readonly from: number;
  readonly to: number;
  readonly priceXof: number;
  /** The price for the payments confirmed now; once the plan succeeded, the final one. */
  readonly current: boolean;
}

/** One reason, and how many pieces ended by it. */
export interface NotCounted {
  readonly reason: PlaceEnd;
  readonly places: number;
}

export interface PlanClose {
  readonly listed: number;
  readonly toCheck: number;
  /** When it was decided, once: the pieces confirmed are then those that counted. */
  readonly decidedAt: string | null;
  readonly notCounted: readonly NotCounted[];
}

/** The purchases, one for each buyer whatever their pieces. */
export interface PlanPickups {
  readonly toHandOver: number;
  readonly handedOver: number;
  readonly late: number;
  readonly onHold: number;
  readonly notSupplied: number;
  readonly ended: number;
}

export interface PlanDecision {
  readonly act: PlanAct;
  readonly reason: string;
  /** The operator's name, "" when the account has none. */
  readonly by: string;
  readonly at: string;
}

/** What cancelling a plan gives back, as its page says it before, and as the cancellation repeats it (T54). */
export interface Seen {
  readonly buyers: number;
  readonly pieces: number;
  readonly backXof: number;
}

export interface Plan extends PlanLine {
  /** The shop's id, for the way to its page alone. */
  readonly merchantId: string;
  /** The Plans d'achat it answers, the last answered first; none for a shop's own (ADR-111). */
  readonly answers: readonly { readonly id: string; readonly title: string }[];
  /** The most pieces one buyer may take: 1 for one each. */
  readonly maxEach: number;
  readonly condition: "new" | "used";
  readonly warrantyMonths: number;
  readonly publishedAt: string;
  /** Until when a buyer may leave. */
  readonly cancelBefore: string;
  readonly payment: { readonly kind: "deposit" | "full"; readonly nowXof: number; readonly feesXof: number };
  readonly pickup: { readonly from: string; readonly until: string };
  readonly resultExpectedAt: string;
  /** From the highest price to the lowest. */
  readonly prices: readonly PlanPrice[];
  readonly stock: {
    readonly kept: number;
    readonly sold: number;
    readonly givenBack: number;
    /** The pieces the shop lacks for all it promised, by this plan and by others, while a buyer of this one may still
     * come for theirs; 0 after. */
    readonly short: number;
  };
  readonly close: PlanClose | null;
  readonly pickups: PlanPickups | null;
  /** What goes back to the buyers of a plan that failed or was cancelled. */
  readonly backXof: number | null;
  /** Once it has ended, the buyers still to deal with: their purchase to make, their money to give back, or, when
   * nobody paid, to close. A moment does it. */
  readonly unsettled: number;
  /** The pieces buyers who had paid gave up in the last hour they could. */
  readonly leftLate: number;
  readonly cancelled: { readonly at: string; readonly by: "shop" | "mon_bro" } | null;
  /** What cancelling it now would give back, to how many buyers, for how many pieces: fewer than `confirmed` when the partner gave a payment
   * back after the close. Null once its result is fixed or it's cancelled. */
  readonly ifCancelled: Seen | null;
  readonly decisions: readonly PlanDecision[];
  /** Whoever reads works at its shop or has a place in it: another person decides (FQ150). */
  readonly yourPart: YourPart | null;
  readonly serverTime: string;
}

/** The plans still to end, or those that ended (the contract's `view`). */
export type PlanList = "running" | "ended";

const RUNNING: readonly PlanState[] = ["scheduled", "open", "verifying"];
/** Whether its result isn't known yet. */
export const isRunning = (state: PlanState): boolean => RUNNING.includes(state);
/** What those who paid keep once nobody new may join: a plan still under its minimum may fail (T36). */
export const keptKey = ({ confirmed, minimum }: Pick<PlanLine, "confirmed" | "minimum">) =>
  confirmed < minimum ? "plans.stopsBelow" : "plans.stopsKept";

/** What its end leaves to do takes a moment, or a few minutes when a try fails; past this, someone should look. */
const SETTLES_WITHIN = 10 * 60_000;
/** Whether buyers are still to deal with long after the plan ended, by the server's clock (T1). */
export function settlesLate({ unsettled, close, cancelled, serverTime }: Plan): boolean {
  const ended = cancelled?.at ?? close?.decidedAt;
  return unsettled > 0 && ended != null && Date.parse(serverTime) - Date.parse(ended) >= SETTLES_WITHIN;
}

/** Whether someone may still take part, or will: neither closed nor cancelled. */
export const isBeforeEnd = (state: PlanState): boolean => state === "scheduled" || state === "open";

const sum = (numbers: readonly number[]): number => numbers.reduce((all, one) => all + one, 0);
const price = (value: unknown): number | null => {
  const xof = amount(value);
  return xof === null || xof < 1 ? null : xof;
};
const size = price;

/** One plan on its line (StudioCampaignSummary), here and on the page of a Plan d'achat it answers (./buying-plans.ts). */
export function pickLine(value: unknown): PlanLine {
  const plan = record(value);
  const variant = record(record(plan["product"])["variant"]);
  const branch = record(plan["branch"]);
  const title = must(variant["title"], text);
  const pack = must(variant["pack"], pickPack);
  const line = {
    id: must(plan["id"], idOf),
    state: must(plan["state"], oneOf(PLAN_STATES)),
    simulated: must(plan["simulated"], flag),
    title,
    // One item with nothing more to say of it: a place is one item anyway.
    pack: pack === t("catalog.pack.single") ? null : packBeside(title, pack),
    shop: must(branch["name"], text),
    zone: must(record(branch["zone"])["name"], text),
    confirmed: must(plan["confirmed"], count),
    beingPaid: must(plan["being_paid"], count),
    free: must(plan["free"], count),
    places: must(plan["places"], size),
    minimum: must(plan["minimum"], size),
    finalXof: may(plan["final_xof"], price),
    opensAt: must(plan["opens_at"], instant),
    closesAt: must(plan["closes_at"], instant),
    stops: each(plan["stops"], (stop) => must(stop, oneOf(STOPS)), STOPS.length),
    late: must(plan["late"], flag),
    cancelledAt: may(plan["cancelled_at"], instant),
  };
  // The three figures are the whole while places can be taken (T37); after, none is free.
  const { state, confirmed, beingPaid, free, places } = line;
  const all = confirmed + beingPaid + free;
  agree(isBeforeEnd(state) ? all === places : free === 0 && all <= places);
  agree(isRunning(state) || beingPaid === 0);
  agree((line.finalXof !== null) === (state === "successful"));
  agree(!line.late || state === "verifying");
  agree((line.cancelledAt !== null) === (state === "cancelled"));
  return line;
}

/** The list's page (StudioCampaignPage), or null when something in it isn't what Studio reads. A plan of the other
 * list never stands in this one. */
export const pickPlanPage = (value: unknown, list: PlanList) => {
  const page = pickPage(value, pickLine);
  return page?.items.every(({ state }) => isRunning(state) === (list === "running")) === true ? page : null;
};

/** Every price, from one piece or from the plan's minimum to the last one, each lower than the one before (T31). */
function pickPrices(value: unknown, { places, minimum, state, confirmed, finalXof }: PlanLine): readonly PlanPrice[] {
  const prices = each(value, (item) => {
    const tier = record(item);
    return {
      from: must(tier["from"], size),
      to: must(tier["to"], size),
      priceXof: must(tier["unit_xof"], price),
      current: must(tier["current"], flag),
    };
  });
  const first = prices[0]?.from;
  agree(first !== undefined && (first === 1 || first === minimum) && prices.at(-1)?.to === places);
  for (const [index, one] of prices.entries()) {
    const before = prices[index - 1];
    agree(one.to >= one.from);
    if (before !== undefined) agree(one.from === before.to + 1 && one.priceXof < before.priceXof);
  }
  const held = prices.filter(({ current }) => current);
  agree(held.length === (isRunning(state) || state === "successful" ? 1 : 0));
  // The price that holds is the one for the pieces counted (T36, T37): the first until its number is there.
  for (const { from, to } of held) agree(from <= Math.max(confirmed, first ?? 1) && confirmed <= to);
  if (finalXof !== null) agree(held[0]?.priceXof === finalXof);
  return prices;
}

/** The last list and what became of it: at every moment, each piece on it is confirmed, being checked or not counted. */
function pickClose(value: unknown, line: PlanLine): PlanClose {
  const close = record(value);
  const read = {
    listed: must(close["listed"], count),
    toCheck: must(close["to_check"], count),
    decidedAt: may(close["decided_at"], instant),
    notCounted: each(close["not_counted"], (item) => {
      const other = record(item);
      return { reason: must(other["reason"], oneOf(PLACE_ENDS)), places: must(other["places"], count) };
    }).filter(({ places }) => places > 0),
  };
  const decided = line.state === "successful" || line.state === "unsuccessful";
  agree((read.decidedAt !== null) === decided);
  // Fewer pieces than the minimum, and no price was fixed (T36).
  agree(!decided || line.confirmed >= line.minimum === (line.state === "successful"));
  agree(read.toCheck === line.beingPaid);
  agree(sum([line.confirmed, read.toCheck, ...read.notCounted.map(({ places }) => places)]) === read.listed);
  agree(read.listed <= line.places);
  return read;
}

/** Whether so many buyers can have so many pieces: at least one each, and no more than the plan lets each take. */
const canHave = (buyers: number, pieces: number, maxEach: number): boolean =>
  buyers <= pieces && pieces <= buyers * maxEach;

function pickPickups(value: unknown, pieces: number, maxEach: number): PlanPickups {
  const pickups = record(value);
  const read = {
    toHandOver: must(pickups["to_hand_over"], count),
    handedOver: must(pickups["handed_over"], count),
    late: must(pickups["late"], count),
    onHold: must(pickups["on_hold"], count),
    notSupplied: must(pickups["not_supplied"], count),
    ended: must(pickups["ended"], count),
  };
  agree(canHave(sum([read.toHandOver, read.handedOver, read.notSupplied, read.ended]), pieces, maxEach));
  agree(Math.max(read.late, read.onHold) <= read.toHandOver);
  return read;
}

function pickIfCancelled(value: unknown): Seen {
  const back = record(value);
  const buyers = must(back["buyers"], count);
  return { buyers, pieces: may(back["pieces"], count) ?? buyers, backXof: must(back["back_xof"], amount) };
}

function pickStock(value: unknown, places: number): Plan["stock"] {
  const stock = record(value);
  const read = {
    kept: must(stock["kept"], count),
    sold: must(stock["sold"], count),
    givenBack: must(stock["given_back"], count),
    short: may(stock["short"], count) ?? 0,
  };
  agree(read.kept + read.sold + read.givenBack === places);
  return read;
}

function pickDecision(value: unknown): PlanDecision {
  const decision = record(value);
  return {
    act: must(decision["act"], oneOf(PLAN_ACTS)),
    reason: must(decision["reason"], text),
    by: must(decision["by"], operatorOf),
    at: must(decision["at"], instant),
  };
}

/** One plan (StudioCampaign), or null when the answer isn't one Studio can read whole. */
export const pickPlan = (value: unknown): Plan | null =>
  whole(() => {
    const plan = record(value);
    const line = pickLine(plan);
    const { state } = line;
    const upfront = record(plan["upfront"]);
    const pickup = record(plan["pickup"]);
    const close = plan["close"] === undefined ? null : pickClose(plan["close"], line);
    // An API from before ADR-095 says neither this nor the pieces a cancellation gives back: one each.
    const maxEach = may(plan["max_each"], size) ?? 1;
    agree(maxEach <= line.places);
    const pickups = plan["pickups"] === undefined ? null : pickPickups(plan["pickups"], line.confirmed, maxEach);
    const backXof = may(plan["back_xof"], amount);
    const unsettled = may(plan["unsettled"], count);
    const cancelled =
      plan["cancelled"] === undefined
        ? null
        : {
            at: must(record(plan["cancelled"])["at"], instant),
            by: must(record(plan["cancelled"])["by"], oneOf(["shop", "mon_bro"] as const)),
          };
    const ifCancelled = plan["if_cancelled"] === undefined ? null : pickIfCancelled(plan["if_cancelled"]);
    agree((ifCancelled !== null) === isRunning(state));
    // A buyer whose payment the partner gave back after the close still counts for the price (T36), and gets nothing
    // more: only a plan whose result is awaited may owe fewer than it counts.
    agree(
      ifCancelled === null ||
        ifCancelled.pieces === line.confirmed ||
        (state === "verifying" && ifCancelled.pieces < line.confirmed),
    );
    agree(ifCancelled === null || canHave(ifCancelled.buyers, ifCancelled.pieces, maxEach));
    // Each piece gives back what was paid online for it, the fees apart (T39; ADR-095).
    const nowXof = must(upfront["amount_xof"], price);
    agree(ifCancelled === null || ifCancelled.backXof === ifCancelled.pieces * nowXof);
    agree(backXof === null || backXof === line.confirmed * nowXof);
    // One cancelled after its close keeps its last list.
    agree(state === "cancelled" || (close === null) === isBeforeEnd(state));
    agree((pickups !== null) === (state === "successful"));
    agree((backXof !== null) === (state === "unsuccessful" || state === "cancelled"));
    agree((cancelled !== null) === (state === "cancelled"));
    // May be more than its places: a payment without an answer gave its seat to another.
    agree((unsettled === null) === isRunning(state));
    const prices = pickPrices(plan["tiers"], line);
    return {
      ...line,
      merchantId: must(record(plan["branch"])["merchant_id"], idOf),
      answers: each(plan["answers"] ?? [], (answered) => {
        const wanted = record(answered);
        return { id: must(wanted["buying_plan_id"], idOf), title: must(wanted["title"], text) };
      }),
      maxEach,
      condition: must(record(plan["product"])["condition"], oneOf(["new", "used"] as const)),
      warrantyMonths: must(plan["warranty_months"], count),
      publishedAt: must(plan["published_at"], instant),
      cancelBefore: must(plan["cancel_before"], instant),
      payment: {
        kind: must(upfront["kind"], oneOf(["deposit", "full"] as const)),
        nowXof,
        feesXof: must(upfront["fees_xof"], amount),
      },
      pickup: { from: must(pickup["from"], instant), until: must(pickup["until"], instant) },
      resultExpectedAt: must(plan["result_expected_at"], instant),
      prices,
      stock: pickStock(plan["stock"], line.places),
      close,
      pickups,
      backXof,
      unsettled: unsettled ?? 0,
      leftLate: may(plan["left_late"], count) ?? 0,
      cancelled,
      ifCancelled,
      decisions: each(plan["decisions"], pickDecision),
      yourPart: yourPartIn(plan),
      serverTime: must(plan["server_time"], instant),
    };
  });

/** The reasons of a piece whose payment may still arrive, or came with another sum: that money goes back too, outside
 * `backXof`, which is what the buyers who had paid gave. */
const BACK_TOO: readonly PlaceEnd[] = ["amount_mismatch", "no_place", "not_confirmed", "plan_cancelled"];
/** Whether more than `backXof` goes back, or may. */
export const moreGoesBack = ({ backXof, close }: Pick<Plan, "backXof" | "close">): boolean =>
  backXof !== null && close?.notCounted.some(({ reason }) => BACK_TOO.includes(reason)) === true;

// ---- Acts ----

/** What an administrator may do with the plan as it was read (FQ143): nothing once its result is fixed or it's
 * cancelled; once it has closed, only cancel it. */
export function actsOf({ state, stops }: Pick<PlanLine, "state" | "stops">): readonly PlanAct[] {
  if (!isRunning(state)) return [];
  return isBeforeEnd(state) ? [stops.includes("stopped") ? "resume" : "stop", "cancel"] : ["cancel"];
}

// ---- Words ----

/** Where a plan stands, in a few words. An open one that takes nobody new says so; and one that asked for no minimum
 * missed none: nobody took part. */
export function planWords({
  state,
  stops,
  free,
  late,
  minimum,
}: Pick<PlanLine, "state" | "stops" | "free" | "late" | "minimum">): string {
  if (late) return t("plans.state.late");
  if (state === "open" && stops.length > 0) return t("plans.state.closed_to_new");
  if (state === "open" && free === 0) return t("plans.state.full");
  if (state === "unsuccessful" && minimum === 1) return t("plans.state.nobody");
  return t(`plans.state.${state}`);
}

/** « 20 pièces ». */
export const piecesWords = (n: number): string =>
  n === 1 ? t("plans.page.piece") : t("plans.page.pieces", { n: String(n) });

/** « 1 à 9 pièces », « 30 pièces »: how many a price is for. */
export const bandWords = ({ from, to }: PlanPrice): string =>
  from === to ? piecesWords(from) : t("plans.page.band", { from: String(from), to: String(to) });

// ---- Addresses ----

export const PLANS = "/assistance/marche/plans-offre";

/** The list an address names (`?etat=termines`); anything else is those still to end. */
export const planListOf = (params: Readonly<Record<string, string | string[] | undefined>>): PlanList =>
  params["etat"] === "termines" ? "ended" : "running";
/** The list as the address says it; "" for the first, which it leaves out. */
export const planListValue = (list: PlanList): "" | "termines" => (list === "ended" ? "termines" : "");

function withQuery(path: string, list: PlanList, cursor: string | null): string {
  const query = new URLSearchParams();
  if (list === "ended") query.set("etat", planListValue(list));
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** The list's address, and one of its pages. */
export const plansHref = (list: PlanList = "running", cursor: string | null = null): string =>
  withQuery(PLANS, list, cursor);

/** A plan's address, carrying the list it was opened from, so its way back finds it as it was. */
export const planHref = (id: string, list: PlanList = "running", cursor: string | null = null): string =>
  withQuery(`${PLANS}/${encodeURIComponent(id)}`, list, cursor);

const ACT_PLACES: Readonly<Record<PlanAct, string>> = { stop: "arreter", resume: "reprendre", cancel: "annuler" };

/** The page of one act on a plan. */
export const planActHref = (
  id: string,
  act: PlanAct,
  list: PlanList = "running",
  cursor: string | null = null,
): string => withQuery(`${PLANS}/${encodeURIComponent(id)}/${ACT_PLACES[act]}`, list, cursor);

/** The contract's query for a list and a page. */
export function plansQuery(list: PlanList, cursor: string | null): string {
  const query = new URLSearchParams({ view: list });
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}
