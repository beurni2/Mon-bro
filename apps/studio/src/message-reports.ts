// S04's reported messages on Studio's server and in its pages (spec §19; ux §19; T9, T13): the fields
// the queue and a report show, picked from the contract's answers (listStudioMessageReports,
// getStudioMessageReport, decideStudioMessageReport), each checked, so a field the contract adds later
// never reaches a page unread (T9); the filters an address carries; and the words. A report is the
// message as it was when reported, who wrote it and who reported it by side (the buyer or the
// branch), never a name, the rest of the thread or the request (spec §19). The decision's body, the
// branch and the decision are a reported review's (src/review-reports.ts). src/message-reports.test.ts
// tests it.
import {
  pickBranch,
  pickDecision,
  REPORT_REASONS,
  REPORT_STATES,
  type ReportBranch,
  type ReportDecision,
  type ReportReason,
  type ReportState,
} from "./review-reports.ts";
import { t } from "./strings.ts";

/** Who wrote the message, and who reported it: a side, never a person (spec §19). */
export type Side = "buyer" | "branch";
export const SIDES: readonly Side[] = ["buyer", "branch"];

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= LONG_TEXT;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

/** A reported message (StudioMessageReport), as the queue and its page show it. */
export interface MessageReport {
  /** The report's id: its page's address. */
  readonly id: string;
  readonly state: ReportState;
  /** The message's id: its reference, shared by its other reports. */
  readonly messageId: string;
  /** The branch of the thread. */
  readonly branch: ReportBranch;
  readonly author: Side;
  /** The message as it was when reported: never the rest of the thread. */
  readonly body: string;
  readonly sentAt: string;
  readonly reportedBy: Side;
  readonly reason: ReportReason;
  /** What the reporter added. */
  readonly note: string | null;
  readonly receivedAt: string;
  readonly decision: ReportDecision | null;
}

/** A report of the contract's answer, or null when a field isn't one Studio reads. The thread's id
 * isn't read: no page reads a thread (spec §19). */
export function pickMessageReport(value: unknown): MessageReport | null {
  if (!isRecord(value) || !isId(value["id"]) || !isId(value["message_id"])) return null;
  const state = oneOf(REPORT_STATES, value["state"]);
  const reason = oneOf(REPORT_REASONS, value["reason"]);
  const author = oneOf(SIDES, value["author"]);
  const reportedBy = oneOf(SIDES, value["reported_by"]);
  const branch = pickBranch(value["branch"]);
  const note = optional(value["note"], (v) => (isText(v) ? v : null));
  const decision = optional(value["decision"], pickDecision);
  const body = value["body"];
  if (
    state === null ||
    reason === null ||
    author === null ||
    reportedBy === null ||
    branch === null ||
    note === undefined ||
    decision === undefined ||
    !isText(body) ||
    !isInstant(value["sent_at"]) ||
    !isInstant(value["received_at"])
  ) {
    return null;
  }
  // A decided report names its decision, and an open one has none.
  if ((state === "decided") !== (decision !== null)) return null;
  return {
    id: value["id"],
    state,
    messageId: value["message_id"],
    branch,
    author,
    body,
    sentAt: value["sent_at"],
    reportedBy,
    reason,
    note,
    receivedAt: value["received_at"],
    decision,
  };
}

export interface MessageReportPage {
  readonly items: readonly MessageReport[];
  readonly next: string | null;
  readonly serverTime: string;
}

/** The queue's page (StudioMessageReportPage), or null when a report in it isn't one Studio reads. */
export function pickMessageReportPage(value: unknown): MessageReportPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 100) return null;
  const items = value["items"].map(pickMessageReport);
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  return { items, next, serverTime };
}

/** The queue's filter (ux §19: preserve queue filters on Back): the state, "À examiner" unless the
 * address says otherwise. The contract lists reported messages by state alone. */
export type MessageFilter = ReportState | "all";

export const DEFAULT_MESSAGE_FILTER: MessageFilter = "open";

/** The filter an address carries (`?etat=decided`, `?etat=tous`); anything else is the default. */
export function messageFilterOf(params: Readonly<Record<string, string | string[] | undefined>>): MessageFilter {
  const etat = params["etat"];
  return etat === "decided" ? "decided" : etat === "tous" ? "all" : "open";
}

/** The page an address carries (`?curseur=`, the contract's cursor, 1 to 512 characters); anything
 * else is the first. */
export function cursorIn(params: Readonly<Record<string, string | string[] | undefined>>): string | null {
  const value = params["curseur"];
  return typeof value === "string" && value.length >= 1 && value.length <= CURSOR_MAX ? value : null;
}

/** The filter as the address says it; "" for the default, which it leaves out. */
export const messageFilterValue = (filter: MessageFilter): "" | "decided" | "tous" =>
  filter === "decided" ? "decided" : filter === "all" ? "tous" : "";

const QUEUE = "/assistance/signalements/messages";

function withQuery(path: string, filter: MessageFilter, cursor: string | null): string {
  const query = new URLSearchParams();
  const etat = messageFilterValue(filter);
  if (etat !== "") query.set("etat", etat);
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** The queue's address for its filter and a page. */
export const messageQueueHref = (filter: MessageFilter, cursor: string | null = null): string =>
  withQuery(QUEUE, filter, cursor);

/** A report's address, carrying the queue's filter and page, so its way back finds the queue as it was. */
export const messageReportHref = (id: string, filter: MessageFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}`, filter, cursor);

/** The filter and the page as the contract's query (`state`, `cursor`). */
export function messageApiQuery(filter: MessageFilter, cursor: string | null): URLSearchParams {
  const query = new URLSearchParams();
  if (filter !== "all") query.set("state", filter);
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

/** "Écrit par l’acheteur" or "Écrit par la boutique". */
export const authorWords = (side: Side): string => t(`messages.author.${side}`);
/** "Signalé par l’acheteur" or "Signalé par la boutique". */
export const reporterWords = (side: Side): string => t(`messages.reporter.${side}`);
/** "Message conservé" or "Message masqué". */
export const messageOutcomeWords = (outcome: "kept" | "hidden"): string => t(`messages.outcomes.${outcome}`);
