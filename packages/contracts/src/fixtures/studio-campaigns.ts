// The same plans as Mon Bro reads them (S06; design handoff 8's brief has no page of Studio's), on Friday 4 December 2026
// and the days after: ./branch-campaigns.ts's figures at the same instants, with the stock, the close and the pickups
// behind them. Three are the fan's plan on another evening, and their summaries say so: its decision waiting too long,
// 28 buyers of the 30, and cancelled after its close. All of it is the simulated partner's money (T44), and everything
// is synthetic (T60).
import { CANCEL_REASON, oil, own, STOP_REASON, television, type More } from "./branch-campaigns.ts";
import { fan, fanSeveral, type plan, type Terms } from "./campaigns.ts";
import type { Examples } from "./examples.ts";
import { branches } from "./world.ts";

const at = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00Z`;
const FRIDAY = at(4, "11:00");
const DECIDED = at(4, "18:06");
const awa = { user_id: "usr_studio_awa", display_name: "Awa Studio" };

interface Behind {
  readonly late?: boolean;
  /** When its shop published it: as it opened, unless said. */
  readonly published?: string;
  readonly stock?: { readonly sold?: number; readonly given_back?: number; readonly short?: number };
  readonly close?: { readonly to_check?: number; readonly not_counted?: readonly (readonly [string, number])[] };
  readonly not_supplied?: number;
  /** How many of its places its end hasn't reached yet, once it has one: none, unless said. */
  readonly unsettled?: number;
  /** How many pieces were given up in the last hour for it: none, unless said. */
  readonly left_late?: number;
  readonly decisions?: readonly { readonly act: string; readonly reason: string; readonly at: string }[];
}

/** A plan as its shop reads it, with what Studio alone reads: never a buyer. */
function read(terms: Terms, now: Parameters<typeof plan>[1], more: More = {}, behind: Behind = {}) {
  const { card, page } = own(terms, now, more);
  const { late = false, close, not_supplied = 0, unsettled = 0, left_late = 0, decisions = [] } = behind;
  const { sold = 0, given_back = 0, short = 0 } = behind.stock ?? {};
  const { cancelled } = more;
  const seen = {
    ...card,
    branch: branches.boutiqueAGounghin,
    late,
    ...(cancelled === undefined ? {} : { cancelled_at: cancelled.at }),
  };
  const result = "result" in page ? page.result : undefined;
  const others = (close?.not_counted ?? []).map(([reason, places]) => ({ reason, places }));
  const { to_check = 0 } = close ?? {};
  const promised = "if_cancelled" in page || (result?.to_hand_over ?? 0) > 0;
  return {
    card: seen,
    page: {
      ...seen,
      published_at: behind.published ?? terms.opens,
      warranty_months: page.warranty_months,
      tiers: page.tiers,
      upfront: page.upfront,
      cancel_before: page.cancel_before,
      pickup: page.pickup,
      ...("next" in page ? { next: page.next } : {}),
      result_expected_at: page.result_expected_at,
      stock: { kept: page.places - sold - given_back, sold, given_back, ...(promised ? { short } : {}) },
      ...(close === undefined
        ? {}
        : {
            close: {
              listed: page.confirmed + to_check + others.reduce((sum, { places }) => sum + places, 0),
              to_check,
              ...("decided_at" in page ? { decided_at: page.decided_at } : {}),
              not_counted: others,
            },
          }),
      ...(result === undefined
        ? {}
        : {
            pickups: {
              to_hand_over: result.to_hand_over,
              handed_over: result.handed_over,
              late: result.late,
              on_hold: result.on_hold,
              not_supplied,
              ended: result.ended - not_supplied,
            },
          }),
      ...("if_cancelled" in page ? { if_cancelled: page.if_cancelled } : {}),
      ...("back_xof" in page ? { back_xof: page.back_xof, back_buyers: page.back_buyers } : {}),
      ...("if_cancelled" in page ? {} : { unsettled }),
      left_late,
      ...(cancelled === undefined ? {} : { cancelled: { at: cancelled.at, by: cancelled.by } }),
      decisions: decisions.map((decision) => ({ ...decision, by: awa })),
      server_time: page.server_time,
    },
  };
}

const running = read(fan, { confirmed: 24, readAt: FRIDAY }, { beingPaid: 3 });
const soon = read(television, { state: "scheduled", confirmed: 0, readAt: FRIDAY }, {}, { published: at(4, "09:20") });
const missed = read(
  oil,
  { state: "unsuccessful", confirmed: 12, readAt: FRIDAY, decidedAt: at(2, "18:04") },
  {},
  { stock: { given_back: oil.places }, close: { not_counted: [["payment_failed", 1]] } },
);
const late = read(
  fan,
  { state: "verifying", confirmed: 28, readAt: at(4, "18:20") },
  { beingPaid: 1 },
  { late: true, close: { to_check: 1, not_counted: [["payment_failed", 1]] } },
);
const stop = { act: "stop", reason: STOP_REASON, at: at(4, "10:40") };
const resume = { act: "resume", reason: "La garantie est confirmée par la facture.", at: at(4, "10:55") };
/** The fan's plan, read by somebody with a role at its shop (FQ150). */
const yours = { ...running.page, your_part: "shop" as const };
const stopped = (readAt: string) =>
  read(fan, { confirmed: 24, readAt }, { stops: ["stopped"] }, { decisions: [stop] }).page;
const resumed = (readAt: string) => read(fan, { confirmed: 24, readAt }, {}, { decisions: [resume, stop] }).page;
/** The fan's plan with every place counted, 10 000 F CFA. */
const thirty = (readAt: string, counter: More["counter"] = {}, not_supplied = 0) =>
  read(
    fan,
    { state: "successful", confirmed: 30, readAt, decidedAt: DECIDED },
    { counter },
    { stock: { sold: 30 }, close: {}, not_supplied },
  ).page;
const cancelledAt = at(3, "15:00");
const cancelled = (readAt: string, given_back: number) =>
  read(
    fan,
    { state: "cancelled", confirmed: 17, readAt },
    { cancelled: { at: cancelledAt, by: "mon_bro" } },
    {
      stock: { given_back },
      unsettled: given_back === 0 ? 17 : 0,
      decisions: [{ act: "cancel", reason: CANCEL_REASON, at: cancelledAt }],
    },
  ).page;

export const STUDIO_CAMPAIGN_EXAMPLES: Record<string, Examples> = {
  listStudioCampaigns: {
    running: {
      summary: "Friday 4 December, 11:00: the fan closes tonight, the television opens tomorrow",
      value: { items: [running.card, soon.card], server_time: FRIDAY },
    },
    late: {
      summary: "On another evening, 18:20: the fan's plan should have been decided by 18:10",
      value: { items: [late.card, soon.card], server_time: at(4, "18:20") },
    },
    ended: {
      summary: "Those that ended: the oil missed its minimum",
      value: { items: [missed.card], server_time: FRIDAY },
    },
    none: { summary: "No plan runs", value: { items: [], server_time: FRIDAY } },
  },
  getStudioCampaign: {
    running: { summary: "24 paid, 3 being paid, 3 free; thirty pieces set aside", value: running.page },
    scheduled: { summary: "Published, open tomorrow at 8:00", value: soon.page },
    answering: {
      summary: "The same, published in answer to Ben's Plan d'achat (Stage 7)",
      value: { ...soon.page, answers: [{ buying_plan_id: "pa_7Qm4Tz2Wc8", title: "Smart TV 43 pouces" }] },
    },
    full: {
      summary: "Every place is paid, three hours before the close: 10 000 F CFA for now",
      value: read(fan, { confirmed: 30, readAt: at(4, "15:00") }).page,
    },
    units_missing: {
      summary: "A piece broke: the branch's stock is short of one it promised, so nobody new",
      value: read(
        fan,
        { confirmed: 24, readAt: FRIDAY },
        { beingPaid: 3, stops: ["units_missing"] },
        { stock: { short: 1 } },
      ).page,
    },
    several_each: {
      summary: "Up to three pieces each: 24 paid by 14 people, 3 being paid, 3 free (ADR-095)",
      value: read(fanSeveral, { confirmed: 24, readAt: FRIDAY }, { beingPaid: 3, buyers: 14 }).page,
    },
    several_each_collecting: {
      summary: "Thirty pieces for 17 people, whose purchases are counted one each: 15 handed over, two to come",
      value: read(
        fanSeveral,
        { state: "successful", confirmed: 30, readAt: at(8, "17:00"), decidedAt: DECIDED },
        { buyers: 17, counter: { handed_over: 15 }, pieces: { handed_over: 27, ended: 0 } },
        { stock: { sold: 30 }, close: {} },
      ).page,
    },
    yours: { summary: "For an administrator who works at that shop: another person decides", value: yours },
    stopped: { summary: "Stopped by Mon Bro this morning, with the reason its shop reads", value: stopped(FRIDAY) },
    stopped_then_closed: {
      summary: "Never opened again: 24 buyers at 12 000 F CFA, and the six other pieces back in stock",
      value: read(
        fan,
        { state: "successful", confirmed: 24, readAt: at(4, "18:12"), decidedAt: at(4, "18:01") },
        {},
        { stock: { sold: 24, given_back: 6 }, close: {}, decisions: [stop] },
      ).page,
    },
    resumed: { summary: "Its places are open again: both decisions stay on the page", value: resumed(FRIDAY) },
    verifying: {
      summary: "18:02: thirty on the list, 28 paid, and two payments the partner hasn't answered for",
      value: read(
        fan,
        { state: "verifying", confirmed: 28, readAt: at(4, "18:02") },
        { beingPaid: 2 },
        { close: { to_check: 2 } },
      ).page,
    },
    late: {
      summary: "Another evening, 18:20: one payment was refused, and the other still has no answer",
      value: late.page,
    },
    late_given_back: {
      summary:
        "18:25, and the partner has taken a buyer's payment back since the close: they still count for the price, and a cancellation would give back to the 27 others",
      value: {
        ...late.page,
        if_cancelled: { buyers: 27, pieces: 27, back_xof: 27 * late.page.upfront.amount_xof },
        server_time: at(4, "18:25"),
      },
    },
    successful: { summary: "Thirty buyers, 10 000 F CFA: every piece is sold", value: thirty(at(4, "18:12")) },
    collecting: {
      summary: "Tuesday 8 December: 24 handed over, one held by a customer's case, one the shop can't supply",
      value: thirty(at(8, "17:00"), { handed_over: 24, on_hold: 1, ended: 1 }, 1),
    },
    not_collected: {
      summary: "The day after the last one: two pieces nobody came for, still to hand over (FQ135)",
      value: thirty(at(12, "09:00"), { handed_over: 27, late: 2, ended: 1 }, 1),
    },
    fewer: {
      summary:
        "Another evening: 28 buyers at 12 000 F CFA, one payment refused and one without an answer at 18:11; the partner took a buyer's money back before the purchase was made, so 27 pieces were sold",
      value: read(
        fan,
        { state: "successful", confirmed: 28, readAt: at(8, "17:00"), decidedAt: at(4, "18:11") },
        { counter: { handed_over: 20, ended: 1 } },
        {
          stock: { sold: 27, given_back: 3 },
          close: {
            not_counted: [
              ["payment_failed", 1],
              ["not_confirmed", 1],
            ],
          },
        },
      ).page,
    },
    unsuccessful: { summary: "Twelve buyers of the twenty needed: every piece is free again", value: missed.page },
    cancelled: {
      summary: "Cancelled by Mon Bro: 51 000 F CFA go back to 17 buyers",
      value: cancelled(at(3, "15:05"), fan.places),
    },
    cancelled_by_shop: {
      summary: "Cancelled by its shop: Mon Bro decided nothing",
      value: read(
        fan,
        { state: "cancelled", confirmed: 17, readAt: at(3, "15:05") },
        { cancelled: { at: cancelledAt, by: "shop" } },
        { stock: { given_back: fan.places } },
      ).page,
    },
    cancelled_after_close: {
      summary:
        "Another evening: its decision waited too long, and Mon Bro cancelled it. 84 000 F CFA go back to the 28 who had paid; a payment without an answer would come back too",
      value: read(
        fan,
        { state: "cancelled", confirmed: 28, readAt: at(4, "18:40") },
        { cancelled: { at: at(4, "18:35"), by: "mon_bro" } },
        {
          stock: { given_back: fan.places },
          close: {
            not_counted: [
              ["payment_failed", 1],
              ["plan_cancelled", 1],
            ],
          },
          decisions: [{ act: "cancel", reason: "Le partenaire de paiement ne répond plus.", at: at(4, "18:35") }],
        },
      ).page,
    },
  },
  decideStudioCampaign: {
    stopped: { summary: "Nobody new from now on: the 24 who paid keep their place", value: stopped(stop.at) },
    resumed: { summary: "New places again, from now on", value: resumed(resume.at) },
    cancelled: {
      summary: "Cancelled for good: 51 000 F CFA go back, and the thirty pieces a moment after",
      value: cancelled(cancelledAt, 0),
    },
  },
};
