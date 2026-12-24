// Espace Pro's Accueil in words (M04; docs/plans/stage-2-app-dashboard.md, docs/plans/simple-home.md),
// for the branch's staff (vous): which of its two views a role reads, and what « À faire maintenant »
// lists from the branch's counts, in the spec's order (KD11): the reservations to hand over, what to
// put right, then the requests, then the prices to confirm and those asked for. A count is listed only
// above zero and only for a right held now (T20), so a copy kept from before a role changed never
// shows more than the role allows. The screens only draw what these give.
import type { ShopCounts } from "../api/dashboard.ts";
import { tp } from "../copy/index.ts";
import { grouped } from "./catalogWords.ts";
import { hasCapability } from "./words.ts";

/** What needs the branch's attention, in the order « À faire maintenant » lists it. */
export type TodoKind = "pickups" | "held" | "stock" | "leads" | "offers" | "prices" | "asked";

const TODOS: readonly { kind: TodoKind; needs: string }[] = [
  { kind: "pickups", needs: "confirm_pickups" },
  { kind: "held", needs: "confirm_pickups" },
  { kind: "stock", needs: "adjust_stock" },
  { kind: "leads", needs: "answer_requests" },
  { kind: "offers", needs: "answer_requests" },
  { kind: "prices", needs: "confirm_prices" },
  { kind: "asked", needs: "confirm_prices" },
];

export type Todo = { kind: TodoKind; label: string };

/** « 2 réservations à remettre », one line for each count above zero. A no-break space holds the number to its
 * word (T51). */
export const todosOf = (counts: ShopCounts, capabilities: readonly string[]): Todo[] =>
  TODOS.flatMap(({ kind, needs }) => {
    const count = counts[kind];
    if (!count || !hasCapability(capabilities, needs)) return [];
    const words = tp(count === 1 ? `home.todos.${kind}One` : `home.todos.${kind}`, { count: grouped(count) });
    return [{ kind, label: words.replace(" ", "\u00a0") }];
  });

/** What every branch counts once the right is held. Le Prix du Jour's two aren't among them: neither is sent
 * while the branch's prices can't reach buyers or the server doesn't count it yet, whoever reads it. */
const COUNTED = TODOS.filter(({ kind }) => kind !== "prices" && kind !== "asked");

/** Whether a count for a right held now isn't in this copy: one kept from before the right was given.
 * Nothing can be said of it, and never that nothing waits. */
export const someUnread = (counts: ShopCounts, capabilities: readonly string[]) =>
  COUNTED.some(({ kind, needs }) => counts[kind] === null && hasCapability(capabilities, needs));

/** M04's two views, and the one for a role with nothing of the branch's day to act on (Finance):
 * - "counter": F01, for someone whose only task there is the counter (Caisse);
 * - "dashboard": F19 and F12, for anyone with the requests or the stock, with the counter or not. */
export type HomeView = "counter" | "dashboard" | "none";

export function homeViewOf(capabilities: readonly string[]): HomeView {
  if (TODOS.some(({ needs }) => needs !== "confirm_pickups" && hasCapability(capabilities, needs))) return "dashboard";
  return hasCapability(capabilities, "confirm_pickups") ? "counter" : "none";
}

/** Whether F12's line (« Les réservations à remettre, les problèmes à régler et les demandes sans
 * réponse apparaîtront ici. ») is true for this person: only for someone who will see all three there. */
export const readsEverything = (capabilities: readonly string[]) =>
  COUNTED.every(({ needs }) => hasCapability(capabilities, needs));
