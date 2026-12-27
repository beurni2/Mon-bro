// What a sale's end or handover moves in the branch's pages: the board (M16), the reservations (M12), its plan's own list
// and page (M15), Offres' plans and the stock (M11). Each is read again, at once where it's on screen, else when it's next
// opened, so a piece handed over is never still listed as one to hand over.
import type { QueryClient } from "@tanstack/react-query";

import { keys } from "../api/keys.ts";

const MOVES = ["purchases", "reservations", "plan-purchases", "plan", "plans", "stock"] as const;

export function saleMoved(client: QueryClient, branchId: string): void {
  for (const what of MOVES) void client.invalidateQueries({ queryKey: keys.branch(branchId, what) });
}
