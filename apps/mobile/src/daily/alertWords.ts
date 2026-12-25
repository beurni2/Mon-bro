// « Mes alertes » in the buyer's words (tu), as handoff 6 draws B25 (Stage 3, slice 8;
// docs/plans/stage-3-app-alerts.md). The screens only draw what these give.
// - An alert ends at its last instant by the server's clock, and so does the price that reached it, whatever
//   was read (T1, T2).
// - The alert's own facts (its target, its zones, its end) are said the same way on each, apart from the
//   price that reached it, which has its shop, its zone and its hour (T4; the check's D9).
// - « Ton prix cible est atteint » is said of a shop's fixed price only (ux §15): a campaign's comes with
//   Stage 6 (T28).
import {
  formatAmount,
  formatConfirmedAt,
  formatDateTime,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { AlertChange, PriceAlert, PriceAlerts } from "../api/alerts.ts";
import { zonesKey } from "../api/daily.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";
import { budgetOf, CURRENCY, MOST_BUDGET } from "../requests/terms.ts";
import { counts, priceViewOf, zonesText, type DayPriceView } from "./dayWords.ts";

/** Where an alert stands at the server's time (milliseconds). */
export const stateOf = ({ state, expiresAt }: Pick<PriceAlert, "state" | "expiresAt">, now: number) =>
  state !== "not_followed" && now >= Date.parse(expiresAt) ? "expired" : state;

/** The price that reaches it now, if it still counts. */
const reachedNow = (alert: PriceAlert, now: number) =>
  alert.reached && stateOf(alert, now) === "active" && counts(alert.reached, now) ? alert.reached : null;

/** How much of what was read has ended since: the page reads the server again (T2). */
export const endedOf = (alerts: readonly PriceAlert[], now: number) =>
  alerts.filter((one) => stateOf(one, now) !== one.state || (one.reached && !reachedNow(one, now))).length;
export const endsOf = (alerts: readonly PriceAlert[]) =>
  alerts.flatMap((one) => [one.expiresAt, one.reached?.expiresAt].filter((end) => end !== undefined));

/** « 1er janvier 2027 », the year only when it isn't this one; and the full date for a screen reader. */
const dayOf = (at: string, now: number): Said => ({
  text: formatDateTime(at, { now: new Date(now).toISOString() }).split(" à ")[0] ?? "",
  spoken: formatFullDateTime(at),
});

export type AlertView = {
  id: string;
  entry: BuyerEntry;
  title: string;
  /** What the title leaves out: its brand, what its card states; empty for most. */
  detail: string;
  /** « Prix cible · 13 500 F CFA ». */
  target: Said;
  /** « En pause », « Terminée le 1er janvier 2027 », « Le Prix du Jour ne suit plus ce produit. »; null while it
   * watches. */
  stands: Said | null;
  /** « Gounghin et Pissy · jusqu’au 1er janvier 2027 », its zones alone once it's over. */
  facts: Said;
  /** The price that reached it. */
  reached: DayPriceView | null;
  state: PriceAlert["state"];
};

export function alertViewOf(alert: PriceAlert, now: number): AlertView {
  const state = stateOf(alert, now);
  const same = (text: string): Said => ({ text, spoken: text });
  const zones = zonesText(alert.zones.map((zone) => zone.name));
  const end = dayOf(alert.expiresAt, now);
  const reached = reachedNow(alert, now);
  const stands: Record<PriceAlert["state"], Said | null> = {
    active: null,
    paused: same(tb("alerts.paused")),
    expired: { text: tb("alerts.over", { date: end.text }), spoken: tb("alerts.over", { date: end.spoken }) },
    not_followed: same(tb("ask.notFollowed")),
  };
  return {
    id: alert.id,
    entry: alert.entry,
    title: alert.entry.title,
    detail: entryLine(alert.entry),
    target: {
      text: tb("alerts.target", { amount: formatAmount(alert.target) }),
      spoken: tb("alerts.target", { amount: spokenAmount(alert.target) }),
    },
    stands: stands[state],
    facts:
      state === "active" || state === "paused"
        ? {
            text: tb("alerts.until", { zones, date: end.text }),
            spoken: tb("alerts.until", { zones, date: end.spoken }),
          }
        : same(zones),
    reached: reached ? priceViewOf(reached, now) : null,
    state,
  };
}

/** Recherches' line under « Mes alertes »: how many prices reached a target, since nothing else tells the
 * buyer before the store build's notifications (Stage 5); else how many alerts there are. */
export function alertsLine({ items }: Pick<PriceAlerts, "items">, now: number): string {
  const reached = items.filter((one) => reachedNow(one, now) !== null).length;
  if (reached > 0) return reached === 1 ? tb("alerts.reachedOne") : tb("alerts.reachedMany", { count: reached });
  return items.length === 1 ? tb("alerts.countOne") : tb("alerts.count", { count: items.length });
}

/** « Prix le plus bas confirmé aujourd’hui à 08:40 · 14 000 F CFA », under the field (D10: with its hour). */
export function lowestLine(price: { amount: number; confirmedAt: string } | null, now: number): Said {
  if (price === null) return { text: tb("daily.none"), spoken: tb("daily.none") };
  const when = formatConfirmedAt(price.confirmedAt, { now: new Date(now).toISOString(), start: false });
  return {
    text: tb("alerts.lowest", { when, amount: formatAmount(price.amount) }),
    spoken: tb("alerts.lowest", {
      when: tb("daily.on", { when: formatFullDateTime(price.confirmedAt) }),
      amount: spokenAmount(price.amount),
    }),
  };
}

/** The target typed, whole francs from 1 to the contract's most (T32), or why it can't be one. */
export function targetOf(typed: string): { amount: number } | { error: string } {
  const amount = budgetOf(typed);
  if (amount === null) return { error: tb("compose.budgetWhole", { currency: CURRENCY }) };
  if (amount === 0) return { error: tb("compose.budgetZero") };
  if (amount > MOST_BUDGET) return { error: tb("compose.budgetTooBig", { amount: formatAmount(MOST_BUDGET) }) };
  return { amount };
}

/** Whether an alert reads as a change asked for it: what a lost answer, or a newer version, comes to (T54). */
export function isAsAsked(before: PriceAlert, change: AlertChange, read: PriceAlert, now: number): boolean {
  const state = stateOf(read, now);
  return (
    read.version > before.version &&
    (change.target === undefined || read.target === change.target) &&
    (change.zones === undefined || zonesKey(read.zones.map((zone) => zone.id)) === change.zones) &&
    (change.paused === undefined || state === (change.paused ? "paused" : "active")) &&
    (!change.renew || (state === "active" && Date.parse(read.expiresAt) > Date.parse(before.expiresAt)))
  );
}
