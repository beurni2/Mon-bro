// `dev-clock`: makes `app.dev_clock` on `dev` when it's missing, and moves it forward (ADR-011; T3,
// T5, T15; db/dev/dev_clock.sql; services/api/src/time/clock.ts). The table is the offset `dev`'s
// server clock adds to Postgres's own, so a gate can show a price expiring or a campaign closing on
// demand. Adapted from Tadayo's tools/ops/src/dev-clock.ts (beurni2/tadayo at 9e4fda0, ADR-018).
//
// It runs inside the transaction its caller opened, as `monbro_app`, which the file refuses to be
// made by anyone else. It never drops the table, disables a trigger or replaces the function; the
// only statements that change the table are the file's own, when the table is missing, and the one
// upsert of its row.
// - It refuses first if the schema `app` isn't closed (`closedProblems`).
// - It makes the table only on a database whose other tables hold no row but the migrations'
//   ledger. Nothing writes to them without the dev clock (`dev`'s API and the staff-grant script
//   both refuse to start without it), so a table missing from a database that holds rows was
//   dropped after the clock ran, and a new one would start at no offset: the clock moved back (T3).
// - A move is to an instant, never by an amount, so the same command twice moves the clock once.
//   The new offset is the instant less Postgres's clock, to the microsecond; it only grows (the
//   table's triggers refuse anything else, and this says why first) and may not run more than
//   LONGEST_OFFSET_DAYS ahead, since it never comes back and a typo in the year would stay.
// - After it, the table is checked as `dev`'s API checks it at start (`prepareClock("dev")`), and
//   the schema is checked closed again.

import { closedProblems, prepareClock } from "@monbro/api";
import type postgres from "postgres";
import { OpsError } from "./ops-error.ts";
import { apiMessage } from "./output.ts";

/** The furthest the dev clock may run ahead of Postgres's own, in days: it never moves back. */
export const LONGEST_OFFSET_DAYS = 366;
const MICROSECONDS_PER_DAY = 86_400_000_000n;

/** An instant as `--to` takes it: a date, a time to the second or below, and `Z` or an offset. */
const INSTANT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/u;

/** Epoch microseconds of `text`, or an OpsError that shows the form it takes. */
export function instantMicroseconds(text: string): bigint {
  const match = INSTANT.exec(text);
  const seconds = match?.[1] === undefined ? Number.NaN : Date.parse(`${match[1]}${match[3] ?? ""}`);
  // Date.parse rolls 30 February over to March; reading the date back catches that.
  if (match?.[1] === undefined || Number.isNaN(seconds) || !sameCalendar(match[1], match[3] ?? "", seconds)) {
    throw new OpsError("dev-clock: --to takes an instant with its offset, such as 2026-12-20T17:59:50Z");
  }
  const fraction = BigInt((match[2] ?? "").padEnd(6, "0"));
  return BigInt(seconds) * 1000n + fraction;
}

function sameCalendar(local: string, offset: string, epochMs: number): boolean {
  const minutes =
    offset === "Z"
      ? 0
      : (offset.startsWith("-") ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)));
  return new Date(epochMs + minutes * 60_000).toISOString().slice(0, 19) === local;
}

/** `us` as UTC text, to the microsecond. */
export function instantText(us: bigint): string {
  const ms = us / 1000n - (us % 1000n < 0n ? 1n : 0n);
  const rest = us - ms * 1000n;
  return `${new Date(Number(ms)).toISOString().slice(0, -1)}${String(rest).padStart(3, "0")}Z`;
}

/**
 * The offset that puts the dev clock at `target`, given the offset it has and Postgres's clock (epoch
 * microseconds), or an OpsError if that would move the clock back or too far ahead.
 */
export function moveOffset(current: bigint, postgresNow: bigint, target: bigint): bigint {
  const offset = target - postgresNow;
  if (offset < current) {
    throw new OpsError(
      `dev-clock: dev's clock reads ${instantText(postgresNow + current)} now, after ${instantText(target)}: ` +
        "the clock only moves forward (T3), so nothing is changed",
    );
  }
  if (offset > BigInt(LONGEST_OFFSET_DAYS) * MICROSECONDS_PER_DAY) {
    throw new OpsError(
      `dev-clock: ${instantText(target)} is more than ${String(LONGEST_OFFSET_DAYS)} days ahead of Postgres's clock, ` +
        "and the dev clock never moves back, so nothing is changed: is the year right?",
    );
  }
  return offset;
}

export interface DevClockReport {
  /** True when this run made the table. */
  readonly made: boolean;
  /** Postgres's clock when the run read it, and the offset after the run, in microseconds. */
  readonly postgresNow: bigint;
  readonly offset: bigint;
}

function whole(value: unknown, what: string): bigint {
  if (typeof value !== "string" || !/^-?[0-9]{1,19}$/u.test(value)) {
    throw new OpsError(`dev-clock: ${what} didn't come back as a whole number of microseconds`);
  }
  return BigInt(value);
}

// Every operator and type is pg_catalog's by name, as the clocks' samples are.
async function read(tx: postgres.TransactionSql): Promise<{ postgresNow: bigint; offset: bigint }> {
  const [row] = await tx<{ now_us: string; offset_us: string }[]>`
    SELECT (extract(epoch FROM pg_catalog.clock_timestamp()) OPERATOR(pg_catalog.*) 1000000)
             ::pg_catalog.int8::pg_catalog.text AS now_us,
           (SELECT offset_microseconds FROM app.dev_clock)::pg_catalog.text AS offset_us`;
  return { postgresNow: whole(row?.now_us, "Postgres's clock"), offset: whole(row?.offset_us, "the offset") };
}

/** The tables of `app`, but the ledger, that hold a row. */
async function tablesWithRows(tx: postgres.TransactionSql): Promise<string[]> {
  const tables = await tx<{ name: string }[]>`
    SELECT c.relname AS name FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND c.relname <> 'schema_migrations'
     ORDER BY c.relname`;
  const held: string[] = [];
  for (const { name } of tables) {
    const quoted = `app."${name.replaceAll('"', '""')}"`;
    const [row] = await tx.unsafe<{ any: boolean }[]>(`SELECT EXISTS (SELECT FROM ${quoted}) AS any`);
    if (row?.any !== false) held.push(name);
  }
  return held;
}

/**
 * Makes the dev clock if it's missing (from `makeSql`, db/dev/dev_clock.sql's text), moves it to `to`
 * (epoch microseconds) if given, and reports it. `tx` is the caller's transaction, which commits only
 * if this returns.
 */
export async function devClock(
  tx: postgres.TransactionSql,
  options: { readonly makeSql: string; readonly to?: bigint },
): Promise<DevClockReport> {
  const open = await closedProblems(tx);
  if (open.length > 0) {
    throw new OpsError(`dev-clock: the schema app isn't closed (T15), so nothing is changed: ${open.join("; ")}`);
  }
  const [exists] = await tx<{ present: boolean }[]>`
    SELECT EXISTS (SELECT FROM pg_catalog.pg_class c
                     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'app' AND c.relname = 'dev_clock') AS present`;
  if (typeof exists?.present !== "boolean") throw new OpsError("dev-clock: the check for app.dev_clock got no answer");
  const made = !exists.present;
  if (made) {
    const held = await tablesWithRows(tx);
    if (held.length > 0) {
      throw new OpsError(
        `dev-clock: app.dev_clock is missing and ${held.join(", ")} hold rows, so it isn't made again: a new one ` +
          "starts at no offset, which could be the clock moved back (T3); inspect the database",
      );
    }
    await tx.unsafe(options.makeSql);
  }
  try {
    await prepareClock("dev", tx);
  } catch (error) {
    // The clock's own message names no value; a driver's goes to failureText as it is (T13).
    const own = apiMessage(error);
    if (own !== undefined) throw new OpsError(`dev-clock: ${own}`);
    throw error;
  }
  let reading = await read(tx);
  if (options.to !== undefined) {
    const offset = moveOffset(reading.offset, reading.postgresNow, options.to);
    await tx`UPDATE app.dev_clock SET offset_microseconds = ${offset.toString()}::pg_catalog.int8`;
    reading = await read(tx);
  }
  const after = await closedProblems(tx);
  if (after.length > 0) {
    throw new OpsError(`dev-clock: would leave the schema app open (T15), so nothing is changed: ${after.join("; ")}`);
  }
  return { made, postgresNow: reading.postgresNow, offset: reading.offset };
}
