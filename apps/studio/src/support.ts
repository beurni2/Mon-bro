// S04's accounts on Studio's server and in its pages (spec §19, §24, §32; ux §19; T8, T9, T13):
// what the search field takes, the masked number, and the fields each page shows, picked from the
// contract's answers (searchStudioAccounts, createStudioSupportCase, getStudioAccount and
// openStudioAccount, revokeStudioAccountSessions and recordStudioAccountRequest), each checked, so
// a field the contract adds later never reaches a page unread (T9). An account shows by its
// reference, random and never a secret (the contract's StudioAccountMatch), and its number by the
// last two digits the API answers (T13); no answer here carries a budget (T8). src/support.test.ts
// tests it.
import type { AccountSearchResultBody, AccountViewBody, SupportCasePageBody } from "./api.ts";
import { t } from "./strings.ts";

/** The kinds a Plan d'offre brings, which the server opens by itself: a purchase nobody collected in time (FQ135), and
 * one the shop can't supply (FQ140). Studio reads and names them before the contract has them. */
const PLAN_KINDS = ["purchase_not_collected", "purchase_not_supplied"] as const;
/** Every kind of case Studio's queue holds: an account's, a payment's, a shop's own (the contract's StudioCaseKind),
 * and a Plan d'offre's. An account's page names whichever of them the API gives. */
export type CaseKind = SupportCasePageBody["items"][number]["kind"] | (typeof PLAN_KINDS)[number];
export const ofPlan = (kind: CaseKind): boolean => PLAN_KINDS.some((its) => its === kind);
export type CaseState = AccountSearchResultBody["items"][number]["cases"][number]["state"];
export type AccountState = AccountViewBody["account"]["state"];
export type ActionKind = AccountViewBody["allowed_actions"][number];
/** The kinds of case Studio opens for an account (the contract's StudioSupportCaseCreate). */
export type NewCaseKind = "account_recovery" | "deletion_request" | "other";

export const CASE_KINDS: readonly CaseKind[] = [
  "pickup_problem",
  "purchase_problem",
  ...PLAN_KINDS,
  "payment_problem",
  "money_recovery",
  "shop_sale",
  "shop_payout",
  "shop_restriction",
  "account_recovery",
  "deletion_request",
  "other",
];
/** The kinds the queue can be asked for: the API takes a Plan d'offre's once its contract has them. */
export const ASKED_KINDS: readonly CaseKind[] = CASE_KINDS.filter((kind) => !ofPlan(kind));
const CASE_STATES: readonly CaseState[] = ["open", "in_review", "resolved", "appealed"];
const ACCOUNT_STATES: readonly AccountState[] = ["active", "recovery_requested", "deletion_requested"];
export const ACTION_KINDS: readonly ActionKind[] = ["revoke_sessions", "record_recovery", "record_deletion"];
export const NEW_CASE_KINDS: readonly NewCaseKind[] = ["account_recovery", "deletion_request", "other"];

/** The contract's statement: 1 to 1,000 characters, starting and ending with a non-space. */
export const STATEMENT_MAX = 1000;

const REFERENCE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/u;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const SUFFIX = /^[0-9]{2}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isReference = (value: unknown): value is string => typeof value === "string" && REFERENCE.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;

/** What the search sends: the number's last digits, or a reference (the contract's StudioAccountSearch). */
export type Query =
  { readonly by: "phone_digits"; readonly digits: string } | { readonly by: "reference"; readonly reference: string };

/**
 * The search as typed, read: four to eight digits (spaces and dots between them dropped) are the
 * number's end; a reference is read in any case, with or without its hyphen ("a8hv2nze" is
 * A8HV-2NZE). Anything else is refused before anything is sent.
 */
export function queryOf(typed: string): Query | { readonly invalid: "empty" | "format" } {
  const text = typed.trim();
  if (text === "") return { invalid: "empty" };
  const digits = text.replace(/[\s.]/gu, "");
  if (/^[0-9]{4,8}$/u.test(digits)) return { by: "phone_digits", digits };
  const compact = text.replace(/\s/gu, "").toUpperCase();
  const reference = /^[A-Z0-9]{8}$/u.test(compact) ? `${compact.slice(0, 4)}-${compact.slice(4)}` : compact;
  if (REFERENCE.test(reference)) return { by: "reference", reference };
  return { invalid: "format" };
}

/** What the person said, as Studio sends it, trimmed, or null when there's none or it's too long. */
export function statementOf(typed: string): string | null {
  const statement = typed.trim();
  return statement.length === 0 || statement.length > STATEMENT_MAX ? null : statement;
}

/** "+226 •• •• •• 27": the number as Studio shows it, from the last two digits the API answers, on
 * one line (T13); S03's own (./verification.ts). */
export { maskedPhone } from "./verification.ts";

/** A case, as the pages show it. */
export interface CaseRef {
  readonly id: string;
  readonly reference: string;
  readonly kind: CaseKind;
  readonly state: CaseState;
}

/** A case from an answer (StudioCaseRef, or the fields a StudioSupportCase shares with it), or null. */
export function pickCase(value: unknown): CaseRef | null {
  if (!isRecord(value) || !isId(value["id"]) || !isReference(value["reference"])) return null;
  const kind = oneOf(CASE_KINDS, value["kind"]);
  const state = oneOf(CASE_STATES, value["state"]);
  if (kind === null || state === null) return null;
  return { id: value["id"], reference: value["reference"], kind, state };
}

function pickCases(value: unknown): readonly CaseRef[] | null {
  if (!Array.isArray(value) || value.length > 200) return null;
  const cases = value.map(pickCase);
  return cases.every((c) => c !== null) ? cases : null;
}

/** An account found, masked: the search's results and the access reason's page show these alone. */
export interface Match {
  readonly account: string;
  readonly reference: string;
  /** The number's last two digits. */
  readonly suffix: string;
  /** Its open cases, newest first. */
  readonly cases: readonly CaseRef[];
}

/** An account from the search's answer (StudioAccountMatch), or null. */
export function pickMatch(value: unknown): Match | null {
  if (!isRecord(value) || !isId(value["account_id"]) || !isReference(value["reference"])) return null;
  const suffix = value["phone_suffix"];
  const cases = pickCases(value["cases"]);
  if (typeof suffix !== "string" || !SUFFIX.test(suffix) || cases === null) return null;
  return { account: value["account_id"], reference: value["reference"], suffix, cases };
}

/** A match as the browser sent it back (`useActionState` keeps it in the page), or null. */
export function matchOf(value: unknown): Match | null {
  if (!isRecord(value)) return null;
  return pickMatch({
    account_id: value["account"],
    reference: value["reference"],
    phone_suffix: value["suffix"],
    cases: value["cases"],
  });
}

/** The cases the access reason's form offers: the one opened from it first, then the account's open ones. */
export function casesOf(state: { readonly match: Match; readonly created?: CaseRef }): readonly CaseRef[] {
  const created = state.created;
  if (created === undefined) return state.match.cases;
  return [created, ...state.match.cases.filter((c) => c.id !== created.id)];
}

/** The search's answer, as the results show it, or null when an account in it isn't one Studio reads. */
export function pickSearch(
  value: unknown,
): { readonly items: readonly Match[]; readonly more: boolean; readonly serverTime: string } | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 20) return null;
  const items = value["items"].map(pickMatch);
  const more = value["more"];
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || typeof more !== "boolean" || !isInstant(serverTime)) return null;
  return { items, more, serverTime };
}

const NAME_SHOWN = 100;
const LETTERS = new Intl.Segmenter("fr", { granularity: "grapheme" });

/** A name as the pages show it: whole up to 100 characters, then cut with "…" (the contract sets no
 * length, so a long one never makes the account unreadable). */
function shortened(name: string): string {
  const letters = Array.from(LETTERS.segment(name), (part) => part.segment);
  return letters.length <= NAME_SHOWN ? name : `${letters.slice(0, NAME_SHOWN - 1).join("")}…`;
}

/** An operator, by the name the API gives, or null when it gives none. call() has already taken it
 * down to its name (src/operators.ts): its account id never reaches Studio's pages. */
function operatorName(value: unknown): string | null | undefined {
  if (!isRecord(value)) return undefined;
  const name = value["display_name"];
  if (name === undefined) return null;
  return typeof name === "string" && name.trim() !== "" ? shortened(name.trim()) : undefined;
}

/** An opened account and its access, as the account's pages show them (StudioAccountView). */
export interface OpenedAccount {
  readonly access: {
    readonly id: string;
    readonly case: CaseRef;
    readonly reason: string;
    /** Who opened it, by name; null when the API gives no name. */
    readonly openedBy: string | null;
    readonly openedAt: string;
    readonly expiresAt: string;
  };
  readonly account: {
    readonly reference: string;
    readonly suffix: string;
    readonly state: AccountState;
    /** Mes zones, by name. */
    readonly zones: readonly string[];
    readonly activeSessions: number;
    readonly createdAt: string;
    readonly cases: readonly CaseRef[];
  };
  readonly allowed: readonly ActionKind[];
  readonly serverTime: string;
}

/** The account opened (getStudioAccount's or openStudioAccount's answer), or null. */
export function pickAccount(value: unknown): OpenedAccount | null {
  if (!isRecord(value) || !isRecord(value["access"]) || !isRecord(value["account"])) return null;
  const access = value["access"];
  const account = value["account"];
  const accessCase = pickCase(access["case"]);
  const openedBy = operatorName(access["opened_by"]);
  const reason = access["reason"];
  if (
    !isId(access["id"]) ||
    accessCase === null ||
    openedBy === undefined ||
    typeof reason !== "string" ||
    reason.length > 600 ||
    !isInstant(access["opened_at"]) ||
    !isInstant(access["expires_at"])
  ) {
    return null;
  }
  const state = oneOf(ACCOUNT_STATES, account["state"]);
  const suffix = account["phone_suffix"];
  const zones = account["zones"];
  const cases = pickCases(account["cases"]);
  if (
    !isReference(account["reference"]) ||
    typeof suffix !== "string" ||
    !SUFFIX.test(suffix) ||
    state === null ||
    !Array.isArray(zones) ||
    zones.length > 50 ||
    !isCount(account["active_sessions"]) ||
    !isInstant(account["created_at"]) ||
    cases === null
  ) {
    return null;
  }
  const zoneNames = zones.map((zone: unknown) =>
    isRecord(zone) && isId(zone["id"]) && typeof zone["name"] === "string" && zone["name"].trim() !== ""
      ? shortened(zone["name"].trim())
      : null,
  );
  const allowed = value["allowed_actions"];
  if (!zoneNames.every((name) => name !== null) || !Array.isArray(allowed) || !isInstant(value["server_time"])) {
    return null;
  }
  const actions = allowed.map((kind: unknown) => oneOf(ACTION_KINDS, kind));
  if (!actions.every((kind) => kind !== null)) return null;
  return {
    access: {
      id: access["id"],
      case: accessCase,
      reason,
      openedBy,
      openedAt: access["opened_at"],
      expiresAt: access["expires_at"],
    },
    account: {
      reference: account["reference"],
      suffix,
      state,
      zones: zoneNames,
      activeSessions: account["active_sessions"],
      createdAt: account["created_at"],
      cases,
    },
    allowed: ACTION_KINDS.filter((kind) => actions.includes(kind)),
    serverTime: value["server_time"],
  };
}

/** What an account action did, as "Demande traitée" shows it (StudioAccountAction). */
export interface DoneAction {
  readonly kind: ActionKind;
  readonly case: CaseRef;
  readonly reason: string;
  /** Who did it, by name; null when the API gives no name. */
  readonly by: string | null;
  readonly at: string;
  /** With a revocation: the sessions it ended. */
  readonly sessionsEnded: number | null;
  readonly stateBefore: AccountState;
  readonly stateAfter: AccountState;
  readonly activeAfter: number;
  readonly serverTime: string;
}

/** An action's answer, or null. */
export function pickAction(value: unknown): DoneAction | null {
  if (!isRecord(value)) return null;
  const kind = oneOf(ACTION_KINDS, value["kind"]);
  const actionCase = pickCase(value["case"]);
  const by = operatorName(value["by"]);
  const reason = value["reason"];
  const ended = value["sessions_ended"];
  const before = oneOf(ACCOUNT_STATES, value["state_before"]);
  const after = oneOf(ACCOUNT_STATES, value["state_after"]);
  if (
    kind === null ||
    actionCase === null ||
    by === undefined ||
    typeof reason !== "string" ||
    reason.length > 600 ||
    !isInstant(value["at"]) ||
    !(ended === undefined || isCount(ended)) ||
    before === null ||
    after === null ||
    !isCount(value["active_sessions_after"]) ||
    !isInstant(value["server_time"])
  ) {
    return null;
  }
  return {
    kind,
    case: actionCase,
    reason,
    by,
    at: value["at"],
    sessionsEnded: ended ?? null,
    stateBefore: before,
    stateAfter: after,
    activeAfter: value["active_sessions_after"],
    serverTime: value["server_time"],
  };
}

/**
 * The requests an account page offers (the case's own): the recovery page for a
 * case that isn't a deletion request, while a revocation or the recovery's record is allowed; the
 * deletion page for a case that isn't a recovery, while the deletion's record is allowed.
 */
export function requestsFor(
  caseKind: CaseKind,
  allowed: readonly ActionKind[],
): { readonly recovery: boolean; readonly deletion: boolean } {
  return {
    recovery:
      caseKind !== "deletion_request" && (allowed.includes("revoke_sessions") || allowed.includes("record_recovery")),
    deletion: caseKind !== "account_recovery" && allowed.includes("record_deletion"),
  };
}

export const caseKindWords = (kind: CaseKind): string => t(`support.caseKind.${kind}`);
export const caseStateWords = (state: CaseState): string => t(`support.caseState.${state}`);
export const accountStateWords = (state: AccountState): string => t(`support.accountState.${state}`);

/** A case in one line: "R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge". */
export const caseLine = (c: CaseRef): string =>
  t("support.caseLine", { reference: c.reference, kind: caseKindWords(c.kind), state: caseStateWords(c.state) });
