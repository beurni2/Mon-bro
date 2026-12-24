// The worker's `price_checks.draw` job (spec §35, "independently sampled quotes honored"; S05; T1, T2, T24, T55;
// FQ118; db/migrations/0056; docs/plans/stage-3-price-checks.md section 1): once a day, at DRAW_HOUR in Ouagadougou,
// up to CHECKS_A_DAY of each open locality's prices, at random, one a shop, so nobody picks the shops and everyone who
// opens the page reads the same list (./price-checks.ts). A worker stopped at that hour draws once it's back.
//
// One transaction: the prices that count at one time of the server's, by the one rule (./authz/prices.ts), the rows,
// then the job's next run. It locks no price: what's drawn is the version its shop had said, whatever it says next. One
// open job (subject `daily`), made by the worker at its start and every hour (`ensurePriceChecks`). Its log line holds
// a word, never a shop or a count of them.

import type postgres from "postgres";
import { pricesCounted } from "./authz/prices.ts";
import { newId } from "./ids.ts";
import { waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { dayOf, pgInstant } from "./time/instants.ts";

/** How many prices are drawn a day for each open locality, at most (FQ118's default). */
export const CHECKS_A_DAY = 5;
/** The hour of the draw in Ouagadougou, whose time is UTC: the shops have confirmed the morning's prices. */
export const DRAW_HOUR = 10;
/** The one open job's subject. */
export const DRAW_SUBJECT = "daily";

const HOUR_US = 3_600_000_000n;
const DAY_US = 24n * HOUR_US;

/** When the draw at or after `us` is due: that day's, or the next day's once its hour has come. */
const nextDraw = (us: bigint) => {
  const today = us - (us % DAY_US) + BigInt(DRAW_HOUR) * HOUR_US;
  return us < today ? today : today + DAY_US;
};

interface Drawn {
  readonly locality_id: string;
  readonly place: number;
  readonly branch_id: string;
  readonly price_id: string;
  readonly price_version: number;
}

/** Draws the day's prices for each open locality that has none yet, and waits for the next day's hour. */
export async function drawPriceChecks(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const us = now.epochMicroseconds;
    const due = us % DAY_US >= BigInt(DRAW_HOUR) * HOUR_US;
    const some = due && (await draw(tx, us, now));
    const waited = await waitJob(tx, job, now, Number((nextDraw(us) - us) / 1000n) + 1);
    return !waited ? "superseded" : !due ? "early" : some ? "drawn" : "nothing";
  });
}

/** Whether any price was drawn: none when the day's are already, or when no price counts. */
async function draw(
  tx: postgres.TransactionSql,
  us: bigint,
  now: Parameters<typeof pricesCounted>[2],
): Promise<boolean> {
  const day = dayOf(us);
  const branches = tx`ARRAY(
    SELECT b.id FROM app.branch b JOIN app.locality l ON l.id = b.locality_id AND l.active
    WHERE NOT EXISTS (SELECT FROM app.price_check c WHERE c.locality_id = l.id AND c.day = ${day}))`;
  // Each price takes a turn at random; a shop keeps its first, and a locality its first five.
  const drawn = await tx<Drawn[]>`
    SELECT * FROM (
      SELECT b.locality_id, first.branch_id, first.id AS price_id, first.version AS price_version,
             pg_catalog.row_number() OVER (PARTITION BY b.locality_id ORDER BY first.turn)::int4 AS place
      FROM (
        SELECT DISTINCT ON (turned.branch_id) turned.* FROM (
          SELECT p.id, p.branch_id, p.version, pg_catalog.random() AS turn
          FROM ${pricesCounted(tx, { branches, variants: null }, now)} p
        ) turned
        ORDER BY turned.branch_id, turned.turn
      ) first
      JOIN app.branch b ON b.id = first.branch_id
    ) placed
    WHERE place <= ${CHECKS_A_DAY}
  `;
  if (drawn.length === 0) return false;
  const rows = drawn.map((row) => ({ ...row, id: newId("pck"), day, drawn_at: pgInstant(us) }));
  await tx`INSERT INTO app.price_check ${tx(rows)}`;
  return true;
}

/** Makes the one open draw, due now, unless it's there: the worker asks at its start and every hour after. */
export async function ensurePriceChecks(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'price_checks.draw', ${DRAW_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING
    `;
  });
}
