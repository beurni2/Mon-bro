// Asking the partner about a payment (spec §11, §15, §25; T24, T33, T35, T41, T56; F01, F05;
// docs/plans/stage-4-payments.md section 4). `askPartner` is the one place that does, for the worker's `payment.follow`
// and for « Vérifier le statut »: it writes down that it asks, calls the partner with no transaction open, then has its
// answer applied (./payment-word.ts).
//
// The instruction leaves once. It's marked as sent before the call, so whatever became of the call, the server asks
// about it after and never sends it again. For a place in a Plan d'offre it says until when the buyer may pay, and it
// doesn't leave once that's past; the page the partner then gives is its buyer's to open (./payment-reads.ts; B18;
// docs/plans/stage-6-partner-page.md).

import type postgres from "postgres";
import { settlePlace } from "../campaign-places.ts";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { jobAt, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import { ASKED_RECENTLY_MS, askAgain, hearPartner, PATIENCE_MS, unheard, type PartnerReply } from "./partner-talk.ts";
import type { CollectionInstruction, PartnerAdapter } from "./partner.ts";
import { applyWord, lockCase, type Case } from "./payment-word.ts";
import { addStep, changePayment, lockPayments, waitsForPartner } from "./payments.ts";
import { us } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** Who asks: the worker, which alone sends the instruction; the buyer; or an operator, whose name the history keeps. */
export type Asker = "worker" | "buyer" | { readonly operatorId: string };

/** The payments as they are, so an answer knows whether something else was applied since its question. */
const markOf = (held: Case, first = held.payments[0].version) =>
  [first, ...held.payments.slice(1).map(({ id, version }) => `${id} ${String(version)}`)].join();

/**
 * The network its buyer chose for the place an order is for, and when it may no longer be paid: at the latest when its plan
 * ended. None for another order.
 */
async function placeOf(tx: Tx, orderId: string): Promise<CollectionInstruction["place"]> {
  const [place] = await tx<{ network: string; until_us: string }[]>`
    SELECT r.network, ${us(tx, tx`least(r.held_until, c.closes_at, e.ended_at)`)} AS until_us
    FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id WHERE r.order_id = ${orderId}
  `;
  return place === undefined ? undefined : { network: place.network, until: BigInt(place.until_us) };
}

/** Keeps the address the partner last gave for a payment, which its caller has locked. */
async function keepPage(tx: Tx, paymentId: string, page: string, now: ServerNow): Promise<void> {
  const [kept] = await tx`SELECT 1 FROM app.payment WHERE id = ${paymentId} AND pay_url = ${page}`;
  if (kept !== undefined) return;
  const [first] = await lockPayments(tx, paymentId);
  await changePayment(tx, first, now, { pay_url: page });
}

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
    const place = first.sentAt === null ? await placeOf(tx, order.id) : undefined;
    if (first.sentAt === null) {
      if (byPerson) return "nothing_to_ask";
      const late = place !== undefined && place.until <= now.epochMicroseconds;
      if (order.state !== "open" || order.paidBy !== null || late) {
        // Its order, or the time its place was held, ended before the partner heard of it: nothing was asked, so nothing
        // was taken, and nobody is asked to pay for a place that may be gone (T35).
        await changePayment(tx, first, now, { state: "failed", settled_at: at });
        await addStep(tx, first.id, { kind: "failed" }, now);
        await settlePlace(tx, order.id, now);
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
      ...(place === undefined ? {} : { place }),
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
  const { reference } = instruction;
  const heard = await hearPartner(
    deps,
    partner,
    { kind: "collection", reference },
    () => (send ? partner.startCollection(instruction) : partner.lookupCollection(reference)),
    byPerson ? patienceMs : null,
  );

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

  await deps.sql.begin(async (tx) => {
    const held = await lockCase(tx, deps.clock, partner, paymentId);
    await applyWord(tx, held, {
      from: "record",
      ...heard,
      askedAt,
      latest: markOf(held) === mark && !(await unheard(tx, partner, reference)),
      byPerson,
    });
    if (heard.page !== undefined) await keepPage(tx, paymentId, heard.page, held.now);
  });
  return "answered";
}

/** The worker's `payment.follow`: sends a payment's instruction, then asks until its outcome is known (T35). */
export async function followPayment(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const [payment] = await deps.sql.begin(
    (tx) => tx<{ provider: string; environment: string }[]>`
      SELECT provider, environment FROM app.payment WHERE id = ${job.subjectId}
    `,
  );
  const { partner } = deps;
  const ours = payment?.provider === partner?.provider && payment?.environment === partner?.environment;
  const turn = partner !== undefined && ours ? await askPartner(deps, partner, job.subjectId, "worker") : "no_partner";
  return askAgain(deps, job, "payment", turn);
}
