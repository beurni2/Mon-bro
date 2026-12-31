// What M13's third page says of a plan before it's published (Stage 6, slice 7; ux §16; spec §10.2; T28, T31, T38, T39,
// T48; docs/plans/stage-6-app-editor.md): « Voici ce que l'acheteur verra. », then what a piece brings the shop at the
// lowest price. Every sum and every date is the server's own reading of the terms, never the fields'.
import { formatAmount, formatDateTime, formatDay, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { PlanCheck, PlanEdition, PublishedPlan } from "../api/branchPlans.ts";
import { tp } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { grouped } from "./catalogWords.ts";
import { francsOf } from "./offerWords.ts";
import { termsOf, type PlanFields } from "./planForm.ts";
import { cardLine, conditionWord } from "./productWords.ts";

export type EditionView = {
  /** « Fin du plan · 4 décembre à 18 h »: as the server took what was typed. */
  end: { label: string; when: Said };
  /** « Retrait du 5 décembre au 11 décembre à 18 h »: the hour is the shop's closing one that day (FQ133). */
  pickup: string;
  title: string;
  exact: string;
  condition: string;
  /** « Prix de départ »: crossed out, as buyers see it. */
  start: Said | null;
  range: Said;
  upfront: { label: string; amount: Said };
  fees: { label: string; amount: Said } | null;
  count: string;
  /** It goes ahead from its first piece (ADR-098). */
  atOnce: string;
  cancel: string;
  yields: Said;
};

/** One sum, to read and to hear. */
export const sum = (francs: number): Said => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });

/** A sentence with its sums, to read and to hear. */
const said = (words: (amount: (francs: number) => string, way: keyof Said) => string): Said => ({
  text: words(formatAmount, "text"),
  spoken: words(spokenAmount, "spoken"),
});

const endOf = (closesAt: string, now: string) => ({
  label: tp("plans.publish.end"),
  when: { text: formatDateTime(closesAt, { now }), spoken: formatFullDateTime(closesAt) },
});

/** What buyers read of its prices: « 14 000 F CFA au maximum. Peut encore baisser à 12 500 F CFA. » */
const pricesSaid = (highest: number, lowest: number): Said =>
  said((amount) => tp("plans.publish.range", { highest: amount(highest), lowest: amount(lowest) }));

/** `account`: « Réseau A · numéro se terminant par 42 », for whoever may read it; null for the others (FQ129). */
export function editionView(
  edition: PlanEdition,
  { card, condition, account, now }: Pick<PlanCheck, "card" | "condition"> & { account: Said | null; now: string },
): EditionView {
  const { start, highest, lowest, upfront, each, places, warrantyMonths, online, counter } = edition;
  const several = each > 1;
  const word = conditionWord(condition);
  const to = (way: keyof Said) =>
    account === null ? tp("plans.publish.toShop") : tp("plans.publish.toAccount", { account: account[way] });
  return {
    end: endOf(edition.closesAt, now),
    pickup: tp("plans.publish.pickup", {
      from: formatDay(edition.pickup.from, { now }),
      until: formatDateTime(edition.pickup.until, { now }),
    }),
    title: card.title,
    exact: cardLine(card),
    condition:
      warrantyMonths > 0
        ? tp("plans.publish.warranty", { condition: word, months: tp("leads.months", { count: warrantyMonths }) })
        : tp("plans.publish.noWarranty", { condition: word }),
    start: start === null ? null : sum(start),
    range: pricesSaid(highest, lowest),
    upfront: {
      label:
        upfront.kind === "deposit"
          ? tp(several ? "plans.publish.depositEach" : "plans.publish.deposit")
          : tp(several ? "plans.publish.fullEach" : "plans.publish.full"),
      amount: sum(upfront.amount),
    },
    fees:
      upfront.fees > 0
        ? { label: tp(several ? "plans.publish.feesOnce" : "plans.publish.fees"), amount: sum(upfront.fees) }
        : null,
    count: tp(several ? "plans.publish.count" : "plans.publish.countOne", {
      each: grouped(each),
      places: grouped(places),
    }),
    atOnce: tp("plans.publish.atOnce"),
    cancel:
      edition.cancelBefore === edition.closesAt
        ? tp("plans.publish.cancel")
        : tp("plans.publish.cancelUntil", { when: formatDateTime(edition.cancelBefore, { now }) }),
    yields: said((amount, way) =>
      counter === 0
        ? tp("plans.publish.yieldFull", { price: amount(lowest), to: to(way) })
        : tp("plans.publish.yield", {
            price: amount(lowest),
            online: amount(online),
            counter: amount(counter),
            to: to(way),
          }),
    ),
  };
}

/** A plan sent, whose publication isn't known: which one, from what the phone kept of it (T54). */
export type HeldView = {
  title: string;
  range: Said | null;
  places: string;
  /** One sent before a plan had none (ADR-098): it goes again with it. */
  minimum: string | null;
  end: EditionView["end"] | null;
};

export function heldView(fields: PlanFields, title: string, now: string): HeldView {
  const { places, minimum, closes_at } = termsOf(fields, { from: fields.pickupFrom, until: fields.pickupUntil });
  const highest = francsOf(fields.rows[0]?.price ?? "");
  const lowest = francsOf(fields.rows.at(-1)?.price ?? "");
  return {
    title,
    range: highest && lowest ? pricesSaid(highest, lowest) : null,
    places: tp("plans.publish.pieces", { places: grouped(places ?? 0) }),
    minimum: minimum !== undefined && minimum > 1 ? tp("plans.own.minimum", { count: grouped(minimum) }) : null,
    end: closes_at ? endOf(closes_at, now) : null,
  };
}

export type PublishedView = { title: string; places: string; until: Said };

export const publishedView = ({ title, places, closesAt, serverTime }: PublishedPlan): PublishedView => ({
  title,
  places: tp("plans.published.places", { places: grouped(places) }),
  until: {
    text: tp("plans.published.until", { when: formatDateTime(closesAt, { now: serverTime }) }),
    spoken: tp("plans.published.until", { when: formatFullDateTime(closesAt) }),
  },
});
