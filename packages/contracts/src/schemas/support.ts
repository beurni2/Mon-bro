// Support cases and Studio's support and moderation queues (spec §17, §19, §20, §32; ux §19;
// B30, S04, S05; T8, T9, T13, T14). A buyer opens a case about a reservation, a purchase or their
// account; a pickup problem before the handover holds the purchase until the case resolves (spec §14,
// §17). Studio finds an account only masked, opens it only through a case with a recorded reason
// (T13), and decides the reported requests, reviews and messages with a reason that stays in the
// audit trail. No Studio answer carries a buyer's budget (T8), a whole phone number (T13), a pickup
// code, or a whole thread: a reported message is read as its snapshot alone.
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  id,
  input,
  instant,
  noteText,
  phoneSuffix,
  serverTime,
  timedPage,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { ReservationState, PurchaseState } from "./counter.ts";
import {
  BranchOfferState,
  IntentCondition,
  IntentProduct,
  IntentState,
  IntentWarranty,
  PrivatePhoto,
  ReportReason,
  Requirement,
} from "./intents.ts";
import { moneyReference, PaymentProblem, PaymentState, piecesOfASale, Refund, simulated } from "./payments.ts";
import { BranchCaseAppealView, BranchCasePayout, BranchCaseQuestion, BranchCaseSale } from "./shop-cases.ts";
import { CorrectionOption, CorrectionWait, StudioCorrection } from "./studio-corrections.ts";
import { HoldReason, StudioPaidOrder, YourPart } from "./studio-payments.ts";
import { CatalogVariantRef } from "./catalog.ts";
import { ShopRecording } from "./shop-details.ts";
import { Operator } from "./studio.ts";
import { UploadStatus } from "./uploads.ts";

const reference = (description: string) =>
  Type.String({
    pattern: "^[A-Z0-9]{4}-[A-Z0-9]{4}$",
    description: `${description} Random: it names nothing else and is never a secret (T13).`,
  });

const reason = (description = "The operator's reason, kept in the audit trail (spec §19).") =>
  noteText(500, description);

const photoUploadIds = (description: string) =>
  Type.Array(id(), { minItems: 1, maxItems: 5, uniqueItems: true, description });

// The buyer's cases (B30; spec §17).

export const SupportCaseKind = named(
  "SupportCaseKind",
  "What a buyer's case is about (spec §17, §32): pickup_problem, a problem at the counter before the handover, which holds the purchase until the case resolves (spec §14); purchase_problem, after the handover (a defect, a mismatch); payment_problem, about a payment made through the partner, before or after the handover; deletion_request, the account's deletion; other. A case Studio opens for an account (`createStudioSupportCase`) is Studio's alone: its buyer never lists or reads it, since a lost or recycled number may be in someone else's hands (spec §32; T13).",
  Type.Enum(["pickup_problem", "purchase_problem", "payment_problem", "deletion_request", "other"]),
);

export const StudioSupportCaseKind = named(
  "StudioSupportCaseKind",
  "What an account's case is about, in its account's pages: a buyer's kinds (`SupportCaseKind`); account_recovery, a lost or recycled number, which only Studio opens for an account (spec §32); and purchase_not_collected and purchase_not_supplied, which the server opens by itself about what the buyer of a plan has to collect (FQ135, FQ140), and through which support may reach them.",
  Type.Enum([
    "pickup_problem",
    "purchase_problem",
    "payment_problem",
    "account_recovery",
    "deletion_request",
    "other",
    "purchase_not_collected",
    "purchase_not_supplied",
  ]),
);

export const StudioCaseKind = named(
  "StudioCaseKind",
  "What a case is about, in Studio's queue: an account's kinds; payment_problem, a buyer's about a payment (S07); money_recovery, money to get back, which the server opens by itself: what a shop owes after a decision, or a payment the partner took back (spec §17); two more the server opens by itself, about what the buyer of a plan has to collect: purchase_not_collected, its last day of collection has passed and it's still there (FQ135), and purchase_not_supplied, its shop said it can't supply it, and its buyer's money left (FQ140); and a shop's own, shop_sale, shop_payout and shop_restriction (M19).",
  Type.Enum([
    "pickup_problem",
    "purchase_problem",
    "payment_problem",
    "account_recovery",
    "deletion_request",
    "other",
    "money_recovery",
    "purchase_not_collected",
    "purchase_not_supplied",
    "shop_sale",
    "shop_payout",
    "shop_restriction",
  ]),
);

export const SupportCaseState = named(
  "SupportCaseState",
  'open: sent, not yet taken ("Dossier envoyé"); in_review: an operator took it ("Pris en charge"); resolved, with its resolution; appealed: the buyer contested the resolution ("Recours en cours"), until an admin answers, when it reads resolved again with the appeal\'s answer (spec §17) and the resolution unchanged (FQ72), but for a paid sale found supplied as agreed: its appeal, upheld, gives a second resolution in place of the first (FQ128). Studio also reads appealed while a shop\'s appeal waits (`StudioCaseShop.appeal`), until its answer, when the case goes back to the state it had; the buyer doesn\'t.',
  Type.Enum(["open", "in_review", "resolved", "appealed"]),
);

export const SupportSubjectInput = named(
  "SupportSubjectInput",
  "What the case is about: a reservation, a purchase or a request of the buyer's own. Another's answers NOT_FOUND naming `subject` (T7).",
  input({ type: Type.Enum(["reservation", "purchase", "intent"]), id: id() }),
);

export const SupportPaymentInput = named(
  "SupportPaymentInput",
  "The buyer's own payment a payment_problem is about, and what's wrong: one of the payment's `problems` now (STATE_CONFLICT otherwise). Another's answers NOT_FOUND naming `payment` (T7).",
  input({ payment_id: id(), problem: PaymentProblem }),
);

export const SupportCaseCreate = named(
  "SupportCaseCreate",
  "Open a case (B30): its kind, what it's about, the buyer's statement and up to five photos of evidence, each the buyer's own ready `case_evidence` upload, attached nowhere else (T14). pickup_problem names a reservation of theirs; purchase_problem, a purchase of theirs; payment_problem, a `payment` of theirs and no subject; deletion_request names nothing; other may name any of the three. A reservation or a purchase a plan made goes with none of these: its case is a payment_problem, on its `payment_id` (ADR-078). account_recovery is Studio's to open (`createStudioSupportCase`).",
  input({
    kind: SupportCaseKind,
    subject: opt(SupportSubjectInput),
    payment: opt(SupportPaymentInput),
    statement: noteText(1000, "What happened, in the buyer's words."),
    photo_upload_ids: opt(photoUploadIds("Evidence: the buyer's ready `case_evidence` uploads.")),
  }),
);

export const SupportCaseMessageCreate = named(
  "SupportCaseMessageCreate",
  'Add to a case not resolved (open, in review or appealed; B30 "Ajouter une précision", "Renvoyer cette photo"): a text, photos, or both, the photos as `SupportCaseCreate` takes them. A resolved case answers STATE_CONFLICT: appeal it instead.',
  input(
    { text: opt(noteText(1000, "What the buyer adds.")), photo_upload_ids: opt(photoUploadIds("More evidence.")) },
    { minProperties: 1 },
  ),
);

export const SupportCaseAppeal = named(
  "SupportCaseAppeal",
  'Contest a resolution once (B30 "Contester cette décision"; spec §17: an appeal route), with why. The case and its evidence are kept. Nothing done is undone (FQ72), but for a paid sale found supplied as agreed: before the shop is paid, the appeal may hold its money again (FQ145) and turn the decision around (FQ128).',
  input({ statement: noteText(1000, "Why the buyer contests it.") }),
);

export const SupportSubject = named(
  "SupportSubject",
  "What a case is about, as its buyer reads it: the reference they hold, the product and the branch.",
  Type.Object({
    type: Type.Enum(["reservation", "purchase", "intent"]),
    id: id(),
    reference: opt(
      reference(
        "The reservation's or purchase's reference, as the buyer shows it at the counter; a request's, its reference (FQ48).",
      ),
    ),
    title: Type.String({ description: "The product's title." }),
    branch: opt(BranchRef),
  }),
);

export const SupportCasePayment = named(
  "SupportCasePayment",
  "The payment a payment_problem is about, as its buyer reads it (B30; spec §17, §24): its reference, the product and the shop as accepted, what's wrong and, once decided, what was. Its amounts are the payment's own (`getPaymentAttempt`).",
  Type.Object({
    payment_id: id(),
    reference: reference("The payment's reference."),
    problem: PaymentProblem,
    product_title: Type.String({ description: "The product's title, as accepted (T59)." }),
    branch: BranchRef,
    simulated: Type.Boolean({
      description: "The simulated partner's money: shown with « Simulation — aucun argent réel » (T44; ADR-009).",
    }),
    decision: opt(
      Type.Enum(["supplied_as_agreed", "given_back"], {
        description:
          "With a resolution of a problem about the shop (FQ128): supplied as agreed; or what remains of the money paid through the partner goes back. Absent for a problem that closed on the partner's word.",
      }),
    ),
    awaiting_recovery: Type.Boolean({
      description:
        "Given back, but the shop was already paid: the refund leaves only once that money is back at the partner (FQ128). It's never said to be on its way then (T34).",
    }),
  }),
);

export const SupportEventKind = named(
  "SupportEventKind",
  "One step of a case's history, as its buyer reads it: opened; evidence_added; buyer_message; taken (someone at Mon Bro took it); support_message (written to the buyer); resolved; appealed; appeal_answered. Never Studio's internal steps (`StudioSupportEventKind`).",
  Type.Enum([
    "opened",
    "evidence_added",
    "buyer_message",
    "taken",
    "support_message",
    "resolved",
    "appealed",
    "appeal_answered",
  ]),
);

export const StudioSupportEventKind = named(
  "StudioSupportEventKind",
  "One step of a case's history, as Studio reads it: the buyer's eight (`SupportEventKind`); note (internal, never the buyer's or the shop's) and account_action (an access, a session revocation, a request recorded); shop_asked, a question to the shop, and shop_message, words written to it, or what it was told that it bears of a payment taken back while the case goes on for the rest; shop_answered; shop_appealed and shop_appeal_answered; news_promised, a date for the buyer's next news; decision_recorded, a decision that waits for the partner's word on a payout; money_returned, the partner confirmed that the shop's money came back.",
  Type.Enum([
    "opened",
    "evidence_added",
    "buyer_message",
    "taken",
    "support_message",
    "resolved",
    "appealed",
    "appeal_answered",
    "note",
    "account_action",
    "shop_asked",
    "shop_message",
    "shop_answered",
    "shop_appealed",
    "shop_appeal_answered",
    "news_promised",
    "decision_recorded",
    "money_returned",
  ]),
);

export const SupportEvent = named(
  "SupportEvent",
  "A step in the buyer's history of their case: never an internal note, an account action or which operator acted.",
  Type.Object({
    kind: SupportEventKind,
    at: instant("When it happened, by the server's clock."),
    text: opt(Type.String({ description: "The buyer's own words, or the words written to them." })),
    photos: opt(count("Photos it added.")),
  }),
);

export const SupportOutcome = named(
  "SupportOutcome",
  "How a case resolved (spec §14, §17): hold_lifted, the handover may go ahead, by a new deadline (FQ73); reservation_cancelled, the reservation released once and reading `resolved`, its units free, its code invalid and its purchase cancelled; closed, settled with nothing changed in Mon Bro (a remedy agreed with the shop, an account request recorded, an answer given). A pickup_problem that holds a reservation resolves only with hold_lifted or reservation_cancelled; closed is for a case that holds nothing, and for every payment_problem: its `payment.decision` says what was decided, which for a purchase a plan made also lets the handover go ahead or ends it.",
  Type.Enum(["hold_lifted", "reservation_cancelled", "closed"]),
);

export const SupportMoney = named(
  "SupportMoney",
  'What a resolution means for the buyer\'s money (B30 "Conséquences de la décision"): paid online, paid at the counter, and a refund due. For a case about a reservation or a purchase, nothing is paid online and no refund is due through Mon Bro, so both are 0 (T44).',
  Type.Object({
    paid_online_xof: amountXof("Paid online for the purchase."),
    paid_at_counter_xof: amountXof("Paid at the counter for it."),
    refund_due_xof: amountXof(
      "What the decision gives back through the partner, as it was then: the payment says what became of it (`getPaymentAttempt`).",
    ),
  }),
);

export const SupportResolution = named(
  "SupportResolution",
  "The case's resolution, as its buyer reads it: the outcome, the words written to them, when, and the money, for a case about a reservation, a purchase or a payment. Never the operator's internal reason.",
  Type.Object({
    outcome: SupportOutcome,
    message: Type.String({ description: "What Studio wrote to the buyer." }),
    decided_at: instant("When it was decided."),
    new_deadline: opt(instant("With hold_lifted: the reservation's new deadline (FQ73).")),
    money: opt(SupportMoney),
  }),
);

export const SupportAppeal = named(
  "SupportAppeal",
  "The buyer's appeal and, once given, the admin's answer, which records any remedy agreed. It leaves the resolution as it was (FQ72), but for a paid sale found supplied as agreed: upheld, the resolution is the second one (FQ128).",
  Type.Object({
    statement: Type.String(),
    sent_at: instant("When it was sent."),
    answer: opt(Type.String({ description: "What Studio wrote back." })),
    answered_at: opt(instant("When Studio answered.")),
  }),
);

export const SupportCase = named(
  "SupportCase",
  "A case the buyer opened, for them alone (B30): its reference, what it's about, the statement and evidence (through short-lived URLs, T14), whether it holds the purchase, its history, its resolution and appeal.",
  Type.Object({
    id: id(),
    reference: reference('The case\'s reference: "Ton dossier".'),
    kind: SupportCaseKind,
    state: SupportCaseState,
    subject: opt(SupportSubject),
    payment: opt(SupportCasePayment),
    statement: Type.String(),
    evidence: Type.Array(PrivatePhoto),
    on_hold: Type.Boolean({
      description:
        "The case holds its purchase: no handover until it resolves, and the reservation's deadline waits (spec §14, §17). For a payment_problem, true only when it holds the handover of a purchase a plan made (T25): the shop's money it may hold is the shop's and Studio's to read (T42).",
    }),
    history: Type.Array(SupportEvent, { description: "Oldest first." }),
    resolution: opt(SupportResolution),
    appeal: opt(SupportAppeal),
    next_news_at: opt(
      instant(
        "« Prochaine nouvelle le… »: when Mon Bro said it would write again (spec §19). A date for news, never for money. Absent when none was given, and once the case is resolved.",
      ),
    ),
    opened_at: instant("When it was opened."),
    updated_at: instant("When the buyer's side of it last changed: never a time that tells of the shop's."),
    server_time: serverTime(),
  }),
);

export const SupportCaseSummary = named(
  "SupportCaseSummary",
  "A case in its buyer's list.",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: SupportCaseKind,
    state: SupportCaseState,
    subject: opt(SupportSubject),
    payment: opt(SupportCasePayment),
    on_hold: Type.Boolean(),
    opened_at: instant("When it was opened."),
    updated_at: instant("When the buyer's side of it last changed: never a time that tells of the shop's."),
  }),
);

export const SupportCasePage = timedPage(
  "SupportCasePage",
  "The cases the buyer opened: open, in review and appealed first, then by last change, then id. Never a case Studio opened for the account.",
  SupportCaseSummary,
);

// Studio: accounts (S04; spec §19, §32; T13).

export const StudioAccountSearch = tagged(
  "StudioAccountSearch",
  "Find an account (S04) by the end of its number or by a reference. Sent in this body, never in a path or a query string; never logged, kept or cached; the audit records who searched and when, never what (T13).",
  "by",
  [
    named(
      "StudioAccountSearchByDigits",
      "The number's last four to eight digits.",
      input({ by: Type.Literal("phone_digits"), digits: Type.String({ pattern: "^[0-9]{4,8}$" }) }),
    ),
    named(
      "StudioAccountSearchByReference",
      "An account's reference, or the reference of one of its cases, reservations or purchases.",
      input({ by: Type.Literal("reference"), reference: Type.String({ pattern: "^[A-Z0-9]{4}-[A-Z0-9]{4}$" }) }),
    ),
  ],
);

export const StudioCaseRef = named(
  "StudioCaseRef",
  "A case, by its reference and kind, as it stands for its account: resolved while only its shop's appeal waits, which is no reason to open the account (T13).",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: StudioSupportCaseKind,
    state: SupportCaseState,
  }),
);

export const StudioAccountMatch = named(
  "StudioAccountMatch",
  "An account found, masked (S04 / Recherche masquée): its reference to copy, the number's last two digits, and its cases. Nothing more until it's opened through a case with a reason (T13).",
  Type.Object({
    account_id: id(),
    reference: reference("The account's reference, to copy for support (spec §24)."),
    phone_suffix: phoneSuffix(),
    cases: Type.Array(StudioCaseRef, { description: "Its open cases, newest first." }),
  }),
);

export const StudioAccountSearchResult = named(
  "StudioAccountSearchResult",
  'The accounts found, at most 20, masked. None is "Aucun compte trouvé", told apart from an empty queue. `more` says more matched than shown: type more digits.',
  Type.Object({
    items: Type.Array(StudioAccountMatch, { maxItems: 20 }),
    more: Type.Boolean(),
    server_time: serverTime(),
  }),
);

export const StudioSupportCaseCreate = named(
  "StudioSupportCaseCreate",
  "Open a case for an account found (S04): a lost or recycled number, a deletion asked for by another way, or another account matter, with what the person said. Studio's alone: the account's buyer never lists or reads it. Support's and admin's.",
  input({
    account_id: id("From the search."),
    kind: Type.Enum(["account_recovery", "deletion_request", "other"]),
    statement: noteText(1000, "What the person said, as support recorded it."),
  }),
);

export const StudioAccountAccessCreate = named(
  "StudioAccountAccessCreate",
  "Open an account (S04 / Motif d'accès): the case it's for, which must be that account's (INVALID_REQUEST naming `case_id` otherwise) and not resolved (STATE_CONFLICT otherwise), and the reason. The access is audited with the operator, the time and the reason, and lasts an hour, or until its case is resolved (T13; ADR-058). Never the operator's own account (FORBIDDEN).",
  input({ account_id: id("From the search."), case_id: id(), reason: reason("Why the account is opened.") }),
);

export const StudioAccountState = named(
  "StudioAccountState",
  "active; recovery_requested, a lost or recycled number recorded, more proof needed before the payment history (spec §32); deletion_requested, recorded, to be processed with spec §32's deletion in Stage 8.",
  Type.Enum(["active", "recovery_requested", "deletion_requested"]),
);

export const StudioAccountActionKind = named(
  "StudioAccountActionKind",
  "What Studio may do with an opened account in Stage 2: revoke_sessions; record_recovery; record_deletion. Moving an account to a new number, restoring payment history and processing a deletion come with spec §32 in Stage 8.",
  Type.Enum(["revoke_sessions", "record_recovery", "record_deletion"]),
);

export const StudioAccountAccess = named(
  "StudioAccountAccess",
  "An account access: the case, the reason, who opened it and when, and until when it lasts.",
  Type.Object({
    id: id(),
    case: StudioCaseRef,
    reason: Type.String(),
    opened_by: Operator,
    opened_at: instant("When it was opened."),
    expires_at: instant(
      "When it ends at the latest; it ends sooner if its case is resolved. Open it again, with a reason, after.",
    ),
  }),
);

export const StudioAccount = named(
  "StudioAccount",
  "An opened account, still masked (S04 / Compte): its reference, the number's last two digits, its state, its zones, its active sessions and its cases. Never a budget, a private note, a pickup code or the whole number (T8, T13).",
  Type.Object({
    id: id(),
    reference: reference("The account's reference."),
    phone_suffix: phoneSuffix(),
    state: StudioAccountState,
    zones: Type.Array(ZoneRef, { description: "Mes zones." }),
    active_sessions: count(
      "Its app sessions still usable: not ended, with a refresh token neither spent nor expired (ADR-058).",
    ),
    created_at: instant("When it was made."),
    cases: Type.Array(StudioCaseRef, { description: "Its cases, newest first." }),
  }),
);

export const StudioAccountView = named(
  "StudioAccountView",
  "An opened account and the access that opened it, with the actions the operator's roles allow.",
  Type.Object({
    access: StudioAccountAccess,
    account: StudioAccount,
    allowed_actions: Type.Array(StudioAccountActionKind, {
      uniqueItems: true,
      description:
        "What may be done now: revoke_sessions always; record_recovery while the account isn't recovery_requested, record_deletion while it isn't deletion_requested.",
    }),
    server_time: serverTime(),
  }),
);

export const StudioSessionRevocation = named(
  "StudioSessionRevocation",
  "Revoke the account's sessions (a lost or recycled number: spec §32), with the reason.",
  input({ reason: reason() }),
);

export const StudioAccountRequestCreate = named(
  "StudioAccountRequestCreate",
  "Record a recovery or a deletion request on the account (S04 / Récupération ou suppression), with the reason. Recording the state the account already has answers STATE_CONFLICT.",
  input({ kind: Type.Enum(["recovery", "deletion"]), reason: reason() }),
);

export const StudioAccountAction = named(
  "StudioAccountAction",
  "What an account action did (S04 / Demande traitée): who, when, why, under which case, and the account before and after; a revocation says how many sessions it ended.",
  Type.Object({
    id: id(),
    kind: StudioAccountActionKind,
    case: StudioCaseRef,
    reason: Type.String(),
    by: Operator,
    at: instant("When it was done."),
    sessions_ended: opt(count("With revoke_sessions: the sessions it ended that could still be used.")),
    state_before: StudioAccountState,
    state_after: StudioAccountState,
    active_sessions_after: count("The account's app sessions still usable after it."),
    server_time: serverTime(),
  }),
);

// Studio: support cases (S04; spec §17, §19).

export const StudioCaseAccount = named(
  "StudioCaseAccount",
  "A case's account, masked: open it through `openStudioAccount` for more (T13).",
  Type.Object({ account_id: id(), reference: reference("The account's reference."), phone_suffix: phoneSuffix() }),
);

export const StudioSupportSubject = named(
  "StudioSupportSubject",
  "What a case is about, as support reads it: the reservation's or purchase's state and amounts, the branch; never the code (T13) or the buyer's budget (T8).",
  Type.Object({
    type: Type.Enum(["reservation", "purchase", "intent"]),
    id: id(),
    reference: opt(reference("The reservation's or purchase's reference; a request's, its reference (FQ48).")),
    title: Type.String({ description: "The product's title." }),
    quantity: opt(piecesOfASale()),
    branch: opt(BranchRef),
    reservation_state: opt(ReservationState),
    purchase_state: opt(PurchaseState),
    total_xof: opt(amountXof("The total agreed.")),
    amount_due_xof: opt(amountXof("What's still to pay at the counter.")),
    deadline: opt(instant("The reservation's deadline, waiting while a case holds it.")),
  }),
);

export const StudioSupportEvent = named(
  "StudioSupportEvent",
  "A step in a case's history as Studio reads it: every step, internal notes included, with the operator who acted. Account actions are for whoever may open an account (support and administration): finance's history has none.",
  Type.Object({
    kind: StudioSupportEventKind,
    at: instant("When it happened."),
    text: opt(Type.String()),
    photos: opt(count("Photos it added.")),
    proofs: opt(count("With note: the proofs it attached.")),
    next_news_at: opt(instant("With news_promised: the date given to the buyer.")),
    by: opt(Operator),
  }),
);

export const StudioProof = named(
  "StudioProof",
  "A proof an operator attached: a photo or a PDF, such as the partner's written answer. Private: finance and administration alone read the file, through a URL signed for this operator and audited (T14), since it may name the partner's references or the payer. Support reads that it's there, and the note that came with it.",
  Type.Object({
    id: id(),
    content_type: Type.Enum(["image/jpeg", "image/png", "application/pdf"]),
    url: opt(
      Type.String({
        format: "uri",
        pattern: "^https://",
        description: "Works until `url_expires_at`. Both are absent for support.",
      }),
    ),
    url_expires_at: opt(instant("When the URL stops working: an hour at most.")),
    added_at: instant("When it was attached."),
    by: Operator,
  }),
);

export const StudioCaseProduct = named(
  "StudioCaseProduct",
  "What became of a product already handed over, before its money goes back (FQ128): returned, the buyer brought it back to the shop; never_received, the buyer never had it, whatever the handover says.",
  Type.Enum(["returned", "never_received"]),
);

export const StudioCaseMoney = named(
  "StudioCaseMoney",
  "« L’argent de ce dossier » (S07; spec §17): the payment, its refunds, and the shop's share with what holds it, each with its state and its sum. By our references alone, for every role that reads the case: the partner's are on the payment's own page, finance's and administration's (S09).",
  Type.Object({
    payment_id: id(),
    payment_reference: moneyReference("The payment's reference."),
    payment_state: PaymentState,
    simulated: simulated(),
    problem: opt(PaymentProblem),
    received_xof: opt(amountXof("What the partner says it took, fees included.")),
    taken_back_xof: opt(amountXof("With `reversed`: what the partner took back from us.", 1)),
    confirmed_back_xof: amountXof("What went back to the buyer, on the partner's word (T34): its refunds confirmed."),
    refund_owed_xof: amountXof("What's still to give back: its refunds not settled, sent or not."),
    refunds: Type.Array(Refund, {
      description:
        "Every refund of the payment, the first owed first, as its buyer reads it: one with `awaiting_recovery` waits for the shop's money (FQ128).",
    }),
    at_counter_xof: opt(amountXof("Paid at the counter: it stays between the buyer and the shop (FQ128).")),
    order: opt(StudioPaidOrder),
    decision: opt(
      Type.Enum(["supplied_as_agreed", "given_back", "loss_to_shop", "loss_not_to_shop"], {
        description:
          "What was last decided about the shop for this payment (FQ128), by any case about it, this one or another, a buyer's appeal waiting or not; for a payment taken back, who bears it, by an approved correction (FQ127). This case's own is in its `resolution`.",
      }),
    ),
    holds_share: opt(
      Type.Boolean({
        description:
          "Whether this case holds the sale's money, while what the shop supplied is to decide, or looked at again, and until a payout leaves with it (the sale's `share` says where it is). false once the product was found supplied as agreed on another report, made since the pickup, for one that comes after that: a later report, or an earlier one contested since. It's read and decided like any other, and holds nothing unless the shop is asked a question about it since, or a decision to give the money back waits on it (FQ145). Absent once it's decided, and on any other case.",
      }),
    ),
    decision_waiting: opt(
      Type.Literal("given_back", {
        description:
          "Decided, while only the partner could say whether the shop was paid for this sale (`waits_for_payout`): the case keeps the state it had, and the buyer and the shop read nothing of it, until the partner has said, or until the difference about that payout is settled (S12), which two people may have to do. Then it resolves, at that time and in the same words, with the refund or the shop's `debt`, if anything is left to give back (ADR-077).",
      }),
    ),
    debt: opt(
      Type.Object(
        {
          reference: moneyReference("The reference the shop gives with that money."),
          owed_xof: amountXof("What the shop had to give back to the partner, whole.", 1),
          left_xof: amountXof(
            "What's still to give back, as the partner confirms what came back so far: the same as `owed_xof` until something does, 0 once `returned_at` is there.",
          ),
          returned_at: opt(
            instant(
              "When the partner had confirmed the whole of it. Absent until then, and again if it takes some of it back.",
            ),
          ),
          case_id: opt(id("The money_recovery case that follows it. Absent on that case itself.")),
        },
        {
          description:
            "What the shop owes, or owed until `returned_at`. Absent when it never did. Never taken from its payouts by itself.",
        },
      ),
    ),
    correction_options: opt(
      Type.Array(CorrectionOption, {
        description:
          "On a money_recovery about a payment taken back, for finance and administration: who may be made to bear it, each with what it would move, for `proposeStudioCaseCorrection`. Empty until a statement of the partner's has the payment taken back, or two people settled that it was; while something comes first (`options_wait_for`), such as an open difference about that payment; while a correction waits; and once resolved. Both are absent on any other case, and for support.",
      }),
    ),
    options_wait_for: opt(CorrectionWait),
    corrections: opt(
      Type.Array(StudioCorrection, {
        description:
          "On that case: every correction proposed, the last first (FQ127), its steps with it and not in `history`. Absent on any other case, and for support: its reasons may quote the partner.",
      }),
    ),
  }),
);

export const StudioCaseShop = named(
  "StudioCaseShop",
  "The shop's side of a case, apart from the buyer's: neither reads the other's (T9). `sale` or `payout` says what a case the shop opened is about; for a payment's, it's `money.order`.",
  Type.Object({
    branch: BranchRef,
    simulated: simulated(),
    reference: reference("The shop's own reference for it, as it quotes it."),
    sale: opt(BranchCaseSale),
    payout: opt(BranchCasePayout),
    question: opt(BranchCaseQuestion),
    evidence: Type.Array(PrivatePhoto, { description: "The shop's photos, signed for this operator (T14)." }),
    appeal: opt(BranchCaseAppealView),
  }),
);

export const StudioSupportResolution = named(
  "StudioSupportResolution",
  "A resolution as Studio recorded it: what the buyer reads, what the shop reads, and the internal reason. A money_recovery has one only when a correction ended it, by whoever approved it, with what that one says to the shop; when the shop had already borne a part, `decision` stays loss_to_shop, and what it was told then is a shop_message of `history`. Ended by the partner's word that the money is back, or because what the sale still held covered all of it, it has none; nor has a purchase_not_collected that ended because it was handed over, or its money went back by something else.",
  Type.Object({
    outcome: SupportOutcome,
    decision: opt(
      Type.Enum(["supplied_as_agreed", "given_back", "loss_to_shop", "loss_not_to_shop"], {
        description:
          "What this case decided about the shop's money (FQ127, FQ128). `money.decision` is the payment's last, which a later case may have made. Absent when nothing about the shop was decided.",
      }),
    ),
    rest_lost: opt(
      Type.Boolean({
        description:
          "With loss_to_shop on a payment taken back, true when its shop bore only a part and the rest is lost, which Mon Bro bears: `message` is about that rest. Absent otherwise.",
      }),
    ),
    message: opt(
      Type.String({
        description:
          "What the buyer reads; on a case without a buyer, what the shop reads. Absent for a purchase_not_collected and a purchase_not_supplied, which their buyer doesn't read.",
      }),
    ),
    product: opt(StudioCaseProduct),
    shop_message: opt(
      Type.String({
        description: "With a decision about a buyer's case, or a purchase_not_collected: what the shop reads.",
      }),
    ),
    reason: Type.String({
      description:
        "The internal reason, never the buyer's or the shop's. For a case a correction ended: that correction's reference, alone, since its own reasons are finance's and administration's.",
    }),
    by: Operator,
    decided_at: instant("When it was decided; for one that waited for a payout's answer, when it applied."),
    new_deadline: opt(instant("With hold_lifted: the reservation's new deadline (FQ73).")),
    money: opt(SupportMoney),
  }),
);

export const StudioNotSupplied = named(
  "StudioNotSupplied",
  "What a shop said when it couldn't supply a piece (`reportPurchaseNotSupplied`; FQ140). Studio's alone: neither the buyer nor the shop reads the reason again.",
  Type.Object({
    reason: Type.String({ description: "In the shop's own words." }),
    said_by: opt(Type.String({ description: "Who said it at the shop, by the name they gave. Absent without one." })),
    said_at: instant("When, and when the buyer's money left."),
  }),
);

export const StudioSupportCase = named(
  "StudioSupportCase",
  "A case as Studio reads it (S04, S07): the account masked, what it's about, the statement and evidence (short-lived URLs signed for this operator, T14), the hold, who took it, every step, the resolution and appeal; about a payment, its money and the shop's side. `appealed` while an appeal waits, the buyer's (`appeal`) or the shop's (`shop.appeal`), so a shop's waits in the same queue.",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: StudioCaseKind,
    state: SupportCaseState,
    opened_by: Type.Enum(["buyer", "studio", "shop"], {
      description:
        "Who opened it: its buyer (`createSupportCase`); Studio, for the account (`createStudioSupportCase`) or by itself for a money_recovery, a purchase_not_collected or a purchase_not_supplied, which no buyer lists or reads, so nothing is written to them there; or a shop (`createBranchCase`), which has no buyer either.",
    }),
    account: opt(StudioCaseAccount),
    subject: opt(StudioSupportSubject),
    money: opt(StudioCaseMoney),
    shop: opt(StudioCaseShop),
    not_supplied: opt(StudioNotSupplied),
    statement: opt(
      Type.String({ description: "What whoever opened it wrote. Absent for one the server opened by itself." }),
    ),
    evidence: Type.Array(PrivatePhoto, { description: "The buyer's photos. A shop's are in `shop`." }),
    proofs: opt(Type.Array(StudioProof, { description: "What operators attached, the oldest first." })),
    next_news_at: opt(instant("The date given to the buyer for their next news. Absent when none is.")),
    can_ask_shop: opt(
      Type.Boolean({
        description:
          "The shop may be written to now (`writeToStudioCaseShop`): no question waits (`question.waits`), and the shop can answer (`BranchCase.can_add`), its own case with Mon Bro not being resolved. Once that one is, about what it owes alone, from the money_recovery that follows the debt until it's resolved: so false on the case that decided it, also while its buyer appeals. While a `decision_waiting`, a message only, never a question. Absent without a shop's side.",
      }),
    ),
    can_decide: opt(
      Type.Boolean({
        description:
          "A decision about the shop's money is open (`previewStudioCaseDecision` answers), whoever may make it: a payment_problem about the shop (`not_supplied`, `asked_more`, `defective`, `different`), either open or in_review, or appealed by its buyer while the decision is supplied_as_agreed; and no `decision_waiting`. Or a purchase_not_collected, either open or in_review, that nothing else decides: false while its buyer's own payment_problem about the shop goes on for that sale, which decides it, and once it was handed over or its money went back, when it ends by itself. Absent without `money`.",
      }),
    ),
    your_part: opt(YourPart),
    on_hold: Type.Boolean(),
    assignee: opt(Operator),
    history: Type.Array(StudioSupportEvent, { description: "Oldest first." }),
    resolution: opt(StudioSupportResolution),
    appeal: opt(SupportAppeal),
    version: version(),
    opened_at: instant("When it was opened."),
    updated_at: instant("When it last changed."),
    server_time: serverTime(),
  }),
);

export const StudioSupportCaseSummary = named(
  "StudioSupportCaseSummary",
  "A case in Studio's queue. A payment_problem says which `problem` its buyer reported, as the case itself does.",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: StudioCaseKind,
    problem: opt(PaymentProblem),
    state: SupportCaseState,
    opened_by: Type.Enum(["buyer", "studio", "shop"], {
      description: "Who opened it: its buyer, Studio, or a shop.",
    }),
    account: opt(StudioCaseAccount),
    branch: opt(BranchRef),
    subject_title: opt(Type.String({ description: "What it's about: the product's title." })),
    simulated: opt(
      Type.Boolean({ description: "With a case about money: whether it's the simulated partner's (T44)." }),
    ),
    waits_for_shop: opt(
      Type.Boolean({
        description:
          "A question to the shop waits for its answer (`question.waits`). About what it owes, it's said on the money_recovery that follows the debt, while that isn't resolved.",
      }),
    ),
    correction_waits: opt(
      Type.Boolean({
        description:
          "A correction of its money waits for another person's approval (FQ127). For finance and administration; absent on a case that has none.",
      }),
    ),
    next_news_at: opt(instant("The date given to the buyer for their next news.")),
    on_hold: Type.Boolean(),
    assignee: opt(Operator),
    opened_at: instant("When it was opened."),
    updated_at: instant("When it last changed."),
  }),
);

export const StudioSupportCasePage = timedPage(
  "StudioSupportCasePage",
  'Studio\'s cases: holds first, then the oldest open, then id. Empty with no filter is "Aucun dossier à traiter"; empty with one, "Aucun résultat pour ces filtres" (ux §19).',
  StudioSupportCaseSummary,
);

export const StudioCaseTake = named(
  "StudioCaseTake",
  "Take the case: an open case reads in_review, assigned to the operator; an appealed case stays appealed, assigned to them.",
  input({ action: Type.Literal("take") }),
);
export const StudioCaseNote = named(
  "StudioCaseNote",
  "An internal note, in any state: never the buyer's.",
  input({ action: Type.Literal("note"), text: noteText(1000, "The note.") }),
);
export const StudioCaseMessage = named(
  "StudioCaseMessage",
  "Write to the buyer, on a case they opened and not resolved for them, a shop's appeal alone included: it shows in their case's history. A case with no buyer to write to answers STATE_CONFLICT.",
  input({ action: Type.Literal("message"), text: noteText(1000, "What the buyer reads.") }),
);
export const StudioCaseResolve = named(
  "StudioCaseResolve",
  "Resolve an open or in-review case: the outcome, what the buyer reads, and the internal reason. A case that holds a reservation resolves with hold_lifted or reservation_cancelled, one that holds nothing with closed (INVALID_REQUEST naming `outcome` otherwise); hold_lifted gives the reservation a new deadline by FQ73's rule from the server's clock (T1). A payment_problem about the shop (`not_supplied`, `asked_more`, `defective`, `different`) is decided instead (`decideStudioCase`), whether it holds money or not, and a money_recovery ends by itself, once the partner says the money is back, a correction settles it, or, for a payment taken back, what the sale still held covered all of it; a purchase_not_collected is decided, or ends by itself: STATE_CONFLICT here for the three. On a case without a buyer, the shop reads `message`.",
  input({
    action: Type.Literal("resolve"),
    outcome: SupportOutcome,
    message: opt(
      noteText(
        1000,
        "What the buyer reads. Required (INVALID_REQUEST naming it), but for a purchase_not_supplied, which nobody outside Studio reads: refused there.",
      ),
    ),
    reason: reason(),
  }),
);
export const StudioCaseAnswerAppeal = named(
  "StudioCaseAnswerAppeal",
  "Answer an appealed case: what the buyer reads, and the internal reason. The resolution stands and nothing done is undone; a remedy agreed is recorded in the answer (FQ72). About a sale found supplied as agreed, this keeps that decision: the shop's money is no longer held, and its case reads the decision again. To give the money back instead is `decideStudioCase`'s (FQ128); once that is recorded and waits (`decision_waiting`), this answers STATE_CONFLICT. A case whose only appeal is the shop's answers STATE_CONFLICT (`answerStudioShopAppeal`).",
  input({ action: Type.Literal("answer_appeal"), message: noteText(1000, "What the buyer reads."), reason: reason() }),
);

export const StudioSupportCaseAction = tagged(
  "StudioSupportCaseAction",
  "One step on a case (S04), with `If-Match`: take it (open or appealed); add an internal note (any state); write to the buyer (not resolved, on a case the buyer opened). A step the case's state doesn't allow answers STATE_CONFLICT. Support's and admin's; finance's too for a case about money.",
  "action",
  [StudioCaseTake, StudioCaseNote, StudioCaseMessage],
);

export const StudioSupportCaseDecision = tagged(
  "StudioSupportCaseDecision",
  "Decide a case (S04), with `If-Match`: resolve it (open or in review); answer its appeal (appealed). A decision the case's state doesn't allow answers STATE_CONFLICT. Admin's (FQ71).",
  "action",
  [StudioCaseResolve, StudioCaseAnswerAppeal],
);

// Studio: a case about a payment, a payout or money to get back (S07; spec §17, §19; FQ71, FQ128).

export const StudioCaseShopWriting = named(
  "StudioCaseShopWriting",
  "Write to the shop, which reads it in its own case. As a question, it has two days to answer (FQ128), which the server counts; a case that held nothing (`holds_share` false) holds the sale's money from then on (FQ145).",
  input({
    text: noteText(1000, "What the shop reads: never the buyer's words, photos, name or number (T9)."),
    question: Type.Boolean({ description: "true: an answer is waited for." }),
  }),
);

export const StudioCaseNews = named(
  "StudioCaseNews",
  "« Prochaine nouvelle à l’acheteur le… » (spec §19): a date for news, never for money. A later one replaces it.",
  input({ next_news_at: instant("After now by the server's clock, and within 30 days.") }),
);

export const StudioCaseProofs = named(
  "StudioCaseProofs",
  "Attach proofs to the case, with a note saying what they are: Studio's alone, never the buyer's or the shop's.",
  input({
    proof_upload_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: 5,
      uniqueItems: true,
      description: "The operator's own ready uploads (`createStudioProofUpload`).",
    }),
    note: noteText(1000, "What they show."),
  }),
);

export const StudioCaseEnd = named(
  "StudioCaseEnd",
  "One way the case may end, and what it would move, each sum given (T32).",
  Type.Object({
    decision: Type.Enum(["supplied_as_agreed", "given_back"]),
    refund_xof: amountXof(
      "What the buyer would be owed back: what they paid through the partner, fees apart, less what went back, what the partner took back, and every refund not settled, sent or not, so nothing goes back twice (T38, T39). 0 for supplied_as_agreed; and with `waits_for_payout`, when another decision about the same sale, made before, waits to give all of it (FQ145).",
    ),
    shop_loses_xof: amountXof("What would be taken out of the shop's share still at the partner."),
    shop_owes_xof: amountXof(
      "What the shop would have to give back, because it was already paid: the refund waits for that money (FQ128).",
    ),
    waits_for_payout: Type.Boolean({
      description:
        "With given_back: only the partner can say whether the shop was paid for this sale (a payout on its way, or one it contradicted itself about, or whose difference isn't settled), so the decision is recorded now, and applied once it has said, or that difference is settled (`StudioCaseMoney.decision_waiting`). The sums are those if it's paid; if it's refused, the share is still at the partner, and is taken out there instead of owed. Two that wait about one sale are applied in the order they were made.",
    }),
    still_held_by: Type.Array(HoldReason, {
      uniqueItems: true,
      description:
        "With supplied_as_agreed: the other reasons that would still hold the shop's money, `dispute` for another case about the same sale. Empty when none of that sale's own would: its share then waits for the pickup, and for 48 hours from the decision (FQ125); a decision on a case that held none of it changes none of that (FQ145).",
    }),
  }),
);

export const StudioCaseDecisionPreview = named(
  "StudioCaseDecisionPreview",
  "What each decision open now would move, before one is made (S07): both for a case open or in_review, given_back alone for a buyer's appeal against supplied_as_agreed, neither otherwise (`StudioSupportCase.can_decide`), and given_back only once the shop had its time to answer the last question asked (`given_back_waits_for`). Once the shop itself said that it can't supply it (`reportPurchaseNotSupplied`; FQ140), given_back alone, at once: it moves nothing more. For a purchase_not_collected, given_back alone, as soon as the shop had that time: nobody may give its money to the shop (T43). Changes nothing.",
  Type.Object({
    preview_id: id("The operator's own: the decision applies exactly what was previewed."),
    case_id: id(),
    simulated: simulated(),
    ends: Type.Array(StudioCaseEnd, {
      maxItems: 2,
      description: "Empty only for a buyer's appeal and a purchase_not_collected, while giving back isn't open yet.",
    }),
    given_back_waits_for: opt(
      Type.Enum(["shop_question", "shop_answer"], {
        description:
          "Why given_back isn't open yet (spec §17; FQ128): shop_question, the shop has to be asked: it never was, or a decision came before its answer and its two days; shop_answer, the last question asked waits for its answer, and its two days aren't over. Absent once it answered that one, or they are, and once it said that it can't supply it.",
      }),
    ),
    expires_at: instant("When it can no longer be applied: ten minutes after."),
    server_time: serverTime(),
  }),
);

export const StudioCaseDecision = named(
  "StudioCaseDecision",
  "Decide a case about a shop's money, or a purchase_not_collected, as previewed (S07; FQ128): supplied_as_agreed, and it holds none of it any more; or given_back, and what's left of what the buyer paid through the partner is owed back, with `product` when the sale was handed over. No amount is typed (T43).",
  input({
    preview_id: id("From `previewStudioCaseDecision`."),
    decision: Type.Enum(["supplied_as_agreed", "given_back"]),
    product: opt(StudioCaseProduct),
    message: opt(
      noteText(
        1000,
        "What the buyer reads: never what the shop answered (T9). Required (INVALID_REQUEST naming it), but for a purchase_not_collected, whose buyer reads no case: refused there.",
      ),
    ),
    shop_message: noteText(1000, "What the shop reads: never the buyer's words, photos, name or number (T9)."),
    reason: reason(),
  }),
);

export const StudioShopAppealAnswer = named(
  "StudioShopAppealAnswer",
  "Answer the shop's appeal: what it reads, and the internal reason. It moves no money (FQ128).",
  input({
    message: noteText(1000, "What the shop reads: never the buyer's words, photos, name or number (T9)."),
    reason: reason(),
  }),
);

export const StudioProofUploadCreate = named(
  "StudioProofUploadCreate",
  "Ask for a signed upload URL for a proof: a photo or a PDF, for a case or for a difference with the partner's statement. Private, for good (T14).",
  input({
    content_type: Type.Enum(["image/jpeg", "image/png", "application/pdf"]),
    byte_size: Type.Integer({ minimum: 1, maximum: 10_000_000, description: "The file's exact size: at most 10 MB." }),
  }),
);

export const StudioProofUpload = named(
  "StudioProofUpload",
  "A proof's upload, for the operator who made it: whether it can be attached yet. It never carries a read URL (T14).",
  Type.Object({
    id: id(),
    content_type: Type.Enum(["image/jpeg", "image/png", "application/pdf"]),
    status: UploadStatus,
    rejection: opt(Type.Enum(["type", "size", "unreadable"], { description: "With rejected: why." })),
    created_at: instant("When the URL was issued."),
    ready_at: opt(instant("When it became ready.")),
  }),
);

// Studio: reported requests (S05; spec §19; ux §19; T8).

export const StudioReportState = named(
  "StudioReportState",
  "open: waiting for a decision; decided.",
  Type.Enum(["open", "decided"]),
);

export const StudioIntentDecisionOutcome = named(
  "StudioIntentDecisionOutcome",
  "dismissed: the request stays as it is; removed: out of every branch's queue, its open offers suspended and its threads read-only, its reservations and receipts kept (spec §19).",
  Type.Enum(["dismissed", "removed"]),
);

export const StudioIntentReportSummary = named(
  "StudioIntentReportSummary",
  "A reported request in S05's queue: the product, the buyer by a masked reference, why it's reported and since when, and the last decision's outcome once decided. No budget (T8), and no phone: a request carries none.",
  Type.Object({
    intent_id: id("The request's reference (FQ48)."),
    title: Type.String({ description: "The product's title." }),
    condition: IntentCondition,
    quantity: Type.Integer({ minimum: 1 }),
    buyer: reference("The buyer's account reference, masked to this in every Studio list (T13)."),
    reasons: Type.Array(ReportReason, { minItems: 1, uniqueItems: true, description: "The reports' reasons." }),
    reports: count("Reports received."),
    state: StudioReportState,
    outcome: opt(StudioIntentDecisionOutcome),
    first_reported_at: instant("When the first report came."),
  }),
);

export const StudioIntentReportPage = timedPage(
  "StudioIntentReportPage",
  'S05\'s reported requests: the oldest open first, then id. Empty with no filter is "Aucun dossier à traiter"; empty with one, "Aucun résultat pour ces filtres" (ux §19).',
  StudioIntentReportSummary,
);

export const StudioIntentReport = named(
  "StudioIntentReport",
  "One report on a request: whether a decision decided it yet, the reporting branch, the reason, its note, when. A dismissal names every open one.",
  Type.Object({
    id: id(),
    state: StudioReportState,
    branch: BranchRef,
    reason: ReportReason,
    note: opt(Type.String()),
    received_at: instant("When it came."),
  }),
);

export const StudioIntentOffer = named(
  "StudioIntentOffer",
  "An open offer on the reported request: the branch and its total, for the decision's effect (ux §19).",
  Type.Object({ id: id(), branch: BranchRef, state: BranchOfferState, total_xof: amountXof("Its comparable total.") }),
);

export const StudioIntentEffect = named(
  "StudioIntentEffect",
  "What a removal touches, counted: the open offers it suspends, the threads it makes read-only, the reservations it keeps (counts only, T8).",
  Type.Object({
    offers_suspended: count("Open offers suspended."),
    threads_read_only: count("Threads made read-only."),
    reservations_kept: count("Reservations kept as they are."),
  }),
);

export const StudioIntentDecision = named(
  "StudioIntentDecision",
  "A decision on a reported request (S05 / Décision enregistrée): the outcome, the reason, who and when, how many reports it decided, and, for a removal, the effect it applied and the offers it suspended.",
  Type.Object({
    id: id(),
    intent_id: id(),
    outcome: StudioIntentDecisionOutcome,
    reason: Type.String(),
    by: Operator,
    decided_at: instant("When it took effect."),
    reports_decided: count("The open reports it decided."),
    applied: opt(StudioIntentEffect),
    suspended_offers: opt(
      Type.Array(StudioIntentOffer, { description: "With removed: the offers it suspended, by branch." }),
    ),
  }),
);

export const StudioIntent = named(
  "StudioIntent",
  "A reported request as Studio reads it (S05 / Demande): the product, requirements, condition, quantity, zones, description and photos (short-lived URLs, T14), the buyer by a masked reference, its reports, its offers, threads and reservations counted, and its decisions. Never the budget (T8), and no phone: a request carries none.",
  Type.Object({
    id: id("The request's reference (FQ48)."),
    state: IntentState,
    buyer: reference("The buyer's account reference."),
    product: IntentProduct,
    requirements: Type.Array(Requirement),
    condition: IntentCondition,
    quantity: Type.Integer({ minimum: 1 }),
    zones: Type.Array(ZoneRef),
    description: Type.String(),
    accepts_alternatives: Type.Boolean(),
    warranty: IntentWarranty,
    photos: Type.Array(PrivatePhoto),
    reports: Type.Array(StudioIntentReport),
    offers: Type.Array(StudioIntentOffer, {
      description:
        "Its offers not withdrawn, expired or declined, by branch: after a removal, each reads ended for its branch (FQ69), or reserved if it was sold before the request was opened again.",
    }),
    threads: count("Its threads."),
    reservations: count("Its reservations, of any state."),
    decisions: Type.Array(StudioIntentDecision, { description: "Newest first." }),
    expires_at: instant("When it expires."),
    created_at: instant("When it was published."),
    server_time: serverTime(),
  }),
);

export const StudioIntentRemovalPreviewRequest = named(
  "StudioIntentRemovalPreviewRequest",
  "Preview removing a reported request.",
  input({ intent_id: id() }),
);

export const StudioIntentRemovalPreview = named(
  "StudioIntentRemovalPreview",
  "What removing a request would do, before it's done (S05; ux §19's review before deciding): who's affected, the open offers it suspends, and the counts. Changes nothing.",
  Type.Object({
    preview_id: id(
      "From the preview, by the operator who made it: the removal applies exactly what was previewed. Another operator's preview answers NOT_FOUND.",
    ),
    intent_id: id(),
    buyer: reference("The buyer's account reference."),
    offers: Type.Array(StudioIntentOffer, { description: "The open offers it would suspend, by branch." }),
    effect: StudioIntentEffect,
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const StudioIntentDismissal = named(
  "StudioIntentDismissal",
  "Dismiss a request's open reports (S05), naming the ones the operator read, with the reason: the request stays as it is. A report that came since, or one named that's no longer open, answers STATE_CONFLICT: read the request again. Past 50 open reports, name the 50 oldest (by received_at, then id); the rest are dismissed in turn.",
  input({
    report_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: 50,
      uniqueItems: true,
      description: "Every open report on the request, as the operator read them; past 50, the 50 oldest.",
    }),
    reason: reason(),
  }),
);

export const StudioIntentRemoval = named(
  "StudioIntentRemoval",
  "Remove a reported request as previewed (S05), with the reason.",
  input({ preview_id: id("From `previewStudioIntentRemoval`."), reason: reason() }),
);

// Studio: reported reviews and messages (S04; spec §19, §20).

export const StudioReportDecision = named(
  "StudioReportDecision",
  "A decision on a reported review, message or shop's details: keep it or hide it, the reason, who and when.",
  Type.Object({
    outcome: Type.Enum(["kept", "hidden"]),
    reason: Type.String(),
    by: Operator,
    decided_at: instant("When it took effect."),
  }),
);

export const StudioReportDecisionCreate = named(
  "StudioReportDecisionCreate",
  "Keep or hide what was reported, with the reason. What's hidden stays recorded; the shop can't remove a review itself (spec §20). Admin's.",
  input({ outcome: Type.Enum(["kept", "hidden"]), reason: reason() }),
);

export const StudioReviewReport = named(
  "StudioReviewReport",
  "A reported review (S04 / Avis signalé): the branch, the five ratings, the text, \"Achat vérifié\" with the month, the branch's response, the report, and the decision once made. Never the buyer's name, the purchase or its price (FQ44).",
  Type.Object({
    id: id("The report's id."),
    state: StudioReportState,
    review_id: id(),
    branch: BranchRef,
    price_compliance: Type.Integer({ minimum: 1, maximum: 5 }),
    accuracy: Type.Integer({ minimum: 1, maximum: 5 }),
    availability: Type.Integer({ minimum: 1, maximum: 5 }),
    service: Type.Integer({ minimum: 1, maximum: 5 }),
    collection: Type.Integer({ minimum: 1, maximum: 5 }),
    text: opt(Type.String()),
    purchase_month: Type.String({ pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" }),
    response: opt(Type.String({ description: "The branch's response." })),
    hidden: Type.Boolean({ description: "Hidden by Studio now." }),
    reason: ReportReason,
    note: opt(Type.String({ description: "What the branch added." })),
    received_at: instant("When the report came."),
    decision: opt(StudioReportDecision),
  }),
);

export const StudioReviewReportPage = timedPage(
  "StudioReviewReportPage",
  'Reported reviews (S04 / Avis signalés): the oldest open first, then id. Empty with no filter is "Aucun dossier à traiter"; empty with one, "Aucun résultat pour ces filtres" (ux §19).',
  StudioReviewReport,
);

export const StudioMessageReport = named(
  "StudioMessageReport",
  "A reported message (spec §19): its snapshot as it was when reported, who wrote it (the buyer or the branch, never a name), the reporter's side, the reason, and the decision once made. Never the rest of the thread.",
  Type.Object({
    id: id("The report's id."),
    state: StudioReportState,
    message_id: id(),
    thread_id: id(),
    branch: BranchRef,
    author: Type.Enum(["buyer", "branch"]),
    body: Type.String({ description: "The message as it was when reported." }),
    sent_at: instant("When it was sent."),
    reported_by: Type.Enum(["buyer", "branch"]),
    reason: ReportReason,
    note: opt(Type.String()),
    received_at: instant("When the report came."),
    decision: opt(StudioReportDecision),
  }),
);

export const StudioMessageReportPage = timedPage(
  "StudioMessageReportPage",
  "Reported messages: the oldest open first, then id.",
  StudioMessageReport,
);

// Studio: a shop's own details on a product, reported (ADR-092; FQ157).

export const StudioDetailsReport = named(
  "StudioDetailsReport",
  "A report of a shop's own details on a product (S04; ADR-092), or of what it says of itself on its page (ADR-099): the branch, the product, the note, the recording and the shop's own photos (ADR-104) as they were when reported, which the shop may have changed since, the reason, and the decision once made. Without a product (`variant`), it's of the shop's presentation. Never who reported them.",
  Type.Object({
    id: id("The report's id."),
    state: StudioReportState,
    details_id: id("The details reported (`ShopDetails.id`, `ShopProductDetails.id`)."),
    branch: BranchRef,
    variant: opt(CatalogVariantRef),
    shop_note: opt(Type.String({ description: "What the shop wrote." })),
    voice: opt(ShopRecording),
    photos: opt(
      Type.Array(PrivatePhoto, {
        description:
          "The shop's own photos of the product, in its order, 3 at most, signed for this operator (T14), hidden ones included. Absent without any.",
      }),
    ),
    saved_at: instant("When the shop saved these details."),
    shown: Type.Boolean({
      description:
        "Whether they're still the product's at that branch, or the branch's. If not, an offer sent with them may still show their note and recording, never a photo, and newer ones may have the same note, the same recording or one of the same photos: hiding these hides those too.",
    }),
    hidden: Type.Boolean({ description: "Hidden by Studio now." }),
    reason: ReportReason,
    note: opt(Type.String({ description: "What the reporter added." })),
    received_at: instant("When the report came."),
    decision: opt(StudioReportDecision),
  }),
);

export const StudioDetailsReportPage = timedPage(
  "StudioDetailsReportPage",
  "Reported details: the oldest open first, then id.",
  StudioDetailsReport,
);
