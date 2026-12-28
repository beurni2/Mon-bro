// What two people kept as ours (FQ127), beside money that left with no line (spec §16; F13; T34, T38, T40; ADR-077;
// docs/plans/stage-4-off-statement.md section 2). Keeping our side closes a difference and moves nothing: our books may
// go on having money as gone that no statement of the partner's says ever left. When as much then leaves with no line, it
// may be that very money, already out of our books, and it isn't written off a second time. ./differences.ts compares each
// again, as it's now: what was true of one the day it was settled may no longer be.

import type postgres from "postgres";
import { fromMicros } from "../time/instants.ts";
import { subjectOfDifference, type KeptDifference, type MovementNamed, type Subject } from "./difference-subjects.ts";
import {
  firstLeft,
  gapOfStray,
  gapsOfAccount,
  gapsOfDebt,
  gapsOfInstruction,
  gapsOfPayments,
  settledAsOurs,
  type DifferenceMovement,
  type Gap,
} from "./differences.ts";
import type { InstructionTable } from "./instructions.ts";
import { readPayments, type Partner } from "./payments.ts";
import { us } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** What the partner holds past our books by something kept as ours, above 0, or short of them, below. */
interface Held {
  readonly moreXof: number;
  /** When it moved, as the partner said. */
  readonly at: bigint;
  /** Whether it's about something of ours: a payment, a refund, a payout, a debt. */
  readonly isOurs: boolean;
  /** Whether our books had it move, by one of those or because it was written off: only what left after it stands for it. */
  readonly isCounted: boolean;
  /** The day a refund or a payout first left: nothing that was missing by then is its money. */
  readonly firstLeft: string | null;
}
const moreOf = ({ about, ours, told }: Gap): number =>
  (about.direction === "in" ? 1 : -1) *
  ((told === null ? 0 : told.amountXof * told.times) - (ours?.recorded === true ? ours.amountXof : 0));
const atOf = ({ ours, told }: Gap): bigint => ours?.at ?? told?.at ?? 0n;

const keyOf = (its: Subject): string =>
  its.kind === "account"
    ? its.kind
    : its.kind === "stray"
      ? `${its.kind} ${its.movement.kind} ${its.movement.providerReference}`
      : `${its.kind} ${its.id}`;

/** Each thing two people kept as ours, by what it's about now. */
async function subjectsKept(tx: Tx, { provider, environment }: Partner): Promise<readonly Subject[]> {
  const rows = await tx<KeptDifference[]>`
    SELECT DISTINCT f.provider, f.environment, f.simulated, f.movement, f.provider_reference, f.payment_id, f.refund_id,
           f.payout_id, f.debt_id
    FROM app.difference f JOIN app.correction c ON c.difference_id = f.id
    WHERE f.provider = ${provider} AND f.environment = ${environment} AND c.state = 'approved' AND c.kind = 'keep_ours'
  `;
  const subjects = new Map<string, Subject>();
  for (const row of rows) {
    const its = await subjectOfDifference(tx, row);
    subjects.set(keyOf(its), its);
  }
  return [...subjects.values()];
}

/** When the last line of a movement that's nothing of ours moved, there. */
async function lastLineOf(tx: Tx, partner: Partner, { kind, providerReference }: MovementNamed): Promise<bigint> {
  const [row] = await tx<[{ at_us: string | null }]>`
    SELECT ${us(tx, tx`max(l.effective_at)`)} AS at_us
    FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
    WHERE s.provider = ${partner.provider} AND s.environment = ${partner.environment} AND l.kind = ${kind}
      AND l.provider_reference = ${providerReference}
  `;
  return fromMicros(row.at_us) ?? 0n;
}

/**
 * What the partner holds past our books by one, or short of them. All that differs of one payment counts together, when it
 * was on no line, then taken back on none: nothing is left apart. One that repeats it is another debit, with its own money.
 * Of what's about nothing of ours, only what is still as two people settled it: anything else it says is another difference.
 */
async function heldBy(tx: Tx, partner: Partner, its: Subject): Promise<readonly Held[]> {
  if (its.kind === "account" || its.kind === "stray") {
    const { gaps } =
      its.kind === "account"
        ? await gapsOfAccount(tx, partner)
        : await gapOfStray(tx, partner, its.movement.kind, its.movement.providerReference);
    const held: Held[] = [];
    for (const gap of (await settledAsOurs(tx, partner, gaps)).keys()) {
      // Written off, then undone: it's when it came back that says what may be that money.
      const isCounted = its.kind === "stray" && gap.ours !== null;
      const at = isCounted ? await lastLineOf(tx, partner, its.movement) : atOf(gap);
      held.push({ moreXof: moreOf(gap), at, isOurs: false, isCounted, firstLeft: null });
    }
    return held;
  }
  const { gaps } =
    its.kind === "payment"
      ? await gapsOfPayments(tx, partner, await readPayments(tx, its.id))
      : its.kind === "debt"
        ? await gapsOfDebt(tx, partner, its.id)
        : await gapsOfInstruction(tx, partner, its.kind, its.id);
  const left = its.kind === "refund" || its.kind === "payout" ? await dayFirstLeft(tx, its.kind, its.id) : null;
  return [...Map.groupBy(gaps, ({ about }) => (its.kind === "payment" ? about.payment_id : its.id)).values()].map(
    (each) => ({
      moreXof: each.reduce((sum, gap) => sum + moreOf(gap), 0),
      at: each.reduce((last, gap) => (atOf(gap) > last ? atOf(gap) : last), 0n),
      ...{ isOurs: true, isCounted: true, firstLeft: left },
    }),
  );
}
async function dayFirstLeft(tx: Tx, table: InstructionTable, id: string): Promise<string | null> {
  const [row] = await tx<{ day: string | null }[]>`
    SELECT ${firstLeft(tx, table, tx`i`)}::text AS day FROM app.${tx(table)} i WHERE i.id = ${id}
  `;
  return row?.day ?? null;
}

/**
 * Whether `xof` that left for nothing of ours may be money our books already have as gone, by something kept as ours: the
 * partner still holds it past our books, and nothing kept since says that it left. That's as much that left with no line,
 * or by a line that's nothing of ours, each standing for one: after it, for what our books had move; before or after, for
 * money that came in for nothing of ours, since either may have undone the other. `day` began without `xof` when no line
 * says anything of it, and it may hide other movements: any sum up to it counts. On a line it left that day, by one
 * movement: the very same sum alone does. A refund or a payout that first left later than that isn't this money, and takes
 * first what may stand for it.
 *
 * With no line, it's asked after our books were found to miss `xof` (`lacksIt`): one kept between the two is seen here.
 */
export async function mayBeGone(
  tx: Tx,
  partner: Partner,
  { xof, day, movement }: { readonly xof: number; readonly day: string; readonly movement: DifferenceMovement },
): Promise<boolean> {
  const isLine = movement !== "off_statement";
  const held: Held[] = [];
  for (const its of await subjectsKept(tx, partner)) held.push(...(await heldBy(tx, partner, its)));
  // The first to leave first: each then takes the one that fewest others could.
  const left = held.filter(({ moreXof, isOurs }) => moreXof < 0 && !isOurs).toSorted((a, b) => Number(a.at - b.at));
  const isLater = ({ firstLeft: its }: Held) => its !== null && (isLine ? its > day : its >= day);
  const past = held.filter(({ moreXof }) => moreXof > 0 && (isLine ? moreXof === xof : moreXof <= xof));
  for (const one of [...past.filter(isLater), ...past.filter((its) => !isLater(its))]) {
    const place = left.findIndex(({ moreXof, at }) => -moreXof === one.moreXof && (!one.isCounted || at >= one.at));
    if (place !== -1) left.splice(place, 1);
    else if (!isLater(one)) return true;
  }
  return false;
}
