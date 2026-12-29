// Espace Pro's Accueil in words (M04; docs/plans/stage-2-app-dashboard.md, docs/plans/simple-home.md),
// for the branch's staff (vous): which of its two views a role reads, and what « À faire maintenant »
// lists from the branch's counts, in the spec's order (KD11): the reservations to hand over, what to
// put right (Mon Bro's question first: the shop has two days to answer it), then the requests, then the prices to
// confirm and those asked for. A count is listed only
// above zero and only for a right held now (T20), so a copy kept from before a role changed never
// shows more than the role allows. The screens only draw what these give.
import type { ShopCounts } from "../api/dashboard.ts";
import { tp } from "../copy/index.ts";
import { grouped } from "./catalogWords.ts";
import { hasCapability } from "./words.ts";

/** What needs the branch's attention, in the order « À faire maintenant » lists it. */
export type TodoKind = "pickups" | "questions" | "held" | "stock" | "leads" | "offers" | "prices" | "asked";

/** `needs`: one of these rights is enough. */
const TODOS: readonly { kind: TodoKind; needs: readonly string[] }[] = [
  { kind: "pickups", needs: ["confirm_pickups"] },
  { kind: "questions", needs: ["manage_branches", "view_settlements"] },
  { kind: "held", needs: ["confirm_pickups"] },
  { kind: "stock", needs: ["adjust_stock"] },
  { kind: "leads", needs: ["answer_requests"] },
  { kind: "offers", needs: ["answer_requests"] },
  { kind: "prices", needs: ["confirm_prices"] },
  { kind: "asked", needs: ["confirm_prices"] },
];
const holds = (capabilities: readonly string[], needs: readonly string[]) =>
  needs.some((need) => hasCapability(capabilities, need));

/** `count` and `what` are its label in two: how many, large, then what waits. */
export type Todo = { kind: TodoKind; label: string; count: string; what: string };

/** « 2 réservations à remettre », one line for each count above zero. A no-break space holds the number to its
 * word (T51). */
export const todosOf = (counts: ShopCounts, capabilities: readonly string[]): Todo[] =>
  TODOS.flatMap(({ kind, needs }) => {
    const count = counts[kind];
    if (!count || !holds(capabilities, needs)) return [];
    const number = grouped(count);
    const words = tp(count === 1 ? `home.todos.${kind}One` : `home.todos.${kind}`, { count: number });
    return [{ kind, label: words.replace(" ", "\u00a0"), count: number, what: words.replace(number, "").trim() }];
  });

/** What every branch counts once the right is held. Le Prix du Jour's two aren't among them: neither is sent
 * while the branch's prices can't reach buyers or the server doesn't count it yet, whoever reads it. Nor are Mon Bro's
 * questions, until every server counts them. */
const COUNTED = TODOS.filter(({ kind }) => kind !== "prices" && kind !== "asked" && kind !== "questions");

/** Whether a count for a right held now isn't in this copy: one kept from before the right was given.
 * Nothing can be said of it, and never that nothing waits. */
export const someUnread = (counts: ShopCounts, capabilities: readonly string[]) =>
  COUNTED.some(({ kind, needs }) => counts[kind] === null && holds(capabilities, needs));

/** M04's views:
 * - "counter": F01, for someone whose only task there is the counter (Caisse);
 * - "money": for someone who only follows the branch's money (Finance): the way to it, under Mon Bro's questions;
 * - "dashboard": F19 and F12, for anyone with the requests, the stock or the branch itself, with the counter or not;
 * - "none": for a role with nothing to act on there. */
export type HomeView = "counter" | "money" | "dashboard" | "none";

export function homeViewOf(capabilities: readonly string[]): HomeView {
  const held = (need: string) => hasCapability(capabilities, need);
  if (["manage_branches", "adjust_stock", "answer_requests", "confirm_prices"].some(held)) return "dashboard";
  if (held("confirm_pickups")) return "counter";
  return held("view_settlements") ? "money" : "none";
}

/** Whether F12's line (« Les réservations à remettre, les problèmes à régler et les demandes sans
 * réponse apparaîtront ici. ») is true for this person: only for someone who will see all three there. */
export const readsEverything = (capabilities: readonly string[]) =>
  COUNTED.every(({ needs }) => holds(capabilities, needs));
