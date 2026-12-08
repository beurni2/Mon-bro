// Writes (T54): a command is made once, when the person starts the action, with its idempotency key,
// and that key goes with every retry of the same action, so a retry after a lost answer returns the
// original receipt instead of doing it twice; a new action makes a new command. A versioned write
// sends `If-Match` with the version it read, in quotes as the contract asks ("3"). A command is never
// queued offline (docs/TECH-DESIGN.md section 4; T52): the cache's mutations fail at once offline
// (src/api/cache.ts) and a screen disables the action with `useOnline` (src/api/online.ts).
import { randomUUID } from "expo-crypto";

export type Command = { readonly key: string };

export function newCommand(): Command {
  return { key: randomUUID() };
}

export function commandHeaders(command: Command | null, version?: number): Record<string, string> {
  const headers: Record<string, string> = {};
  if (command !== null) headers["Idempotency-Key"] = command.key;
  if (version !== undefined) {
    if (!Number.isInteger(version) || version < 1) throw new Error("a version is a whole number from 1");
    headers["If-Match"] = `"${String(version)}"`;
  }
  return headers;
}
