// What a failure of the database says about trying again: the API's answer (../app.ts) and a job's next try
// (../worker-loop.ts) read it here. The code alone is read, never the message, which can quote a row's
// values (T13).

/** The driver's and the network's codes for a database out of reach, or a connection to it not had in time. */
const CONNECTION_CODES = new Set([
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "QUEUE_TIMEOUT",
  "QUERY_TIMEOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  "EPIPE",
  // The host's name not found, for a while or at all.
  "EAI_AGAIN",
  "ENOTFOUND",
]);

/**
 * Postgres's SQLSTATEs that pass on their own: a connection lost (class 08), a serialization failure or a
 * deadlock (40001, 40P01), resources short (class 53), a lock not had within its limit (55P03,
 * ./connection.ts), the server shutting down or starting (57P01 to 57P03).
 */
const PASSING_SQLSTATE = /^(08...|40001|40P01|53...|55P03|57P0[123])$/u;
/**
 * The severities that end a session, or refuse one, whatever the code: a transaction left silent (./connection.ts),
 * the pooler full. Nothing is wrong with what was asked.
 */
const SESSION_ENDS = new Set<unknown>(["FATAL", "PANIC"]);

/** The SQLSTATE of a statement the server stopped at its limit (`statement_timeout`, ./connection.ts). */
const STOPPED = "57014";

/**
 * `unavailable`: out of reach, or busy with others, which passes on its own. `too_slow`: a statement stopped
 * at its limit, which may be the statement's own fault. `refused`: any other refusal of the database's.
 */
export type DatabaseFailure = "unavailable" | "too_slow" | "refused";

/** The driver's codes for what never reached the database. */
const NEVER_ASKED = new Set<unknown>(["QUEUE_TIMEOUT", "CONNECT_TIMEOUT", "ECONNREFUSED"]);

/**
 * Whether the transaction `error` ended kept nothing for sure, for a reason that passes, so that doing it again can't
 * do it twice: the server stopped it, or never had it. A connection lost on the way (class 08 too) says nothing of its
 * commit.
 */
export function undone(error: unknown): boolean {
  const failure = databaseFailure(error);
  if (failure !== "unavailable" && failure !== "too_slow") return false;
  const { name, code } = error as Error & { code?: unknown };
  return NEVER_ASKED.has(code) || (name === "PostgresError" && !String(code).startsWith("08"));
}

/** Which of the database's failures `error` is, or undefined when it isn't one. */
export function databaseFailure(error: unknown): DatabaseFailure | undefined {
  if (!(error instanceof Error)) return undefined;
  const { code, severity } = error as { code?: unknown; severity?: unknown };
  if (typeof code === "string" && CONNECTION_CODES.has(code)) return "unavailable";
  if (error.name !== "PostgresError") return undefined;
  if (SESSION_ENDS.has(severity)) return "unavailable";
  if (typeof code !== "string") return "refused";
  if (PASSING_SQLSTATE.test(code)) return "unavailable";
  return code === STOPPED ? "too_slow" : "refused";
}
