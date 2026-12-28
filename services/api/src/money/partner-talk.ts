// Asking the partner about one instruction, whatever it moves (spec §15; T24, T35, T41, T56; docs/plans/stage-4-payments.md
// section 4): the call, made with no transaction open; its answer, kept before anything is done with it; and when to ask
// again. ./payment-jobs.ts and ./instruction-jobs.ts say what's asked, and their words' modules what an answer does.

import type postgres from "postgres";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import type { InstructionTable } from "./instructions.ts";
import {
  isDated,
  PartnerReferenceReused,
  PartnerUnreachable,
  PartnerUnreadable,
  type Heard,
  type InstructionKind,
  type Movement,
} from "./partner.ts";
import type { Partner } from "./payments.ts";

/** The partner is asked about one instruction at most this often, whoever asks. */
export const ASKED_RECENTLY_MS = 15_000;

/** How long a person waits for its answer. The worker, which then asks again soon, waits as long as its adapter does. */
export const PATIENCE_MS = 5_000;

/** The contract's PartnerReply. */
export type PartnerReply = "answered" | "unreachable" | "asked_recently" | "nothing_to_ask";

/** What it answered, once it's kept: all it holds under our reference. */
export interface Kept {
  readonly answerId: string;
  /** None: it holds nothing. Null: its answer can't be read. */
  readonly movements: readonly Movement[] | null;
  /** Its own code when it turned the instruction down as it was asked. */
  readonly declined: string | null;
  /** Where its buyer pays, when it gave a page. */
  readonly page?: string;
}

/** An answer to apply. */
export interface Answer extends Kept {
  readonly from: "record";
  /** When we asked: what it held then is all it says. */
  readonly askedAt: bigint;
  /** False when something else was heard between the question and this answer: it then proves no more than a message. */
  readonly latest: boolean;
  /** Whether a person asked: its answer is then a step of the history, whatever it says. */
  readonly byPerson: boolean;
}
/** The partner's word about one instruction: a message, or an answer. */
export type Word = { readonly from: "message"; readonly messageId: string; readonly movement: Movement } | Answer;

/** What the partner last said of a movement, as its history keeps it. */
export interface LastSaid {
  readonly said: string;
  readonly amount_xof: number | null;
}
/** Whether an answer says that same thing again, its sum too. */
export const saysAgain = (last: LastSaid | undefined, status: string, movement: Movement | null): boolean =>
  last?.said === status && (movement === null || last.amount_xof === null || last.amount_xof === movement.amount);

/**
 * How far the partner's record may be behind what we sent it, and what it did or told us. What it lacks, or says against
 * what we hold, proves nothing before then.
 */
export const RECORD_LAG_MS = 120_000;
/** How long the partner's record of one that had ended may stay unreadable, once we heard something else of it. */
const UNREAD_FOR_MS = 86_400_000;
/** Whether one asked about since `askSince` is for a person by now, its record still telling nothing that can be read. */
export const unreadForLong = (askSince: bigint | null, now: ServerNow): boolean =>
  askSince !== null && now.epochMicroseconds >= later(askSince, UNREAD_FOR_MS);
/**
 * How long after it left an instruction that the partner's record doesn't have goes again (T41): a record far behind has
 * shown it by then, and a short outage of the partner's is over.
 */
export const GOES_AGAIN_MS = 3_600_000;
/** How many times one leaves by itself: as it's sent, then once more if the partner never had it. */
export const MOST_SENT = 2;
/** How long what its record answered still says that one may leave again: held longer, it's asked about first. */
export const STILL_SAID_MS = 600_000;
/**
 * How long its record has to say that it doesn't have one, without a break and since it last left, before that one is said
 * never to have reached it, once the statements of those days have come without it too (F13).
 */
export const NEVER_HAD_MS = 48 * 3_600_000;
/**
 * How long its record may go unheard before those days begin again. It's asked every six hours at the most (`gapMs`): one
 * question without an answer breaks nothing, two in a row do. A partner back from an outage may still carry out what it
 * had, and its record be behind.
 */
export const UNHEARD_MS = 15 * 3_600_000;

/**
 * Makes `call` with no transaction open, and keeps what it answered (T24, T56); null when no answer came in
 * `patienceMs`, or in the time its adapter gives it.
 */
export async function hearPartner(
  { sql, clock }: Pick<Deps, "sql" | "clock">,
  partner: Partner,
  about: { readonly kind: InstructionKind; readonly reference: string },
  call: () => Promise<Heard>,
  patienceMs: number | null,
): Promise<Kept | null> {
  let heard: Heard | PartnerUnreadable;
  try {
    heard = await (patienceMs === null ? call() : within(patienceMs, call()));
  } catch (error) {
    // Another instruction under our reference says nothing of this one: its record will.
    if (error instanceof PartnerUnreachable || error instanceof PartnerReferenceReused) return null;
    if (!(error instanceof PartnerUnreadable)) throw error;
    heard = error;
  }
  const answerId = newId("ans");
  const raw = Buffer.from(heard.raw, "utf8");
  const read = await sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const dated = (its: Heard) => its.movements.every((movement) => isDated(movement, now.epochMicroseconds));
    const its = heard instanceof PartnerUnreadable || !dated(heard) ? null : heard;
    await tx`
      INSERT INTO app.partner_answer ${tx({
        id: answerId,
        provider: partner.provider,
        environment: partner.environment,
        kind: about.kind,
        reference: about.reference,
        readable: its !== null,
        raw,
        heard_at: pgInstant(now.epochMicroseconds),
      })}
    `;
    return its;
  });
  return {
    answerId,
    movements: read?.movements ?? null,
    declined: read?.declined ?? null,
    ...(read?.page === undefined ? {} : { page: read.page }),
  };
}

/** An answer that comes in time. One that comes later is let go. */
async function within(ms: number, answer: Promise<Heard>): Promise<Heard> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new PartnerUnreachable("a person's question"));
    }, ms);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether one of its messages about our `reference` still waits for its turn: something was then heard since we asked. */
export async function unheard(tx: postgres.TransactionSql, partner: Partner, reference: string): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM app.partner_message
    WHERE about_reference = ${reference} AND handled_at IS NULL
      AND provider = ${partner.provider} AND environment = ${partner.environment} LIMIT 1
  `;
  return rows.length > 0;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** How long after it was sent, or something was heard to ask about, and how often it's then asked about. */
const GAPS: readonly (readonly [until: number, everyMs: number])[] = [
  [MINUTE, ASKED_RECENTLY_MS],
  [10 * MINUTE, MINUTE],
  [70 * MINUTE, 5 * MINUTE],
  [25 * HOUR, 30 * MINUTE],
  [Number.POSITIVE_INFINITY, 6 * HOUR],
];
/** The wait before the next question about an instruction that waits since `sinceMs` ago. */
export const gapMs = (sinceMs: number): number => GAPS.find(([until]) => sinceMs < until)?.[1] ?? 6 * HOUR;

/** How long it waits for its partner's adapter, where the worker has another one or none; and for what holds a refund. */
const WAITS_MS = 10 * MINUTE;

/** What a worker's turn came to: an answer or none, no adapter for its partner, or something that holds a refund. */
export type Turn = PartnerReply | "no_partner" | "held";

/** Ends the worker's turn about an instruction: done when there's nothing to ask, else due again in its time. */
export async function askAgain(
  deps: WorkerDeps,
  job: ClaimedJob,
  table: "payment" | InstructionTable,
  turn: Turn,
): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    if (turn === "nothing_to_ask") return (await finishJob(tx, job, now)) ? turn : "superseded";
    const made = tx(table === "payment" ? "started_at" : "created_at");
    const [row] = await tx<{ since: string }[]>`
      SELECT (extract(epoch FROM ${pgInstant(now.epochMicroseconds)}::timestamptz
                                 - greatest(sent_at, ${made}, ask_since)) * 1000)::int8::text AS since
      FROM app.${tx(table)} WHERE id = ${job.subjectId}
    `;
    const wait =
      turn === "no_partner" || turn === "held"
        ? WAITS_MS
        : turn === "asked_recently"
          ? ASKED_RECENTLY_MS
          : gapMs(Number(row?.since));
    const heard =
      turn === "unreachable" || turn === "no_partner" ? "silence" : turn === "asked_recently" ? "not_asked" : "well";
    return (await waitJob(tx, job, now, wait, heard)) ? turn : "superseded";
  });
}
