// Scratch (Gate A evidence, never committed): every Stage 2 operation of the contract against the privacy matrix's rows.
import { CATALOG_V2_OPERATIONS } from "../../../packages/contracts/src/operations/catalog.ts";
import { COUNTER_OPERATIONS } from "../../../packages/contracts/src/operations/counter.ts";
import { OPERATIONS } from "../../../packages/contracts/src/operations/index.ts";
import { INTENT_OPERATIONS } from "../../../packages/contracts/src/operations/intents.ts";
import { STUDIO_CATALOG_OPERATIONS } from "../../../packages/contracts/src/operations/studio-catalog.ts";
import { SUPPORT_OPERATIONS } from "../../../packages/contracts/src/operations/support.ts";
import { HANDLERS, PLANNED } from "../../../services/api/src/routes.ts";
import { ACTIVE_ROLES, MATRIX } from "./matrix.ts";

const rows = new Map(MATRIX.map((row) => [row.operationId, row]));
const groups: [string, typeof OPERATIONS][] = [
  ["catalog v2", CATALOG_V2_OPERATIONS],
  ["Studio's catalog", STUDIO_CATALOG_OPERATIONS],
  ["requests, offers, threads", INTENT_OPERATIONS],
  ["reservations, handover, reviews, storefront", COUNTER_OPERATIONS],
  ["support and moderation", SUPPORT_OPERATIONS],
];
const stage2 = groups.flatMap(([, ops]) => ops);
const out: string[] = [
  `Contract operations: ${String(OPERATIONS.length)}; built (HANDLERS): ${String(OPERATIONS.filter((op) => op.id in HANDLERS).length)}; planned, not built: ${String(Object.keys(PLANNED).length)}; matrix rows: ${String(MATRIX.length)}; roles per state: ${String(ACTIVE_ROLES.length)}`,
  `Stage 2 operations: ${String(stage2.length)}; with a matrix row: ${String(stage2.filter((op) => rows.has(op.id)).length)}`,
  `Roles: ${ACTIVE_ROLES.join(", ")}`,
];
let cells = 0;
for (const [name, ops] of groups) {
  out.push("", `## ${name}`);
  for (const op of ops) {
    const row = rows.get(op.id);
    if (!row) {
      out.push(`${op.method.toUpperCase()} ${op.path}  ${op.id}: NO ROW`);
      continue;
    }
    out.push(`${op.method.toUpperCase()} ${op.path}  ${op.id}: ${String(row.states.length)} state(s)`);
    for (const state of row.states) {
      out.push(`    - ${state.name}`);
      cells += Object.keys(state.cells).length;
    }
  }
}
out.push("", `Stage 2 cells (states x roles): ${String(cells)}`);
console.log(out.join("\n"));
