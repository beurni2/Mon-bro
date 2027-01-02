// Plans d'offre as a buyer or a guest reads them (Stage 6, slice 2; B15, B16; spec §10, §11, §30; T1, T9, T18, T19,
// T28, T30, T36 to T39, T44; docs/plans/stage-6-app-offers.md): those of some zones, and one with its ladder and its
// terms. Every amount and every count is the server's. A field the server adds later stays out of the app (T9):
// what's kept is listed here, and none of it is a person's but the buyer's own place.
import type { QueryClient } from "@tanstack/react-query";

import { commandHeaders } from "./commands.ts";
import { backOf, type PaymentLine } from "./payments.ts";
import { movedTo, spotNow, type Spot } from "./pickup.ts";
import { changeKept, FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, withPhotos, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isCampaign,
  isCampaignPage,
  isMyCampaign,
  isMyParticipationPage,
  isParticipationCancelled,
  atMostEach,
  piecesOf,
  PLACE_ENDS,
  PLACE_STATES,
  type CampaignBody,
  type CampaignPageBody,
  type MyCampaignBody,
  type MyParticipationPageBody,
  type ParticipationBody,
  type ParticipationCancelledBody,
} from "./shapes.ts";

/** What stands on a line of « Bons plans ». */
export type PlanCard = {
  id: string;
  /** « Simulation — aucun argent réel » (T44). */
  simulated: boolean;
  /** By the server's clock when it answered (T1); « full for now » and suspended are apart (T37). */
  state: CampaignBody["state"];
  full: boolean;
  /** It takes nobody new; why isn't said (T9). */
  suspended: boolean;
  entry: BuyerEntry;
  condition: "new" | "used";
  shop: { publicId: string; name: string; zone: string; zoneId: string };
  /** The price now; null once the plan is decided or cancelled (T37). */
  price: number | null;
  /** Its first price, the highest of a plan that succeeds, and the lowest it can reach; null when the server doesn't say it. */
  maximum: number;
  lowest: number | null;
  /** Set once, by a close that succeeded (T36). */
  finalPrice: number | null;
  /** What is paid now for the product, its fees apart, and both: what the partner asks for (T38). */
  upfront: { kind: "deposit" | "full"; amount: number; fees: number; total: number };
  /** Pieces reserved, of how many; the fewest it needs, 1 but in a plan published before ADR-095. */
  confirmed: number;
  places: number;
  minimum: number;
  /** The most pieces one buyer may take. */
  maxEach: number;
  opensAt: string;
  closesAt: string;
};

/** One step of the ladder: from how many pieces reserved to how many, the price of each one (T31). */
export type PlanTier = { from: number; to: number; price: number; current: boolean };

const SETTLED = ["confirmed", "failed", "reversed"] as const;

/** The buyer's own place in it, for them alone (T9, T32). */
export type MyPlace = {
  /** Null in the phone's copy (`keptPlan`), as are `quantity`, `paymentId`, `paid`, `back` and `refund`. */
  id: string | null;
  /** How many pieces it's for: its own amounts are for all of them. */
  quantity: number | null;
  state: ParticipationBody["state"];
  /** Why there's none any more; null when this version of the app doesn't know. */
  ended: ParticipationBody["ended_because"] | null;
  paymentId: string | null;
  /** The partner hasn't said: money may still be taken, even with no place left, so nothing is paid again (T35). */
  checking: boolean;
  /** What the partner said last of its payment; null until it has. A payment said to have failed can still be found taken
   * later: why the place ended doesn't change, this does (T35). */
  settled: (typeof SETTLED)[number] | null;
  /** What the partner confirmed for the product; 0 until then (T34). */
  paid: number | null;
  /** Whether they may still leave the plan, by the server's word; never from the phone's copy. */
  canLeave: boolean;
  /** What would come back if they left now, once the partner has confirmed their payment (F06): the product's money. */
  back: number | null;
  /** They paid fees with it, which don't come back (spec §13). Never from the phone's copy. */
  withFees: boolean;
  /** The money that comes back, or came back, once the place is gone: « Remboursé » on the partner's word alone (T34). */
  refund: PaymentLine["refund"];
  /** With a price that's final, what's left to pay at the counter, 0 included, until it's collected (T39). Null in the
   * phone's copy. */
  balance: number | null;
  /** What it became once the plan succeeded, to collect: « Ma réservation » (B22, B23). In the phone's copy too: at the
   * counter, the connection may be gone. */
  pickupId: string | null;
};

/** A plan that runs, as anyone reads it in a list, and where the buyer's place in it stands: what Accueil and « Bons
 * plans » say of it, and all the phone keeps (T14). */
export type MyPlan = { plan: PlanCard; place: Pick<MyPlace, "state" | "checking"> };
export type MyPlans = { items: MyPlan[]; serverTime: string };

export type TheirPlan = PlanCard & {
  warrantyMonths: number;
  tiers: PlanTier[];
  /** How many more pieces bring which price; none at the lowest. */
  next: { missing: number; price: number } | null;
  /** Left to pay at the counter for one piece, at the price now and at the maximum. */
  balance: { now: number; most: number } | null;
  cancelBefore: string;
  /** About when the price is set, the last payments checked: « vers », never a promise (FQ137). */
  resultAt: string;
  /** When it was; null until then. */
  decidedAt: string | null;
  pickup: { from: string; until: string };
  /** Its shop has moved since it was published (FQ176): where it is now, and the address the plan keeps. Null, or nothing
   * in an older copy, while it hasn't. */
  moved?: { to: Spot; from: string } | null;
  /** Where its shop is now; nothing in an older copy. */
  at?: Spot;
  /** Its shop is outside the zones the buyer's account shops in (T18); null for a guest, whose zones the phone
   * knows. */
  outside: boolean | null;
  /** The last place of the buyer it was read for, if they have or had one; null for a guest. */
  place: MyPlace | null;
  serverTime: string;
};

/** A plan as the phone's storage keeps it (T14): of the buyer's own place, where it stands and nothing else, so that
 * whoever has one isn't told, offline, that they have none. Each field kept is named here (T9). */
export const keptPlan = (read: Fetched<TheirPlan | null>): Fetched<TheirPlan | null> =>
  read.data?.place ? { ...read, data: { ...read.data, place: keptPlace(read.data.place) } } : read;
const keptPlace = ({ state, ended, checking, settled, pickupId }: MyPlace): MyPlace => ({
  id: null,
  quantity: null,
  state,
  ended,
  checking,
  settled,
  pickupId,
  paymentId: null,
  paid: null,
  canLeave: false,
  back: null,
  withFees: false,
  refund: null,
  balance: null,
});

/** A plan as anyone reads it: whether this buyer has a place in it is for the server to say again. Until it has, the
 * plan's page offers none (T32, T33). */
export const asAnyone = (read: Fetched<TheirPlan | null>): Fetched<TheirPlan | null> =>
  read.data ? { ...read, data: { ...read.data, outside: null, place: null } } : read;

export type PlanCards = { items: PlanCard[]; serverTime: string };

/** A plan's own steps say it too. */
const lowestOf = (body: (CampaignPageBody["items"][number] | CampaignBody) & { lowest_xof?: number }) =>
  body.lowest_xof ?? ("tiers" in body ? (body.tiers.at(-1)?.unit_xof ?? null) : null);

/** Also a shop's page's (src/api/storefront.ts). */
export const card = (
  body: (CampaignPageBody["items"][number] | CampaignBody) & {
    max_each?: number;
  },
): PlanCard => ({
  id: body.id,
  simulated: body.simulated,
  state: body.state,
  full: body.full_for_now,
  suspended: body.suspended,
  entry: buyerVariant(body.product.variant),
  condition: body.product.condition,
  shop: {
    publicId: body.shop.public_id,
    name: body.shop.name,
    zone: body.shop.zone.name,
    zoneId: body.shop.zone.id,
  },
  price: body.provisional_xof ?? null,
  maximum: body.maximum_xof,
  lowest: lowestOf(body),
  finalPrice: body.final_xof ?? null,
  upfront: {
    kind: body.upfront.kind,
    amount: body.upfront.amount_xof,
    fees: body.upfront.fees_xof,
    total: body.upfront.total_xof,
  },
  confirmed: body.confirmed,
  places: body.places,
  minimum: body.minimum,
  maxEach: atMostEach(body),
  opensAt: body.opens_at,
  closesAt: body.closes_at,
});

const known = <T extends string>(all: readonly T[], said: string | undefined): T | null =>
  all.find((one) => one === said) ?? null;
const place = (body: ParticipationBody): MyPlace => {
  const state = known(PLACE_STATES, body.state);
  const settled = known(SETTLED, body.payment_state);
  return {
    id: body.id,
    quantity: piecesOf(body),
    // One this version doesn't know is still being checked: nothing is said to be confirmed (T34).
    state: state ?? "checking",
    ended: known(PLACE_ENDS, body.ended_because),
    paymentId: body.payment_id,
    // A place confirmed or counted keeps its words while its payment is looked at again: that one's page says so.
    checking: state === null || (state !== "confirmed" && state !== "counted" && settled === null),
    settled,
    paid: body.paid_xof,
    canLeave: body.can_cancel,
    back: body.back_if_cancelled_xof ?? null,
    withFees: body.fees_xof > 0,
    refund: backOf(body),
    balance: body.pickup_balance_xof ?? null,
    pickupId: body.reservation_id ?? null,
  };
};

/** Where a buyer's place stands, from its state alone: a Plan d'achat's list says no more (Stage 7). One this version doesn't
 * know is still being checked (T34). */
export const participated = (state: string | undefined): "confirmed" | "checking" | null =>
  state === undefined || state === "ended"
    ? null
    : state === "confirmed" || state === "counted"
      ? "confirmed"
      : "checking";

const movedFrom = (place: CampaignBody["pickup"]["place"]): NonNullable<TheirPlan["moved"]> | null => {
  const to = movedTo(place);
  return to ? { to, from: place.address } : null;
};

const plan = (body: CampaignBody, mine: MyCampaignBody | null): TheirPlan => ({
  ...card(body),
  entry: withPhotos(buyerVariant(body.product.variant), body.images),
  warrantyMonths: body.warranty_months,
  tiers: body.tiers.map((one) => ({ from: one.from, to: one.to, price: one.unit_xof, current: one.current })),
  next: body.next ? { missing: body.next.missing, price: body.next.unit_xof } : null,
  balance: body.balance ? { now: body.balance.now_xof, most: body.balance.most_xof } : null,
  cancelBefore: body.cancel_before,
  resultAt: body.result_expected_at,
  decidedAt: body.decided_at ?? null,
  pickup: { from: body.pickup.from, until: body.pickup.until },
  moved: movedFrom(body.pickup.place),
  at: spotNow(body.pickup.place),
  outside: mine?.outside_my_zones ?? null,
  place: mine?.participation ? place(mine.participation) : null,
  serverTime: body.server_time,
});

/** The most pages read in one go: a hundred plans each, far more than the pilot has. */
const MOST_PAGES = 5;

/** `GET /v1/campaigns`: the plans of some zones (`zonesKey`), the soonest to close first, in the server's order. */
export const plansQuery = (send: Send, zones: string) => async (): Promise<Fetched<PlanCards>> => {
  const plans = new Map<string, PlanCard>();
  let last: Fetched<CampaignPageBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<CampaignPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/campaigns",
        query: { zone_id: zones.split(","), limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isCampaignPage,
    );
    last = answer;
    for (const one of answer.data.items) if (!plans.has(one.id)) plans.set(one.id, card(one));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...plans.values()], serverTime: last.data.server_time }, at: last.at };
};

/** `GET /v1/me/participations`: the plans the buyer takes part in that aren't decided yet, the soonest to close first,
 * whatever their zones are now. A decided one is reached from its payment. */
export const myPlansQuery = (send: Send) => async (): Promise<Fetched<MyPlans>> => {
  const plans = new Map<string, MyPlan>();
  let last: Fetched<MyParticipationPageBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<MyParticipationPageBody> = await fetched(
      send,
      { method: "GET", path: "/v1/me/participations", query: { limit: 100, ...(cursor ? { cursor } : {}) } },
      isMyParticipationPage,
    );
    last = answer;
    for (const { campaign, participation } of answer.data.items) {
      const { state, checking } = place(participation);
      // The server lists none that ended; were it to, it isn't one they take part in.
      if (state !== "ended" && !plans.has(campaign.id))
        plans.set(campaign.id, { plan: card(campaign), place: { state, checking } });
    }
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...plans.values()], serverTime: last.data.server_time }, at: last.at };
};

/** `POST /v1/participations/{participation_id}/cancellation`, under `key` (F06, T54): the place as it is once left. Its
 * money is owed back from then; that it came back is the partner's word (T34). */
export async function leavePlan(send: Send, placeId: string, key: string): Promise<MyPlace> {
  const answer: Fetched<ParticipationCancelledBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/participations/{participation_id}/cancellation",
      params: { participation_id: placeId },
      headers: commandHeaders(key),
    },
    isParticipationCancelled,
  );
  if (answer.data.participation.id !== placeId) throw new FailureError({ kind: "unavailable" });
  return place(answer.data.participation);
}

/** One that's gone leaves the lists read before, which the phone keeps too (T7). */
export function forgetPlan(client: QueryClient, planId: string) {
  for (const { queryKey } of client.getQueryCache().findAll({ queryKey: ["plans"] }))
    changeKept<PlanCards>(client, queryKey, (kept) => ({
      ...kept,
      data: { ...kept.data, items: kept.data.items.filter(({ id }) => id !== planId) },
    }));
}

/** No such plan: one that's gone, one that never was, and an id outside the contract's pattern (a link copied with its
 * full stop: INVALID_REQUEST naming `campaign_id`), alike (T7). */
const isGone = ({ failure }: FailureError) =>
  failure.kind === "missing" || (failure.kind === "invalid" && failure.param === "campaign_id");

/** `GET /v1/campaigns/{campaign_id}` for a guest, `GET /v1/me/campaigns/{campaign_id}` once signed in; null when there's
 * none (T7). */
export const planQuery =
  (send: Send, planId: string, signedIn: boolean) => async (): Promise<Fetched<TheirPlan | null>> => {
    const params = { campaign_id: planId };
    let read: Fetched<TheirPlan>;
    try {
      if (signedIn) {
        const answer: Fetched<MyCampaignBody> = await fetched(
          send,
          { method: "GET", path: "/v1/me/campaigns/{campaign_id}", params },
          isMyCampaign,
        );
        read = { data: plan(answer.data.campaign, answer.data), at: answer.at };
      } else {
        const answer: Fetched<CampaignBody> = await fetched(
          send,
          { method: "GET", path: "/v1/campaigns/{campaign_id}", params },
          isCampaign,
        );
        read = { data: plan(answer.data, null), at: answer.at };
      }
    } catch (error) {
      if (error instanceof FailureError && isGone(error)) return { data: null, at: null };
      throw error;
    }
    // Another plan is never shown as this one.
    if (read.data.id !== planId) throw new FailureError({ kind: "unavailable" });
    return read;
  };
