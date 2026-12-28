// What the partner's word does to an instruction of ours, a refund or a payout (spec §15, §16, §17; T34, T41, T56; F12,
// F16; docs/plans/stage-4-refunds.md section 4). Each says what's its own (`InstructionKind`): how it's posted once the
// money moved, and how it ends when the partner refused it for good.
//
// - The money leaving is recorded at once, whoever says so: a signed message, or the partner's record.
// - The rest is its record's to say. Another instruction for the same money can only follow its own « failed for good »,
//   so a message that says one failed has the record asked, and changes nothing by itself.
// - One it never had goes again by itself once, the very same, an hour after it left, if nothing holds it. It's closed as
//   one that failed once its record has said for two days, without a break, that it has nothing of it, and the statements
//   of those days have come without it: what comes next is a person's to decide. One that it told us of, and has no trace
//   of since, never goes again, and is closed the same way. Those days are written on its row (`nothingSince`).
// - Nothing is posted by guess: another sum, or a second one, waits for a person, and for the partner's statement.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobAt } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import { examineInstruction, mayLeaveAgain, neverHad } from "./differences.ts";
import {
  addInstructionStep,
  waitsForPartner,
  type HeldInstruction,
  type InstructionTable,
  type InstructionTrouble,
} from "./instructions.ts";
import {
  ASKED_RECENTLY_MS,
  GOES_AGAIN_MS,
  RECORD_LAG_MS,
  saysAgain,
  STILL_SAID_MS,
  unheard,
  UNHEARD_MS,
  unreadForLong,
  type Answer,
  type LastSaid,
  type Word,
} from "./partner-talk.ts";
import type { Movement } from "./partner.ts";
import type { Columns, Partner, PartnerStatus } from "./payments.ts";
import { tellsOf } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** What decides about an instruction, locked. */
export interface InstructionCase {
  readonly partner: Partner;
  readonly its: HeldInstruction & { readonly amountXof: number };
  /** The shop it names to the partner; null for none, when it gives back a debit nobody asked for. */
  readonly merchant: string | null;
  readonly now: ServerNow;
}

/**
 * What one that the partner's record never had does next (T41, T42): it goes again, unless something holds it here; or it
 * waits for money that has to come back first, as before it ever left, and isn't closed however long that takes.
 */
export type Again = "goes" | "waits" | "held";

/** What's its own of a refund, or of a payout. */
export interface InstructionKind<Case extends InstructionCase> {
  readonly table: InstructionTable;
  /** Whether the partner may still say how it ends: it neither moved the money nor is closed. */
  isOpen(its: Case["its"]): boolean;
  /** Writes what changes on it, with its event. */
  change(tx: Tx, its: Case["its"], now: ServerNow, columns: Columns): Promise<void>;
  /** The case after what was just done: every lock is held, so nobody else changed it. */
  again(tx: Tx, held: Case): Promise<Case>;
  /** Posts the money that left, at the partner's own moment. */
  post(tx: Tx, held: Case, movedAt: bigint): Promise<void>;
  /**
   * The partner's record says it failed for good, by its own `code`, or it never had it: what it then becomes, with
   * `columns`.
   */
  refuse(tx: Tx, held: Case, columns: Columns, code: string | null): Promise<void>;
  /** Whether anything here holds one that the partner's record never had. */
  mayGoAgain(tx: Tx, held: Case): Promise<Again>;
  /** Once its record was heard to the end. */
  concluded?(tx: Tx, held: Case): Promise<void>;
  /** After any word of the partner's about it, a message's or its record's. */
  heard?(tx: Tx, held: Case): Promise<void>;
}

/** Whether a movement is the one we asked for. */
const asAsked = (table: InstructionTable, { its, merchant }: InstructionCase, movement: Movement): boolean =>
  movement.kind === table &&
  movement.currency === "XOF" &&
  (merchant === null || movement.merchant === merchant) &&
  movement.reference === its.reference &&
  movement.amount === its.amountXof;
/** Whether it's the movement that paid it, or a part of it. */
const paysPart = (table: InstructionTable, held: InstructionCase, movement: Movement): boolean =>
  held.its.state === "confirmed" &&
  held.its.providerReference === movement.providerReference &&
  movement.status === "confirmed" &&
  asAsked(table, held, { ...movement, amount: held.its.amountXof });
/** Whether it's the movement that paid it, whole. */
const paid = (table: InstructionTable, held: InstructionCase, movement: Movement): boolean =>
  paysPart(table, held, movement) && movement.amount === held.its.amountXof;

/**
 * Applies the partner's word to an instruction we sent. What then differs between the two is a difference (F13), and what
 * waited for that word looks.
 */
export async function applyInstructionWord<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  word: Word,
): Promise<void> {
  await applyWord(tx, kind, held, word);
  await lookAgain(tx, kind, held, word);
  await kind.heard?.(tx, held);
}

/**
 * Brings the differences of one to what differs now. When two people corrected all that did (FQ127), and no word of the
 * partner's is in doubt, neither is it: it stands as it did, and one the partner refused is still refused. One still waiting
 * for its money waits on. Gives whether it's in doubt no more.
 */
async function lookAgain<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  word: Word | null = null,
): Promise<boolean> {
  if (!(await examineInstruction(tx, held.partner, kind.table, held.its.id, held.now, word))) return false;
  const { its } = await kind.again(tx, held);
  if (its.trouble !== "mismatch") return false;
  const trouble =
    its.state !== "exception" ? null : (await hadFailed(tx, kind.table, its.id)) ? "refused" : its.trouble;
  if (trouble === its.trouble) return false;
  await kind.change(tx, its, held.now, { trouble });
  return true;
}
/** A statement was compared: what differs of one, and what waited for it when it's in doubt no more. */
export async function compared<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
): Promise<void> {
  if (await lookAgain(tx, kind, held)) await goOn(tx, kind, held);
}
/** Whether the partner's record said once that one had failed for good. */
async function hadFailed(tx: Tx, table: InstructionTable, id: string): Promise<boolean> {
  const failed = await tx`
    SELECT 1 FROM app.${tx(`${table}_event`)} WHERE ${tx(`${table}_id`)} = ${id} AND kind = 'failed' LIMIT 1
  `;
  return failed.length > 0;
}

/**
 * Two people settled that what moved there, under the partner's reference, is this very instruction, whatever sum it says
 * (FQ127): it's posted for ours, at the partner's moment, as any that moved.
 */
export async function confirmOurs<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  theirs: Pick<Movement, "providerReference" | "effectiveAt">,
): Promise<void> {
  if (!kind.isOpen(held.its)) throw new Error("instruction-word: it ended already");
  await confirm(tx, kind, held, { ...theirs, amount: held.its.amountXof }, {});
}
/** One of its differences was settled so: what's no longer in doubt goes on, as after a word of the partner's. */
export async function corrected<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
): Promise<void> {
  await lookAgain(tx, kind, await kind.again(tx, held));
  await goOn(tx, kind, held);
}
/** What waited for it looks. */
async function goOn<Case extends InstructionCase>(tx: Tx, kind: InstructionKind<Case>, held: Case): Promise<void> {
  await kind.concluded?.(tx, await kind.again(tx, held));
  await kind.heard?.(tx, await kind.again(tx, held));
}

async function applyWord<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  first: Case,
  word: Word,
): Promise<void> {
  const { table } = kind;
  let held = first;
  let ask = false;
  for (const movement of word.from === "message" ? [word.movement] : (word.movements ?? [])) {
    const before = (await lastSaid(tx, table, held.its, movement, true))?.said;
    const words = await says(tx, kind, held, word, movement.status, movement);
    if (kind.isOpen(held.its) && movement.status === "confirmed" && asAsked(table, held, movement)) {
      await confirm(tx, kind, held, movement, words);
      // It had said something else: its record says what's true.
      if (held.its.trouble !== null) ask = true;
    } else {
      await write(tx, kind, held, words);
      if (!settles(kind, held, movement, before)) ask = true;
    }
    held = await kind.again(tx, held);
  }
  if (word.from === "record") {
    if (word.movements === null || word.movements.length === 0) {
      const status = word.movements === null ? "unknown" : word.declined !== null ? "failed" : "not_received";
      const words = await says(tx, kind, held, word, status, null);
      // Of one that comes late, only that nobody could read it counts: it may have had something of it.
      await write(tx, kind, held, word.latest ? words : status === "unknown" ? saysSomething(held.its) : {});
      held = await kind.again(tx, held);
    }
    if (word.latest) {
      await conclude(tx, kind, held, word, nothingSince(first.its, word));
      const after = await kind.again(tx, held);
      await turnComes(tx, table, first.its, after);
      await kind.concluded?.(tx, after);
      return;
    }
  }
  if (ask) await askItsRecord(tx, kind, held.its, held.now);
}

/**
 * Has the partner's record asked about one, as soon as it may be, or in `afterMs` (as `askRecord` of ./payment-word.ts).
 * One it said it never had waits for that answer too, before it goes again.
 */
export async function askItsRecord<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  its: Case["its"],
  now: ServerNow,
  afterMs = 0,
): Promise<void> {
  await kind.change(tx, its, now, {
    ask_since: pgInstant(now.epochMicroseconds),
    to_send: false,
    ...saysSomething(its),
  });
  await jobAt(tx, `${kind.table}.follow`, its.id, newId("job"), later(now, afterMs), now);
}

/**
 * Since when its record has had nothing of one, as it says again in `answer` (T41, F13): each answer since then held no
 * movement, or only ones that had failed. Null when this one holds anything else, or can't be read. They begin with this
 * answer when it's the first since something else was heard, or since it left, and when it comes after a long silence:
 * what the partner did meanwhile, nobody saw. The database ends them by itself at a sending and at any other word that is
 * its last (0082). The instruction is as it was before that answer.
 */
function nothingSince({ nothingSince: since, heardAt }: HeldInstruction, answer: Answer): bigint | null {
  const { movements, askedAt } = answer;
  if (movements === null || movements.some(({ status }) => status !== "failed")) return null;
  return since === null || askedAt > later(heardAt ?? since, UNHEARD_MS) ? askedAt : since;
}
/**
 * Ends those days where the partner's last word, as the row has it, doesn't: a doubt that only its record settles, an
 * older word, an answer that comes late and that nobody can read.
 */
const saysSomething = (its: HeldInstruction): Columns => (its.nothingSince === null ? {} : { nothing_since: null });

/** The money left, on the partner's word (T34): posted once, whole, at its own moment. */
async function confirm<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  movement: Pick<Movement, "providerReference" | "effectiveAt" | "amount">,
  words: Columns,
): Promise<void> {
  const { its, now } = held;
  const { effectiveAt, amount, providerReference } = movement;
  if (effectiveAt === null) throw new Error("instruction-word: money that moved did so at some moment");
  await kind.post(tx, held, effectiveAt);
  await kind.change(tx, its, now, {
    ...words,
    state: "confirmed",
    // Another movement that wasn't what we asked is still there: its record says when it no longer is.
    trouble: its.trouble === "mismatch" ? "mismatch" : null,
    to_send: false,
    provider_reference: providerReference,
    confirmed_at: pgInstant(effectiveAt),
  });
  await addInstructionStep(tx, kind.table, its.id, { kind: "confirmed", effectiveAt, amountXof: amount }, now);
}

/**
 * Whether a message leaves nothing for its record to settle: it says what we hold, or an older word (F04). That it was
 * made, said again of one that had come back, may be older too: its record says which is true.
 */
function settles<Case extends InstructionCase>(
  kind: InstructionKind<Case>,
  held: Case,
  movement: Movement,
  before: string | undefined,
): boolean {
  const { its } = held;
  if (paid(kind.table, held, movement)) return before !== "reversed";
  if (movement.status === "failed")
    return its.trouble === "refused" || (!kind.isOpen(its) && its.state !== "confirmed" && its.trouble === null);
  if (movement.status !== "pending") return false;
  if (its.state === "confirmed") return its.providerReference === movement.providerReference;
  // In progress, said of one that had failed: an older word if it's that same movement's. It's news of one that nothing was
  // asked of any more.
  return (kind.isOpen(its) && waitsForPartner(its) && its.trouble !== "refused") || before === "failed";
}

/**
 * How one stands by what the partner's record says of it as a whole, once the money it moved is recorded. `since`, since
 * when it has had nothing of it (`nothingSince`).
 */
async function conclude<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  answer: Answer,
  since: bigint | null,
): Promise<void> {
  const { its, now } = held;
  const { movements, declined } = answer;
  if (movements === null) {
    // A person looks: at once at one that hasn't ended, and after a day at one we heard something else of since. It says no
    // more than no answer would, so it's still asked about.
    if (its.state === "submitted") await write(tx, kind, held, doubtful(its, "unknown_status"));
    else if (!kind.isOpen(its) && unreadForLong(its.askSince, now))
      await write(tx, kind, held, { trouble: "mismatch" });
    return;
  }
  // What it lacks, or says against what we hold, proves nothing before its record had the time to catch up.
  const caughtUp = asked(answer, RECORD_LAG_MS, its.sentAt, its.askSince);
  const columns: Columns = {
    ...(its.askSince !== null && caughtUp ? { ask_since: null } : {}),
    ...(since === its.nothingSince ? {} : { nothing_since: since === null ? null : pgInstant(since) }),
  };
  const never = () => neverHad(tx, kind.table, held, since, answer.askedAt);
  if (its.state === "confirmed" && caughtUp) await noLonger(tx, kind.table, held, answer.answerId, movements);
  if (!kind.isOpen(its)) {
    const own = movements
      .filter((movement) => paysPart(kind.table, held, movement))
      .reduce((sum, { amount }) => sum + amount, 0);
    const asHeld =
      own === (its.state === "confirmed" ? its.amountXof : 0) &&
      movements.every((movement) => movement.status === "failed" || paysPart(kind.table, held, movement));
    // One that didn't move the money, of which it said since that it did, or that it told us of and has no trace of, may
    // have moved it.
    const told = its.state === "confirmed" ? null : await toldOtherwise(tx, kind.table, its, movements, declined);
    const agreed = asHeld && (told === null || (told === "named" && (await never())));
    // What it lacks may still come. Money that moved besides the one that paid, or may, it says already.
    const besides = movements.some(
      ({ status, providerReference }) =>
        its.state === "confirmed" && status !== "failed" && providerReference !== its.providerReference,
    );
    // How it ended stays, and a person looks. Its record says more with time, of one it has no trace of and of one it has
    // in progress alike.
    const trouble = agreed ? null : caughtUp || besides ? "mismatch" : its.trouble;
    const unsettled = movements.some(({ status }) => status === "pending" || status === "unknown");
    const on = unsettled || (asHeld && told === "named" && !agreed) ? askedOn(held) : {};
    return write(tx, kind, held, { ...columns, ...(trouble === its.trouble ? {} : { trouble }), ...on });
  }

  const stands = await standing(tx, kind, held, answer, movements, caughtUp, never);
  if (stands === "refused") {
    if (its.trouble === "refused") return write(tx, kind, held, columns);
    const failed = movements.findLast(({ status }) => status === "failed");
    await kind.refuse(tx, held, columns, declined ?? failed?.code ?? (await refusedWith(tx, kind.table, its.id)));
    return addInstructionStep(tx, kind.table, its.id, { kind: "failed" }, now);
  }
  await write(tx, kind, held, { ...columns, ...stands });
}

/**
 * Has the worker's turn come after an answer: to send one again now, the same instruction under the same reference (T41);
 * or to ask about one that had nothing more to say `before` it and has again, as a person's question may find it, or whose
 * record is to be asked on.
 */
async function turnComes(
  tx: Tx,
  table: InstructionTable,
  before: HeldInstruction,
  { its, now }: InstructionCase,
): Promise<void> {
  const asks =
    waitsForPartner(its) && (!waitsForPartner(before) || (before.askSince === null && its.askSince !== null));
  if (!its.toSend && !asks) return;
  await jobAt(tx, `${table}.follow`, its.id, newId("job"), later(now, its.toSend ? 0 : ASKED_RECENTLY_MS), now);
}
/** Has it asked about on: what its record says of it, or lacks, says more with time. */
const askedOn = ({ its, now }: InstructionCase): Columns => ({
  ask_since: pgInstant(its.askSince ?? now.epochMicroseconds),
});

/**
 * Keeps that its record has no trace of a movement it had named of one whose money left: what it said of that one no longer
 * stands, unless a statement has it. Of one that didn't leave, the word that it did still counts (`toldOtherwise`).
 */
async function noLonger(
  tx: Tx,
  table: InstructionTable,
  { its, partner, now }: InstructionCase,
  answerId: string,
  movements: readonly Movement[],
): Promise<void> {
  const events = tx`app.${tx(`${table}_event`)} e WHERE e.${tx(`${table}_id`)} = ${its.id}`;
  const gone = await tx<{ named: string }[]>`
    SELECT named FROM (
      SELECT DISTINCT e.provider_reference AS named FROM ${events} AND e.provider_reference IS NOT NULL
        AND e.provider_reference <> ALL (${movements.map(({ providerReference }) => providerReference)})) told
    WHERE (SELECT e.said FROM ${events} AND e.said IS NOT NULL AND e.provider_reference = named
           ORDER BY e.seq DESC LIMIT 1) NOT IN ('failed', 'not_received')
      AND NOT EXISTS (
      SELECT 1 FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
      WHERE s.provider = ${partner.provider} AND s.environment = ${partner.environment} AND l.kind = ${table}
        AND l.provider_reference = named)
    ORDER BY named COLLATE "C"
  `;
  for (const { named: providerReference } of gone)
    await addInstructionStep(
      tx,
      table,
      its.id,
      { kind: "answered", answerId, said: "not_received", effectiveAt: null, providerReference },
      now,
    );
}

/** Whether we asked `ms` or more after each of `moments`. */
const asked = ({ askedAt }: Answer, ms: number, ...moments: readonly (bigint | null)[]): boolean =>
  moments.every((moment) => moment === null || askedAt >= later(moment, ms));

/** How one still open then stands; nothing when it stands so already. */
async function standing<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  held: Case,
  answer: Answer,
  movements: readonly Movement[],
  caughtUp: boolean,
  never: () => Promise<boolean>,
): Promise<Columns | "refused"> {
  const { table } = kind;
  const { its } = held;
  const some = (status: Movement["status"]) => movements.some((movement) => movement.status === status);
  // Money that moved, or is to, and isn't what we asked: what was asked and moved is confirmed already. Of one that's
  // still under way its record says more with time.
  if (
    some("confirmed") ||
    some("reversed") ||
    movements.some((movement) => movement.status !== "failed" && !asAsked(table, held, movement))
  )
    return { ...doubtful(its, "mismatch"), ...(some("pending") || some("unknown") ? askedOn(held) : {}) };
  if (some("unknown")) return doubtful(its, "unknown_status");
  if (some("pending")) return its.state === "submitted" ? {} : { state: "submitted", trouble: null };
  const told = await toldOtherwise(tx, table, its, movements, answer.declined);
  if (told === "moved") return caughtUp ? doubtful(its, "mismatch") : {};
  if (told === null && (answer.declined !== null || movements.length > 0)) return "refused";
  // One it turned down as it was asked, of which it holds nothing either, or its record may still be behind.
  if ((told === null && its.trouble === "refused") || !caughtUp) return {};
  const again = told === null ? await goesAgain(tx, kind, held) : "held";
  if (again === "held" && (await never())) return "refused";
  if (told === "named") return { ...doubtful(its, "mismatch"), ...askedOn(held) };
  return {
    state: "submitted",
    trouble: null,
    to_send: again === "goes" && asked(answer, GOES_AGAIN_MS, its.sentAt),
  };
}

/**
 * Whether one the partner never had goes again: the very same instruction, under the same reference (T41), once, unless a
 * statement may have it, or something holds it since.
 */
async function goesAgain<Case extends InstructionCase>(
  tx: Tx,
  { table, mayGoAgain }: Pick<InstructionKind<Case>, "table" | "mayGoAgain">,
  held: Case,
): Promise<Again> {
  const [row] = await tx<{ may: boolean }[]>`
    SELECT ${mayLeaveAgain(tx, table, tx`i`, tx`${held.merchant}::text`)} AS may FROM app.${tx(table)} i
    WHERE i.id = ${held.its.id}
  `;
  return row?.may === true ? mayGoAgain(tx, held) : "held";
}
/**
 * The same as it's about to leave. That the partner never had it has to be the last thing heard of it, a moment ago: when
 * it was asked about since without an answer, when the word is older, or when a message about it waits for its turn, its
 * record is asked first.
 */
export async function leavesAgain<Case extends InstructionCase>(
  tx: Tx,
  kind: Pick<InstructionKind<Case>, "table" | "mayGoAgain">,
  held: Case,
): Promise<boolean> {
  const { its, partner, now } = held;
  const { notHadAt, askedAt, reference } = its;
  if (notHadAt === null || notHadAt < (askedAt ?? 0n) || now.epochMicroseconds >= later(notHadAt, STILL_SAID_MS))
    return false;
  return !(await unheard(tx, partner, reference)) && (await goesAgain(tx, kind, held)) === "goes";
}

/**
 * Where nothing its record holds moved the money, how it may have moved all the same: by one it had said was done
 * (`moved`), or only by one it told us of and has no trace of (`named`); null for neither. A message that only says that
 * something changed tells of one too, unless its record has one, or it had turned the instruction down.
 */
async function toldOtherwise(
  tx: Tx,
  table: InstructionTable,
  its: HeldInstruction,
  movements: readonly Movement[],
  declined: string | null,
): Promise<"moved" | "named" | null> {
  const told = await tx<{ named: string | null; moved: boolean | null; hinted: boolean; refused: boolean | null }[]>`
    SELECT provider_reference AS named, bool_or(said IN ('confirmed', 'reversed')) AS moved,
           bool_or(kind = 'heard' AND said IS NULL) AS hinted, bool_or(said = 'failed') AS refused
    FROM app.${tx(`${table}_event`)}
    WHERE ${tx(`${table}_id`)} = ${its.id} AND (said IS NOT NULL OR kind = 'heard') GROUP BY provider_reference
  `;
  if (told.some(({ moved }) => moved === true)) return "moved";
  const known = new Set(movements.map(({ providerReference }) => providerReference));
  const nothing = movements.length === 0 && declined === null;
  return told.some(({ named, hinted, refused }) =>
    named === null ? nothing && hinted && refused !== true : !known.has(named),
  )
    ? "named"
    : null;
}

/**
 * The partner's own code for one that a message of its said it refused, and that its record has no trace of; null for one
 * that it said anything else of, or nothing.
 */
async function refusedWith(tx: Tx, table: InstructionTable, id: string): Promise<string | null> {
  const [last] = await tx<{ said: string; code: string | null }[]>`
    SELECT e.said, m.said ->> 'code' AS code
    FROM app.${tx(`${table}_event`)} e LEFT JOIN app.partner_message m ON m.id = e.message_id
    WHERE e.${tx(`${table}_id`)} = ${id} AND ${tellsOf(tx, tx`e`)} ORDER BY e.seq DESC LIMIT 1
  `;
  return last?.said === "failed" ? last.code : null;
}

const write = async <Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  { its, now }: Case,
  columns: Columns,
): Promise<void> => {
  if (Object.keys(columns).length > 0) await kind.change(tx, its, now, columns);
};
const doubtful = (its: HeldInstruction, trouble: InstructionTrouble): Columns =>
  its.trouble === trouble ? {} : { state: "exception", trouble, to_send: false };

/**
 * Keeps what the partner says of one: a step of its history, unless it's an answer that says the same again, its sum too.
 * Gives the columns that say it was the last word.
 */
async function says<Case extends InstructionCase>(
  tx: Tx,
  kind: InstructionKind<Case>,
  { its, now }: Case,
  word: Word,
  status: PartnerStatus,
  movement: Movement | null,
): Promise<Columns> {
  const step = {
    said: status,
    effectiveAt: movement?.effectiveAt ?? null,
    ...(movement === null ? {} : { amountXof: movement.amount, providerReference: movement.providerReference }),
  };
  if (word.from === "message")
    await addInstructionStep(tx, kind.table, its.id, { kind: "heard", messageId: word.messageId, ...step }, now);
  else if (word.byPerson || !saysAgain(await lastSaid(tx, kind.table, its, movement), status, movement))
    await addInstructionStep(tx, kind.table, its.id, { kind: "answered", answerId: word.answerId, ...step }, now);
  // In progress, said by a message after how it ended, is an older word that arrives late (F04): it isn't the last. It ends
  // the two days all the same, of one that's still asked about.
  if (word.from === "message" && status === "pending" && (!kind.isOpen(its) || its.trouble === "refused"))
    return saysSomething(its);
  return {
    partner_status: status,
    partner_heard_at: pgInstant(now.epochMicroseconds),
    partner_effective_at: movement?.effectiveAt == null ? null : pgInstant(movement.effectiveAt),
    // What it names, it has: nothing is sent again.
    ...(movement === null || its.state === "confirmed"
      ? {}
      : { provider_reference: movement.providerReference, to_send: false }),
  };
}

/**
 * What the partner last said of a movement, in its history; of the instruction itself, for an answer without one. What
 * it said of the instruction as a whole counts too, unless it's of `itself` alone. That its record no longer has one
 * movement (`noLonger`) says nothing of the whole.
 */
async function lastSaid(
  tx: Tx,
  table: InstructionTable,
  its: HeldInstruction,
  movement: Movement | null,
  itself = false,
): Promise<LastSaid | undefined> {
  const named = movement?.providerReference ?? null;
  const [last] = await tx<LastSaid[]>`
    SELECT said, amount_xof::float8 AS amount_xof FROM app.${tx(`${table}_event`)}
    WHERE ${tx(`${table}_id`)} = ${its.id} AND said IS NOT NULL
      AND ((${named}::text IS NULL AND (said <> 'not_received' OR provider_reference IS NULL))
           OR (provider_reference IS NULL AND ${!itself}) OR provider_reference = ${named}::text)
    ORDER BY seq DESC LIMIT 1
  `;
  return last;
}
