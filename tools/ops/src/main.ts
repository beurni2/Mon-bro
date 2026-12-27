// The `ops` entry (docs/plans/stage-0-ops.md section 2):
//
//   node tools/ops/src/main.ts <script> [--option value …]
//
// run.ts has the scripts and what each reads from the environment. Every line goes through the
// redactor, the failure's too, and a failure prints its message and never its stack (output.ts; T13,
// T57). The scripts connect as `monbro_app` through the API's own link: Supabase's session pooler,
// TLS pinned to Supabase's root, SCRAM only (services/api/src/db/connection.ts). Adapted from
// Tadayo's tools/ops/src/main.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { connect, SCRIPT_LINK } from "@monbro/api";
import { failureText, redactor } from "./output.ts";
import { runScript } from "./run.ts";
import { spawnProcess } from "./spawn.ts";

const redact = redactor(process.env);

try {
  await runScript(process.argv[2], {
    env: process.env,
    args: process.argv.slice(3),
    repo: join(import.meta.dirname, "..", "..", ".."),
    spawn: spawnProcess,
    fetch,
    connect: (url, onnotice) => connect(url, SCRIPT_LINK, onnotice),
    random: (bytes) => randomBytes(bytes),
    say: (line) => {
      console.log(redact.line(line));
    },
    hold: redact.hold,
  });
} catch (error) {
  console.error(redact.line(failureText(error)));
  process.exitCode = 1;
}
