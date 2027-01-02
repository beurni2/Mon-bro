// The Plans d'achat a shop could answer (Stage 7, slice 6; M23; spec §7, §8, §29; ux §16; T7, T9, T12, T18, T20, T31, T52,
// T54, T65; docs/plans/stage-7-app-answer.md): those open now that fit what the branch sells, in its zone, and one of them
// with what the branch can answer it with. The server's predicate alone decides which (T65). What's read is listed here:
// what people want, how many of them there are and where they can collect; never one of them but the first name its creator
// agreed to show, and never another shop's offer (T10, T12).
// `proposePlan`, « Proposer mon plan en cours » (FQ185): a Plan d'offre of the branch's that runs already, its terms as they
// are (T31), under one key (T54). One published for a Plan d'achat names it as it goes (src/api/branchPlans.ts
// `publishPlan`).
import type { QueryClient } from "@tanstack/react-query";

import type { Place } from "../prefs/guest.ts";
import { everyPage, once, wantedDetail, wantedEntry, type WantedDetail } from "./buyingPlans.ts";
import { commandHeaders } from "./commands.ts";
import { keys } from "./keys.ts";
import { ownCard, type OwnCard } from "./products.ts";
import { fetched, type Fetched } from "./query.ts";
import { buyerImage, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isBranchBuyingPlan,
  isBranchBuyingPlanPage,
  type BranchBuyingPlanBody,
  type BranchBuyingPlanPageBody,
} from "./shapes.ts";

/** A Plan d'achat as one shop reads it: what people want, and how many can collect in its zone. */
export type ShopWantedCard = {
  id: string;
  entry: BuyerEntry;
  details: WantedDetail[];
  condition: BranchBuyingPlanBody["condition"];
  /** « Prix souhaité »: nobody sells at it (T29). */
  desired: number;
  /** The first name its creator agreed to show; null once it isn't shown any more. */
  creator: string | null;
  /** The branch's zone. */
  zone: string;
  /** People who still want it and can collect there, each once. */
  here: number;
  endsAt: string;
};
export type ShopWantedLine = ShopWantedCard & {
  /** An offer of this branch's answers it already. */
  answered: boolean;
};
/** One of the branch's products that is what they want. */
export type WantedMatch = {
  registration: string;
  card: OwnCard;
  condition: "new" | "used";
  /** Its Plan d'offre that hasn't closed, and whether it can answer now; no other can be published meanwhile (FQ175). */
  plan: { id: string; canAnswer: boolean } | null;
};
export type ShopWanted = ShopWantedCard & {
  /** Everyone who still wants it, wherever they can collect. */
  everywhere: number;
  /** In each of its open zones. The same person may count in several: they're never added up (T12). */
  zones: { zone: Place; count: number }[];
  matches: WantedMatch[];
  /** The branch's own answer, while that offer runs: its Plan d'offre. */
  answer: string | null;
  serverTime: string;
};
export type ShopWanteds = { items: ShopWantedLine[]; serverTime: string };

const card = (
  body: BranchBuyingPlanPageBody["items"][number] | BranchBuyingPlanBody,
  photos?: BranchBuyingPlanBody["images"],
): ShopWantedCard => ({
  id: body.id,
  entry: wantedEntry(body, photos?.map(buyerImage)),
  details: body.details.map(wantedDetail),
  condition: body.condition,
  desired: body.desired_xof,
  creator: body.creator_name ?? null,
  zone: body.zone.name,
  here: body.interested_here,
  endsAt: body.ends_at,
});

/** `GET /v1/branches/{branch_id}/buying-plans`: the newest first, in the server's order. */
export const branchWantedsQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopWanteds>> => {
  const { items, serverTime, at } = await everyPage<BranchBuyingPlanPageBody>(
    send,
    { method: "GET", path: "/v1/branches/{branch_id}/buying-plans", params: { branch_id: branchId } },
    isBranchBuyingPlanPage,
  );
  return {
    data: { items: once(items, ({ id }) => id).map((one) => ({ ...card(one), answered: one.answered })), serverTime },
    at,
  };
};

const shopWanted = (body: BranchBuyingPlanBody): ShopWanted => ({
  ...card(body, body.images),
  everywhere: body.interested,
  zones: body.zones.map(({ zone, interested }) => ({ zone: { id: zone.id, name: zone.name }, count: interested })),
  matches: body.matches.map((one) => ({
    registration: one.registration_id,
    card: ownCard(one.variant),
    condition: one.condition,
    plan: one.campaign ? { id: one.campaign.id, canAnswer: one.campaign.can_answer } : null,
  })),
  answer: body.answer?.campaign_id ?? null,
  serverTime: body.server_time,
});

/** `GET /v1/branches/{branch_id}/buying-plans/{buying_plan_id}`. One the branch couldn't answer, whatever the reason, isn't
 * found (T7). */
export const branchWantedQuery =
  (send: Send, branchId: string, planId: string) => async (): Promise<Fetched<ShopWanted>> => {
    const { data, at } = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/buying-plans/{buying_plan_id}",
        params: { branch_id: branchId, buying_plan_id: planId },
      },
      isBranchBuyingPlan,
    );
    return { data: shopWanted(data), at };
  };

/** « Proposer mon plan en cours » (`POST …/proposals`; T54): the plan as it is once answered. */
export async function proposePlan(
  send: Send,
  key: string,
  branchId: string,
  planId: string,
  campaignId: string,
): Promise<Fetched<ShopWanted>> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/buying-plans/{buying_plan_id}/proposals",
      params: { branch_id: branchId, buying_plan_id: planId },
      headers: commandHeaders(key),
      body: { campaign_id: campaignId },
    },
    isBranchBuyingPlan,
  );
  return { data: shopWanted(data), at };
}

/** The branch has answered one, or may not any more: Accueil's list and every one read are asked again. */
export function wantedMoved(client: QueryClient, branchId: string) {
  for (const what of ["wanteds", "wanted"]) void client.invalidateQueries({ queryKey: keys.branch(branchId, what) });
}
