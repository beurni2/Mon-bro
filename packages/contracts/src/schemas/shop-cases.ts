// A shop's cases (spec §17, §18, §19; ux §15, §26; M19; T6, T7, T9, T14, T34, T42, T43; FQ71, FQ72, FQ128).
// Declared in Stage 4's contract, part 2 (`docs/plans/stage-4-contract.md`). A shop reads why a sale's
// money is held, its own sale and what Mon Bro wrote to it. It never reads the customer's words or
// photos, nor that there are any, nor their name, number, payment reference or case (T9); the customer
// never reads what the shop answered.
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  id,
  input,
  instant,
  noteText,
  serverTime,
  timedPage,
  totalXof,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { ItemCondition } from "./catalog.ts";
import { PrivatePhoto } from "./intents.ts";
import { moneyReference, piecesOfASale, simulated } from "./payments.ts";
import { BranchDebt, PayoutState, saleReference } from "./shop-money.ts";

const caseReference = () =>
  moneyReference("The shop's reference for this case (« Dossier »): never the customer's own case's.");

const photoIds = (description: string) =>
  Type.Array(id(), { minItems: 1, maxItems: 5, uniqueItems: true, description });

export const BranchCaseKind = named(
  "BranchCaseKind",
  "What a shop's case is about: dispute, a customer reported a problem with a sale; payment_taken_back, the partner took back the payment of a sale; not_collected, the last day to collect what a customer bought in a plan has passed and nobody came: it's still theirs, the shop may still hand it over, and the case ends by itself once it does (FQ135); and the three a shop opens itself, about a sale, a payout or a restriction (spec §17).",
  Type.Enum(["dispute", "payment_taken_back", "not_collected", "sale", "payout", "restriction"]),
);

export const BranchCaseState = named(
  "BranchCaseState",
  "open: not taken yet; in_review: someone at Mon Bro looks into it, or looks again at a sale already decided for the shop, whose decision then no longer stands and whose money may be held again; resolved, with its decision; appealed: the shop contested the decision, until it's answered, when it reads resolved again with the decision unchanged (FQ128).",
  Type.Enum(["open", "in_review", "resolved", "appealed"]),
);

export const BranchCaseProblem = named(
  "BranchCaseProblem",
  "With a dispute, what was reported, in these words alone: not_supplied, the product wasn't there or wasn't handed over; asked_more, more was asked than agreed; defective; different, not what was agreed. The customer's own words are never here, nor said to exist (T9).",
  Type.Enum(["not_supplied", "asked_more", "defective", "different"]),
);

export const BranchCaseSale = named(
  "BranchCaseSale",
  "The sale a case is about, as its shop sold it: nothing of its customer's.",
  Type.Object({
    sale_id: id(),
    reference: saleReference(),
    product_title: Type.String({ description: "As accepted (T59)." }),
    condition: ItemCondition,
    quantity: opt(piecesOfASale()),
    final_price_xof: opt(amountXof("Its final price, once set: for all its pieces.", 1)),
    share_xof: opt(
      amountXof(
        "The shop's share of it at the partner, as `BranchBlockedSale.amount_xof`: once handed over, with `at_counter_xof` it makes the final price. Absent before a final price, and once it went back to its buyer.",
        1,
      ),
    ),
    at_counter_xof: opt(
      amountXof(
        "The rest of its price, paid at the counter at the handover: it stays between the shop and its customer (FQ128). Absent before, and when there's none.",
        1,
      ),
    ),
    collected_at: opt(instant("When it was handed over.")),
  }),
);

export const BranchCasePayout = named(
  "BranchCasePayout",
  "The payout a case is about.",
  Type.Object({
    payout_id: id(),
    reference: moneyReference("The payout's reference."),
    state: PayoutState,
    amount_xof: totalXof("Its sum.", 1),
  }),
);

export const BranchCaseQuestion = named(
  "BranchCaseQuestion",
  "Mon Bro's question to the shop: the last one asked. The shop has two days (FQ128); an answer after that still counts until the decision, which may come without it and ends the wait: looked at again, the case may bring a new question.",
  Type.Object({
    text: Type.String(),
    asked_at: instant("When it was asked."),
    answer_by: instant("Until when it's waited for."),
    waits: Type.Boolean({ description: "It waits for an answer: none came, and nothing was decided since." }),
    late: Type.Boolean({ description: "It waits, and that time has passed." }),
    answered_at: opt(instant("When the shop answered.")),
  }),
);

export const BranchCaseEventKind = named(
  "BranchCaseEventKind",
  "One step of the shop's side: opened; taken, someone at Mon Bro looks into it; question, Mon Bro asks; message, Mon Bro writes; answer, the shop writes or adds photos; decided, a second time with the same words when Mon Bro keeps a decision it looked at again; reopened, it looks at a decided sale again; appealed; appeal_answered. Never a step of the customer's, nor that one of theirs is why, nor an internal one.",
  Type.Enum(["opened", "taken", "question", "message", "answer", "decided", "reopened", "appealed", "appeal_answered"]),
);

export const BranchCaseEvent = named(
  "BranchCaseEvent",
  "A step of the case as its shop reads it, never with which operator acted.",
  Type.Object({
    kind: BranchCaseEventKind,
    at: instant("When it happened."),
    text: opt(Type.String({ description: "The shop's own words, or the words written to it." })),
    photos: opt(count("Photos it added.")),
  }),
);

export const BranchCaseDecision = named(
  "BranchCaseDecision",
  "How the case ended, as its shop reads it, once it applies (FQ128): supplied_as_agreed, the case holds none of the money, whether it did or not (FQ145); given_back, the customer gets back what's left of what they paid through the partner, so the share is `not_paid_xof`, or the case's `debt` when it was already paid out; loss_to_shop and loss_not_to_shop, who bears a payment the partner took back, by an approved correction (FQ127), the first with the same two, and only after the handover; closed, answered with nothing decided about the money; the server closes a payment taken back by itself, in our words, when what the sale still held at the partner covered all of it, so nobody has to bear anything; and so for a purchase nobody collected, once it's handed over or its money goes back by something else. While a payout with this sale is on its way, giving back is decided only once the partner has said what became of it, and the case stays as it was (T34).",
  Type.Object({
    outcome: Type.Enum(["supplied_as_agreed", "given_back", "loss_to_shop", "loss_not_to_shop", "closed"]),
    message: Type.String({ description: "What Mon Bro wrote to the shop." }),
    decided_at: instant("When it was decided and applied."),
    not_paid_xof: opt(
      amountXof("With given_back or loss_to_shop, before the payout: what won't be paid to the shop for this sale.", 1),
    ),
  }),
);

export const BranchCaseAppealView = named(
  "BranchCaseAppealView",
  "The shop's own appeal, and the answer once given. It moves no money (FQ128).",
  Type.Object({
    statement: Type.String(),
    sent_at: instant("When it was sent."),
    answer: opt(Type.String({ description: "What Mon Bro wrote back." })),
    answered_at: opt(instant("When Mon Bro answered.")),
  }),
);

const caseFields = {
  id: id(),
  reference: caseReference(),
  kind: BranchCaseKind,
  state: BranchCaseState,
  branch: BranchRef,
  simulated: simulated(),
  problem: opt(BranchCaseProblem),
  sale: opt(BranchCaseSale),
  payout: opt(BranchCasePayout),
  held_xof: opt(
    amountXof(
      "What this case blocks now of the shop's money. Absent when it blocks nothing, as once a payout was sent with it.",
      1,
    ),
  ),
  debt: opt(BranchDebt),
  question: opt(BranchCaseQuestion),
  opened_at: instant("When it was opened."),
  updated_at: instant("When the shop's side of it last changed: never a time that tells of the customer's side."),
};

export const BranchCaseSummary = named(
  "BranchCaseSummary",
  "A case in the shop's list (M19).",
  Type.Object({ ...caseFields }),
);

export const BranchCasePage = timedPage(
  "BranchCasePage",
  "The branch's cases the caller may read: those whose `question.waits` first, then those not resolved, then by last change, then id.",
  BranchCaseSummary,
);

export const BranchCase = named(
  "BranchCase",
  "One case as its shop reads it (M19). Its photos are the shop's own, through short-lived links (T14).",
  Type.Object({
    ...caseFields,
    statement: opt(Type.String({ description: "What the shop wrote when it opened it. Absent for the others." })),
    evidence: Type.Array(PrivatePhoto, { description: "The shop's own photos, and no other." }),
    history: Type.Array(BranchCaseEvent, { description: "The oldest first." }),
    decision: opt(BranchCaseDecision),
    appeal: opt(BranchCaseAppealView),
    can_add: Type.Boolean({
      description:
        "The shop may write or add photos: the case isn't resolved, its own appeal waits, or its `debt` was never back whole yet.",
    }),
    can_appeal: Type.Boolean({
      description: "The decision may be contested, once: `given_back` or `loss_to_shop`, not contested yet.",
    }),
    server_time: serverTime(),
  }),
);

export const BranchCaseAbout = tagged(
  "BranchCaseAbout",
  "What a shop opens a case about: one of the branch's sales or payouts, or the restriction in force.",
  "type",
  [
    named(
      "BranchCaseAboutSale",
      "A sale of the branch's: an owner's or a manager's to ask about. An owner finds one in the blocked sales and the payouts; a manager, at the counter, once sales paid online are handed over there (Stage 6).",
      input({ type: Type.Literal("sale"), sale_id: id() }),
    ),
    named(
      "BranchCaseAboutPayout",
      "A payout of the branch's, once sent: an owner's or a finance role's to ask about.",
      input({ type: Type.Literal("payout"), payout_id: id() }),
    ),
    named(
      "BranchCaseAboutRestriction",
      "The restriction in force on the shop or the branch: an owner's or a manager's to ask about.",
      input({ type: Type.Literal("restriction") }),
    ),
  ],
);

export const BranchCaseCreate = named(
  "BranchCaseCreate",
  "Open a case (M19 / Nouveau dossier): what it's about, what happened, and up to five photos.",
  input({
    about: BranchCaseAbout,
    statement: noteText(1000, "What happened, in the shop's words."),
    photo_upload_ids: opt(photoIds("The caller's own ready `case_evidence` uploads for this shop.")),
  }),
);

export const BranchCaseMessageCreate = named(
  "BranchCaseMessageCreate",
  "Answer Mon Bro's question, or add to a case (`can_add`): words, photos, or both.",
  input(
    {
      text: opt(noteText(1000, "What the shop writes.")),
      photo_upload_ids: opt(photoIds("The caller's own ready `case_evidence` uploads for this shop.")),
    },
    { minProperties: 1 },
  ),
);

export const BranchCaseAppeal = named(
  "BranchCaseAppeal",
  "« Contester cette décision », once, with why.",
  input({ statement: noteText(1000, "Why the shop contests it.") }),
);
