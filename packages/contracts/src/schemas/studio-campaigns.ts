// Plans d'offre as Mon Bro's operators read them, and what an administrator decides there (spec §12, §19, §30, §33;
// ux §20, S06; T7, T9, T13, T22, T23, T31, T36, T37, T54, T72; FQ135, FQ140, FQ142, FQ143). Declared in Stage 6's
// contract, part 3 (`docs/plans/stage-6-contract.md` section 3). Counts, where spec §19 says "roster": nobody who takes
// part is named, nor any payment (T13). A price, a date, a place or a close is never changed here.
import Type from "typebox";

import { BranchRef, count, id, input, instant, noteText, serverTime, timedPage, totalXof } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CampaignIfCancelled, publicTerms, shopCardFields } from "./branch-campaigns.ts";
import { CampaignNext, ParticipationEnd } from "./campaigns.ts";
import { YourPart } from "./studio-payments.ts";
import { Operator } from "./studio.ts";

const lineFields = {
  ...shopCardFields,
  branch: BranchRef,
  late: Type.Boolean({
    description:
      "`verifying`, more than a minute past `result_expected_at`, by the server's clock alone, whatever its check has done (spec §33; FQ142): its price isn't known yet, and someone should look.",
  }),
  cancelled_at: opt(instant("With `cancelled`: when.")),
};

export const StudioCampaignSummary = named(
  "StudioCampaignSummary",
  "One plan, on its line in Studio (S06): what its shop's own line says, with the branch it's sold at, and whether its decision waits too long.",
  Type.Object(lineFields),
);

export const StudioCampaignPage = timedPage(
  "StudioCampaignPage",
  "The plans asked for. Those not decided yet, the soonest to close first, so one that waits too long comes before the others; or those that ended, the last to end first; then id.",
  StudioCampaignSummary,
);

export const StudioCampaignStock = named(
  "StudioCampaignStock",
  "Where the plan's pieces are (T22, T23): `kept`, `sold` and `given_back` add up to its places. They move a moment after the plan is decided or cancelled: until then all are `kept`.",
  Type.Object({
    kept: count("Still set aside for the plan."),
    sold: count(
      "Gone to a buyer's purchase, whatever became of it since (`pickups`). Fewer than `confirmed` when a buyer's order ended before the purchase was made: a case, or a payment taken back.",
    ),
    given_back: count(
      "No longer the plan's, back in the branch's stock, where they first make up what it lacks: nobody took them, or nobody buys them any more.",
    ),
    short: opt(
      count(
        "How many pieces the branch's stock lacks now for all it promised, this plan's and others' (M11's `uncovered`), once reservations past their deadline are counted out. Above 0, an open plan takes nobody new (`units_missing`), and a buyer may not get theirs. Absent once the plan has nothing left to hand over.",
      ),
    ),
  }),
);

export const StudioCampaignClose = named(
  "StudioCampaignClose",
  "The plan's last instant and its decision (spec §12; T36): the places on its list, and what became of each, all counted in pieces (ADR-095). The plan's `confirmed`, `to_check` and `not_counted` add up to `listed`, at every moment. Absent before the close, and for a plan cancelled before it.",
  Type.Object({
    listed: count("The pieces on the list at the last instant: paid, or being paid."),
    to_check: count(
      "Of them, those whose payment isn't settled yet: the partner hasn't answered, or its answer is being looked at, as another sum (F13). `being_paid`, by another name. 0 once the plan is decided or cancelled.",
    ),
    decided_at: opt(
      instant("When it was decided, for good (FQ137): `confirmed` is then how many counted. Absent until then."),
    ),
    not_counted: Type.Array(
      Type.Object({ reason: ParticipationEnd, places: count("How many pieces.") }, { description: "One reason." }),
      {
        description:
          "The pieces on the list that don't count, by reason, once each. Before the decision, those already known not to. The reasons it can be: `payment_failed`; `no_place`, paid after the close; `amount_mismatch`; `payment_taken_back`; `dispute`; `not_confirmed`, no answer when the plan was decided; `plan_cancelled`, no answer when it was cancelled. What becomes of the money of a payment that answers later is its own page's to say.",
      },
    ),
  }),
);

export const StudioCampaignPickups = named(
  "StudioCampaignPickups",
  "What became of the purchases of a plan that succeeded (M16; spec §13): one for each buyer, whatever their pieces. `to_hand_over`, `handed_over`, `not_supplied` and `ended` add up to its buyers. The purchases themselves are there a moment after the decision. Present with `successful` alone.",
  Type.Object({
    to_hand_over: count("Not collected yet, `late` and `on_hold` included."),
    handed_over: count("Collected, whatever became of its money since."),
    late: count("Not collected by the last day, and still to hand over (FQ135)."),
    on_hold: count("Held by a customer's case, not handed over until it ends."),
    not_supplied: count("The shop said it can't supply them (FQ140): the buyers' money goes back."),
    ended: count(
      "Neither collected, nor to hand over, nor `not_supplied`: ended by a case, or its payment taken back by the partner.",
    ),
  }),
);

export const StudioCampaignAct = named(
  "StudioCampaignAct",
  "What an administrator decided on this plan: stop, nobody new; resume, new places again; cancel, for good.",
  Type.Enum(["stop", "resume", "cancel"]),
);

export const StudioCampaign = named(
  "StudioCampaign",
  "A plan's page in Studio (S06): its terms as published (T72), its three numbers (T37), its stock, its close, its pickups, and what Mon Bro decided there. Nobody who takes part is named, nor any payment (T13): someone's own purchase is read from their payment or their case.",
  Type.Object({
    ...lineFields,
    published_at: instant("When its shop published it."),
    ...publicTerms,
    next: opt(CampaignNext),
    result_expected_at: instant("When the price should be known (FQ137)."),
    stock: StudioCampaignStock,
    close: opt(StudioCampaignClose),
    pickups: opt(StudioCampaignPickups),
    if_cancelled: opt(CampaignIfCancelled),
    back_xof: opt(
      totalXof(
        "With `unsuccessful` and `cancelled`: what the buyers of the `confirmed` pieces paid for the product, all of which goes back. What the partner gave back by itself between the close and the end is in neither once cancelled, as in `if_cancelled`; and in both once unsuccessful, since that buyer counted. Money the partner shows later, or of another sum, goes back too and isn't in it: `listStudioPaymentsToCheck` with `campaign_id` lists what is left to settle.",
      ),
    ),
    back_buyers: opt(
      count(
        "With `back_xof`: how many buyers it goes back to, fewer than its pieces when some took several (ADR-095).",
      ),
    ),
    unsettled: opt(
      count(
        "How many buyers its decision or its cancellation hasn't been carried out for yet: money not owed back yet, or a purchase not made. It can be above `places`: someone whose payment has no answer yet counts here, even once their seat was taken again. A moment does it, and they read how the plan ended from the first instant. Still above 0 ten minutes after, someone should look. Absent while it runs; optional until Studio reads it.",
      ),
    ),
    left_late: opt(
      count(
        "How many pieces buyers who had paid gave up in the last hour they could, before `cancel_before`: the price everyone read had fallen with them, and rose again without them (T28, T37). Optional until Studio reads it.",
      ),
    ),
    cancelled: opt(
      Type.Object(
        {
          at: instant("When."),
          by: Type.Enum(["shop", "mon_bro"], { description: "Who: the shop itself, or Mon Bro (`decisions`)." }),
        },
        { description: "With `cancelled`." },
      ),
    ),
    answers: opt(
      Type.Array(
        Type.Object({
          buying_plan_id: id("`getStudioBuyingPlan`."),
          title: Type.String({ description: "Its product's title." }),
        }),
        {
          description:
            "The Plans d'achat it answers, the last answered first, ended ones included (ADR-111). Empty for a shop's own. Optional until Studio reads it.",
        },
      ),
    ),
    decisions: Type.Array(
      Type.Object({
        act: StudioCampaignAct,
        reason: Type.String({ description: "As it was given." }),
        by: Operator,
        at: instant("When."),
      }),
      { description: "What Mon Bro decided on this plan, the last first. The shop's own cancellation isn't one." },
    ),
    your_part: opt(YourPart),
    server_time: serverTime(),
  }),
);

const forShop = (what: string) =>
  noteText(300, `Why, in plain words: the shop reads it (M14). ${what} Kept in the audit trail (spec §19).`);

export const StudioCampaignStop = named(
  "StudioCampaignStop",
  "« Arrêter les nouvelles participations » (FQ143): nobody new. Whoever has paid keeps their place, whoever is paying has their five minutes, and the close goes on.",
  input({
    decision: Type.Literal("stop"),
    reason: forShop("Buyers read that the plan takes nobody new for now, never why (A14)."),
  }),
);

export const StudioCampaignResume = named(
  "StudioCampaignResume",
  "« Reprendre les participations »: Mon Bro's stop is lifted. Another reason to take nobody new stays (`stops`).",
  input({
    decision: Type.Literal("resume"),
    reason: noteText(300, "Why, kept in the audit trail (spec §19): the shop doesn't read it."),
  }),
);

export const StudioCampaignCancel = named(
  "StudioCampaignCancel",
  "« Annuler le plan » (FQ143; spec §12): for good. What every buyer paid for the product goes back, and the units return to the branch's stock a moment after (`if_cancelled` says how many and how much, before, and `seen` says that again).",
  input({
    decision: Type.Literal("cancel"),
    reason: forShop("Buyers read that the plan was cancelled and that their money comes back, never why."),
    seen: Type.Object(
      {
        buyers: count("« Acheteurs à rembourser »."),
        pieces: count("How many pieces they paid for."),
        back_xof: totalXof("« Argent qui revient aux acheteurs »."),
      },
      {
        additionalProperties: false,
        description:
          "What the administrator was told that cancelling would do: the plan's `if_cancelled`, as they read it (T54). More of any of the three now, PREVIEW_STALE, and nothing is cancelled; less, and it goes ahead.",
      },
    ),
  }),
);

export const StudioCampaignDecision = tagged(
  "StudioCampaignDecision",
  "What an administrator decides on a running plan (S06; FQ143).",
  "decision",
  [StudioCampaignStop, StudioCampaignResume, StudioCampaignCancel],
);
