// Asking the partner about a payment (spec §11, §15, §25; T24, T33, T35, T41, T56; F01, F05;
// docs/plans/stage-4-payments.md section 4). `askPartner` is the one place that does, for the worker's `payment.follow`
// and for « Vérifier le statut »: it writes down that it asks, calls the partner with no transaction open, then has its
// answer applied (./payment-word.ts).
//
// The instruction leaves once. It's marked as sent before the call, so whatever became of the call, the server asks
// about it after and never sends it again.

import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { finishJob, jobAt, waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import { later, pgInstant } from "../time/instants.ts";
import {
  PartnerReferenceReused,
  PartnerUnreachable,
  PartnerUnreadable,
  type Heard,
  type PartnerAdapter,
} from "./partner.ts";
import { applyWord, lockCase, type Case } from "./payment-word.ts";
import { addStep, changePayment, waitsForPartner } from "./payments.ts";

/** The partner is asked about one payment at most this often, whoever asks. */
const ASKED_RECENTLY_MS = 15_000;

/** How long a person waits for its answer. The worker, which then asks again soon, waits as long as its adapter does. */
export const PATIENCE_MS = 5_000;

/** The contract's PartnerReply. */
export type PartnerReply = "answered" | "unreachable" | "asked_recently" | "nothing_to_ask";

/** Who asks: the worker, which alone sends the instruction; the buyer; or an operator, whose name the history keeps. */
export type Asker = "worker" | "buyer" | { readonly operatorId: string };

/** The payments as they are, so an answer knows whether something else was applied since its question. */
const markOf = (held: Case, first = held.payments[0].version) =>
  [first, ...held.payments.slice(1).map(({ id, version }) => `${id} ${String(version)}`)].join();

/** Asks the partner what became of a payment, or sends it its instruction the first time, and applies what it answers. */
export async function askPartner(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  paymentId: string,
  asker: Asker,
  patienceMs = PATIENCE_MS,
): Promise<PartnerReply> {
  const byPerson = asker !== "worker";
  const question = await deps.sql.begin(async (tx) => {
    const held = await lockCase(tx, deps.clock, partner, paymentId);
    const { order, now, payments } = held;
    const [first] = payments;
    const at = pgInstant(now.epochMicroseconds);
    if (!payments.some(waitsForPartner)) return "nothing_to_ask";
    if (first.sentAt === null) {
      if (byPerson) return "nothing_to_ask";
      if (order.state !== "open" || order.paidBy !== null) {
        // Its order ended before the partner heard of it: nothing was asked, so nothing was taken.
        await changePayment(tx, first, now, { state: "failed", settled_at: at });
        await addStep(tx, first.id, { kind: "failed" }, now);
        return "nothing_to_ask";
      }
      await addStep(tx, first.id, { kind: "sent" }, now);
    } else if (first.askedAt !== null && now.epochMicroseconds < later(first.askedAt, ASKED_RECENTLY_MS)) {
      return "asked_recently";
    } else if (byPerson) {
      await addStep(tx, first.id, { kind: "asked", byOperator: asker === "buyer" ? null : asker.operatorId }, now);
    }
    await changePayment(tx, first, now, { asked_at: at, ...(first.sentAt === null ? { sent_at: at } : {}) });
    const instruction = {
      reference: first.reference,
      amount: order.dueNowXof + order.buyerFeesXof,
      merchant: held.merchant,
    };
    return {
      instruction,
      send: first.sentAt === null,
      askedAt: now.epochMicroseconds,
      mark: markOf(held, first.version + 1),
    };
  });
  if (typeof question === "string") return question;

  const { instruction, send, askedAt, mark } = question;
  let heard: Heard | PartnerUnreadable | null;
  try {
    const answer = send ? partner.startCollection(instruction) : partner.lookupCollection(instruction.reference);
    heard = await (byPerson ? within(patienceMs, answer) : answer);
  } catch (error) {
    // Another instruction under our reference says nothing of this one: its record will.
    if (error instanceof PartnerUnreachable || error instanceof PartnerReferenceReused) heard = null;
    else if (error instanceof PartnerUnreadable) heard = error;
    else throw error;
  }

  if (heard === null) {
    await deps.sql.begin(async (tx) => {
      const { now } = await lockCase(tx, deps.clock, partner, paymentId);
      const [last] = await tx<{ kind: string }[]>`
        SELECT kind FROM app.payment_event WHERE payment_id = ${paymentId} ORDER BY seq DESC LIMIT 1
      `;
      if (last?.kind !== "no_answer") await addStep(tx, paymentId, { kind: "no_answer" }, now);
      // The worker's own turn may be hours away, and it waits longer than a person does.
      if (byPerson) await jobAt(tx, "payment.follow", paymentId, newId("job"), later(askedAt, ASKED_RECENTLY_MS), now);
    });
    return "unreachable";
  }

  // What it answered is kept first, whatever becomes of it after (T56).
  const answerId = newId("ans");
  const read = heard instanceof PartnerUnreadable ? null : heard;
  const raw = Buffer.from(heard.raw, "utf8");
  await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    await tx`
      INSERT INTO app.partner_answer ${tx({
        id: answerId,
        provider: partner.provider,
        environment: partner.environment,
        kind: "collection",
        reference: instruction.reference,
        readable: read !== null,
        raw,
        heard_at: pgInstant(now.epochMicroseconds),
      })}
    `;
  });
  await deps.sql.begin(async (tx) => {
    const held = await lockCase(tx, deps.clock, partner, paymentId);
    // One of its messages may be waiting for its turn: it was heard since our question, whatever it says.
    const [unheard] = await tx`
      SELECT 1 FROM app.partner_message
      WHERE about_reference = ${instruction.reference} AND handled_at IS NULL
        AND provider = ${partner.provider} AND environment = ${partner.environment} LIMIT 1
    `;
    await applyWord(tx, held, {
      from: "record",
      answerId,
      movements: read?.movements ?? null,
      declined: read !== null && read.declined !== null,
      askedAt,
      latest: markOf(held) === mark && unheard === undefined,
      byPerson,
    });
  });
  return "answered";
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
/** The wait before the next question about a payment that waits since `sinceMs` ago. */
export const gapMs = (sinceMs: number): number => GAPS.find(([until]) => sinceMs < until)?.[1] ?? 6 * HOUR;

/** How long a payment waits for its partner's adapter, where the worker has another one or none. */
const NO_PARTNER_MS = 10 * MINUTE;

/** The worker's `payment.follow`: sends a payment's instruction, then asks until its outcome is known (T35). */
export async function followPayment(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const [payment] = await deps.sql<{ provider: string; environment: string }[]>`
    SELECT provider, environment FROM app.payment WHERE id = ${job.subjectId}
  `;
  const { partner } = deps;
  const ours = payment?.provider === partner?.provider && payment?.environment === partner?.environment;
  const reply = partner !== undefined && ours ? await askPartner(deps, partner, job.subjectId, "worker") : "no_partner";
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    if (reply === "nothing_to_ask") return (await finishJob(tx, job, now)) ? reply : "superseded";
    const [row] = await tx<{ since: string }[]>`
      SELECT (extract(epoch FROM ${pgInstant(now.epochMicroseconds)}::timestamptz
                                 - greatest(sent_at, started_at, ask_since)) * 1000)::int8::text AS since
      FROM app.payment WHERE id = ${job.subjectId}
    `;
    const wait =
      reply === "no_partner"
        ? NO_PARTNER_MS
        : reply === "asked_recently"
          ? ASKED_RECENTLY_MS
          : gapMs(Number(row?.since));
    return (await waitJob(tx, job, now, wait)) ? reply : "superseded";
  });
}
