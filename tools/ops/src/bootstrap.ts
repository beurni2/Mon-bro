// `bootstrap`'s database half: runs db/bootstrap.sql as `dev`'s admin role (ADR-012, ADR-020;
// docs/plans/stage-0-ops.md section 2). The file makes `monbro_app` with the password given and the
// schema `app` it owns, checks that none of Supabase's API roles belongs to `monbro_app` (T15), and
// can run again. psql runs it, since the file uses psql's meta-commands. Two things keep the password
// off every command line and out of the server's log (T57):
// - the connection is psql's own environment variables (environment.ts, `pgEnv`), never a URL in an
//   argument;
// - the password is sent as a SCRAM verifier (scram.ts), which Postgres stores as given, on psql's
//   standard input, as the first line of a script that then runs the file.
// Adapted from Tadayo's tools/ops/src/bootstrap.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { OpsError } from "./ops-error.ts";
import { REDACTED } from "./output.ts";
import { scramVerifier } from "./scram.ts";
import type { Spawn } from "./spawn.ts";

export interface BootstrapInput {
  /** The admin connection, as psql's environment variables. */
  readonly pgEnv: Readonly<Record<string, string>>;
  /** The password `monbro_app` is to have (environment.ts, `appPassword`, checks the founder's). */
  readonly password: string;
  /** The absolute path of db/bootstrap.sql. */
  readonly file: string;
  readonly spawn: Spawn;
}

const MESSAGE_LINES = 12;

/** Runs the file, or throws an OpsError whose message holds neither the password nor its verifier. */
export async function runBootstrap(input: BootstrapInput): Promise<void> {
  if (!/^[\x20-\x7e]+$/u.test(input.password))
    throw new OpsError("bootstrap: the app's password must be printable ASCII");
  if (!/^\/[\w./-]+$/u.test(input.file))
    throw new OpsError("bootstrap: the path of db/bootstrap.sql isn't a plain path");
  const verifier = scramVerifier(input.password);
  const script = `\\set app_password '${verifier}'\n\\i '${input.file}'\n`;
  // -X: no psqlrc. -w: never ask for a password, so a missing or wrong one is a failure with a message.
  const result = await input.spawn("psql", ["-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    env: input.pgEnv,
    input: script,
    timeoutMs: 120_000,
  });
  const scrub = (text: string) => text.split(verifier).join(REDACTED).split(input.password).join(REDACTED);
  if (result.code === 127) throw new OpsError("bootstrap: psql isn't installed here");
  if (result.timedOut) throw new OpsError("bootstrap: psql didn't finish in two minutes");
  if (result.code !== 0) {
    const lines = scrub(result.stderr)
      .split("\n")
      .filter((line) => line.trim() !== "");
    throw new OpsError(
      `bootstrap: psql failed (exit ${String(result.code)}), and the file keeps nothing of a failed run:\n` +
        lines.slice(0, MESSAGE_LINES).join("\n"),
    );
  }
}
