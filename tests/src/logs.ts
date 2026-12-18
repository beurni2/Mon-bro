// Reading the API's log lines for a planted value (T13: a code, a budget or a phone in no log).
//
// Each line is pino's JSON. Its own bookkeeping (the clock in milliseconds, the process id, the host and the
// server's random request id) carries digits by chance: a six-digit code once appeared inside `time`
// (main's `ci` run 50260529552). None of them can carry a value from a request, so a check reads each
// line without them; everything else on the line, the message and every field the API logs, stays.
//
// A handler could still log a field under one of those names: pino keeps both keys and JSON.parse the
// last. So a field is left out only when the line has it once and its value is pino's or the server's own
// (the privacy scanner's `LOG_FIELDS`); otherwise the whole line is read as written.

import { LOG_FIELDS, topLevelKeys } from "./privacy/scanner.ts";

/** The fields pino and Fastify add to every line, which no request's value reaches. */
const BOOKKEEPING = new Set(["time", "pid", "hostname", "reqId"]);

/** The lines as one text, each without its bookkeeping; a line that isn't a JSON object is kept whole. */
export function logText(lines: readonly string[]): string {
  return lines.map(withoutBookkeeping).join("\n");
}

function withoutBookkeeping(line: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return line;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return line;
  const keys = topLevelKeys(line);
  const kept: [string, unknown][] = [];
  for (const [key, value] of Object.entries(parsed)) {
    if (!BOOKKEEPING.has(key)) kept.push([key, value]);
    else if (keys.filter((named) => named === key).length !== 1 || LOG_FIELDS[key]?.(value) !== true) return line;
  }
  return JSON.stringify(Object.fromEntries(kept));
}
