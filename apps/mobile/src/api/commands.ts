// Writes (T54): a command is made once, when the person starts the action, with its idempotency key,
// and that key goes with every retry of the same action, so a retry after a lost answer returns the
// original receipt instead of doing it twice; a new action makes a new command. A versioned write
// sends `If-Match` with the version it read, in quotes as the contract asks ("3"). A command is never
// queued offline (docs/TECH-DESIGN.md section 4; T52): the cache's mutations fail at once offline
// (src/api/cache.ts) and a screen disables the action with `useOnline` (src/api/online.ts).
//
// A screen holds its action's command with `useCommand`: `key()` gives the same key for every try
// until the server has answered the action, and `settle(error)` starts a new command for the next
// action once it has (a receipt, or a refusal on its merits), but keeps the key after `offline` or
// `unavailable`, when nobody knows whether the server did it, and after a refusal that judged
// nothing (`keepsKey`: RATE_LIMITED, or a session that ended): the server rolls a refusal back with
// its receipt, so the same key is judged afresh, and a try that followed a lost answer still sends
// the key that answer may have used. `key(body)` also starts a new command when what's sent changed
// since the last try (another document chosen, say): that's another action, which a server that did
// the first refuses on its merits, never IDEMPOTENCY_MISMATCH. A screen that kept a lost try in memory
// when it closed gives its key and its body back (`useCommand(kept)`), for the same command.
import { randomUUID } from "expo-crypto";
import { useMemo, useRef } from "react";

import { FailureError, retryable } from "./query.ts";

export type Command = { readonly key: string };

export function newCommand(): Command {
  return { key: randomUUID() };
}

/** Whether a command's key stays for the next try after `error`: no answer (`retryable`), or a
 * refusal that judged nothing, too many tries or a session that ended. */
export function keepsKey(error: unknown): boolean {
  if (retryable(error)) return true;
  const kind = error instanceof FailureError ? error.failure.kind : null;
  return kind === "rateLimited" || kind === "signedOut";
}

export type HeldCommand = { key: (body?: string) => string; settle: (error?: unknown) => void };

/** `kept`: the key and the body of a try whose answer never came, from an earlier visit. */
export function useCommand(kept: { key: string; body: string } | null = null): HeldCommand {
  const held = useRef<{ command: Command; body: string } | null>(
    kept && { command: { key: kept.key }, body: kept.body },
  );
  return useMemo(
    () => ({
      key: (body = "") => {
        if (held.current?.body !== body) held.current = { command: newCommand(), body };
        return held.current.command.key;
      },
      settle: (error?: unknown) => {
        if (!keepsKey(error)) held.current = null;
      },
    }),
    [],
  );
}

/** The contract's `If-Match`: a version of one to ten digits, from 1. */
const MAX_VERSION = 9_999_999_999;

/** The headers of a command: its idempotency key, if the operation takes one, and `If-Match` with
 * the version read, if it changes a versioned record. */
export function commandHeaders(key: string | null, version?: number): Record<string, string> {
  const headers: Record<string, string> = {};
  if (key !== null) headers["Idempotency-Key"] = key;
  if (version !== undefined) {
    if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION)
      throw new Error("a version is a whole number from 1, of at most ten digits");
    headers["If-Match"] = `"${String(version)}"`;
  }
  return headers;
}
