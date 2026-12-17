// S04's support cases on Studio's server and in its pages (spec §14, §17, §19; ux §19; T8, T9, T13,
// T14): the fields the queue and a case show, picked from the contract's answers
// (listStudioSupportCases, getStudioSupportCase, updateStudioSupportCase, resolveStudioSupportCase),
// each checked, so a field the contract adds later never reaches a page unread (T9); what a case and
// an operator's roles allow; and each action's body. An account shows by its reference and the
// number's last two digits (T13); evidence only as an https link the API signed for this operator
// (T14); no Studio answer carries a budget (T8). src/cases.test.ts tests it.
import type { StudioRole } from "./roles.ts";
import { t } from "./strings.ts";
import type { CaseKind, CaseState } from "./support.ts";

export type { CaseKind, CaseState } from "./support.ts";

/** How a case resolves (the contract's SupportOutcome). */
export type Outcome = "hold_lifted" | "reservation_cancelled" | "closed";
/** The steps support and admin take (StudioSupportCaseAction), and the admin's decisions
 * (StudioSupportCaseDecision). */
export type CaseAction = "take" | "note" | "message" | "resolve" | "answer_appeal";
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
  | "account_action";

export const CASE_KINDS: readonly CaseKind[] = [
  "pickup_problem",
  "purchase_problem",
  "account_recovery",
  "deletion_request",
  "other",
];
export const CASE_STATES: readonly CaseState[] = ["open", "in_review", "appealed", "resolved"];
export const OUTCOMES: readonly Outcome[] = ["hold_lifted", "reservation_cancelled", "closed"];
export const CASE_ACTIONS: readonly CaseAction[] = ["take", "note", "message", "resolve", "answer_appeal"];
const RESERVATION_STATES: readonly ReservationState[] = ["reserved", "collected", "cancelled", "expired", "resolved"];
const PURCHASE_STATES: readonly PurchaseState[] = ["ready", "collected", "cancelled"];
const EVENT_KINDS: readonly EventKind[] = [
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

export const OPENERS = ["buyer", "studio"] as const;
export type OpenedBy = (typeof OPENERS)[number];

/** A case in the queue (StudioSupportCaseSummary). */
export interface CaseSummary {
  readonly id: string;
  readonly reference: string;
  readonly kind: CaseKind;
  readonly state: CaseState;
  /** Who opened it: its buyer, or Studio for the account, which its buyer never lists or reads
   * (StudioSupportCaseSummary.opened_by). */
  readonly openedBy: OpenedBy;
  readonly account: CaseAccount;
  /** What it's about: the product's title; null for a case about the account. */
  readonly subjectTitle: string | null;
  readonly onHold: boolean;
  /** Who took it; null when no one has. */
  readonly assignee: Operator | null;
  readonly openedAt: string;
  readonly updatedAt: string;
}

/** A case of the queue's answer, or null. */
export function pickSummary(value: unknown): CaseSummary | null {
  if (!isRecord(value) || !isId(value["id"]) || !isReference(value["reference"])) return null;
  const kind = oneOf(CASE_KINDS, value["kind"]);
  const state = oneOf(CASE_STATES, value["state"]);
  const openedBy = oneOf(OPENERS, value["opened_by"]);
  const account = pickAccount(value["account"]);
  const title = optional(value["subject_title"], (v) => (isText(v, 500) ? shortened(v.trim()) : null));
  const assignee = optional(value["assignee"], pickOperator);
  const onHold = value["on_hold"];
  if (
    kind === null ||
    state === null ||
    openedBy === null ||
    account === null ||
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
    subjectTitle: title,
    onHold,
    assignee,
    openedAt: value["opened_at"],
    updatedAt: value["updated_at"],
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
  if (
    type === null ||
    reference === undefined ||
    branch === undefined ||
    reservation === undefined ||
    purchase === undefined ||
    total === undefined ||
    due === undefined ||
    deadline === undefined
  ) {
    return null;
  }
  return {
    type,
    reference,
    title: shortened(value["title"].trim()),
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
  /** The operator who acted; null for the buyer's own steps. */
  readonly by: Operator | null;
}

function pickEvent(value: unknown): CaseEvent | null {
  if (!isRecord(value) || !isInstant(value["at"])) return null;
  const kind = oneOf(EVENT_KINDS, value["kind"]);
  const text = optional(value["text"], (v) => (typeof v === "string" && v.length <= LONG_TEXT ? v : null));
  const photos = optional(value["photos"], (v) => (isCount(v) ? v : null));
  const by = optional(value["by"], pickOperator);
  if (kind === null || text === undefined || photos === undefined || by === undefined) return null;
  return { kind, at: value["at"], text, photos, by };
}

/** The three amounts of a resolution (SupportMoney). */
export interface CaseMoney {
  readonly paidOnlineXof: number;
  readonly paidAtCounterXof: number;
  readonly refundDueXof: number;
}

/** A resolution as Studio recorded it (StudioSupportResolution). */
export interface CaseResolution {
  readonly outcome: Outcome;
  /** What the buyer reads. */
  readonly message: string;
  /** The internal reason, never the buyer's. */
  readonly reason: string;
  readonly by: Operator;
  readonly decidedAt: string;
  readonly newDeadline: string | null;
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
  if (!isRecord(value) || !isText(value["message"]) || !isText(value["reason"]) || !isInstant(value["decided_at"])) {
    return null;
  }
  const outcome = oneOf(OUTCOMES, value["outcome"]);
  const by = pickOperator(value["by"]);
  const deadline = optional(value["new_deadline"], (v) => (isInstant(v) ? v : null));
  const money = optional(value["money"], pickMoney);
  if (outcome === null || by === null || deadline === undefined || money === undefined) return null;
  return {
    outcome,
    message: value["message"],
    reason: value["reason"],
    by,
    decidedAt: value["decided_at"],
    newDeadline: deadline,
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

/** A case as support and admin read it (StudioSupportCase). */
export interface SupportCase extends Omit<CaseSummary, "subjectTitle"> {
  readonly subject: CaseSubject | null;
  readonly statement: string;
  readonly evidence: readonly Evidence[];
  /** Oldest first. */
  readonly history: readonly CaseEvent[];
  readonly resolution: CaseResolution | null;
  readonly appeal: CaseAppeal | null;
  readonly version: number;
  readonly serverTime: string;
}

/** A case of getStudioSupportCase's, updateStudioSupportCase's or resolveStudioSupportCase's
 * answer, or null. */
export function pickCase(value: unknown): SupportCase | null {
  if (!isRecord(value)) return null;
  const summary = pickSummary({ ...value, subject_title: undefined });
  const subject = optional(value["subject"], pickSubject);
  const evidence = value["evidence"];
  const history = value["history"];
  const resolution = optional(value["resolution"], pickResolution);
  const appeal = optional(value["appeal"], pickAppeal);
  if (
    summary === null ||
    subject === undefined ||
    !isText(value["statement"]) ||
    !Array.isArray(evidence) ||
    evidence.length > 20 ||
    !Array.isArray(history) ||
    history.length > 500 ||
    resolution === undefined ||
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
    updatedAt: summary.updatedAt,
    subject,
    statement: value["statement"],
    evidence: photos,
    history: events,
    resolution,
    appeal,
    version: value["version"],
    serverTime: value["server_time"],
  };
}

/** Whether Studio opened the case for the account (createStudioSupportCase), as the API says
 * (`opened_by`): its buyer never lists or reads it, so nothing is written to them (STATE_CONFLICT). */
export function openedByStudio(c: Pick<SupportCase, "openedBy">): boolean {
  return c.openedBy === "studio";
}

/** The outcomes a case may resolve with (StudioCaseResolve): with hold_lifted or
 * reservation_cancelled while it holds a purchase, with closed when it holds nothing. */
export function outcomesFor(onHold: boolean): readonly Outcome[] {
  return onHold ? ["hold_lifted", "reservation_cancelled"] : ["closed"];
}

/** What a case's page offers an operator: each action its state allows (StudioSupportCaseAction,
 * StudioSupportCaseDecision), the decisions for an admin only (FQ71). With no roles known (the
 * overview didn't answer), only what support may do; the API decides anyway (T6). */
export interface Allowed {
  readonly take: boolean;
  readonly note: boolean;
  readonly message: boolean;
  /** The outcomes "Résoudre le dossier" offers; none when it isn't offered. */
  readonly resolve: readonly Outcome[];
  readonly answerAppeal: boolean;
  /** Whether a decision would be the case's next step, but not this operator's to take. */
  readonly decisionForAdmin: boolean;
}

export function allowedFor(
  c: Pick<SupportCase, "state" | "onHold" | "openedBy">,
  roles: readonly StudioRole[] | null,
): Allowed {
  const admin = roles?.includes("admin") === true;
  const decidable = c.state === "open" || c.state === "in_review" || c.state === "appealed";
  return {
    take: c.state === "open" || c.state === "appealed",
    note: true,
    message: c.state !== "resolved" && !openedByStudio(c),
    resolve: admin && (c.state === "open" || c.state === "in_review") ? outcomesFor(c.onHold) : [],
    answerAppeal: admin && c.state === "appealed",
    decisionForAdmin: !admin && decidable,
  };
}

/** A text as Studio sends it, trimmed, or null when there's none or it's longer than `max`. */
export function textOf(typed: string, max = TEXT_MAX): string | null {
  const text = typed.trim();
  return text.length === 0 || text.length > max ? null : text;
}

/** What an action sends: its operation and body (the contract's StudioSupportCaseAction or
 * StudioSupportCaseDecision). */
export type ActionBody =
  | { readonly operation: "updateStudioSupportCase"; readonly body: { readonly action: "take" } }
  | {
      readonly operation: "updateStudioSupportCase";
      readonly body: { readonly action: "note" | "message"; readonly text: string };
    }
  | {
      readonly operation: "resolveStudioSupportCase";
      readonly body: {
        readonly action: "resolve";
        readonly outcome: Outcome;
        readonly message: string;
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
  readonly message: string;
  readonly reason: string;
  readonly outcome: Outcome | null;
}

export type Missing = "text" | "message" | "reason" | "outcome";

/** An action's body from what was typed, or what it lacks (each refused before anything is sent). */
export function actionBody(
  action: CaseAction,
  typed: Typed,
  reasonMax: number,
): { readonly ok: true; readonly value: ActionBody } | { readonly ok: false; readonly missing: readonly Missing[] } {
  if (action === "take") return { ok: true, value: { operation: "updateStudioSupportCase", body: { action } } };
  if (action === "note" || action === "message") {
    const text = textOf(typed.text);
    return text === null
      ? { ok: false, missing: ["text"] }
      : { ok: true, value: { operation: "updateStudioSupportCase", body: { action, text } } };
  }
  const message = textOf(typed.message);
  const reason = textOf(typed.reason, reasonMax);
  const missing: Missing[] = [];
  if (action === "resolve" && typed.outcome === null) missing.push("outcome");
  if (message === null) missing.push("message");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || message === null || reason === null) return { ok: false, missing };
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

/**
 * Whether a case read again already shows an action sent since the page read it (`since`, the API's
 * time of that read): a note or a message with these words, the case taken, resolved with this
 * outcome and these words, or its appeal answered with them, each at or after `since`. A command in
 * doubt the case shows was made, so it's said done and never sent again under a new version.
 */
export function shows(c: SupportCase, sent: ActionBody, since: string): boolean {
  const after = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(since);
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
        c.resolution.message === body.message &&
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

export const outcomeWords = (outcome: Outcome): string => t(`cases.outcome.${outcome}`);
export const reservationWords = (state: ReservationState): string => t(`cases.reservation.${state}`);
export const purchaseWords = (state: PurchaseState): string => t(`cases.purchase.${state}`);
export const eventWords = (kind: EventKind): string => t(`cases.event.${kind}`);
