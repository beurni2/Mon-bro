// Espace Pro's Accueil in words (M04; docs/plans/stage-2-app-dashboard.md), for the branch's staff
// (vous): which of its two views a role reads, and what « À traiter » lists from the branch's counts,
// in the spec's order (KD11): the pickups, what to check, then the requests. A count is listed only
// above zero and only for a right held now (T20), so a copy kept from before a role changed never
// shows more than the role allows. The screens only draw what these give.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { ShopCounts } from "../api/dashboard.ts";
import { tp } from "../copy/index.ts";
import { grouped } from "./catalogWords.ts";
import type { Said } from "./counterWords.ts";
import { hasCapability } from "./words.ts";

/** What needs the branch's attention, in the order « À traiter » lists it. */
export type TodoKind = "pickups" | "held" | "stock" | "leads" | "offers";

const TODOS: readonly { kind: TodoKind; needs: string }[] = [
  { kind: "pickups", needs: "confirm_pickups" },
  { kind: "held", needs: "confirm_pickups" },
  { kind: "stock", needs: "adjust_stock" },
  { kind: "leads", needs: "answer_requests" },
  { kind: "offers", needs: "answer_requests" },
];

export type Todo = { kind: TodoKind; label: string; spoken: string };

/** « Retraits en attente · 2 », one line for each count above zero. */
export const todosOf = (counts: ShopCounts, capabilities: readonly string[]): Todo[] =>
  TODOS.flatMap(({ kind, needs }) => {
    const count = counts[kind];
    if (!count || !hasCapability(capabilities, needs)) return [];
    const words = { label: tp(`home.todos.${kind}`), count: grouped(count) };
    return [{ kind, label: tp("home.todoLine", words), spoken: tp("home.todoSpoken", words) }];
  });

/** Whether a count for a right held now isn't in this copy: one kept from before the right was given.
 * Nothing can be said of it, and never that nothing waits. */
export const someUnread = (counts: ShopCounts, capabilities: readonly string[]) =>
  TODOS.some(({ kind, needs }) => counts[kind] === null && hasCapability(capabilities, needs));

/** M04's two views, and the one for a role with nothing of the branch's day to act on (Finance):
 * - "counter": F01, for someone whose only task there is the counter (Caisse);
 * - "dashboard": F19 and F12, for anyone with the requests or the stock, with the counter or not. */
export type HomeView = "counter" | "dashboard" | "none";

export function homeViewOf(capabilities: readonly string[]): HomeView {
  if (TODOS.some(({ needs }) => needs !== "confirm_pickups" && hasCapability(capabilities, needs))) return "dashboard";
  return hasCapability(capabilities, "confirm_pickups") ? "counter" : "none";
}

/** Whether F12's line (« Vos retraits, exceptions et demandes sans réponse apparaîtront ici. ») is true
 * for this person: only for someone who will see all three there. */
export const readsEverything = (capabilities: readonly string[]) =>
  TODOS.every(({ needs }) => hasCapability(capabilities, needs));

/** F12's « Dernière actualisation · 2 décembre à 08:40 », by the server's time (T1, T4). */
export const countsReadAt = (serverTime: string): Said => ({
  text: tp("stopped.lastRefresh", { when: formatDateTime(serverTime, { now: serverTime }) }),
  spoken: tp("stopped.lastRefresh", { when: formatFullDateTime(serverTime) }),
});
