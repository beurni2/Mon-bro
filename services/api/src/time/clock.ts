// The server's clock (T1, T5; ADR-011; docs/TECH-DESIGN.md section 6). Nothing else reads the time.
// Adapted from Tadayo's packages/domain/src/time/clock.ts (beurni2/tadayo at 9e4fda0, ADR-018).
//
// A command samples it in its own transaction after taking its locks, so a command that waited for
// a lock across a deadline reads the time after the wait (T1, T3): Postgres's `clock_timestamp()`,
// the moment of the query, never `now()`, which is the transaction's start. The sample comes back
// as whole epoch microseconds, Postgres's own precision, so it is exact.
//
// `dev` adds the offset in `app.dev_clock`, so a gate can show a price expiring or a campaign
// closing on demand. That table exists only on `dev` (db/dev/dev_clock.sql, outside the numbered
// migrations, which run everywhere), and its offset only grows. Its one row is made with it: without
// that row the sample has no time and fails, rather than read the clock without its offset. `prod`'s clock has no offset in
// its query at all, and refuses to start on a database that has the table (T5).
//
// Every sample is taken under READ COMMITTED, the commands' isolation (T24: row locks, in a fixed
// order). The dev clock reads its offset in the sample's own statement, so it sees the offset as it
// is after the locks. Under REPEATABLE READ or SERIALIZABLE it would see the offset as it was at the
// transaction's first statement, before a lock wait. Both clocks refuse to sample there, and so does
// the tests' fake clock (./testing.ts), so a command whose tests run with any of the three fails in
// ci, not only on dev.
//
// The samples' SQL names every operator and type in pg_catalog, so an operator in a schema on the
// search path can't move the clock.
//
// One reading leaves dev's offset out: `wall`, real time, for the Studio authenticator's codes only
// (ADR-039). An authenticator app counts its 30-second steps from real time (RFC 6238), and no offset
// moves it, so against dev's moved clock every right code was refused and the account locked. It is
// its own type, with its own field name, so it can't stand in for a `ServerNow` here or for
// `@monbro/domain`'s `ServerTime` in a deadline, an expiry or a record; and `eslint.config.js` refuses
// a call to `wall` anywhere in the API but the second factor. This is an exception to T5's first
// bullet and to ADR-011's decision, which put the offset on every reading. On `prod` both readings
// are the same query.

/** One query in the caller's transaction, as postgres.js runs a tagged template. */
export type ClockSql = (
  template: TemplateStringsArray,
  ...values: readonly never[]
) => PromiseLike<readonly Record<string, unknown>[]>;

declare const SERVER_NOW: unique symbol;

/**
 * An instant a clock sampled: the server's time (T1). Only the clocks make one, so an instant from
 * a request or a row isn't one without a cast, and code that decides by the time takes only this.
 */
export interface ServerNow {
  readonly [SERVER_NOW]: true;
  /** Microseconds since 1970-01-01T00:00:00Z. */
  readonly epochMicroseconds: bigint;
}

declare const WALL_NOW: unique symbol;

/**
 * Real time as the database's clock reads it, without dev's offset (ADR-039): only for checking an
 * authenticator's code. Never the server's time (T1): a deadline, an expiry or a record takes
 * `ServerNow`. Its field isn't `epochMicroseconds`, so it can't pass for `@monbro/domain`'s
 * `ServerTime` either.
 */
export interface WallNow {
  readonly [WALL_NOW]: true;
  /** Microseconds since 1970-01-01T00:00:00Z, without dev's offset. */
  readonly wallMicroseconds: bigint;
}

export interface Clock {
  /** The server's time now, read in `tx` after its locks, under READ COMMITTED (T1). */
  sample(tx: ClockSql): Promise<ServerNow>;
  /**
   * Real time now, read in `tx` as `sample` reads it but without dev's offset: only for an
   * authenticator's code, which follows real time whatever dev's clock says (ADR-039).
   */
  wall(tx: ClockSql): Promise<WallNow>;
}

/** Makes a ServerNow. Only a clock calls it: the server's here, the tests' in ./testing.ts. */
export function serverNow(epochMicroseconds: bigint): ServerNow {
  return Object.freeze({ epochMicroseconds }) as ServerNow;
}

/** Makes a WallNow. Only a clock calls it: the server's here, the tests' in ./testing.ts. */
export function wallNow(wallMicroseconds: bigint): WallNow {
  return Object.freeze({ wallMicroseconds }) as WallNow;
}

/**
 * The instant as the contract writes it (`instant`, `server_time`): UTC to the millisecond, with
 * `Z`. The microseconds are dropped, never rounded up, so a time never reads later than it is.
 */
export function toInstant(now: ServerNow): string {
  const ms = now.epochMicroseconds / 1000n - (now.epochMicroseconds % 1000n < 0n ? 1n : 0n);
  return new Date(Number(ms)).toISOString();
}

/** The instant as a Date for a `timestamptz` parameter, to the millisecond, truncated as toInstant. */
export function toDate(now: ServerNow): Date {
  return new Date(toInstant(now));
}

/** Throws unless `isolation`, as Postgres's `transaction_isolation` names it, is READ COMMITTED. */
export function requireReadCommitted(isolation: unknown): void {
  if (isolation !== "read committed") {
    throw new Error(
      `time: the clock is sampled under READ COMMITTED, so dev's offset is read after the locks, not ${String(isolation)}`,
    );
  }
}

/** The microseconds in a sample's row, after checking the isolation it was taken under. */
function microsIn(rows: readonly Record<string, unknown>[]): bigint {
  requireReadCommitted(rows[0]?.["isolation"]);
  const answer = rows[0]?.["now_us"];
  if (typeof answer !== "string" || !/^-?[0-9]{1,19}$/u.test(answer)) {
    throw new Error(`time: the clock answered ${String(answer)}, not a whole number of microseconds`);
  }
  return BigInt(answer);
}

/** The ServerNow in a sample's row, after checking the isolation it was taken under. */
export function sampled(rows: readonly Record<string, unknown>[]): ServerNow {
  return serverNow(microsIn(rows));
}

/** Postgres's own clock now, with no offset: prod's time, and real time on both. */
async function realTime(tx: ClockSql): Promise<bigint> {
  return microsIn(
    await tx`
      SELECT (extract(epoch FROM pg_catalog.clock_timestamp()) OPERATOR(pg_catalog.*) 1000000)
               ::pg_catalog.int8::pg_catalog.text AS now_us,
             pg_catalog.current_setting('transaction_isolation') AS isolation`,
  );
}

const PROD_CLOCK: Clock = {
  async sample(tx) {
    return serverNow(await realTime(tx));
  },
  async wall(tx) {
    return wallNow(await realTime(tx));
  },
};

const DEV_CLOCK: Clock = {
  async sample(tx) {
    return sampled(
      await tx`
        SELECT ((extract(epoch FROM pg_catalog.clock_timestamp()) OPERATOR(pg_catalog.*) 1000000)::pg_catalog.int8
                OPERATOR(pg_catalog.+) (SELECT offset_microseconds FROM app.dev_clock))
                 ::pg_catalog.text AS now_us,
               pg_catalog.current_setting('transaction_isolation') AS isolation`,
    );
  },
  async wall(tx) {
    return wallNow(await realTime(tx));
  },
};

/** The environments the API and the worker run in (ADR-004). */
export type Environment = "dev" | "prod";

/**
 * The clock of the environment the API or the worker runs in, `dev` or `prod`, once, at startup.
 * `prod` refuses a database that has a dev clock (T5); `dev` refuses one that hasn't, or whose table
 * isn't as db/dev/dev_clock.sql makes it, or that its role can't read. Any other value is refused,
 * so a typo in the configuration, or a missing one, can't pick `dev`: the caller passes the
 * configuration's value as it is. The checks guard against mistakes made on `dev`, such as a
 * trigger disabled or the table made by another role; they don't read the trigger function's body.
 */
export async function prepareClock(environment: string, sql: ClockSql): Promise<Clock> {
  if (environment !== "dev" && environment !== "prod") {
    throw new Error(`time: the environment is ${JSON.stringify(environment)}, not dev or prod (ADR-011)`);
  }
  // From the catalog, so neither the search path nor a privilege can hide the table.
  const rows = await sql`SELECT EXISTS (SELECT FROM pg_catalog.pg_class c
                                          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                                         WHERE n.nspname = 'app' AND c.relname = 'dev_clock') AS present`;
  const present = rows[0]?.["present"];
  if (typeof present !== "boolean") throw new Error("time: the dev clock's check got no answer");
  if (environment === "prod") {
    if (present) throw new Error("time: prod refuses a dev clock, and this database has app.dev_clock (T5, ADR-011)");
    return PROD_CLOCK;
  }
  if (!present) throw new Error("time: dev's clock reads app.dev_clock, which db/dev/dev_clock.sql makes (ADR-011)");
  // As the file makes it: a table, not a view, owned by this role, so row-level security doesn't
  // hide its row; row-level security on (T15), and not forced on the owner, which would hide it
  // too; and the three triggers that keep it moving forward enabled. Then read once, so a
  // privilege taken away stops dev now rather than at a request.
  const shape = await sql`
    SELECT c.relkind = 'r' AND c.relrowsecurity AND NOT c.relforcerowsecurity
           AND c.relowner = (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname = current_user)
           AND (SELECT pg_catalog.count(*) FROM pg_catalog.pg_trigger t
                 WHERE t.tgrelid = c.oid AND t.tgenabled IN ('O', 'A')
                   AND t.tgname IN ('dev_clock_forward', 'dev_clock_kept', 'dev_clock_no_truncate'))
               = 3::pg_catalog.int8 AS sound
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relname = 'dev_clock'`;
  if (shape[0]?.["sound"] !== true) {
    throw new Error(
      "time: dev's clock needs app.dev_clock as db/dev/dev_clock.sql makes it: a table this role owns, " +
        "row-level security on and not forced, its three triggers enabled (ADR-011, T15)",
    );
  }
  let offsets: readonly Record<string, unknown>[];
  try {
    offsets = await sql`SELECT offset_microseconds FROM app.dev_clock`;
  } catch (error) {
    throw new Error("time: dev's clock can't read app.dev_clock, which monbro_app owns (ADR-011, T15)", {
      cause: error,
    });
  }
  if (offsets.length !== 1) {
    throw new Error("time: dev's clock needs app.dev_clock's one row, which db/dev/dev_clock.sql makes (ADR-011)");
  }
  return DEV_CLOCK;
}
