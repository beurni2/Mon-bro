// What two people kept as ours (FQ127), beside money that left with no line (spec §16; F13; T34, T38, T40; ADR-077;
// docs/plans/stage-4-off-statement.md section 2). Keeping our side closes a difference and moves nothing: our books may
// go on having money as gone that no statement of the partner's says ever left. When as much then leaves with no line, it
// may be that very money, already out of our books, and it isn't written off a second time. ./differences.ts compares each
// again, as it's now: what was true of one the day it was settled may no longer be.

import type postgres from "postgres";
import { subjectOfDifference, type KeptDifference, type Subject } from "./difference-subjects.ts";
import {
  gapOfStray,
  gapsOfAccount,
  gapsOfDebt,
  gapsOfInstruction,
  gapsOfPayments,
  settledAsOurs,
  type Gap,
} from "./differences.ts";
import { readPayments, type Partner } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** What the partner holds past our books by something kept as ours, above 0, or short of them, below. */
interface Held {
  readonly moreXof: number;
  /** When it moved, as the partner said. */
  readonly at: bigint;
  /** Whether it's about something of ours: a payment, a refund, a payout, a debt. */
  readonly isOurs: boolean;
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

/**
 * What the partner holds past our books by one, or short of them. All that differs of one of ours counts together: a
 * payment on no line, then taken back on none, leaves nothing apart. Of what's about nothing of ours, only what is still as
 * two people settled it: anything else it says is another difference.
 */
async function heldBy(tx: Tx, partner: Partner, its: Subject): Promise<readonly Held[]> {
  if (its.kind === "account" || its.kind === "stray") {
    const { gaps } =
      its.kind === "account"
        ? await gapsOfAccount(tx, partner)
        : await gapOfStray(tx, partner, its.movement.kind, its.movement.providerReference);
    const settled = await settledAsOurs(tx, partner, gaps);
    return [...settled.keys()].map((gap) => ({ moreXof: moreOf(gap), at: atOf(gap), isOurs: false }));
  }
  const { gaps } =
    its.kind === "payment"
      ? await gapsOfPayments(tx, partner, await readPayments(tx, its.id))
      : its.kind === "debt"
        ? await gapsOfDebt(tx, partner, its.id)
        : await gapsOfInstruction(tx, partner, its.kind, its.id);
  const [first, ...others] = gaps;
  if (first === undefined) return [];
  return [
    {
      moreXof: gaps.reduce((sum, gap) => sum + moreOf(gap), 0),
      at: others.reduce((last, gap) => (atOf(gap) > last ? atOf(gap) : last), atOf(first)),
      isOurs: true,
    },
  ];
}

/**
 * Whether `xof` that left with no line may be money our books already have as gone, by something kept as ours: the partner
 * still holds it past our books, no more than `xof`, and nothing kept since says that it left. That's as much that left with
 * no line, or by a line that's nothing of ours, each standing for one: after it, for something of ours; before or after, for
 * money that came in with no line, since either may have undone the other.
 *
 * Asked after our books were found to miss `xof` (`lacksIt`), so that one kept between the two questions is seen here.
 */
export async function mayBeGone(tx: Tx, partner: Partner, xof: number): Promise<boolean> {
  const held: Held[] = [];
  for (const its of await subjectsKept(tx, partner)) held.push(...(await heldBy(tx, partner, its)));
  // The first to leave first: each then takes the one that fewest others could.
  const left = held.filter(({ moreXof, isOurs }) => moreXof < 0 && !isOurs).toSorted((a, b) => Number(a.at - b.at));
  for (const one of held.filter(({ moreXof }) => moreXof > 0 && moreXof <= xof)) {
    const place = left.findIndex(({ moreXof, at }) => -moreXof === one.moreXof && (!one.isOurs || at >= one.at));
    if (place === -1) return true;
    left.splice(place, 1);
  }
  return false;
}
