// The worker's part in paying shops (spec §16, §25; S11; T1, T24, T41, T42, T55; F14, F16; FQ124;
// docs/plans/stage-4-settlements.md sections 3 to 5): each day it prepares what each branch could be paid, for an operator
// to read and send (`payouts.prepare`); then it sends each payout they sent, and asks the partner until its outcome is
// known (`payout.follow`), as every instruction is (./instruction-jobs.ts).

import type postgres from "postgres";
import { lockSwitches } from "../command.ts";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import { pgInstant } from "../time/instants.ts";
import { askInstruction, followInstruction, type AskedKind, type Asker } from "./instruction-jobs.ts";
import { leavesAgain } from "./instruction-word.ts";
import { waitsForPartner } from "./instructions.ts";
import { heldOfEach, postEach } from "./journal.ts";
import type { PartnerReply } from "./partner-talk.ts";
import type { PartnerAdapter } from "./partner.ts";
import { sharedOut, type Payable } from "./payout-parts.ts";
import { lockPayout, PAYOUT, type PayoutCase } from "./payout-word.ts";
import {
  addPayoutStep,
  canAsk,
  changePayout,
  lockPayouts,
  makePayout,
  paidAfterAll,
  putAside,
  type PayoutOf,
} from "./payouts.ts";
import { salesMoney } from "./shares.ts";

type Tx = postgres.TransactionSql;

// ---- Prepared once a day.

/** The hour they're prepared at in Ouagadougou, whose time is UTC: before anyone at Mon Bro starts the day. */
export const PREPARED_AT_HOUR = 6;
/** The one open job's subject. */
export const PREPARE_SUBJECT = "daily";

const HOUR_US = 3_600_000_000n;
const DAY_US = 24n * HOUR_US;

/** Whether `o` is a sale that no payout has, sent or not: handed over, and priced before that. */
const inNoPayout = (tx: Tx) => tx`(
  o.handed_over_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.payout_line l WHERE l.order_id = o.id AND l.pays))`;

/**
 * Prepares every branch's payouts, one transaction each, then waits for the next day's hour. Nothing is promised by it:
 * what counts is asked again when an operator previews and sends. One stopped at that hour does it once it's back, and
 * doing it twice changes nothing.
 */
export async function preparePayouts(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const { sql, clock } = deps;
  const { due, branches } = await sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    if (now.epochMicroseconds % DAY_US < BigInt(PREPARED_AT_HOUR) * HOUR_US) return { due: false, branches: [] };
    const found = await tx<PayoutOf[]>`
      SELECT s.branch_id, s.merchant_id, s.provider, s.environment
      FROM (${salesMoney(tx, inNoPayout(tx), now)}) s WHERE s.state = 'payable'
      UNION
      SELECT p.branch_id, p.merchant_id, p.provider, p.environment FROM app.payout p WHERE p.state = 'preparing'
      ORDER BY branch_id, provider, environment
    `;
    return { due: true, branches: found };
  });
  // One that fails keeps no other waiting: the job is then tried again, and the others have nothing left to do.
  let failure: Error | undefined;
  for (const branch of branches)
    try {
      await sql.begin((tx) => prepare(deps, tx, branch));
    } catch (error) {
      failure ??= error instanceof Error ? error : new Error("payout-jobs: a branch's preparation failed");
    }
  if (failure !== undefined) throw failure;
  return sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const today = now.epochMicroseconds % DAY_US;
    const hour = BigInt(PREPARED_AT_HOUR) * HOUR_US;
    // One that came before the hour, which has passed since, comes back at once.
    const wait = today < hour ? hour - today : due ? hour + DAY_US - today : 0n;
    const waited = await waitJob(tx, job, now, Number(wait / 1000n) + 1);
    return !waited ? "superseded" : !due ? "early" : branches.length > 0 ? "prepared" : "nothing";
  });
}

/**
 * The most the partner pays at once on the account `of`'s shop has now: null when it names no ceiling there, or when it
 * isn't the partner this server speaks to.
 */
async function ceilingOf(tx: Tx, partner: PartnerAdapter | undefined, of: PayoutOf): Promise<number | null> {
  if (partner?.provider !== of.provider || partner.environment !== of.environment) return null;
  const [account] = await tx<{ network_id: string }[]>`
    SELECT network_id FROM app.payout_account
    WHERE merchant_id = ${of.merchant_id} AND (provider, environment) = (${of.provider}, ${of.environment})
      AND replaced_at IS NULL
  `;
  return partner.payoutNetworks.find(({ id }) => id === account?.network_id)?.mostXof ?? null;
}

/**
 * One branch's: the sales put aside that can't be paid any more go back, and those that can are shared out between the
 * payouts that wait to be sent and new ones (./payout-parts.ts). So a branch nobody pays for a week has one, not seven,
 * unless the partner wouldn't pay it at once. Its orders, then its payouts, are locked (ADR-077), so a sending waits, or is
 * waited for.
 */
async function prepare(deps: Pick<WorkerDeps, "clock" | "partner">, tx: Tx, of: PayoutOf): Promise<void> {
  const waiting = await tx<{ id: string }[]>`
    SELECT id FROM app.payout
    WHERE branch_id = ${of.branch_id} AND provider = ${of.provider} AND environment = ${of.environment}
      AND state = 'preparing'
  `;
  const ids = waiting.map(({ id }) => id);
  const orders = await tx<{ id: string }[]>`
    SELECT o.id FROM app.paid_order o JOIN app.debit d ON d.id = o.paid_by
    WHERE o.branch_id = ${of.branch_id} AND (d.provider, d.environment) = (${of.provider}, ${of.environment})
      AND (${inNoPayout(tx)} OR EXISTS (SELECT 1 FROM app.payout_line l WHERE l.order_id = o.id AND l.pays
                                          AND l.payout_id = ANY (${ids})))
    ORDER BY o.id COLLATE "C" FOR SHARE OF o
  `;
  const payouts = (await lockPayouts(tx, ids)).filter(({ state }) => state === "preparing");
  const now = await deps.clock.sample(tx);
  const sales = await tx<(Payable & { readonly payable: boolean })[]>`
    SELECT s.order_id, s.amount_xof::float8 AS amount_xof, l.payout_id, s.state = 'payable' AS payable
    FROM (${salesMoney(tx, tx`o.id = ANY (${orders.map(({ id }) => id)})`, now)}) s
    LEFT JOIN app.payout_line l ON l.order_id = s.order_id AND l.pays
    ORDER BY s.handed_over_at, s.order_id COLLATE "C"
  `;
  // Those that still wait, the one with the first sale collected first.
  const firstOf = (id: string) => sales.findIndex((sale) => sale.payout_id === id);
  const open = payouts.map(({ id }) => id).sort((a, b) => firstOf(a) - firstOf(b));
  const parts = sharedOut(
    sales.filter(({ payout_id: payout, payable }) => payable && (payout === null || open.includes(payout))),
    open,
    await ceilingOf(tx, deps.partner, of),
  );
  // The others leave the payout they wait in: they can't be paid any more, or it has no room for them.
  const stay = new Set(parts.flatMap((part) => part.stay));
  const leave = sales.map(({ order_id: id }) => id).filter((id) => !stay.has(id));
  await tx`DELETE FROM app.payout_line WHERE pays AND order_id = ANY (${leave}) AND payout_id = ANY (${open})`;
  for (const part of parts) {
    const payout = payouts.find(({ id }) => id === part.payout_id);
    if (payout === undefined) await makePayout(tx, of, part.join, now);
    else if (part.stay.length + part.join.length > 0) await putAside(tx, payout.id, part.join);
    else await changePayout(tx, payout, now, { state: "dropped" });
  }
}

/** Makes the one open preparation, due now, unless it's there: the worker asks at its start and every hour after. */
export async function ensurePayouts(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'payouts.prepare', ${PREPARE_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING
    `;
  });
}

// ---- Sent, then followed.

const ASKED_PAYOUT: AskedKind<PayoutCase> = {
  ...PAYOUT,
  // What may hold its shop waits, or is waited for, as when an operator sends it (../studio-payouts.ts; ADR-077): it may
  // leave again.
  lock: async (tx, clock, partner, id) => {
    await lockSwitches(tx, "shared");
    await tx`
      SELECT 1 FROM app.verification WHERE merchant_id = (SELECT p.merchant_id FROM app.payout p WHERE p.id = ${id}) FOR SHARE
    `;
    return lockPayout(tx, clock, partner, id);
  },
  waits: waitsForPartner,
  canAsk,
  // An operator sent it already: nothing holds it any more (F14), unless the partner never had it, and it goes again. But
  // no second instruction goes for money that the partner may have paid after refusing the first (T41, T42).
  leaves: async (tx, held) => {
    const { its, lines, now } = held;
    if (its.sentAt !== null) {
      if (!(await leavesAgain(tx, PAYOUT, held))) return "asks";
      await addPayoutStep(tx, its.id, { kind: "sent" }, now);
      return "leaves";
    }
    const [paid] = await tx`
      SELECT 1 FROM app.payout_line its WHERE its.payout_id = ${its.id}
        AND EXISTS (SELECT 1 FROM ${paidAfterAll(tx, tx`its.order_id`)}) LIMIT 1
    `;
    if (paid !== undefined) return "held";
    // Every share in it is ready to be paid, as the journal says it (T40): one a refused payout had is already.
    const debits = await heldOfEach(
      tx,
      lines.map(({ debit_id: id }) => id),
    );
    const ready = lines.filter(({ debit_id: id }) => (debits.get(id)?.conditional_merchant_payable ?? 0) > 0);
    if (ready.length === 0) return "leaves";
    await postEach(
      tx,
      ready.map(({ id, debit_id: debitId }) => ({
        debitId,
        event: { kind: "share_payable" },
        source: { id, happenedAt: now.epochMicroseconds },
      })),
      now,
    );
    return "leaves";
  },
  sending: (_payout, at) => ({ state: "submitted", to_send: false, sent_at: at }),
  send: (partner, { its: { reference, amountXof: amount }, merchant, account }) =>
    partner.submitPayout({ reference, amount, merchant, account }),
  lookup: (partner, reference) => partner.lookupPayout(reference),
};

/** Asks the partner about a payout sent, for an operator, and applies what it answers. It never sends one (T41). */
export async function askPayout(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  payoutId: string,
  asker: Exclude<Asker, "worker">,
  patienceMs?: number,
): Promise<PartnerReply> {
  const said = await askInstruction(deps, ASKED_PAYOUT, partner, payoutId, asker, patienceMs);
  if (said === "held") throw new Error("payout-jobs: nothing holds a payout sent");
  return said;
}

/** The worker's `payout.follow`: sends a payout, then asks until its outcome is known (T41). */
export const followPayout = (deps: WorkerDeps, job: ClaimedJob): Promise<string> =>
  followInstruction(deps, ASKED_PAYOUT, job);
