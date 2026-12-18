// Scratch (Gate A evidence, never committed): each Stage 2 operation of the contract as one line to ask dev without a session.
import { CATALOG_V2_OPERATIONS } from "/tmp/wt-gatea/packages/contracts/src/operations/catalog.ts";
import { COUNTER_OPERATIONS } from "/tmp/wt-gatea/packages/contracts/src/operations/counter.ts";
import { INTENT_OPERATIONS } from "/tmp/wt-gatea/packages/contracts/src/operations/intents.ts";
import { STUDIO_CATALOG_OPERATIONS } from "/tmp/wt-gatea/packages/contracts/src/operations/studio-catalog.ts";
import { SUPPORT_OPERATIONS } from "/tmp/wt-gatea/packages/contracts/src/operations/support.ts";
const real: Record<string, string> = JSON.parse(process.argv[2] ?? "{}");
const ops = [...CATALOG_V2_OPERATIONS, ...STUDIO_CATALOG_OPERATIONS, ...INTENT_OPERATIONS, ...COUNTER_OPERATIONS, ...SUPPORT_OPERATIONS];
for (const op of ops) {
  // A public read names a real id where dev has one; anything else a guessed id of the right shape.
  const path = op.path.replace(/\{([a-z_]+)\}/gu, (_, name: string) => (op.public ? (real[name] ?? "gatea_guess_0001") : "gatea_guess_0001"));
  const kind = op.public ? "public" : op.path.startsWith("/v1/studio/") ? "studio" : "session";
  console.log([op.id, op.method.toUpperCase(), path, kind].join("\t"));
}
