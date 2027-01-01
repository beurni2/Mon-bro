// S04's support cases on Studio's server and in its pages (spec §14, §17, §19; ux §19; T8, T9, T13,
// T14): the fields the queue and a case show, picked from the contract's answers
// (listStudioSupportCases, getStudioSupportCase, updateStudioSupportCase, resolveStudioSupportCase),
// each checked, so a field the contract adds later never reaches a page unread (T9); what a case and
// an operator's roles allow; and each action's body. A case about a payment (S07) carries its money and
// the shop's side too (src/case-money.ts), and may have no buyer: a shop's own question, or money to get
// back. An account shows by its reference and the
// number's last two digits (T13); evidence only as an https link the API signed for this operator
// (T14); no Studio answer carries a budget (T8). src/cases.test.ts tests it.
import {
  ENDS,
  FILES_MAX,
  pickMoneySide,
  pickProof,
  pickShopSide,
  PROBLEMS,
  reportsTheShop,
  type End,
  type MoneySide,
  type Problem,
  type Proof,
  type ShopSide,
} from "./case-money.ts";
import { proposedIn } from "./corrections.ts";
import { lookAt, type Look } from "./follow.ts";
import { pickPlace, soldOf, type Place } from "./payments.ts";
import { each, pieces, whole, yourPartIn, type YourPart } from "./reading.ts";
import { financeAlone, type StudioRole } from "./roles.ts";
import { t, type StringKey } from "./strings.ts";
import { CASE_KINDS, ofPlan, type CaseKind, type CaseState } from "./support.ts";

export { CASE_KINDS, type CaseKind, type CaseState } from "./support.ts";

/** How a case resolves (the contract's SupportOutcome). */
export type Outcome = "hold_lifted" | "reservation_cancelled" | "closed";
/** The steps taken on a case (StudioSupportCaseAction): with a payment's, what's written to its shop
 * (StudioCaseShopWriting) and a date for the buyer's news (StudioCaseNews); and an admin's decisions
 * (StudioSupportCaseDecision), with the answer to a shop's appeal (StudioShopAppealAnswer). What a shop supplied is
 * decided on a page of its own (src/case-decision.ts). */
export type CaseAction = "take" | "note" | "message" | "shop" | "news" | "resolve" | "answer_appeal" | "answer_shop";
export type ReservationState = "reserved" | "collected" | "cancelled" | "expired" | "resolved";
export type PurchaseState = "ready" | "collected" | "cancelled";
export type EventKind =
  | "opened"
  | "evidence_added"
  | "buyer_message"
  | "taken"
  | "support_message"
  | "resolved"
  | "appealed"
  | "appeal_answered"
  | "note"
  | "account_action"
  | "shop_asked"
  | "shop_message"
  | "shop_answered"
  | "shop_appealed"
  | "shop_appeal_answered"
  | "news_promised"
  | "decision_recorded"
  | "money_returned";

export const CASE_STATES: readonly CaseState[] = ["open", "in_review", "appealed", "resolved"];
export const OUTCOMES: readonly Outcome[] = ["hold_lifted", "reservation_cancelled", "closed"];
export const CASE_ACTIONS: readonly CaseAction[] = [
  "take",
  "note",
  "message",
  "shop",
  "news",
  "resolve",
  "answer_appeal",
  "answer_shop",
];
const RESERVATION_STATES: readonly ReservationState[] = ["reserved", "collected", "cancelled", "expired", "resolved"];
const PURCHASE_STATES: readonly PurchaseState[] = ["ready", "collected", "cancelled"];
export const EVENT_KINDS: readonly EventKind[] = [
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
];

/** The contract's texts: a note, a message and what the buyer reads take 1 to 1,000 characters, a
 * reason 1 to 500, each starting and ending with a non-space. */
export const TEXT_MAX = 1000;

const REFERENCE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/u;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const SUFFIX = /^[0-9]{2}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isReference = (value: unknown): value is string => typeof value === "string" && REFERENCE.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000_000;
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
const isText = (value: unknown, max = LONG_TEXT): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

const pickFlag = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);

const NAME_SHOWN = 100;
const LETTERS = new Intl.Segmenter("fr", { granularity: "grapheme" });

/** A name as the pages show it: whole up to 100 characters, then cut with "…". */
function shortened(name: string): string {
  const letters = Array.from(LETTERS.segment(name), (part) => part.segment);
  return letters.length <= NAME_SHOWN ? name : `${letters.slice(0, NAME_SHOWN - 1).join("")}…`;
}

/** An operator (the contract's Operator), by the name the API gives: `name` null when it gives none. */
export interface Operator {
  readonly name: string | null;
}

/** An operator as call() keeps it, its name alone (src/operators.ts): its account id never reaches
 * Studio's pages. */
function pickOperator(value: unknown): Operator | null {
  if (!isRecord(value)) return null;
  const name = value["display_name"];
  if (name === undefined) return { name: null };
  return typeof name === "string" && name.trim() !== "" ? { name: shortened(name.trim()) } : null;
}

/** A case's account, masked (StudioCaseAccount): its reference and the number's last two digits. */
export interface CaseAccount {
  readonly reference: string;
  readonly suffix: string;
}

function pickAccount(value: unknown): CaseAccount | null {
  if (!isRecord(value) || !isId(value["account_id"]) || !isReference(value["reference"])) return null;
  const suffix = value["phone_suffix"];
  return typeof suffix === "string" && SUFFIX.test(suffix) ? { reference: value["reference"], suffix } : null;
}

export const OPENERS = ["buyer", "studio", "shop"] as const;
export type OpenedBy = (typeof OPENERS)[number];

/** A case in the queue (StudioSupportCaseSummary). */
export interface CaseSummary {
  readonly id: string;
  readonly reference: string;
  readonly kind: CaseKind;
  readonly state: CaseState;
  /** Who opened it: its buyer; Studio, for the account or for money to get back, which no buyer lists or
   * reads; or a shop (StudioSupportCaseSummary.opened_by). */
  readonly openedBy: OpenedBy;
  /** Null for a case without a buyer, or whose buyer has no number (the API opens no such account). */
  readonly account: CaseAccount | null;
  /** What a buyer reported about a payment; null for any other case. */
  readonly problem: Problem | null;
  /** What it's about: the product's title; null for a case about the account. */
  readonly subjectTitle: string | null;
  readonly onHold: boolean;
  /** Who took it; null when no one has. */
  readonly assignee: Operator | null;
  readonly openedAt: string;
  /** The shop a case about money concerns. */
  readonly place: Place | null;
  /** The simulated partner's money (T44). */
  readonly simulated: boolean;
  /** A question to the shop waits for its answer. */
  readonly waitsForShop: boolean;
  /** A correction of its money waits for somebody else's approval (FQ127); finance and administration read it. */
  readonly correctionWaits: boolean;
  /** When the buyer was told they'd have news. */
  readonly nextNewsAt: string | null;
}

/** A case of the queue's answer, or null. */
export function pickSummary(value: unknown): CaseSummary | null {
  if (!isRecord(value) || !isId(value["id"]) || !isReference(value["reference"])) return null;
  const kind = oneOf(CASE_KINDS, value["kind"]);
  const state = oneOf(CASE_STATES, value["state"]);
  const openedBy = oneOf(OPENERS, value["opened_by"]);
  const account = optional(value["account"], pickAccount);
  const place = optional(value["branch"], (v) => whole(() => pickPlace(v)));
  const simulated = optional(value["simulated"], pickFlag);
  const waits = optional(value["waits_for_shop"], pickFlag);
  const correction = optional(value["correction_waits"], pickFlag);
  const news = optional(value["next_news_at"], (v) => (isInstant(v) ? v : null));
  const problem = optional(value["problem"], (v) => oneOf(PROBLEMS, v));
  const title = optional(value["subject_title"], (v) => (isText(v, 500) ? shortened(v.trim()) : null));
  const assignee = optional(value["assignee"], pickOperator);
  const onHold = value["on_hold"];
  if (
    kind === null ||
    state === null ||
    openedBy === null ||
    account === undefined ||
    place === undefined ||
    simulated === undefined ||
    waits === undefined ||
    correction === undefined ||
    news === undefined ||
    problem === undefined ||
    title === undefined ||
    assignee === undefined ||
    typeof onHold !== "boolean" ||
    !isInstant(value["opened_at"]) ||
    !isInstant(value["updated_at"])
  ) {
    return null;
  }
  return {
    id: value["id"],
    reference: value["reference"],
    kind,
    state,
    openedBy,
    account,
    problem,
    subjectTitle: title,
    onHold,
    assignee,
    openedAt: value["opened_at"],
    place,
    simulated: simulated === true,
    waitsForShop: waits === true,
    correctionWaits: correction === true,
    nextNewsAt: news,
  };
}

/** The queue's page (StudioSupportCasePage), or null when a case in it isn't one Studio reads. */
export function pickCasePage(
  value: unknown,
): { readonly items: readonly CaseSummary[]; readonly next: string | null; readonly serverTime: string } | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 100) return null;
  const items = value["items"].map(pickSummary);
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  return { items, next, serverTime };
}

/** What a case is about, as support reads it (StudioSupportSubject): never a code (T13) or a budget (T8). */
export interface CaseSubject {
  readonly type: "reservation" | "purchase" | "intent";
  readonly reference: string | null;
  /** The product, and how many pieces of it once there are several: its amounts are for them all (ADR-095). */
  readonly title: string;
  /** "Wend Électronique · Pissy". */
  readonly branch: string | null;
  readonly reservationState: ReservationState | null;
  readonly purchaseState: PurchaseState | null;
  readonly totalXof: number | null;
  readonly dueXof: number | null;
  readonly deadline: string | null;
}

function pickBranch(value: unknown): string | null {
  if (!isRecord(value) || !isId(value["id"]) || !isText(value["name"], 500) || !isRecord(value["zone"])) return null;
  const zone = value["zone"];
  if (!isId(zone["id"]) || !isText(zone["name"], 500)) return null;
  return `${shortened(value["name"].trim())} · ${shortened(zone["name"].trim())}`;
}

function pickSubject(value: unknown): CaseSubject | null {
  if (!isRecord(value) || !isId(value["id"]) || !isText(value["title"], 500)) return null;
  const type = oneOf(["reservation", "purchase", "intent"] as const, value["type"]);
  const reference = optional(value["reference"], (v) => (isReference(v) ? v : null));
  const branch = optional(value["branch"], pickBranch);
  const reservation = optional(value["reservation_state"], (v) => oneOf(RESERVATION_STATES, v));
  const purchase = optional(value["purchase_state"], (v) => oneOf(PURCHASE_STATES, v));
  const total = optional(value["total_xof"], (v) => (isAmount(v) ? v : null));
  const due = optional(value["amount_due_xof"], (v) => (isAmount(v) ? v : null));
  const deadline = optional(value["deadline"], (v) => (isInstant(v) ? v : null));
  const quantity = optional(value["quantity"], pieces);
  if (
    type === null ||
    reference === undefined ||
    branch === undefined ||
    reservation === undefined ||
    purchase === undefined ||
    total === undefined ||
    due === undefined ||
    deadline === undefined ||
    quantity === undefined
  ) {
    return null;
  }
  return {
    type,
    reference,
    title: soldOf(shortened(value["title"].trim()), quantity),
    branch,
    reservationState: reservation,
    purchaseState: purchase,
    totalXof: total,
    dueXof: due,
    deadline,
  };
}

/** A photo of the evidence: a link signed for this operator, until it expires (T14). */
export interface Evidence {
  readonly id: string;
  readonly url: string;
  readonly expiresAt: string;
}

function pickEvidence(value: unknown): Evidence | null {
  if (!isRecord(value) || !isId(value["id"]) || !isInstant(value["url_expires_at"])) return null;
  const url = value["url"];
  if (typeof url !== "string" || url.length > 4096) return null;
  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { id: value["id"], url, expiresAt: value["url_expires_at"] };
}

/** A step of the history (StudioSupportEvent). */
export interface CaseEvent {
  readonly kind: EventKind;
  readonly at: string;
  readonly text: string | null;
  readonly photos: number | null;
  /** With a note: the proofs it attached. */
  readonly proofs: number | null;
  /** With news_promised: the date given to the buyer. */
  readonly nextNewsAt: string | null;
  /** The operator who acted; null for the buyer's and the shop's own steps, and the server's. */
  readonly by: Operator | null;
}

function pickEvent(value: unknown): CaseEvent | null {
  if (!isRecord(value) || !isInstant(value["at"])) return null;
  const kind = oneOf(EVENT_KINDS, value["kind"]);
  const text = optional(value["text"], (v) => (typeof v === "string" && v.length <= LONG_TEXT ? v : null));
  const photos = optional(value["photos"], (v) => (isCount(v) ? v : null));
  const proofs = optional(value["proofs"], (v) => (isCount(v) ? v : null));
  const news = optional(value["next_news_at"], (v) => (isInstant(v) ? v : null));
  const by = optional(value["by"], pickOperator);
  if (kind === null || text === undefined || photos === undefined || proofs === undefined) return null;
  if (news === undefined || by === undefined) return null;
  return { kind, at: value["at"], text, photos, proofs, nextNewsAt: news, by };
}

/** What became of a product handed over (StudioCaseProduct). */
export const PRODUCT_ENDS = ["returned", "never_received"] as const;
export type ProductEnd = (typeof PRODUCT_ENDS)[number];

/** The three amounts of a resolution (SupportMoney). */
export interface CaseMoney {
  readonly paidOnlineXof: number;
  readonly paidAtCounterXof: number;
  readonly refundDueXof: number;
}

/** A resolution as Studio recorded it (StudioSupportResolution). */
export interface CaseResolution {
  readonly outcome: Outcome;
  /** What it decided about the shop (FQ128), or who bears a payment taken back (FQ127); null when it's neither. The
   * payment's own last decision may be a later case's. */
  readonly decision: End | null;
  /** With a loss to the shop: it bore only a part, and Mon Bro the rest. */
  readonly restLost: boolean;
  /** What the buyer reads; on a case without a buyer, what the shop reads. Null on a Plan d'offre's purchase (FQ135,
   * FQ140): its buyer reads what became of it on their own page. */
  readonly message: string | null;
  /** What the shop reads, with a decision about its money. */
  readonly shopMessage: string | null;
  /** The internal reason, never the buyer's or the shop's. */
  readonly reason: string;
  readonly by: Operator;
  readonly decidedAt: string;
  readonly newDeadline: string | null;
  /** What became of a product already handed over, when its money goes back (FQ128). */
  readonly product: ProductEnd | null;
  readonly money: CaseMoney | null;
}

function pickMoney(value: unknown): CaseMoney | null {
  if (!isRecord(value)) return null;
  const online = value["paid_online_xof"];
  const counter = value["paid_at_counter_xof"];
  const refund = value["refund_due_xof"];
  return isAmount(online) && isAmount(counter) && isAmount(refund)
    ? { paidOnlineXof: online, paidAtCounterXof: counter, refundDueXof: refund }
    : null;
}

function pickResolution(value: unknown): CaseResolution | null {
  if (!isRecord(value) || !isText(value["reason"]) || !isInstant(value["decided_at"])) return null;
  const message = optional(value["message"], (v) => (isText(v) ? v : null));
  if (message === undefined) return null;
  const outcome = oneOf(OUTCOMES, value["outcome"]);
  const by = pickOperator(value["by"]);
  const deadline = optional(value["new_deadline"], (v) => (isInstant(v) ? v : null));
  const money = optional(value["money"], pickMoney);
  const shopMessage = optional(value["shop_message"], (v) => (isText(v) ? v : null));
  if (outcome === null || by === null || deadline === undefined || money === undefined) return null;
  const product = optional(value["product"], (v) => oneOf(PRODUCT_ENDS, v));
  const decision = optional(value["decision"], (v) => oneOf(ENDS, v));
  const restLost = optional(value["rest_lost"], (v) => (typeof v === "boolean" ? v : null));
  if (shopMessage === undefined || product === undefined || decision === undefined || restLost === undefined) {
    return null;
  }
  return {
    outcome,
    decision,
    restLost: restLost === true,
    message,
    shopMessage,
    reason: value["reason"],
    by,
    decidedAt: value["decided_at"],
    newDeadline: deadline,
    product,
    money,
  };
}

/** The buyer's appeal and Studio's answer (SupportAppeal). */
export interface CaseAppeal {
  readonly statement: string;
  readonly sentAt: string;
  readonly answer: string | null;
  readonly answeredAt: string | null;
}

function pickAppeal(value: unknown): CaseAppeal | null {
  if (!isRecord(value) || !isText(value["statement"]) || !isInstant(value["sent_at"])) return null;
  const answer = optional(value["answer"], (v) => (isText(v) ? v : null));
  const answeredAt = optional(value["answered_at"], (v) => (isInstant(v) ? v : null));
  if (answer === undefined || answeredAt === undefined) return null;
  return { statement: value["statement"], sentAt: value["sent_at"], answer, answeredAt };
}

/** Why a shop can't supply a piece of its Plan d'offre, in its own words (FQ140). */
export interface NotSupplied {
  readonly reason: string;
  /** Who said it; null when they gave no name. */
  readonly by: string | null;
  readonly at: string;
}

function pickNotSupplied(value: unknown): NotSupplied | null {
  if (!isRecord(value) || !isText(value["reason"]) || !isInstant(value["said_at"])) return null;
  const by = optional(value["said_by"], (v) => (isText(v) ? v : null));
  return by === undefined ? null : { reason: value["reason"], by, at: value["said_at"] };
}

/** A case as Studio reads it (StudioSupportCase). */
export interface SupportCase extends Omit<
  CaseSummary,
  "problem" | "subjectTitle" | "place" | "simulated" | "waitsForShop" | "correctionWaits"
> {
  readonly subject: CaseSubject | null;
  /** « L'argent de ce dossier », and the shop's side (S07); null when it has none. */
  readonly money: MoneySide | null;
  readonly shop: ShopSide | null;
  /** Whether its shop may be written to now, as the API says it. */
  readonly canAskShop: boolean;
  /** Whether a decision about the shop's money is open, whoever may make it (FQ128). */
  readonly canDecide: boolean;
  /** What whoever opened it wrote; null for money to get back, which the server opens. */
  readonly statement: string | null;
  /** The buyer's photos: a shop's are on its side. */
  readonly evidence: readonly Evidence[];
  /** What operators attached, the oldest first. */
  readonly proofs: readonly Proof[];
  /** Oldest first. */
  readonly history: readonly CaseEvent[];
  /** What its shop said, on a purchase it can't supply. */
  readonly notSupplied: NotSupplied | null;
  readonly resolution: CaseResolution | null;
  readonly appeal: CaseAppeal | null;
  /** The operator's own part in its money: another person then does everything on it (FQ150). */
  readonly yourPart: YourPart | null;
  readonly version: number;
  readonly serverTime: string;
}

/** A case of getStudioSupportCase's, updateStudioSupportCase's or resolveStudioSupportCase's
 * answer, or null. */
export function pickCase(value: unknown): SupportCase | null {
  if (!isRecord(value)) return null;
  const summary = pickSummary({ ...value, subject_title: undefined, branch: undefined });
  const subject = optional(value["subject"], pickSubject);
  const money = optional(value["money"], (v) => whole(() => pickMoneySide(v)));
  const shop = optional(value["shop"], (v) => whole(() => pickShopSide(v)));
  const canAskShop = optional(value["can_ask_shop"], pickFlag);
  const canDecide = optional(value["can_decide"], pickFlag);
  const statement = optional(value["statement"], (v) => (isText(v) ? v : null));
  const proofs = optional(value["proofs"], (v) => whole(() => each(v, pickProof, FILES_MAX)));
  const evidence = value["evidence"];
  const history = value["history"];
  const notSupplied = optional(value["not_supplied"], pickNotSupplied);
  const resolution = optional(value["resolution"], pickResolution);
  const appeal = optional(value["appeal"], pickAppeal);
  const its = whole(() => ({ yourPart: yourPartIn(value) }));
  if (
    its === null ||
    summary === null ||
    subject === undefined ||
    money === undefined ||
    shop === undefined ||
    canAskShop === undefined ||
    canDecide === undefined ||
    statement === undefined ||
    (statement === null && summary.openedBy !== "studio") ||
    proofs === undefined ||
    !Array.isArray(evidence) ||
    evidence.length > FILES_MAX ||
    !Array.isArray(history) ||
    history.length > 500 ||
    notSupplied === undefined ||
    resolution === undefined ||
    // Only a Plan d'offre's purchase ends with nothing written to its reader.
    (resolution?.message === null && !ofPlan(summary.kind)) ||
    appeal === undefined ||
    !isVersion(value["version"]) ||
    !isInstant(value["server_time"])
  ) {
    return null;
  }
  const photos = evidence.map(pickEvidence);
  const events = history.map(pickEvent);
  if (!photos.every((photo) => photo !== null) || !events.every((event) => event !== null)) return null;
  return {
    id: summary.id,
    reference: summary.reference,
    kind: summary.kind,
    state: summary.state,
    openedBy: summary.openedBy,
    account: summary.account,
    onHold: summary.onHold,
    assignee: summary.assignee,
    openedAt: summary.openedAt,
    nextNewsAt: summary.nextNewsAt,
    subject,
    money,
    shop,
    canAskShop: canAskShop === true,
    canDecide: canDecide === true,
    statement,
    evidence: photos,
    proofs: proofs ?? [],
    history: events,
    notSupplied,
    resolution,
    appeal,
    yourPart: its.yourPart,
    version: value["version"],
    serverTime: value["server_time"],
  };
}

/** Who reads what a case's decision says (the contract's StudioSupportCaseDecision): its buyer, when they
 * opened it; without a buyer, its shop; no one, for a case Studio opened for an account, which its buyer
 * never lists or reads. */
export type Reader = "buyer" | "shop" | "team";
export const readerOf = (c: Pick<SupportCase, "openedBy" | "shop">): Reader =>
  c.openedBy === "buyer" ? "buyer" : c.shop === null ? "team" : "shop";

/** The kinds about money (S07): a payment, money to get back, a shop's question about a sale or a payout, a Plan
 * d'offre's purchase nobody collected or its shop can't supply (FQ135, FQ140). */
const MONEY_KINDS: readonly CaseKind[] = [
  "payment_problem",
  "money_recovery",
  "shop_sale",
  "shop_payout",
  "purchase_not_collected",
  "purchase_not_supplied",
];

/** Whether proofs may be attached: to a case about money alone. */
export const takesProofs = (c: Pick<SupportCase, "kind">): boolean => MONEY_KINDS.includes(c.kind);

/** Whether a case is about a payment, a purchase in a Plan d'offre or a shop, never about a buyer's account: a shop's
 * question about its restriction is one, though it moves no money. */
export const aboutMoney = (c: Pick<SupportCase, "kind">): boolean => takesProofs(c) || c.kind === "shop_restriction";

/** Whether the server opened it by itself: money to get back, or a Plan d'offre's purchase (FQ135, FQ140). */
export const openedByServer = (c: Pick<SupportCase, "kind">): boolean => c.kind === "money_recovery" || ofPlan(c.kind);

/** The kinds these roles may ask the queue for (FQ71): finance alone, those about money; support and administration,
 * every one. */
export const kindsFor = (roles: readonly StudioRole[] | null): readonly CaseKind[] =>
  roles !== null && financeAlone(roles) ? CASE_KINDS.filter((kind) => MONEY_KINDS.includes(kind)) : CASE_KINDS;

/** Whether it ends with words for its buyer, or for its shop when it has no buyer: never a Plan d'offre's purchase,
 * whose shop reads the ones written to it alone. */
export const saysTheEnd = (c: Pick<SupportCase, "kind">): boolean => !ofPlan(c.kind);

/** The outcomes a case may resolve with (StudioCaseResolve): with hold_lifted or
 * reservation_cancelled while it holds a purchase, with closed when it holds nothing. */
export function outcomesFor(onHold: boolean): readonly Outcome[] {
  return onHold ? ["hold_lifted", "reservation_cancelled"] : ["closed"];
}

/** What a case's page offers an operator: each action its state allows (StudioSupportCaseAction,
 * StudioSupportCaseDecision), the decisions for an admin only (FQ71). With no roles known (the
 * overview didn't answer), what an admin may do, so that no admin reads that the case isn't theirs to
 * decide; the API refuses whoever may not (T6). */
export interface Allowed {
  readonly take: boolean;
  readonly note: boolean;
  readonly message: boolean;
  /** Writing to the shop, a question or a message: while the API says it may be. */
  readonly shop: boolean;
  /** Whether it may be a question: not while a decision waits, which may apply before the shop's two days end. */
  readonly shopQuestion: boolean;
  /** A date for the buyer's next news. */
  readonly news: boolean;
  /** The outcomes "Résoudre le dossier" offers; none when it isn't offered. */
  readonly resolve: readonly Outcome[];
  readonly answerAppeal: boolean;
  /** Answering the shop that contests a decision: it moves no money (FQ128). */
  readonly answerShop: boolean;
  /** Deciding what becomes of a sale (FQ128), on its own page. */
  readonly decide: boolean;
  /** What a decision about a purchase nobody collected still waits for (FQ135): that its shop is asked, or its answer.
   * There's nothing else to decide of it until then, so « Décider » isn't offered. */
  readonly decideAfter: "question" | "answer" | null;
  /** What an administrator alone does next here, for an operator who isn't one: the decision, or the answer to an
   * appeal; or only the answer to the shop, while finance may still say who bears the rest (FQ71, FQ127). */
  readonly forAdmin: "decision" | "shopAnswer" | null;
  /** What ends the case by itself, when nobody closes it: all the money to get back, or a purchase handed over or whose
   * money goes back. `purchase_over`: nothing may be decided of that purchase now, since it's over already, or since its
   * buyer's own case about it comes first. */
  readonly endsAlone: "money" | "purchase" | "purchase_over" | null;
}

/** Whether what becomes of a sale is decided in this case (FQ128): the one its buyer opened about what the shop supplied,
 * or the one about a purchase nobody collected (FQ135). The payment's other cases, and the money to get back, name the
 * same decision, and it isn't theirs. */
const decides = ({ kind, money }: Pick<SupportCase, "kind" | "money">): boolean =>
  kind === "purchase_not_collected" || (kind === "payment_problem" && reportsTheShop(money));

/** Whether a purchase nobody collected is another case's to decide: nobody may decide it here, nothing decided waits
 * for a payout, and it wasn't handed over meanwhile, so its buyer's own case about it comes first. */
const buyersCaseFirst = ({ kind, money, canDecide }: Pick<SupportCase, "kind" | "money" | "canDecide">): boolean =>
  kind === "purchase_not_collected" &&
  !canDecide &&
  money?.decisionWaits !== true &&
  (money?.sale?.collectedAt ?? null) === null;

/** What a decision about a purchase nobody collected waits for: its shop asked, or its answer within its two days. When
 * the shop can't be asked, nothing is waited for: the decision's page says what's possible. */
function decidedAfter({
  kind,
  shop,
  canAskShop,
  canDecide,
}: Pick<SupportCase, "kind" | "shop" | "canAskShop" | "canDecide">): Allowed["decideAfter"] {
  if (kind !== "purchase_not_collected" || !canDecide || shop === null) return null;
  if (shop.question === null) return canAskShop ? "question" : null;
  return shop.question.waits && !shop.question.late ? "answer" : null;
}

/** Whether a case that holds the shop's money is this one: about what the shop supplied, and not decided yet. A
 * payment may have another beside it (FQ130), and a sale reported again holds nothing by itself (FQ145). */
export const holdsTheShare = (c: Pick<SupportCase, "kind" | "money" | "state" | "canDecide">): boolean =>
  decides(c) && c.state !== "resolved" && c.money?.holdsShare !== false && !buyersCaseFirst(c);

/** Whether the shop's money goes its way beside this case, which would hold it once the shop is asked about it: a sale
 * reported again (FQ145), whose money no payout took yet (F14). */
export const freesTheShare = ({ money }: Pick<SupportCase, "money">): boolean => {
  const state = money?.holdsShare === false ? money.sale?.share.state : undefined;
  return state === "waiting" || state === "held" || state === "payable";
};

/** Whether its money is the simulated partner's (T44): the payment's, or, for a shop's own question, the shop's. */
export const simulatedCase = ({ money, shop }: Pick<SupportCase, "money" | "shop">): boolean =>
  money?.simulated === true || shop?.simulated === true;

/** Whether it ended once, by a decision or by itself, when no resolution says so: a shop that contests it reads
 * « Contesté » all the same. */
const ended = ({ history }: Pick<SupportCase, "history">): boolean => history.some(({ kind }) => kind === "resolved");

/** Of a payment the partner took back, what somebody still has to bear, the server's own sum (T38, T43): what may be
 * decided now, else what the last correction approved left. Null while it's all of it, and once none is left. */
export function leftToSettle({ money, history }: Pick<SupportCase, "money" | "history">): number | null {
  const correcting = money?.correcting ?? null;
  if (correcting === null || ended({ history })) return null;
  const asked = proposedIn(correcting) ?? correcting.options[0];
  if (asked !== undefined) return asked.effect.amountXof === money?.takenBackXof ? null : asked.effect.amountXof;
  // The last comes first.
  const leftXof = correcting.corrections.find(({ state }) => state === "approved")?.effect.leftXof ?? 0;
  return leftXof === 0 ? null : leftXof;
}

/** Whether nobody may say yet who bears it, and nothing else says why: no statement of the partner's has it (FQ127). */
export function decidedLater({ money, history }: Pick<SupportCase, "money" | "history">): boolean {
  const correcting = money?.correcting ?? null;
  return (
    !ended({ history }) &&
    correcting !== null &&
    correcting.options.length === 0 &&
    correcting.waitsFor === null &&
    proposedIn(correcting) === null
  );
}

/** The date given to the buyer for their next news, until their case is resolved. */
export const newsDue = ({ state, nextNewsAt }: Pick<CaseSummary, "state" | "nextNewsAt">): string | null =>
  state === "resolved" ? null : nextNewsAt;

/** The decision that waits for a payout's answer, in the case it was made in (ADR-077): that case keeps the
 * state it had, so one already resolved waits for nothing. */
export const waitingDecision = (c: Pick<SupportCase, "kind" | "state" | "money">): "given_back" | null =>
  c.money?.decisionWaits === true && c.state !== "resolved" && decides(c) ? "given_back" : null;

/** The shop's answer to the last question, for its side to show it whole: the step at the very time the
 * question was answered, never an earlier question's nor what the shop adds later. */
export function shopAnswer(shop: ShopSide, history: readonly CaseEvent[]): CaseEvent | null {
  const at = shop.question?.answeredAt ?? null;
  return at === null ? null : (history.find((e) => e.kind === "shop_answered" && sameInstant(e.at, at)) ?? null);
}

/** Whether the buyer's appeal changed the decision: made again once they contested it, in the answer's own
 * words (FQ128). An appeal answered any other way leaves it as it was (FQ72). */
export const appealChanged = ({ appeal, resolution }: Pick<SupportCase, "appeal" | "resolution">): boolean =>
  appeal !== null &&
  resolution !== null &&
  appeal.answer === resolution.message &&
  Date.parse(resolution.decidedAt) >= Date.parse(appeal.sentAt);

/** What ends a case nobody closes (`Allowed.endsAlone`): never one whose decision waits, which says so itself. */
function endsAlone(c: Pick<SupportCase, "kind" | "state" | "money" | "canDecide">): Allowed["endsAlone"] {
  if ((c.state !== "open" && c.state !== "in_review") || waitingDecision(c) !== null) return null;
  if (c.kind === "money_recovery") return "money";
  return c.kind !== "purchase_not_collected" ? null : c.canDecide ? "purchase" : "purchase_over";
}

/** Whether a case waits for somebody: what whoever has a part in its money leaves to another person (FQ150). Not once it's
 * resolved, nor while its decision waits for a payout, nor when it ends by itself and there's nothing to settle in it. */
export function waitsForSomeone(c: Pick<SupportCase, "kind" | "state" | "money" | "canDecide">): boolean {
  if (c.state === "resolved" || waitingDecision(c) !== null) return false;
  const alone = endsAlone(c);
  if (alone !== "money") return alone !== "purchase_over";
  const correcting = c.money?.correcting ?? null;
  return correcting !== null && (proposedIn(correcting) !== null || correcting.options.length > 0);
}

/** Whoever has a part in a case's money does nothing on it, not even taking it (FQ150). */
const NOTHING: Allowed = {
  take: false,
  note: false,
  message: false,
  shop: false,
  shopQuestion: false,
  news: false,
  resolve: [],
  answerAppeal: false,
  answerShop: false,
  decide: false,
  decideAfter: null,
  forAdmin: null,
  endsAlone: null,
};

export function allowedFor(
  c: Pick<
    SupportCase,
    "kind" | "state" | "onHold" | "openedBy" | "money" | "shop" | "appeal" | "canAskShop" | "canDecide" | "yourPart"
  >,
  roles: readonly StudioRole[] | null,
): Allowed {
  if (c.yourPart !== null) return waitsForSomeone(c) ? NOTHING : { ...NOTHING, endsAlone: endsAlone(c) };
  const admin = roles === null || roles.includes("admin");
  const decided = c.state === "resolved";
  const unresolved = c.state === "open" || c.state === "in_review";
  // A case its shop alone contests is resolved for its buyer.
  const shopWaits = c.state === "appealed" && c.shop?.appeal?.answer === null;
  const shopAlone = shopWaits && (c.appeal === null || c.appeal.answer !== null);
  const buyers = unresolved || (c.state === "appealed" && !shopAlone);
  // Money to get back ends by itself, and what becomes of a sale is decided (FQ128, FQ135): neither is closed here.
  const closable = unresolved && c.kind !== "money_recovery" && !decides(c);
  // Answering a buyer who contests « Remis comme convenu » keeps it, and lets the shop's money go: it's one of the
  // choices of the decision's page, never offered here alone.
  const waits = waitingDecision(c) !== null;
  const answerable = c.state === "appealed" && buyers && !c.canDecide && !waits;
  const shop = !decided && c.shop !== null && c.canAskShop;
  const decideAfter = decidedAfter(c);
  const decidable = c.canDecide && decideAfter === null;
  return {
    take: c.state === "open" || c.state === "appealed",
    note: true,
    message: buyers && c.openedBy === "buyer",
    shop,
    shopQuestion: shop && !waits,
    news: buyers && c.kind === "payment_problem" && c.openedBy === "buyer",
    resolve: admin && closable ? outcomesFor(c.onHold) : [],
    answerAppeal: admin && answerable,
    answerShop: admin && shopWaits,
    decide: admin && decidable,
    decideAfter,
    forAdmin: admin ? null : closable || answerable || decidable ? "decision" : shopWaits ? "shopAnswer" : null,
    endsAlone: endsAlone(c),
  };
}

/** Whether a case still offers an action. */
export function offers(allowed: Allowed, action: CaseAction): boolean {
  switch (action) {
    case "take":
    case "note":
    case "message":
    case "shop":
    case "news":
      return allowed[action];
    case "resolve":
      return allowed.resolve.length > 0;
    case "answer_appeal":
      return allowed.answerAppeal;
    case "answer_shop":
      return allowed.answerShop;
  }
}

/** A text as Studio sends it, trimmed, or null when there's none or it's longer than `max`. */
export function textOf(typed: string, max = TEXT_MAX): string | null {
  const text = typed.trim();
  return text.length === 0 || text.length > max ? null : text;
}

/** What an action sends: its operation and body (the contract's StudioSupportCaseAction,
 * StudioCaseShopWriting, StudioCaseNews, StudioShopAppealAnswer or StudioSupportCaseDecision). */
export type ActionBody =
  | { readonly operation: "updateStudioSupportCase"; readonly body: { readonly action: "take" } }
  | {
      readonly operation: "updateStudioSupportCase";
      readonly body: { readonly action: "note" | "message"; readonly text: string };
    }
  | {
      readonly operation: "writeToStudioCaseShop";
      readonly body: { readonly text: string; readonly question: boolean };
    }
  | { readonly operation: "promiseStudioCaseNews"; readonly body: { readonly next_news_at: string } }
  | {
      readonly operation: "answerStudioShopAppeal";
      readonly body: { readonly message: string; readonly reason: string };
    }
  | {
      readonly operation: "resolveStudioSupportCase";
      readonly body: {
        readonly action: "resolve";
        readonly outcome: Outcome;
        readonly message?: string;
        readonly reason: string;
      };
    }
  | {
      readonly operation: "resolveStudioSupportCase";
      readonly body: { readonly action: "answer_appeal"; readonly message: string; readonly reason: string };
    };

/** What an action's form holds: the text (a note or a message), what the buyer reads and the
 * internal reason (a decision), and the outcome chosen. */
export interface Typed {
  readonly text: string;
  /** What the case's reader reads of a decision; null when nobody does, and it isn't asked (`saysTheEnd`). */
  readonly message: string | null;
  readonly reason: string;
  readonly outcome: Outcome | null;
  /** Whether what's written to the shop asks for an answer. */
  readonly question: boolean;
  /** When the buyer will have news. */
  readonly look: Look | null;
}

export type Missing = "text" | "message" | "reason" | "outcome" | "look";

/** An action's body from what was typed, or what it lacks (each refused before anything is sent). `readAt`,
 * the API's time of the page's read, is what a date for news is counted from (T1). */
export function actionBody(
  action: CaseAction,
  typed: Typed,
  reasonMax: number,
  readAt: string,
): { readonly ok: true; readonly value: ActionBody } | { readonly ok: false; readonly missing: readonly Missing[] } {
  if (action === "take") return { ok: true, value: { operation: "updateStudioSupportCase", body: { action } } };
  if (action === "note" || action === "message") {
    const text = textOf(typed.text);
    return text === null
      ? { ok: false, missing: ["text"] }
      : { ok: true, value: { operation: "updateStudioSupportCase", body: { action, text } } };
  }
  if (action === "shop") {
    const text = textOf(typed.text);
    return text === null
      ? { ok: false, missing: ["text"] }
      : { ok: true, value: { operation: "writeToStudioCaseShop", body: { text, question: typed.question } } };
  }
  if (action === "news") {
    return typed.look === null
      ? { ok: false, missing: ["look"] }
      : {
          ok: true,
          value: { operation: "promiseStudioCaseNews", body: { next_news_at: lookAt(typed.look, readAt) } },
        };
  }
  const silent = action === "resolve" && typed.message === null;
  const message = textOf(typed.message ?? "");
  const reason = textOf(typed.reason, reasonMax);
  const missing: Missing[] = [];
  if (action === "resolve" && typed.outcome === null) missing.push("outcome");
  if (message === null && !silent) missing.push("message");
  if (reason === null) missing.push("reason");
  if (silent && reason !== null && typed.outcome !== null) {
    return {
      ok: true,
      value: { operation: "resolveStudioSupportCase", body: { action, outcome: typed.outcome, reason } },
    };
  }
  if (missing.length > 0 || message === null || reason === null) return { ok: false, missing };
  if (action === "answer_shop")
    return { ok: true, value: { operation: "answerStudioShopAppeal", body: { message, reason } } };
  if (action === "answer_appeal") {
    return { ok: true, value: { operation: "resolveStudioSupportCase", body: { action, message, reason } } };
  }
  return typed.outcome === null
    ? { ok: false, missing: ["outcome"] }
    : {
        ok: true,
        value: {
          operation: "resolveStudioSupportCase",
          body: { action, outcome: typed.outcome, message, reason },
        },
      };
}

const sameInstant = (a: string | null, b: string) => a !== null && Date.parse(a) === Date.parse(b);

/**
 * Whether a case read again already shows an action sent since the page read it (`since`, the API's
 * time of that read): a note or a message with these words, the case taken, resolved with this
 * outcome and these words, or its appeal, the buyer's or the shop's, answered with them, each at or after `since`. A command in
 * doubt the case shows was made, so it's said done and never sent again under a new version.
 */
export function shows(c: SupportCase, sent: ActionBody, since: string): boolean {
  const after = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(since);
  if (sent.operation === "writeToStudioCaseShop") {
    const kind = sent.body.question ? "shop_asked" : "shop_message";
    return c.history.some((event) => event.kind === kind && event.text === sent.body.text && after(event.at));
  }
  if (sent.operation === "promiseStudioCaseNews") {
    return c.history.some(
      (event) =>
        event.kind === "news_promised" && sameInstant(event.nextNewsAt, sent.body.next_news_at) && after(event.at),
    );
  }
  if (sent.operation === "answerStudioShopAppeal") {
    const appeal = c.shop?.appeal ?? null;
    return appeal !== null && appeal.answer === sent.body.message && after(appeal.answeredAt);
  }
  const body = sent.body;
  switch (body.action) {
    case "take":
      return c.history.some((event) => event.kind === "taken" && after(event.at));
    case "note":
      return c.history.some((event) => event.kind === "note" && event.text === body.text && after(event.at));
    case "message":
      return c.history.some((event) => event.kind === "support_message" && event.text === body.text && after(event.at));
    case "resolve":
      return (
        c.resolution !== null &&
        c.resolution.outcome === body.outcome &&
        // With no words for a reader, the internal reason is what tells it from another's.
        (body.message === undefined
          ? c.resolution.message === null && c.resolution.reason === body.reason
          : c.resolution.message === body.message) &&
        after(c.resolution.decidedAt)
      );
    case "answer_appeal":
      return c.appeal !== null && c.appeal.answer === body.message && after(c.appeal.answeredAt);
  }
}

export const caseActionOf = (value: unknown): CaseAction | null => oneOf(CASE_ACTIONS, value);
export const outcomeOf = (value: unknown): Outcome | null => oneOf(OUTCOMES, value);
export const caseStateOf = (value: unknown): CaseState | null => oneOf(CASE_STATES, value);
export const caseKindOf = (value: unknown): CaseKind | null => oneOf(CASE_KINDS, value);

/** How a decision's end reads: a purchase nobody collected wasn't supplied otherwise than agreed, its money goes back and
 * nothing more is said (FQ135). */
export const endKey = (kind: CaseKind, end: End | "shared"): StringKey =>
  kind === "purchase_not_collected" && end === "given_back" ? "cases.end.money_back" : `cases.end.${end}`;
export const outcomeWords = (outcome: Outcome): string => t(`cases.outcome.${outcome}`);
export const reservationWords = (state: ReservationState): string => t(`cases.reservation.${state}`);
export const purchaseWords = (state: PurchaseState): string => t(`cases.purchase.${state}`);
export const eventWords = (kind: EventKind): string => t(`cases.event.${kind}`);
