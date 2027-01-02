// Plans d'achat as a buyer or a guest reads them (Stage 7, slices 2 and 3; B15, B33, B34; spec §7, §8, §29; T7, T9, T12, T18,
// T19, T29, T34, T52; docs/plans/stage-7-app.md): those of some zones, those the buyer started or joined, and one with the
// Plans d'offre shops answered it with; and joining one, with the zones chosen for it alone, or leaving it. Every count is the server's, and counts people. What's kept is listed here (T9):
// nobody is named but the plan's creator, and the only zones of a person are the reader's own.
import type { QueryClient } from "@tanstack/react-query";

import type { Place } from "../prefs/guest.ts";
import { commandHeaders } from "./commands.ts";
import { keys } from "./keys.ts";
import { card, participated, type PlanCard } from "./plans.ts";
import type { Report } from "./threads.ts";
import { changeKept, FailureError, fetched, type Fetched } from "./query.ts";
import { buyerImage, type BuyerEntry, type BuyerImage } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isReportReceipt,
  isBuyingPlan,
  isBuyingPlanPage,
  isBuyingPlanProposalPage,
  isMyBuyingPlan,
  isMyBuyingPlanPage,
  isMyBuyingPlanProposalPage,
  type BuyingPlanBody,
  type ReportReceiptBody,
  type BuyingPlanCreateBody,
  type BuyingPlanPageBody,
  type BuyingPlanProposalPageBody,
  type MyBuyingPlanBody,
  type MyBuyingPlanPageBody,
  type MyBuyingPlanProposalPageBody,
} from "./shapes.ts";

/** One thing the product must be; `yes`: a yes-or-no's answer. */
export type WantedDetail = {
  label: string;
  display: string;
  yes?: boolean;
  /** « au moins », « au plus »: how a shop's product is compared with a number. */
  bound?: "at_least" | "at_most";
};

/** A Plan d'achat on a line. */
export type WantedCard = {
  id: string;
  state: BuyingPlanBody["state"];
  entry: BuyerEntry;
  details: WantedDetail[];
  condition: BuyingPlanBody["condition"];
  /** « Prix souhaité »: nobody sells at it (T29). */
  desired: number;
  /** The first name its creator agreed to show; null once it isn't shown any more. */
  creator: string | null;
  /** People who want it, its creator among them; never pieces (T12). */
  interested: number;
  /** The shops' offers open or about to open. */
  proposals: number;
  takesMembers: boolean;
  endsAt: string;
};

/** Its creator, or someone who joined it. */
export type WantedRole = "creator" | "member";
export type MyWanted = {
  plan: WantedCard;
  role: WantedRole;
  /** When a shop last answered it, among the offers open now in their zones for it; null without one. */
  answeredAt: string | null;
};

/** A shop's offer for it. `inZones`: its shop is in the reader's zones for this plan; null for who isn't in it. */
export type Proposal = {
  plan: PlanCard;
  inZones: boolean | null;
  /** Where the reader's own place in it stands: `confirmed` on the partner's word alone (T34); null without one. */
  place: "confirmed" | "checking" | null;
};

export type TheirWanted = WantedCard & {
  /** Where people can collect: its zones open now, in its creator's order. */
  zones: Place[];
  role: WantedRole | null;
  /** The reader's own zones for this plan, once they're in it (T12, T18). */
  myZones: Place[];
  /** Of what's theirs in it, for the next change (T18); null for a guest. */
  version: number | null;
  /** In the order the shops answered (T73). */
  offers: Proposal[];
  /** Until when, by the server's clock, every answer is among them. */
  answersTo: string;
  serverTime: string;
};

export type WantedCards = { items: WantedCard[]; serverTime: string };
export type MyWanteds = { items: MyWanted[]; serverTime: string };

export const wantedDetail = (one: BuyingPlanBody["details"][number]): WantedDetail => ({
  label: one.label,
  display: one.display,
  ...(one.type === "boolean" ? { yes: one.value } : {}),
  ...(one.type === "number" && one.comparison !== "equal" ? { bound: one.comparison } : {}),
});

export const wantedEntry = (
  { product }: Pick<BuyingPlanBody, "product">,
  photos?: readonly BuyerImage[],
): BuyerEntry => ({
  kind: product.kind,
  id: product.entry_id,
  title: product.title,
  ...(product.brand ? { brand: product.brand } : {}),
  attributes: [],
  required: [],
  ...(product.image ? { image: buyerImage(product.image) } : {}),
  ...(photos && photos.length > 0 ? { photos } : {}),
});

const wanted = (body: BuyingPlanPageBody["items"][number], photos?: readonly BuyerImage[]): WantedCard => ({
  id: body.id,
  state: body.state,
  entry: wantedEntry(body, photos),
  details: body.details.map(wantedDetail),
  condition: body.condition,
  desired: body.desired_xof,
  creator: body.creator_name ?? null,
  interested: body.interested,
  proposals: body.proposals,
  takesMembers: body.takes_members,
  endsAt: body.ends_at,
});

/** The most pages read in one go: a hundred each, far more than the pilot has. */
const MOST_PAGES = 5;

type Page = { items: unknown[]; next_cursor?: string; server_time: string };
type Reading = Parameters<typeof fetched>[1];
/** Every page of a list, one after the other; the last one's time is the read's. */
export async function everyPage<T extends Page>(
  send: Send,
  request: Reading,
  guard: (value: unknown) => value is T,
): Promise<{ items: T["items"]; serverTime: string; at: string | null }> {
  const items: T["items"] = [];
  let cursor: string | undefined;
  for (let page = 1; ; page += 1) {
    const query = { ...request.query, limit: 100, ...(cursor ? { cursor } : {}) };
    const answer: Fetched<T> = await fetched(send, { ...request, query }, guard);
    items.push(...answer.data.items);
    cursor = answer.data.next_cursor;
    if (!cursor || page === MOST_PAGES) return { items, serverTime: answer.data.server_time, at: answer.at };
  }
}
/** One that comes on two pages, since others start some meanwhile, is one. */
export const once = <T>(all: readonly T[], idOf: (one: T) => string): T[] =>
  [...new Map([...all].reverse().map((one) => [idOf(one), one])).values()].reverse();

/** A server that answers « introuvable » to a list has no Plans d'achat yet: there are none, and nothing failed. Without a
 * time, which says so (`hasNone`). */
async function orNone<T>(reading: Promise<Fetched<T>>, none: T): Promise<Fetched<T>> {
  try {
    return await reading;
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: none, at: null };
    throw error;
  }
}
export const hasNone = ({ serverTime }: { serverTime: string }) => serverTime === "";

/** `GET /v1/buying-plans`: the open ones of some zones (`zonesKey`), the newest first, in the server's order. */
async function readNear(send: Send, zones: string, entryId?: string): Promise<Fetched<WantedCards>> {
  const { items, serverTime, at } = await everyPage<BuyingPlanPageBody>(
    send,
    {
      method: "GET",
      path: "/v1/buying-plans",
      query: { zone_id: zones.split(","), ...(entryId ? { entry_id: entryId } : {}) },
    },
    isBuyingPlanPage,
  );
  return { data: { items: once(items, ({ id }) => id).map((one) => wanted(one)), serverTime }, at };
}
export const buyingPlansQuery = (send: Send, zones: string) => () =>
  orNone<WantedCards>(readNear(send, zones), { items: [], serverTime: "" });
/** Those for the same product: that entry, its family or a variant of it (« Un plan existe déjà », B32). */
export const buyingLikeQuery = (send: Send, entryId: string, zones: string) => () =>
  orNone<WantedCards>(readNear(send, zones, entryId), { items: [], serverTime: "" });

/** `GET /v1/me/buying-plans`: those they started or joined, whatever their zones are now, in the server's order. */
async function readMine(send: Send): Promise<Fetched<MyWanteds>> {
  const { items, serverTime, at } = await everyPage<MyBuyingPlanPageBody>(
    send,
    { method: "GET", path: "/v1/me/buying-plans" },
    isMyBuyingPlanPage,
  );
  const mine = once(items, ({ plan }) => plan.id).map(({ plan, role, last_proposal_at }) => ({
    plan: wanted(plan),
    role,
    answeredAt: last_proposal_at ?? null,
  }));
  return { data: { items: mine, serverTime }, at };
}
export const myBuyingPlansQuery = (send: Send) => () =>
  orNone<MyWanteds>(readMine(send), { items: [], serverTime: "" });

/** One that's gone leaves the lists read before, theirs too, which the phone keeps as well (T7). */
export function forgetBuyingPlan(client: QueryClient, planId: string) {
  for (const { queryKey } of client.getQueryCache().findAll({ queryKey: ["buying-plans"] }))
    changeKept<WantedCards>(client, queryKey, (kept) => ({
      ...kept,
      data: { ...kept.data, items: kept.data.items.filter(({ id }) => id !== planId) },
    }));
  changeKept<MyWanteds>(client, keys.myBuyingPlans(), (kept) => ({
    ...kept,
    data: { ...kept.data, items: kept.data.items.filter(({ plan }) => plan.id !== planId) },
  }));
}

const place = ({ id, name }: Place): Place => ({ id, name });
/** The reader's own part in it. */
const partOf = (mine: MyBuyingPlanBody | null) => ({
  role: mine?.role ?? null,
  myZones: mine?.zones?.map(place) ?? [],
  version: mine?.version ?? null,
});

/** One that Mon Bro removed, one that never was, and an id outside the contract's pattern, alike (T7). */
const isGone = ({ failure }: FailureError) =>
  failure.kind === "missing" || (failure.kind === "invalid" && failure.param === "buying_plan_id");

type Read = {
  body: BuyingPlanBody;
  mine: MyBuyingPlanBody | null;
  offers: Proposal[];
  /** When the offers were read, by the server's clock. */
  offersAt: string;
  at: string | null;
};

async function readByAnyone(send: Send, planId: string): Promise<Read> {
  const params = { buying_plan_id: planId };
  const [plan, answers] = await Promise.all([
    fetched<BuyingPlanBody>(send, { method: "GET", path: "/v1/buying-plans/{buying_plan_id}", params }, isBuyingPlan),
    everyPage<BuyingPlanProposalPageBody>(
      send,
      { method: "GET", path: "/v1/buying-plans/{buying_plan_id}/proposals", params },
      isBuyingPlanProposalPage,
    ),
  ]);
  const offers = once(answers.items, ({ id }) => id).map((one) => ({ plan: card(one), inZones: null, place: null }));
  return { body: plan.data, mine: null, offers, offersAt: answers.serverTime, at: plan.at };
}

async function readForMe(send: Send, planId: string): Promise<Read> {
  const params = { buying_plan_id: planId };
  const [plan, answers] = await Promise.all([
    fetched<MyBuyingPlanBody>(
      send,
      { method: "GET", path: "/v1/me/buying-plans/{buying_plan_id}", params },
      isMyBuyingPlan,
    ),
    everyPage<MyBuyingPlanProposalPageBody>(
      send,
      { method: "GET", path: "/v1/me/buying-plans/{buying_plan_id}/proposals", params },
      isMyBuyingPlanProposalPage,
    ),
  ]);
  const offers = once(answers.items, ({ campaign }) => campaign.id).map((one) => ({
    plan: card(one.campaign),
    inZones: one.in_my_zones ?? null,
    place: participated(one.participation_state),
  }));
  return { body: plan.data.plan, mine: plan.data, offers, offersAt: answers.serverTime, at: plan.at };
}

/** One plan and its shops' offers, read together: as anyone reads them, or with what's theirs once signed in; null when
 * there's none (T7). */
export const buyingPlanQuery =
  (send: Send, planId: string, signedIn: boolean) => async (): Promise<Fetched<TheirWanted | null>> => {
    let read: Read;
    try {
      read = await (signedIn ? readForMe : readByAnyone)(send, planId);
    } catch (error) {
      if (error instanceof FailureError && isGone(error)) return { data: null, at: null };
      throw error;
    }
    const { body, mine, offers, offersAt, at } = read;
    // Another plan is never shown as this one.
    if (body.id !== planId) throw new FailureError({ kind: "unavailable" });
    return {
      data: {
        ...wanted(body, body.images?.map(buyerImage)),
        zones: body.zones.map(place),
        ...partOf(mine),
        offers,
        // The two are read side by side: the earlier of their times is sure.
        answersTo: Date.parse(offersAt) < Date.parse(body.server_time) ? offersAt : body.server_time,
        serverTime: body.server_time,
      },
      at,
    };
  };

const MEMBERSHIP = "/v1/buying-plans/{buying_plan_id}/membership";

/** In the plan with these zones and no others, for this plan alone (`PUT …/membership`; T18, T29): joining it, or changing
 * them. `version`: what was read of theirs. The same zones again answer the same, so it takes no key of its own. */
export async function joinBuyingPlan(send: Send, planId: string, zoneIds: readonly string[], version: number) {
  const { data } = await fetched<MyBuyingPlanBody>(
    send,
    {
      method: "PUT",
      path: MEMBERSHIP,
      params: { buying_plan_id: planId },
      headers: commandHeaders(null, version),
      body: { zone_ids: [...zoneIds] },
    },
    isMyBuyingPlan,
  );
  if (data.plan.id !== planId || !data.role) throw new FailureError({ kind: "unavailable" });
  return { ...partOf(data), interested: data.plan.interested };
}

/** Out of it (`DELETE …/membership`): what was paid to a shop doesn't change. */
export async function leaveBuyingPlan(send: Send, planId: string, version: number): Promise<void> {
  await fetched(
    send,
    { method: "DELETE", path: MEMBERSHIP, params: { buying_plan_id: planId }, headers: commandHeaders(null, version) },
    (value): value is null => value === null,
  );
}

/** What the server has just said of their part in it, on the phone at once: the plan, and their own list. Both are then
 * read again. */
export async function partMoved(
  client: QueryClient,
  planId: string,
  part: Pick<TheirWanted, "role" | "myZones" | "version"> & { interested?: number },
) {
  const queryKey = keys.buyingPlan(planId);
  // One still out was asked before the answer.
  await Promise.all([
    client.cancelQueries({ queryKey, exact: true }),
    client.cancelQueries({ queryKey: keys.myBuyingPlans(), exact: true }),
  ]);
  changeKept<TheirWanted | null>(client, queryKey, (kept) =>
    kept.data
      ? {
          ...kept,
          data: {
            ...kept.data,
            ...part,
            offers: kept.data.offers.map((one) => ({
              ...one,
              inZones: part.role === null ? null : part.myZones.some(({ id }) => id === one.plan.shop.zoneId),
            })),
          },
        }
      : kept,
  );
  if (part.role === null)
    changeKept<MyWanteds>(client, keys.myBuyingPlans(), (kept) => ({
      ...kept,
      data: { ...kept.data, items: kept.data.items.filter(({ plan }) => plan.id !== planId) },
    }));
  for (const moved of [queryKey, keys.myBuyingPlans(), ["buying-plans"]])
    void client.invalidateQueries({ queryKey: moved });
}

/** Those started, joined or ended since are read again, wherever they're listed. */
const readListsAgain = (client: QueryClient) => {
  for (const queryKey of [keys.myBuyingPlans(), ["buying-plans"], ["buying-like"]])
    void client.invalidateQueries({ queryKey });
};

/** « Publier le Plan d'achat » (`POST /v1/buying-plans`; P01; T54): answers its id. */
export async function createBuyingPlan(send: Send, key: string, body: BuyingPlanCreateBody): Promise<string> {
  const { data } = await fetched<MyBuyingPlanBody>(
    send,
    { method: "POST", path: "/v1/buying-plans", headers: commandHeaders(key), body },
    isMyBuyingPlan,
  );
  if (data.role !== "creator") throw new FailureError({ kind: "unavailable" });
  return data.plan.id;
}
export const planStarted = readListsAgain;

/** « Fermer mon plan » (`POST …/closure`; P06), for good. */
export async function closeBuyingPlan(send: Send, key: string, planId: string): Promise<void> {
  const { data } = await fetched<MyBuyingPlanBody>(
    send,
    {
      method: "POST",
      path: "/v1/buying-plans/{buying_plan_id}/closure",
      params: { buying_plan_id: planId },
      headers: commandHeaders(key),
    },
    isMyBuyingPlan,
  );
  if (data.plan.id !== planId || data.plan.state === "open") throw new FailureError({ kind: "unavailable" });
}
/** It says so on the phone at once, then it's read again. */
export async function planClosed(client: QueryClient, planId: string) {
  const queryKey = keys.buyingPlan(planId);
  await client.cancelQueries({ queryKey, exact: true });
  changeKept<TheirWanted | null>(client, queryKey, (kept) =>
    kept.data ? { ...kept, data: { ...kept.data, state: "closed", takesMembers: false } } : kept,
  );
  void client.invalidateQueries({ queryKey });
  readListsAgain(client);
}

/** « Signaler » (`POST …/reports`; spec §19): the plan stays as it is until Mon Bro decides. */
export async function reportBuyingPlan(send: Send, key: string, planId: string, report: Report): Promise<void> {
  const note = report.note.trim();
  await fetched<ReportReceiptBody>(
    send,
    {
      method: "POST",
      path: "/v1/buying-plans/{buying_plan_id}/reports",
      params: { buying_plan_id: planId },
      headers: commandHeaders(key),
      body: { reason: report.reason, ...(note ? { note } : {}) },
    },
    isReportReceipt,
  );
}
