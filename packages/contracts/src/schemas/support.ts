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
import { PaymentProblem } from "./payments.ts";
import { Operator } from "./studio.ts";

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
  "What a case is about, as Studio reads it: a buyer's kinds (`SupportCaseKind`; payment_problem joins with the contract's part 2), and account_recovery, a lost or recycled number, which only Studio opens for an account (spec §32).",
  Type.Enum(["pickup_problem", "purchase_problem", "account_recovery", "deletion_request", "other"]),
);

export const SupportCaseState = named(
  "SupportCaseState",
  'open: sent, not yet taken ("Dossier envoyé"); in_review: an operator took it ("Pris en charge"); resolved, with its resolution; appealed: the buyer contested the resolution ("Recours en cours"), until an admin answers, when it reads resolved again with the appeal\'s answer and the resolution unchanged (spec §17; FQ72).',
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
  "Open a case (B30): its kind, what it's about, the buyer's statement and up to five photos of evidence, each the buyer's own ready `case_evidence` upload, attached nowhere else (T14). pickup_problem names a reservation of theirs; purchase_problem, a purchase of theirs; payment_problem, a `payment` of theirs and no subject; deletion_request names nothing; other may name any of the three. account_recovery is Studio's to open (`createStudioSupportCase`).",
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
  'Contest a resolution once (B30 "Contester cette décision"; spec §17: an appeal route), with why. The case and its evidence are kept; nothing done is undone (FQ72).',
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
  "One step of a case's history, as Studio reads it: the buyer's eight (`SupportEventKind`), and note (internal, never the buyer's) and account_action (an access, a session revocation, a request recorded).",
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
  "How a case resolved (spec §14, §17): hold_lifted, the handover may go ahead, by a new deadline (FQ73); reservation_cancelled, the reservation released once and reading `resolved`, its units free, its code invalid and its purchase cancelled; closed, settled with nothing changed in Mon Bro (a remedy agreed with the shop, an account request recorded, an answer given). A case that holds a reservation resolves only with hold_lifted or reservation_cancelled; closed is for a case that holds nothing, a payment_problem included (its `payment.decision` says what was decided).",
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
  "The buyer's appeal and, once given, the admin's answer, which records any remedy agreed and leaves the resolution as it was (FQ72).",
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
        "The case holds its purchase: no handover until it resolves, and the reservation's deadline waits (spec §14, §17). Never true for a payment_problem: the shop's money it may hold is the shop's and Studio's to read (T42).",
    }),
    history: Type.Array(SupportEvent, { description: "Oldest first." }),
    resolution: opt(SupportResolution),
    appeal: opt(SupportAppeal),
    opened_at: instant("When it was opened."),
    updated_at: instant("When it last changed."),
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
    updated_at: instant("When it last changed."),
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
  "A case, by its reference and kind.",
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
  "A step in a case's history as Studio reads it: every step, internal notes and account actions included, with the operator who acted.",
  Type.Object({
    kind: StudioSupportEventKind,
    at: instant("When it happened."),
    text: opt(Type.String()),
    photos: opt(count("Photos it added.")),
    by: opt(Operator),
  }),
);

export const StudioSupportResolution = named(
  "StudioSupportResolution",
  "A resolution as Studio recorded it: what the buyer reads, and the internal reason.",
  Type.Object({
    outcome: SupportOutcome,
    message: Type.String({ description: "What the buyer reads." }),
    reason: Type.String({ description: "The internal reason, never the buyer's." }),
    by: Operator,
    decided_at: instant("When it was decided."),
    new_deadline: opt(instant("With hold_lifted: the reservation's new deadline (FQ73).")),
    money: opt(SupportMoney),
  }),
);

export const StudioSupportCase = named(
  "StudioSupportCase",
  "A case as support and admin read it (S04): the account masked, what it's about, the statement and evidence (short-lived URLs signed for this operator, T14), the hold, who took it, every step, the resolution and appeal.",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: StudioSupportCaseKind,
    state: SupportCaseState,
    opened_by: Type.Enum(["buyer", "studio"], {
      description:
        "Who opened it: its buyer (`createSupportCase`), or Studio for the account (`createStudioSupportCase`), which its buyer never lists or reads, so nothing is written to them.",
    }),
    account: StudioCaseAccount,
    subject: opt(StudioSupportSubject),
    statement: Type.String(),
    evidence: Type.Array(PrivatePhoto),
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
  "A case in Studio's queue.",
  Type.Object({
    id: id(),
    reference: reference("The case's reference."),
    kind: StudioSupportCaseKind,
    state: SupportCaseState,
    opened_by: Type.Enum(["buyer", "studio"], { description: "Who opened it: its buyer, or Studio for the account." }),
    account: StudioCaseAccount,
    subject_title: opt(Type.String({ description: "What it's about: the product's title." })),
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
  "Write to the buyer, on a case they opened and not resolved: it shows in their case's history. A case Studio opened for an account has no buyer to write to: STATE_CONFLICT.",
  input({ action: Type.Literal("message"), text: noteText(1000, "What the buyer reads.") }),
);
export const StudioCaseResolve = named(
  "StudioCaseResolve",
  "Resolve an open or in-review case: the outcome, what the buyer reads, and the internal reason. A case that holds a reservation resolves with hold_lifted or reservation_cancelled, one that holds nothing with closed (INVALID_REQUEST naming `outcome` otherwise); hold_lifted gives the reservation a new deadline by FQ73's rule from the server's clock (T1).",
  input({
    action: Type.Literal("resolve"),
    outcome: SupportOutcome,
    message: noteText(1000, "What the buyer reads."),
    reason: reason(),
  }),
);
export const StudioCaseAnswerAppeal = named(
  "StudioCaseAnswerAppeal",
  "Answer an appealed case: what the buyer reads, and the internal reason. The resolution stands and nothing done is undone; a remedy agreed is recorded in the answer (FQ72).",
  input({ action: Type.Literal("answer_appeal"), message: noteText(1000, "What the buyer reads."), reason: reason() }),
);

export const StudioSupportCaseAction = tagged(
  "StudioSupportCaseAction",
  "One step on a case (S04), with `If-Match`: take it (open or appealed); add an internal note (any state); write to the buyer (not resolved, on a case the buyer opened). A step the case's state doesn't allow answers STATE_CONFLICT. Support's and admin's.",
  "action",
  [StudioCaseTake, StudioCaseNote, StudioCaseMessage],
);

export const StudioSupportCaseDecision = tagged(
  "StudioSupportCaseDecision",
  "Decide a case (S04), with `If-Match`: resolve it (open or in review); answer its appeal (appealed). A decision the case's state doesn't allow answers STATE_CONFLICT. Admin's (FQ71).",
  "action",
  [StudioCaseResolve, StudioCaseAnswerAppeal],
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
  "A decision on a reported review or message: keep it or hide it, the reason, who and when.",
  Type.Object({
    outcome: Type.Enum(["kept", "hidden"]),
    reason: Type.String(),
    by: Operator,
    decided_at: instant("When it took effect."),
  }),
);

export const StudioReportDecisionCreate = named(
  "StudioReportDecisionCreate",
  "Keep or hide what was reported, with the reason. A hidden review or message stays recorded; the shop can't remove a review itself (spec §20). Admin's.",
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
