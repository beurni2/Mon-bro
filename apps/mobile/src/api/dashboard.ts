// Stage 2, slice 8d (M04; docs/plans/stage-2-app-dashboard.md): the branch's counts for Espace Pro's
// Accueil (`getBranchDashboard`), for any of its staff. The server gives each count only to someone who
// can act on it there and leaves out the others (T20): absent is kept as null, never as zero. Counts
// alone: no buyer, request, product or amount (T8, T13).
import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isBranchDashboard, type BranchDashboardBody } from "./shapes.ts";

/** The branch's counts as the phone keeps them; null for one the caller can't act on. */
export type ShopCounts = {
  /** Reservations to hand over before their deadline (`confirm_pickups`). */
  pickups: number | null;
  /** Purchases a support case holds (`confirm_pickups`). */
  held: number | null;
  /** Stock lines with fewer units than they promised (`adjust_stock`). */
  stock: number | null;
  /** Open requests the branch hasn't answered (`answer_requests`). */
  leads: number | null;
  /** Its offers to reconfirm after the buyer changed the request (`answer_requests`; T26). */
  offers: number | null;
  /** Lines of its price list to confirm again (`confirm_prices`): last said in stock, and past their 24
   * hours or withdrawn. Null too while none of the branch's prices can reach buyers. */
  prices: number | null;
  /** Packs whose price a buyer waits for, once each (`confirm_prices`). */
  asked: number | null;
  /** The shop's cases with a question from Mon Bro that waits for its answer (M19), among those the caller may read. */
  questions: number | null;
  /** The server's time of the answer (T1). */
  serverTime: string;
};

/** The fields kept, by name (T9's whitelist, on this side). */
export const shopCounts = (body: BranchDashboardBody): ShopCounts => ({
  pickups: body.pickups_due ?? null,
  held: body.on_hold ?? null,
  stock: body.stock_exceptions ?? null,
  leads: body.unanswered_leads ?? null,
  offers: body.offers_to_reconfirm ?? null,
  prices: body.prices_to_confirm ?? null,
  asked: body.price_inquiries ?? null,
  questions: body.case_questions ?? null,
  serverTime: body.server_time,
});

/** `GET /v1/branches/{branch_id}/dashboard` (M04). */
export const branchDashboardQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopCounts>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/branches/{branch_id}/dashboard", params: { branch_id: branchId } },
    isBranchDashboard,
  );
  return { data: shopCounts(answer.data), at: answer.at };
};
