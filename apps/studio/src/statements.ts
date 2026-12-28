// S12's statements on Studio's server and in its pages (spec §16, §19; ux §20; studio §9; T9, T34, T38, T40, T44, T56):
// one a day, fetched by the server from the partner and compared with Mon Bro's own accounts. The fields the list and
// one day show, picked from the contract's answers (listStudioStatements, getStudioStatement), each checked, so a field
// the contract adds later never reaches a page unread (T9). Every sum is one the API gave: nothing here adds or
// subtracts (T38). The partner's file is in no answer (T56). src/statements.test.ts tests it.
import { formatAmount } from "@monbro/domain/format";

import {
  amount,
  count,
  dayOf,
  each,
  flag,
  idOf,
  instant,
  may,
  must,
  oneOf,
  pickPage,
  record,
  signed,
  whole,
} from "./reading.ts";
import { t } from "./page-strings.ts";

export const STATEMENT_STATES = ["checking", "agrees", "differs", "settled"] as const;
export type StatementState = (typeof STATEMENT_STATES)[number];

/** Why a day's statement that came can't be read (T56). */
export const UNREAD_WHY = ["another_day", "sums", "lines", "text"] as const;
export type UnreadWhy = (typeof UNREAD_WHY)[number];

/** The contract's most days without their statement. */
const DAYS_MAX = 366;

export interface StatementRow {
  readonly id: string;
  readonly simulated: boolean;
  /** The day it covers, whole: "2026-12-07". */
  readonly day: string;
  readonly receivedAt: string;
  readonly state: StatementState;
  /** The partner's lines, those that agree with ours, and the differences it showed. */
  readonly lines: number;
  readonly same: number;
  readonly differences: number;
  readonly open: number;
}
function pickRow(value: unknown): StatementRow {
  const row = record(value);
  return {
    id: must(row["id"], idOf),
    simulated: must(row["simulated"], flag),
    day: must(row["day"], dayOf),
    receivedAt: must(row["received_at"], instant),
    state: must(row["state"], oneOf(STATEMENT_STATES)),
    lines: must(row["lines"], count),
    same: must(row["same"], count),
    differences: must(row["differences"], count),
    open: must(row["open_differences"], count),
  };
}

export interface StatementPage {
  readonly items: readonly StatementRow[];
  /** The days over whose statement hasn't come, the last first. */
  readonly missing: readonly string[];
  /** Of those, the days whose statement came and can't be read, with why. */
  readonly unread: ReadonlyMap<string, UnreadWhy>;
  /** What Mon Bro has to put back at the partner now; null for nothing. */
  readonly toCoverXof: number | null;
  readonly next: string | null;
  readonly serverTime: string;
}
/** A page of statements (StudioStatementPage), or null when something in it isn't what Studio reads. */
export const pickStatementPage = (value: unknown): StatementPage | null =>
  whole(() => ({
    ...must(value, (v) => pickPage(v, pickRow)),
    missing: each(record(value)["missing_days"], (day) => must(day, dayOf), DAYS_MAX),
    unread: new Map(
      each(record(value)["unread_days"] ?? [], pickUnread, DAYS_MAX).map(({ day, why }) => [day, why] as const),
    ),
    toCoverXof: may(record(value)["to_cover_xof"], amount),
  }));
const pickUnread = (value: unknown) => {
  const its = record(value);
  return { day: must(its["day"], dayOf), why: must(its["why"], oneOf(UNREAD_WHY)) };
};

/** A day of the account at the partner, as one side has it. */
export interface Side {
  readonly openingXof: number;
  readonly inXof: number;
  readonly outXof: number;
  readonly correctionsXof: number;
  readonly closingXof: number;
}
function pickSide(value: unknown): Side {
  const side = record(value);
  return {
    openingXof: must(side["opening_xof"], signed),
    inXof: must(side["in_xof"], amount),
    outXof: must(side["out_xof"], amount),
    correctionsXof: must(side["corrections_xof"], signed),
    closingXof: must(side["closing_xof"], signed),
  };
}

export interface Statement extends StatementRow {
  readonly partner: Side;
  readonly ours: Side;
  /** What the partner has more than we do, or less: at the start of the day, left by earlier ones, then at its end. */
  readonly openingGapXof: number;
  /** What of it is this very day's, which began with another sum than the one before had ended with; null for nothing. */
  readonly offStatementXof: number | null;
  readonly gapXof: number;
  /** What Mon Bro had to put back at the partner that day: the fees it kept and the losses approved, less what it had put. */
  readonly toCoverXof: number;
  readonly serverTime: string;
}
/** One day's statement (StudioStatement), or null when a field isn't one Studio reads. */
export const pickStatement = (value: unknown): Statement | null =>
  whole(() => {
    const statement = record(value);
    return {
      ...pickRow(statement),
      partner: pickSide(statement["partner"]),
      ours: pickSide(statement["ours"]),
      openingGapXof: must(statement["opening_gap_xof"], signed),
      offStatementXof: may(statement["off_statement_xof"], signed),
      gapXof: must(statement["gap_xof"], signed),
      toCoverXof: must(statement["to_cover_xof"], amount),
      serverTime: must(statement["server_time"], instant),
    };
  });

// ---- Addresses ----

export const STATEMENTS = "/finances/releves";
const withCursor = (path: string, cursor: string | null): string =>
  cursor === null ? path : `${path}?${new URLSearchParams({ curseur: cursor }).toString()}`;
export const statementsHref = (cursor: string | null = null): string => withCursor(STATEMENTS, cursor);
/** A day's address, carrying the page of the list it was opened from, so its way back finds it. */
export const statementHref = (id: string, cursor: string | null = null): string =>
  withCursor(`${STATEMENTS}/${encodeURIComponent(id)}`, cursor);

// ---- Words ----

/** What came of comparing a day: « Tout concorde », or how many differences are left to settle. */
export function statementWords({ state, open }: Pick<StatementRow, "state" | "open">): string {
  if (state !== "differs") return t(`statements.state.${state}`);
  return open === 1 ? t("statements.state.differsOne") : t("statements.state.differsMany", { n: String(open) });
}

/** Where what a day began with comes from: the days before, them too, or null for that very day alone, whose differences say
 * it. */
export function openingGapWords({ openingGapXof, offStatementXof }: Statement): string | null {
  if (offStatementXof === null) return t("statements.page.fromBefore");
  return offStatementXof === openingGapXof ? null : t("statements.page.fromBeforeToo");
}

/** A sum that may be below 0, its sign in front: "−500 F CFA". */
export const signedWords = (xof: number): string =>
  xof < 0 ? `\u2212${formatAmount(Math.abs(xof))}` : formatAmount(xof);
/** How far two sums are apart, whichever is the greater: both stand beside it. */
export const gapWords = (xof: number): string => formatAmount(Math.abs(xof));
