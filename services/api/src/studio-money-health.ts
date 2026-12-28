// Spec §33's measures of the money (the contract's getStudioMoneyHealth; S09 to S12; T6, T9, T34, T38, T44, T55): how many
// of each wait, and the oldest; what a list shows is counted by that list's own words. For finance and administration alone. Counts, times
// and references: never a sum or a name, so it leaves no line in the trail, as `getStudioOverview` doesn't. What they
// open does.
//
// The delay at a close joins in Stage 6, the notifications that wait in Stage 5.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { statementRows, statementSummary } from "./money/difference-reads.ts";
import { payoutsToSend, salesHeld } from "./money/payout-reads.ts";
import { payoutStateAt } from "./money/payouts.ts";
import { instantOf, us } from "./money/reads.ts";
import { refundAwaits, refundOwed } from "./money/refund-reads.ts";
import { missingDays } from "./money/statements.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long a message nobody understood is counted: nothing settles it here, so its line goes by itself. */
const UNREAD_SHOWN_US = 30n * 86_400_000_000n;

/** The first of what waits, and since when. */
interface Oldest {
  readonly id: string;
  readonly reference: string;
  readonly since_us: string;
}
interface Measures {
  readonly simulated: boolean;
  readonly payments: number;
  readonly oldest_payment: Oldest | null;
  readonly messages: number;
  readonly oldest_message_us: string | null;
  readonly unread: number;
  readonly last_unread_us: string | null;
  readonly refunds: number;
  readonly oldest_refund: Oldest | null;
  readonly to_send: number;
  readonly unanswered: number;
  readonly to_check: number;
  readonly oldest_payout: Oldest | null;
  readonly held: number;
  readonly differences: number;
  readonly oldest_difference: Oldest | null;
}

/** All of them but the statements', at `now`: in one query, so a payout sent meanwhile is in one of its two counts. */
async function measures(tx: Tx, partner: Deps["partner"], now: ServerNow): Promise<Measures> {
  /** The first of `rows`, which are (id, reference, since). */
  const first = (rows: postgres.PendingQuery<postgres.Row[]>) => tx`(
    SELECT json_build_object('id', w.id, 'reference', w.reference, 'since_us', ${us(tx, tx`w.since`)})
    FROM ${rows} w ORDER BY w.since, w.id COLLATE "C" LIMIT 1)`;
  // Without a partner, what was taken while there was one keeps its own word (T44).
  const madeUp =
    partner === undefined ? tx`EXISTS (SELECT 1 FROM app.payment WHERE simulated)` : tx`${partner.simulated}::boolean`;
  const [row] = await tx<Measures[]>`
    WITH payment AS (
      -- One we never asked for, nobody's or a second debit of the same payment, waits since it was taken.
      SELECT p.id, p.reference,
             CASE WHEN p.order_id IS NULL OR p.repeats IS NOT NULL THEN d.taken_at ELSE p.started_at END AS since
      FROM app.payment p LEFT JOIN app.debit d ON d.id = p.debit_id
      -- One to verify always has a trouble: named again for the index payment_to_settle.
      WHERE p.state IN ('pending', 'to_verify') AND (p.trouble IS NOT NULL OR p.state = 'pending')
    ), refund AS (
      SELECT r.id, r.reference, r.owed_since AS since FROM app.refund r
      WHERE ${refundOwed(tx)} AND NOT ${refundAwaits(tx)}
    ), payout AS (
      SELECT p.id, p.reference, p.approved_at AS since, ${payoutStateAt(tx, pgInstant(now.epochMicroseconds))} AS state
      FROM app.payout p
      WHERE p.state IN ('submitted', 'exception') OR p.trouble IS NOT NULL OR p.ask_since IS NOT NULL
    ), unsettled AS (
      -- One the partner is asked about again reads as it ended, for a day.
      SELECT * FROM payout WHERE state IN ('sent', 'to_verify')
    ), difference AS (
      SELECT f.id, f.reference, f.opened_at AS since FROM app.difference f WHERE f.settled_at IS NULL
    )
    SELECT ${madeUp} AS simulated,
           (SELECT count(*) FROM payment)::int4 AS payments, ${first(tx`payment`)} AS oldest_payment,
           m.messages, m.oldest_message_us, u.unread, u.last_unread_us,
           (SELECT count(*) FROM refund)::int4 AS refunds, ${first(tx`refund`)} AS oldest_refund,
           ${payoutsToSend(tx, now)} AS to_send,
           (SELECT count(*) FROM unsettled WHERE state = 'sent')::int4 AS unanswered,
           (SELECT count(*) FROM unsettled WHERE state = 'to_verify')::int4 AS to_check,
           ${first(tx`unsettled`)} AS oldest_payout,
           ${salesHeld(tx, now)} AS held,
           (SELECT count(*) FROM difference)::int4 AS differences, ${first(tx`difference`)} AS oldest_difference
    FROM (SELECT count(*)::int4 AS messages, ${us(tx, tx`min(received_at)`)} AS oldest_message_us
          FROM app.partner_message WHERE handled_at IS NULL) m,
         -- Not one that tells of money that moved under a reference nobody here knows, which has its difference, nor one
         -- of money that hasn't moved.
         (SELECT count(*)::int4 AS unread, ${us(tx, tx`max(received_at)`)} AS last_unread_us
          FROM app.partner_message its
          WHERE outcome = 'unread'
            AND (said IS NULL OR said ->> 'status' NOT IN ('pending', 'failed') AND NOT EXISTS (
              SELECT 1 FROM app.difference f WHERE f.provider = its.provider AND f.environment = its.environment
                AND f.provider_reference = its.said ->> 'providerReference'))
            AND received_at > ${pgInstant(now.epochMicroseconds - UNREAD_SHOWN_US)}) u
  `;
  if (row === undefined) throw new Error("studio-money-health: measures without a row");
  return row;
}

const shown = (name: string, oldest: Oldest | null) =>
  oldest === null ? {} : { [name]: { id: oldest.id, reference: oldest.reference, since: instantOf(oldest.since_us) } };

/** Reads the money's measures. It changes nothing, and asks the partner nothing. */
export async function getStudioMoneyHealth(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioMoneyHealth", now);
    if ("refusal" in operator) return operator;
    const its = await measures(tx, deps.partner, now);
    const [last] = await statementRows(tx, tx`true ORDER BY s.day DESC, s.id COLLATE "C" LIMIT 1`);
    return {
      health: {
        simulated: its.simulated,
        unresolved_payments: its.payments,
        ...shown("oldest_unresolved_payment", its.oldest_payment),
        waiting_messages: its.messages,
        ...(its.oldest_message_us === null ? {} : { oldest_waiting_message_at: instantOf(its.oldest_message_us) }),
        unread_messages: its.unread,
        ...(its.last_unread_us === null ? {} : { last_unread_message_at: instantOf(its.last_unread_us) }),
        open_refunds: its.refunds,
        ...shown("oldest_open_refund", its.oldest_refund),
        payouts_to_send: its.to_send,
        unanswered_payouts: its.unanswered,
        payouts_to_check: its.to_check,
        ...shown("oldest_unsettled_payout", its.oldest_payout),
        held_sales: its.held,
        open_differences: its.differences,
        ...shown("oldest_open_difference", its.oldest_difference),
        ...(last === undefined ? {} : { last_statement: statementSummary(last) }),
        missing_statements: deps.partner === undefined ? 0 : (await missingDays(tx, deps.partner, now)).length,
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioMoneyHealth", answer.health);
}
