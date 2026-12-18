// Scratch (never committed): what each catalog role is answered on Stage 2's demand routes, from the matrix's cells.
import { CATALOG_V2_OPERATIONS } from "../../../packages/contracts/src/operations/catalog.ts";
import { COUNTER_OPERATIONS } from "../../../packages/contracts/src/operations/counter.ts";
import { INTENT_OPERATIONS } from "../../../packages/contracts/src/operations/intents.ts";
import { STUDIO_CATALOG_OPERATIONS } from "../../../packages/contracts/src/operations/studio-catalog.ts";
import { SUPPORT_OPERATIONS } from "../../../packages/contracts/src/operations/support.ts";
import { MATRIX } from "./matrix.ts";

const CATALOG_ROLES = [
  "seller.category_only", "seller.registration_pending", "seller.registration_paused", "seller.unavailable",
  "seller.attribute_unknown", "seller.wrong_condition", "seller.wrong_zone", "seller.version_ineligible",
  "seller.merchant_unapproved", "seller.eligibility_lost", "seller.stock_unknown", "seller.offer_holder_lost_eligibility",
] as const;
const stage2 = new Set([...CATALOG_V2_OPERATIONS, ...STUDIO_CATALOG_OPERATIONS, ...INTENT_OPERATIONS, ...COUNTER_OPERATIONS, ...SUPPORT_OPERATIONS].map((op) => op.id));
const out: string[] = ["What each catalog role is answered on Stage 2's routes (the matrix's expected cells; the harness fails on any other answer).", ""];
for (const role of CATALOG_ROLES) {
  const ok: string[] = [];
  const refused = new Map<string, number>();
  for (const row of MATRIX) {
    if (!stage2.has(row.operationId)) continue;
    for (const state of row.states) {
      const cell = (state.cells as Record<string, { status: number; code?: string }>)[role];
      if (!cell) continue;
      if (cell.status < 300) ok.push(`${row.operationId} [${state.name}] ${cell.status}`);
      else {
        const k = `${cell.status} ${cell.code ?? ""}`.trim();
        refused.set(k, (refused.get(k) ?? 0) + 1);
      }
    }
  }
  out.push(`## ${role}`);
  out.push(`Refused: ${[...refused].map(([k, n]) => `${k} x${n}`).join(", ")}`);
  out.push(`Answered (${ok.length}):`);
  for (const line of ok) out.push(`    ${line}`);
  out.push("");
}
console.log(out.join("\n"));
