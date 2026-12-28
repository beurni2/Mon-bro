// S12's differences on Studio's server and in its pages (spec §15 to §17, §19; ux §20; studio §9; F13; FQ127; T9, T13,
// T34, T38, T40 to T44): what the partner and Mon Bro's accounts don't say alike. The fields the list and one difference
// show, picked from the contract's answers (listStudioDifferences, getStudioDifference, reconcileStudioDifference),
// each checked, so a field the contract adds later never reaches a page unread (T9). Every sum is one the API gave:
// nothing here adds or subtracts (T38). src/differences.test.ts tests it.
import { formatAmount } from "@monbro/domain/format";

import { pickProof, type Proof } from "./case-money.ts";
import { pickCorrection, pickOption, pickWait, type Correcting } from "./corrections.ts";
import { pickFollowing, type Following } from "./follow.ts";
import { pickPlace, REPLIES, type Place, type Reply } from "./payments.ts";
import {
  amount,
  count,
  dayOf,
  each,
  flag,
  idOf,
  instant,
  LIST_MAX,
  may,
  mayText,
  must,
  oneOf,
  operatorOf,
  ours,
  pickPage,
  record,
  signed,
  theirs,
  versionIn,
  whole,
  yourPartIn,
  type YourPart,
} from "./reading.ts";
import { t } from "./page-strings.ts";
import { dayWords } from "./usage.ts";

// ---- The contract's closed lists ----

export const DIFFERENCE_KINDS = ["ours_only", "partner_only", "twice", "amount"] as const;
export type DifferenceKind = (typeof DIFFERENCE_KINDS)[number];
export const MOVEMENTS = [
  "payment",
  "refund",
  "payout",
  "taken_back",
  "shop_return",
  "fee",
  "other",
  "off_statement",
] as const;
export type Movement = (typeof MOVEMENTS)[number];
export const DIFFERENCE_STATES = ["open", "correction_proposed", "settled"] as const;
export type DifferenceState = (typeof DIFFERENCE_STATES)[number];
export const SETTLED_BY = ["partner", "correction", "given_back"] as const;
export type SettledBy = (typeof SETTLED_BY)[number];
export const DIFFERENCE_EVENTS = [
  "found",
  "asked",
  "answered",
  "no_answer",
  "followed",
  "proof_added",
  "proposed",
  "approved",
  "refused",
  "outdated",
  "given_back",
  "settled",
] as const;
export type DifferenceEvent = (typeof DIFFERENCE_EVENTS)[number];

const DIRECTIONS = ["in", "out"] as const;
/** The contract's most sales one difference holds. */
const BLOCKS_MAX = 200;

// ---- The list ----

/** What one side has for a movement. */
export interface DifferenceSide {
  readonly reference: string | null;
  readonly direction: (typeof DIRECTIONS)[number];
  /** Its sum, each time. */
  readonly amountXof: number;
  readonly times: number;
  readonly at: string;
  /** Ours alone: what Mon Bro asked for, which its accounts don't hold. */
  readonly onlyAsked: boolean;
}
function pickSide(value: unknown): DifferenceSide {
  const side = record(value);
  return {
    reference: may(side["reference"], theirs),
    direction: must(side["direction"], oneOf(DIRECTIONS)),
    amountXof: must(side["amount_xof"], amount),
    times: must(side["times"], count),
    at: must(side["at"], instant),
    onlyAsked: may(side["recorded"], flag) === false,
  };
}

export interface DifferenceRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly kind: DifferenceKind;
  readonly movement: Movement;
  readonly state: DifferenceState;
  /** The day the movement is on. */
  readonly day: string;
  /** Null when that side doesn't have it. */
  readonly ours: DifferenceSide | null;
  readonly partner: DifferenceSide | null;
  readonly following: Following | null;
}
function pickRow(value: unknown): DifferenceRow {
  const row = record(value);
  return {
    id: must(row["id"], idOf),
    reference: must(row["reference"], ours),
    simulated: must(row["simulated"], flag),
    kind: must(row["kind"], oneOf(DIFFERENCE_KINDS)),
    movement: must(row["movement"], oneOf(MOVEMENTS)),
    state: must(row["state"], oneOf(DIFFERENCE_STATES)),
    day: must(row["day"], dayOf),
    ours: may(row["ours"], pickSide),
    partner: may(row["partner"], pickSide),
    following: pickFollowing(row),
  };
}

export interface DifferencePage {
  readonly items: readonly DifferenceRow[];
  readonly next: string | null;
  readonly serverTime: string;
}
/** A page of differences (StudioDifferencePage), or null when something in it isn't what Studio reads. */
export const pickDifferencePage = (value: unknown): DifferencePage | null => pickPage(value, pickRow);

// ---- One difference ----

/** A sale whose money it holds. */
export interface Block {
  readonly reference: string;
  readonly place: Place;
  readonly shareXof: number;
}
function pickBlock(value: unknown): Block {
  const block = record(value);
  return {
    reference: must(block["reference"], ours),
    place: pickPlace(block["branch"]),
    shareXof: must(block["share_xof"], amount),
  };
}

/** The payment, the refund or the payout it's about. */
export interface Linked {
  readonly id: string;
  readonly reference: string;
}
function pickLinked(value: unknown): Linked {
  const linked = record(value);
  return { id: must(linked["id"], idOf), reference: must(linked["reference"], ours) };
}

/** One step of its history. */
export interface DifferenceStep {
  /** The contract's, and « annulée »: a correction refused by whoever had proposed it. */
  readonly kind: DifferenceEvent | "withdrawn";
  readonly at: string;
  readonly amountXof: number | null;
  /** How many times the partner says it moved. */
  readonly times: number | null;
  readonly proofs: number | null;
  readonly by: string | null;
  readonly note: string | null;
}
function pickStep(value: unknown): DifferenceStep {
  const step = record(value);
  return {
    kind: must(step["kind"], oneOf(DIFFERENCE_EVENTS)),
    at: must(step["at"], instant),
    amountXof: may(step["amount_xof"], amount),
    times: may(step["times"], count),
    proofs: may(step["proofs"], count),
    by: may(step["by"], operatorOf),
    note: mayText(step["note"]),
  };
}

export interface Difference extends DifferenceRow, Correcting {
  /** The statement that shows it; null until that day's comes. */
  readonly statementId: string | null;
  /** Of money that no line says: whether its day is the account's first, which should have begun with nothing. */
  readonly firstDay: boolean;
  /** What the partner has more than we do, or less. */
  readonly gapXof: number;
  readonly blocks: readonly Block[];
  readonly payment: Linked | null;
  readonly refund: Linked | null;
  readonly payout: Linked | null;
  readonly settledBy: SettledBy | null;
  readonly settledAt: string | null;
  readonly proofs: readonly Proof[];
  /** « Rendre cet argent »: what may go back now to whoever paid it; null when nothing may. */
  readonly giveBackXof: number | null;
  readonly history: readonly DifferenceStep[];
  readonly canCheck: boolean;
  readonly yourPart: YourPart | null;
  readonly version: number;
  readonly serverTime: string;
}
/** One difference (StudioDifference), or null when a field isn't one Studio reads. */
export const pickDifference = (value: unknown): Difference | null =>
  whole(() => {
    const difference = record(value);
    const corrections = each(difference["corrections"], pickCorrection);
    const takenBack = corrections.flatMap(({ state, decidedAt }) => (state === "withdrawn" ? [decidedAt] : []));
    return {
      ...pickRow(difference),
      statementId: may(difference["statement_id"], idOf),
      firstDay: may(difference["first_day"], flag) === true,
      gapXof: must(difference["gap_xof"], signed),
      blocks: each(difference["blocks"], pickBlock, BLOCKS_MAX),
      payment: may(difference["payment"], pickLinked),
      refund: may(difference["refund"], pickLinked),
      payout: may(difference["payout"], pickLinked),
      settledBy: may(difference["settled_by"], oneOf(SETTLED_BY)),
      settledAt: may(difference["settled_at"], instant),
      proofs: each(difference["proofs"], pickProof),
      corrections,
      options: each(difference["options"], pickOption),
      waitsFor: may(difference["options_wait_for"], pickWait),
      giveBackXof: may(difference["give_back_xof"], amount),
      history: each(difference["history"], pickStep).map((step) =>
        step.kind === "refused" && takenBack.includes(step.at) ? { ...step, kind: "withdrawn" } : step,
      ),
      canCheck: must(difference["can_check"], flag),
      yourPart: yourPartIn(difference),
      version: must(difference["version"], versionIn),
      serverTime: must(difference["server_time"], instant),
    };
  });

/** Whether it waits for somebody: what whoever has a part in it leaves to another person (FQ150). Not once it's settled, nor
 * while nothing may settle it yet. */
export const differenceWaits = ({ state, options, giveBackXof }: Difference): boolean =>
  state === "correction_proposed" || (state === "open" && (options.length > 0 || giveBackXof !== null));

/** How long the server may take, once it has asked the partner, to say again what may go back. */
const ASKED_LATELY_MS = 10 * 60 * 1000;
/** Whether what may be done about it may come some minutes from now: a payment took another sum than asked, and its partner
 * was asked about it lately, by someone or by the server. Until its record has caught up, nothing is offered: neither to
 * give the money back nor to count it for its order. */
const choicesSoon = (difference: Difference): boolean =>
  difference.state === "open" &&
  difference.movement === "payment" &&
  difference.kind === "amount" &&
  difference.ours?.onlyAsked === true &&
  difference.partner?.times === 1 &&
  difference.giveBackXof === null &&
  difference.history.some(
    ({ kind, at }) => kind === "asked" && Date.parse(difference.serverTime) - Date.parse(at) < ASKED_LATELY_MS,
  );
/** When more may be done about a difference than its page offers now; null when nothing says so.
 * - `later`: nothing may be done yet about money sent, nor about money the partner has less of than we do: the statement of
 *   its day hasn't been compared, or something else of it is in doubt.
 * - `others`: what the partner says it sent more of may be a fee or a loss only once its statements have it all and nothing
 *   else is in doubt. Until then, only our side may stand.
 * - `counted`: so does money that left for nothing of ours, once our accounts are known not to count it already and, with
 *   no line, no refund nor payout that left before waits for its answer.
 * - `own`: nothing may be said of money that came in for nothing of ours until every statement is there, and no payment our
 *   accounts have is missing at the partner: it may be that one, or Mon Bro's own. */
export function choicesToCome(difference: Difference): "soon" | "later" | "others" | "counted" | "own" | null {
  if (choicesSoon(difference)) return "soon";
  const { state, movement, ours: own, partner, options, waitsFor } = difference;
  if (state !== "open" || waitsFor !== null) return null;
  const more = totalOf(partner) - totalOf(own);
  const isStray = movement === "other" || movement === "off_statement";
  if (isStray && partner?.direction === "in") return options.length === 0 ? "own" : null;
  if (options.length > 0) {
    if (options.some(({ kind }) => kind !== "keep_ours")) return null;
    if (isStray) return partner?.direction === "out" ? "counted" : null;
    return (movement === "refund" || movement === "payout") && own !== null && more > 0 ? "others" : null;
  }
  const out = (own ?? partner)?.direction === "out" && movement !== "taken_back";
  return out || (own?.onlyAsked === false && more < 0) ? "later" : null;
}

/** What came of asking the partner (StudioDifferenceCheck): its reply, whether that settled the difference, and whether
 * the partner's side of it is still empty: a statement to come may have the movement. */
export interface AskedDifference {
  readonly reply: Reply;
  readonly settled: boolean;
  readonly missing: boolean;
}
export const pickAskedDifference = (value: unknown): AskedDifference | null =>
  whole(() => {
    const check = record(value);
    const difference = record(check["difference"]);
    return {
      reply: must(check["reply"], oneOf(REPLIES)),
      settled: must(difference["state"], oneOf(DIFFERENCE_STATES)) === "settled",
      missing: must(difference["kind"], oneOf(DIFFERENCE_KINDS)) === "ours_only",
    };
  });

// ---- The lists and their addresses ----

/** Those to settle first, one waiting for its correction's approval included; then the settled ones. */
export const DIFFERENCE_LISTS = ["to_settle", "settled"] as const;
export type DifferenceList = (typeof DIFFERENCE_LISTS)[number];
const IN_ADDRESS: Readonly<Record<DifferenceList, string>> = { to_settle: "", settled: "reglees" };
const STATES_IN: Readonly<Record<DifferenceList, readonly DifferenceState[]>> = {
  to_settle: ["open", "correction_proposed"],
  settled: ["settled"],
};
export const listValue = (list: DifferenceList): string => IN_ADDRESS[list];
/** The list an address asks for; anything Studio doesn't write is the first. */
export const listOf = (params: Readonly<Record<string, string | string[] | undefined>>): DifferenceList =>
  params["etat"] === IN_ADDRESS.settled ? "settled" : "to_settle";

export const DIFFERENCES = "/finances/differences";
function withQuery(path: string, list: DifferenceList, cursor: string | null): string {
  const query = new URLSearchParams();
  if (IN_ADDRESS[list] !== "") query.set("etat", IN_ADDRESS[list]);
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}
export const differencesHref = (list: DifferenceList = "to_settle", cursor: string | null = null): string =>
  withQuery(DIFFERENCES, list, cursor);
/** A difference's address, carrying the list it was opened from, so its way back finds it as it was. */
export const differenceHref = (id: string, list: DifferenceList = "to_settle", cursor: string | null = null): string =>
  withQuery(`${DIFFERENCES}/${encodeURIComponent(id)}`, list, cursor);
/** The page that attaches a proof to it, with the same list in its address. */
export const differenceProofHref = (
  id: string,
  list: DifferenceList = "to_settle",
  cursor: string | null = null,
): string => withQuery(`${DIFFERENCES}/${encodeURIComponent(id)}/preuve`, list, cursor);

/** The page that corrects our accounts for it, or decides the correction that waits. */
export const differenceCorrectHref = (
  id: string,
  list: DifferenceList = "to_settle",
  cursor: string | null = null,
): string => withQuery(`${DIFFERENCES}/${encodeURIComponent(id)}/corriger`, list, cursor);
/** The page that gives its money back. */
export const differenceReturnHref = (
  id: string,
  list: DifferenceList = "to_settle",
  cursor: string | null = null,
): string => withQuery(`${DIFFERENCES}/${encodeURIComponent(id)}/rendre`, list, cursor);

/** The contract's query for a list and a page of it. */
export function differencesQuery(list: DifferenceList, cursor: string | null): string {
  const query = new URLSearchParams();
  for (const state of STATES_IN[list]) query.append("state", state);
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}
/** The contract's query for what one day's statement showed, settled or not. */
export const statementDifferencesQuery = (statementId: string): string =>
  new URLSearchParams({ statement_id: statementId, limit: String(LIST_MAX) }).toString();

// ---- Words ----

/** What moved: a buyer's payment, a refund, a payout; or money that nothing explains, or that no statement has, in or out. */
export function movementWords({ movement, partner, ours: own }: Pick<DifferenceRow, "movement" | "partner" | "ours">) {
  const out = (partner ?? own)?.direction === "out";
  if (movement === "other") return t(out ? "differences.movement.otherOut" : "differences.movement.otherIn");
  if (movement === "off_statement")
    return t(out ? "differences.movement.offStatementOut" : "differences.movement.offStatementIn");
  return t(`differences.movement.${movement}`);
}
const totalOf = (side: DifferenceSide | null): number => (side === null ? 0 : side.amountXof * side.times);
/** Whether the partner has all of what we asked for, but in parts: the sums don't differ, and it isn't confirmed. */
const inParts = ({ kind, ours: own, partner }: Pick<Difference, "kind" | "ours" | "partner">): boolean =>
  kind === "amount" && totalOf(own) === totalOf(partner);
/** What kind of difference it is, in a few words. */
export const kindWords = (difference: Pick<Difference, "kind" | "ours" | "partner">): string =>
  t(inParts(difference) ? "differences.inParts" : `differences.kind.${difference.kind}`);

/** How the two sides differ, in one sentence: what moved, and each one's sum. */
export function meaningWords(
  difference: Pick<Difference, "kind" | "movement" | "ours" | "partner" | "statementId" | "day" | "firstDay">,
): string {
  const { kind, ours: own, partner } = difference;
  const movement = movementWords(difference);
  if (difference.movement === "off_statement") {
    // No line has it: that day's own sum at its start does, against what the day before had ended with, if there's one.
    const way = partner?.direction === "in" ? "In" : "Out";
    return t(`differences.meaning.${difference.firstDay ? "firstDay" : "offStatement"}${way}`, {
      ...{ movement, amount: sideWords(partner), day: dayWords(difference.day) },
    });
  }
  if (kind === "ours_only") {
    // Its statement leaves it out; the partner may still have it.
    const key = difference.statementId === null ? "ours_only" : "ours_not_in_statement";
    return t(`differences.meaning.${key}`, { movement, amount: sideWords(own) });
  }
  if (kind === "partner_only") {
    // Money that came in is counted as it came; money that went out isn't, until it's settled.
    const key = partner?.direction === "in" ? "partner_only_in" : "partner_only";
    return t(`differences.meaning.${key}`, { movement, amount: sideWords(partner) });
  }
  if (inParts(difference)) return t("differences.meaning.inParts", { movement, amount: sideWords(own) });
  return t(own?.onlyAsked === true ? "differences.meaning.asked" : "differences.meaning.both", {
    movement,
    ours: sideWords(own),
    partner: sideWords(partner),
  });
}
/** What one side has: its sum, "2 fois 2 000 F CFA", or nothing. */
export function sideWords(side: DifferenceSide | null): string {
  if (side === null) return t("differences.nothing");
  const each_ = formatAmount(side.amountXof);
  return side.times === 1 ? each_ : t("differences.times", { n: String(side.times), amount: each_ });
}

/** What a step of its history says. */
export function differenceStepWords({ kind, times, proofs }: DifferenceStep): string {
  if (kind === "answered" && times !== null && times !== 1) {
    return times === 0
      ? t("differences.step.answeredNothing")
      : t("differences.step.answeredTimes", { n: String(times) });
  }
  if (kind === "proof_added" && proofs !== null && proofs > 1) {
    return t("differences.step.proofs_added", { n: String(proofs) });
  }
  return t(`differences.step.${kind}`);
}
