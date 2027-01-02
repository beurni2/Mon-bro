// S04's reported reviews on Studio's server and in its pages (spec §19, §20; ux §19; FQ44; T9): the
// fields the queue and a report show, picked from the contract's answers (listStudioReviewReports,
// getStudioReviewReport, decideStudioReviewReport), each checked, so a field the contract adds later
// never reaches a page unread (T9); the filters an address carries; the words; and the decision's
// body. A report carries no buyer's name, purchase or price (FQ44), and Studio picks nothing else.
// src/review-reports.test.ts tests it.
import { cleanReason } from "./command.ts";
import { t, type StringKey } from "./strings.ts";

export type ReportState = "open" | "decided";
/** Why a branch reported a review (the contract's ReportReason). */
export type ReportReason = "prohibited" | "contact_details" | "abusive" | "spam" | "other";
/** The five ratings a review keeps apart (spec §20). */
export type Rating = "price_compliance" | "accuracy" | "availability" | "service" | "collection";
/** An admin's decision on a reported review (StudioReportDecisionCreate's outcome). */
export type Outcome = "kept" | "hidden";

export const REPORT_STATES: readonly ReportState[] = ["open", "decided"];
export const REPORT_REASONS: readonly ReportReason[] = ["prohibited", "contact_details", "abusive", "spam", "other"];
/** In the order the review shows them (W03's, the site's). */
export const RATINGS: readonly Rating[] = ["price_compliance", "accuracy", "availability", "service", "collection"];
export const OUTCOMES: readonly Outcome[] = ["kept", "hidden"];

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
const MONTH = /^([0-9]{4})-(0[1-9]|1[0-2])$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;
const NAME_SHOWN = 100;
const LETTERS = new Intl.Segmenter("fr", { granularity: "grapheme" });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown, max = LONG_TEXT): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;
const isRating = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

/** A text whole up to `shown` characters, then cut with "…". */
function cut(text: string, shown: number): string {
  const letters = Array.from(LETTERS.segment(text), (part) => part.segment);
  return letters.length <= shown ? text : `${letters.slice(0, shown - 1).join("")}…`;
}

/** A name as the pages show it: whole up to 100 characters, then cut with "…". */
const shortened = (name: string): string => cut(name, NAME_SHOWN);

/** A branch's note as one line of the queue: its spaces and line breaks as single spaces, whole up to
 * 120 characters, then cut with "…"; the report's page shows it whole. */
export const excerpt = (note: string): string => cut(note.trim().replace(/\s+/gu, " "), 120);

/** The branch the review is about: its id (for the queue's filter) and "Maison Awa · Gounghin". */
export interface ReportBranch {
  readonly id: string;
  readonly name: string;
}

export function pickBranch(value: unknown): ReportBranch | null {
  // Names of any length the contract allows, shortened for the page (`shortened`).
  if (!isRecord(value) || !isId(value["id"]) || !isText(value["name"]) || !isRecord(value["zone"])) return null;
  const zone = value["zone"];
  if (!isId(zone["id"]) || !isText(zone["name"])) return null;
  return { id: value["id"], name: `${shortened(value["name"].trim())} · ${shortened(zone["name"].trim())}` };
}

/** A decision once made: the outcome, its reason, who (null when the API names no one) and when. */
export interface ReportDecision {
  readonly outcome: Outcome;
  readonly reason: string;
  readonly by: string | null;
  readonly decidedAt: string;
}

export function pickDecision(value: unknown): ReportDecision | null {
  if (!isRecord(value) || !isText(value["reason"]) || !isInstant(value["decided_at"])) return null;
  const outcome = oneOf(OUTCOMES, value["outcome"]);
  const by = value["by"];
  // The operator, as call() keeps it: its name alone (src/operators.ts). A name left blank names no
  // one, as a name the API doesn't give.
  if (outcome === null || !isRecord(by)) return null;
  const name = by["display_name"];
  if (name !== undefined && typeof name !== "string") return null;
  return {
    outcome,
    reason: value["reason"],
    by: name === undefined || name.trim() === "" ? null : shortened(name.trim()),
    decidedAt: value["decided_at"],
  };
}

/** A reported review (StudioReviewReport), as the queue and its page show it. */
export interface ReviewReport {
  /** The report's id: its page's address. */
  readonly id: string;
  readonly state: ReportState;
  /** The review's id: its reference. */
  readonly reviewId: string;
  readonly branch: ReportBranch;
  readonly ratings: Readonly<Record<Rating, number>>;
  readonly text: string | null;
  /** The purchase's month, "2026-11": never a day (FQ44). */
  readonly month: string;
  /** The branch's response. */
  readonly response: string | null;
  /** Hidden by Studio now. */
  readonly hidden: boolean;
  readonly reason: ReportReason;
  /** What the branch added to its report. */
  readonly note: string | null;
  readonly receivedAt: string;
  readonly decision: ReportDecision | null;
}

/** A report of the contract's answer, or null when a field isn't one Studio reads. */
export function pickReport(value: unknown): ReviewReport | null {
  if (!isRecord(value) || !isId(value["id"]) || !isId(value["review_id"])) return null;
  const state = oneOf(REPORT_STATES, value["state"]);
  const reason = oneOf(REPORT_REASONS, value["reason"]);
  const branch = pickBranch(value["branch"]);
  const text = optional(value["text"], (v) => (isText(v) ? v : null));
  const response = optional(value["response"], (v) => (isText(v) ? v : null));
  const note = optional(value["note"], (v) => (isText(v) ? v : null));
  const decision = optional(value["decision"], pickDecision);
  const month = value["purchase_month"];
  const hidden = value["hidden"];
  if (
    state === null ||
    reason === null ||
    branch === null ||
    text === undefined ||
    response === undefined ||
    note === undefined ||
    decision === undefined ||
    typeof month !== "string" ||
    !MONTH.test(month) ||
    typeof hidden !== "boolean" ||
    !isInstant(value["received_at"]) ||
    !RATINGS.every((rating) => isRating(value[rating]))
  ) {
    return null;
  }
  // A decided report names its decision, and an open one has none.
  if ((state === "decided") !== (decision !== null)) return null;
  const ratings = Object.fromEntries(RATINGS.map((rating) => [rating, value[rating] as number])) as Record<
    Rating,
    number
  >;
  return {
    id: value["id"],
    state,
    reviewId: value["review_id"],
    branch,
    ratings,
    text,
    month,
    response,
    hidden,
    reason,
    note,
    receivedAt: value["received_at"],
    decision,
  };
}

export interface ReportPage {
  readonly items: readonly ReviewReport[];
  readonly next: string | null;
  readonly serverTime: string;
}

/** The queue's page (StudioReviewReportPage), or null when a report in it isn't one Studio reads. */
export function pickReportPage(value: unknown): ReportPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 100) return null;
  const items = value["items"].map(pickReport);
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  return { items, next, serverTime };
}

/** A report's id as the contract writes them ("rpt_rev_awa_b"), or null. */
export function reportIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

/** The queue's filters (ux §19: preserve queue filters on Back): the state, "À examiner" unless the
 * address says otherwise, and one branch's reports. */
export interface ReportFilter {
  readonly state: ReportState | "all";
  readonly branch: string | null;
}

/** The filters an address carries (`?etat=decided`, `?etat=tous`, `?boutique=<id>`); anything else
 * is the default. */
export function filterOf(params: Readonly<Record<string, string | string[] | undefined>>): ReportFilter {
  const etat = params["etat"];
  const boutique = params["boutique"];
  return {
    state: etat === "decided" ? "decided" : etat === "tous" ? "all" : "open",
    branch: isId(boutique) ? boutique : null,
  };
}

/** The page an address carries (`?curseur=`, the contract's cursor, 1 to 512 characters); anything
 * else is the first. */
export function cursorIn(params: Readonly<Record<string, string | string[] | undefined>>): string | null {
  const value = params["curseur"];
  return typeof value === "string" && value.length >= 1 && value.length <= CURSOR_MAX ? value : null;
}

/** The filters as an address's query, with the page's cursor. */
export function fileQuery(filter: ReportFilter, cursor: string | null = null): URLSearchParams {
  const query = new URLSearchParams();
  const etat = stateValue(filter);
  if (etat !== "") query.set("etat", etat);
  if (filter.branch !== null) query.set("boutique", filter.branch);
  if (cursor !== null) query.set("curseur", cursor);
  return query;
}

/** The state as the address says it; "" for the default, which it leaves out. */
export const stateValue = (filter: ReportFilter): "" | "decided" | "tous" =>
  filter.state === "decided" ? "decided" : filter.state === "all" ? "tous" : "";

const QUEUE = "/assistance/signalements/avis";
const withQuery = (path: string, query: URLSearchParams) => (query.size === 0 ? path : `${path}?${query.toString()}`);

/** The queue's address for its filters and a page. */
export const reviewQueueHref = (filter: ReportFilter, cursor: string | null = null): string =>
  withQuery(QUEUE, fileQuery(filter, cursor));

/** A report's address, carrying the queue's filters and page, so its way back finds the queue as it was. */
export const reviewReportHref = (id: string, filter: ReportFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}`, fileQuery(filter, cursor));

/** The filters and the page as the contract's query (`state`, `branch_id`, `cursor`). */
export function apiQuery(filter: ReportFilter, cursor: string | null): URLSearchParams {
  const query = new URLSearchParams();
  if (filter.state !== "all") query.set("state", filter.state);
  if (filter.branch !== null) query.set("branch_id", filter.branch);
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

const MONTHS: readonly StringKey[] = [
  "reviews.months.january",
  "reviews.months.february",
  "reviews.months.march",
  "reviews.months.april",
  "reviews.months.may",
  "reviews.months.june",
  "reviews.months.july",
  "reviews.months.august",
  "reviews.months.september",
  "reviews.months.october",
  "reviews.months.november",
  "reviews.months.december",
];

/** A purchase's month in words, "novembre 2026". */
export function monthWords(month: string): string {
  const match = MONTH.exec(month);
  if (match === null) throw new Error(`not a month: ${month}`);
  const name = t(MONTHS[Number(match[2]) - 1] as StringKey);
  return t("reviews.month", { month: name, year: match[1] as string });
}

export const ratingWords = (rating: Rating): string => t(`reviews.ratings.${rating}`);
export const reasonWords = (reason: ReportReason): string => t(`reviews.reasons.${reason}`);
export const outcomeWords = (outcome: Outcome): string => t(`reviews.outcomes.${outcome}`);
export const outcomeOf = (value: unknown): Outcome | null => oneOf(OUTCOMES, value);

/** What the decision's form holds: the outcome chosen and the reason typed. */
export interface Typed {
  readonly outcome: Outcome | null;
  readonly reason: string;
}

export type Missing = "outcome" | "reason";

/** The decision's body (StudioReportDecisionCreate). */
export interface DecisionBody {
  readonly outcome: Outcome;
  readonly reason: string;
}

/** That body, or what it lacks: each refused before anything is sent. A reason longer than the contract takes is
 * refused as such, never cut. */
export function decisionBody(typed: Typed): { readonly body: DecisionBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(typed.reason);
  const missing: Missing[] = [];
  if (typed.outcome === null) missing.push("outcome");
  if (reason === null) missing.push("reason");
  if (typed.outcome === null || reason === null) return { missing };
  return { body: { outcome: typed.outcome, reason } };
}
