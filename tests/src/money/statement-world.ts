// The partner's statements and the differences with it, for their tests (docs/plans/stage-4-reconciliation.md section 8),
// over a payment's world (./payment-world.ts): the days going by with the worker that asks for each one's statement, what a
// test changes in one, and what's found.
import {
  ensureStatements,
  fakeEmbedding,
  payoutKeys,
  statementOf,
  workOnce,
  type FakeClock,
  type Statement,
  type StatementLine,
} from "@monbro/api/testing";
import { MINUTE, type PaymentWorld } from "./payment-world.ts";

const DAY_US = 86_400_000_000n;
const HOUR_US = DAY_US / 24n;

/** The day it is, there and in Ouagadougou. */
export const today = (world: PaymentWorld, days = 0): string =>
  new Date(Number(world.now().epochMicroseconds / 1000n) + days * 86_400_000).toISOString().slice(0, 10);

/** Lets time go by until an hour and a half into the next day: by then the worker has asked for the statement of this one. */
export async function nextDay(world: PaymentWorld): Promise<void> {
  await ensureStatements(world);
  const { epochMicroseconds: at } = world.now();
  await world.pass(Number((DAY_US - (at % DAY_US) + HOUR_US) / 1000n) + 30 * MINUTE);
}

/** One turn of the worker, whatever comes of it: `with` has what it runs on instead of the world's own. */
export const turn = (
  { sql, clock, storage, partner, auth }: PaymentWorld,
  its: Partial<Pick<PaymentWorld, "sql">> & { readonly clock?: Pick<FakeClock, "sample" | "wall"> } = {},
) =>
  workOnce(
    { sql, clock, storage, embedding: fakeEmbedding(), payoutKeys: payoutKeys(auth.pickupKey), partner, ...its },
    { log: { write: () => undefined } },
  );
/** The worker's look for the statements that miss is due now; the test runs it. */
export const lookIsDue = async ({ sql, now }: PaymentWorld): Promise<void> => {
  const at = new Date(Number(now().epochMicroseconds / 1000n)).toISOString();
  await sql`UPDATE app.job SET run_at = greatest(created_at, ${at}) WHERE kind = 'statements.fetch' AND state = 'queued'`;
};

/** A statement whose lines a test changes, which still adds up: the same balance to start from, and another at its end. */
export function withLines(its: Statement, change: (lines: readonly StatementLine[]) => StatementLine[]): Statement {
  const lines = change(its.lines);
  const closing = lines.reduce(
    (sum, line) => sum + (line.direction === "in" ? line.amount : -line.amount),
    its.opening,
  );
  return statementOf({ ...its, lines, closing, raw: `${its.raw} as a test changed it` });
}
/** A statement with more lines than its books', after days whose own brought `before` more into the account. */
export const withMore = (its: Statement, before: number, more: readonly StatementLine[]): Statement =>
  withLines({ ...its, opening: its.opening + before }, (lines) => [...lines, ...more]);
/** Has the statement of `day` changed so. The others have its books' lines, and those after it what that brought. */
export function amend(
  world: PaymentWorld,
  day: string,
  change: (lines: readonly StatementLine[]) => StatementLine[],
): void {
  const { statement: before } = world.script;
  const saidOf = async (its: Statement | null, asked: string) => (before === null ? its : before(its, asked));
  let brought: number | null = null;
  world.script.statement = async (its, asked) => {
    const said = await saidOf(its, asked);
    if (said === null || asked < day) return said;
    if (asked === day) return withLines(said, change);
    if (brought === null) {
      const own = await saidOf(await world.books(day), day);
      brought = own === null ? null : withLines(own, change).closing - own.closing;
    }
    return withMore(said, brought ?? 0, []);
  };
}
/** The partner's account has `xof` more from the start of `day` on, or less below 0, and no line of its says so. */
export function changes(world: PaymentWorld, day: string, xof: number): void {
  const { statement: before } = world.script;
  world.script.statement = async (its, asked) => {
    const said = before === null ? its : await before(its, asked);
    return said === null || asked < day ? said : withMore(said, xof, []);
  };
}

/** A difference as a test reads it. */
export interface SeenDifference {
  readonly id: string;
  readonly movement: string;
  readonly kind: string;
  /** What we have, and whether it's recorded. */
  readonly ours: number | null;
  readonly recorded: boolean | null;
  /** What the partner has, and how many times. */
  readonly theirs: number | null;
  readonly times: number | null;
  readonly settled: boolean;
  /** The day of the first statement that showed it. */
  readonly shown: string | null;
  /** The payment it's about, its refund's too. */
  readonly about: string | null;
}
/** The differences found so far, the first found first. */
export async function differencesOf({ sql }: PaymentWorld): Promise<SeenDifference[]> {
  return [
    ...(await sql<SeenDifference[]>`
      SELECT f.id, f.movement, f.kind, f.ours_xof::int AS ours, f.ours_recorded AS recorded, f.partner_xof::int AS theirs,
             f.partner_times AS times, f.settled_at IS NOT NULL AS settled, s.day::text AS shown,
             f.payment_id AS about
      FROM app.difference f LEFT JOIN app.partner_statement s ON s.id = f.statement_id
      ORDER BY (SELECT min(e.seq) FROM app.difference_event e WHERE e.difference_id = f.id)`),
  ];
}
export async function onlyDifference(world: PaymentWorld): Promise<SeenDifference> {
  const [first, ...others] = await differencesOf(world);
  if (first === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} differences, or none`);
  return first;
}
/** The steps of its history, with how many times the partner answered that it moved. */
export async function differenceSteps({ sql }: PaymentWorld, id: string): Promise<string[]> {
  const rows = await sql<{ step: string }[]>`
    SELECT concat_ws(' ', kind, times, CASE WHEN by_operator IS NOT NULL THEN 'by an operator' END) AS step
    FROM app.difference_event WHERE difference_id = ${id} ORDER BY seq`;
  return rows.map(({ step }) => step);
}

/** A day's statement as the database keeps it, once it's compared, beside our side of that day. */
export async function compared({ sql }: PaymentWorld, day: string) {
  const [row] = await sql<
    { lines: number; same: number | null; theirs: number; ours: number | null; compared: boolean }[]
  >`
    SELECT s.lines, s.same_lines AS same, s.closing_xof::int AS theirs, d.closing_xof::int AS ours,
           s.compared_at IS NOT NULL AS compared
    FROM app.partner_statement s
    LEFT JOIN app.account_day d ON d.provider = s.provider AND d.environment = s.environment AND d.day = s.day
    WHERE s.day = ${day}`;
  return row;
}

/** The worker looks for the statements that miss now, instead of within the hour. */
export async function lookNow(world: PaymentWorld): Promise<void> {
  await lookIsDue(world);
  await world.work();
}
/** The statement of `day` doesn't come until the function it answers is called. */
export function holdBack(world: PaymentWorld, day: string): () => void {
  const { statement: before } = world.script;
  world.script.statement = async (its, asked) => (asked === day ? null : before === null ? its : before(its, asked));
  return () => {
    world.script.statement = before;
  };
}
