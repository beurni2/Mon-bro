// A stock line's history as M11 lists it (F37): a movement a line, but for what a Plan d'offre reserves once it succeeds,
// a movement for each of its buyers: one line for them all, so a plan of forty buyers doesn't fill the page.
import type { OwnMovement } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import type { MovementItem } from "../screens/Stock.tsx";
import { movementUnits, movementWord, recordedBy } from "./catalogWords.ts";

type Listed = Omit<OwnMovement, "variant" | "condition">;

/** The history's lines, from movements newest first. A plan's buyers are gathered wherever they stand, each being
 * recorded by itself, at the newest one's place. `more` says there are older movements, not read yet: some of the
 * plan's buyers may be among them until what was set aside for them all is read, which came first; the line then says
 * « Au moins », never a part as if it were the whole. */
export function historyOf(movements: readonly Listed[], more: boolean): MovementItem[] {
  const buyers = new Map<string, Listed[]>();
  const begun = new Set<string>();
  const lines: [first: Listed, plan: string | null][] = [];
  for (const movement of movements) {
    const { reason, campaign_id: plan } = movement;
    if (reason === "pool" && plan !== undefined) begun.add(plan);
    const known = reason === "allot" && plan !== undefined ? buyers.get(plan) : undefined;
    if (known) {
      known.push(movement);
      continue;
    }
    const gathers = reason === "allot" && plan !== undefined;
    if (gathers) buyers.set(plan, [movement]);
    lines.push([movement, gathers ? plan : null]);
  }
  return lines.map(([first, plan]) => {
    const all = (plan === null ? undefined : buyers.get(plan)) ?? [first];
    const units = movementUnits({ ...first, pooled_delta: all.reduce((sum, one) => sum + one.pooled_delta, 0) });
    const open = plan !== null && more && !begun.has(plan);
    return {
      // The plan's own, so that the line stays the same as others of its buyers are read.
      id: plan === null ? first.id : `buyers-${plan}`,
      reason: all.length > 1 || open ? tp("stock.reason.allotAll") : movementWord(first),
      units: open ? tp("stock.moved.atLeast", { units }) : units,
      by: recordedBy(first),
      at: first.recorded_at,
      ...(first.note ? { note: first.note } : {}),
    };
  });
}
