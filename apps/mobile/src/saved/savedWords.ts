// Favoris and « Mes économies » in the buyer's words (tu), as handoff 6 draws B26 and B27, its differences in
// docs/design/handoff-6/check.md (Stage 3, slice 9; docs/plans/stage-3-favourites-savings.md). The screens only
// draw what these give.
// - A favourite says what it is now, by the server's clock: a pack's line is B10's (T2), a shop says when it
//   welcomes nobody for now.
// - A saving names its reference: the lowest price another merchant had confirmed in the buyer's zones when they
//   reserved, whose, where and when (D11; FQ109). Without one, the purchase says so and proves nothing.
// - Money given back since is said once, in a confirmed refund's own words (A13, T34). It's never a saving, and nothing
//   here adds or takes away: the server's sums are already right (T45).
import {
  formatAmount,
  formatConfirmedAt,
  formatDateTime,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import { nameOf, type Favourite, type Saving } from "../api/saved.ts";
import { tb } from "../copy/index.ts";
import { packViewOf } from "../daily/dayWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";

export type FavouriteView = {
  /** What's kept, by `nameOf` (src/api/saved.ts). */
  key: string;
  type: Favourite["type"];
  id: string;
  title: string;
  /** What tells a pack from another of the same name; empty for most. */
  detail: string;
  /** « 3 boutiques · dès 14 000 F », « Aucun prix récent »; null for a shop as usual. */
  line: string | null;
  spoken: string;
  /** False once removed here: its heart puts it back. */
  kept: boolean;
};

/** `noneKnown`: whether « Aucun prix récent » can be said from this read (src/daily/read.ts). */
export function favouriteViewOf(one: Favourite, now: number, noneKnown: boolean): FavouriteView {
  const same = { key: nameOf(one), type: one.type, id: one.id, kept: one.keptAs !== null };
  if (one.type === "shop") {
    const title = tb("daily.place", { shop: one.name, zone: one.zone });
    const line = one.closed ? tb("shop.standing.closed.title") : null;
    return { ...same, title, detail: "", line, spoken: [title, line].filter(Boolean).join(". ") };
  }
  const { title } = one.pack.entry;
  if (!one.followed) {
    const line = tb("ask.notFollowed");
    const detail = entryLine(one.pack.entry);
    return { ...same, title, detail, line, spoken: [title, detail, line].filter(Boolean).join(". ") };
  }
  const { detail, line, spoken } = packViewOf(one.pack, now, noneKnown);
  return { ...same, title, detail, line, spoken };
}

export type SavingView = {
  id: string;
  title: string;
  detail: string;
  /** « Payé 13 800 F CFA · Maison Awa · Gounghin », and the day it was collected. */
  paid: Said;
  day: Said;
  /** Null without a price to compare with. */
  reference: { shop: Said; when: Said } | null;
  /** « 500 F CFA économisés »; null when nothing was. */
  saved: Said | null;
  /** « 1 000 F CFA remboursés »; null when nothing was. */
  givenBack: Said | null;
  simulated: boolean;
};

/** « 3 décembre », the year only when it isn't this one. */
const dayOf = (at: string, now: string): Said => ({
  text: formatDateTime(at, { now }).split(" à ")[0] ?? "",
  spoken: formatFullDateTime(at),
});

/** `now`: the server's time of the answer. */
export function savingViewOf(one: Saving, now: string): SavingView {
  const { reference, quantity, givenBack } = one;
  const amounts = (say: (amount: string) => string, amount: number): Said => ({
    text: say(formatAmount(amount)),
    spoken: say(spokenAmount(amount)),
  });
  /** An amount at a shop, for how many units when there are several: both are told alike (T3, T4). */
  const at = (
    { shop, zone }: { shop: string; zone: string },
    whole: number,
    alone: "savings.paid" | "savings.at",
    several: "savings.paidFor" | "savings.atFor",
  ) => {
    const place = tb("daily.place", { shop, zone });
    return amounts(
      (amount) =>
        quantity === 1 ? tb(alone, { amount, shop: place }) : tb(several, { amount, shop: place, count: quantity }),
      whole,
    );
  };
  /** What the shop confirmed is one unit's price: for several, it's said beside their total (T3, T4). */
  const confirmed = (when: string, say: (amount: number) => string) =>
    reference && quantity > 1
      ? tb("savings.confirmedEach", { amount: say(reference.each), when })
      : tb("savings.confirmed", { when });
  return {
    id: one.id,
    title: one.entry.title,
    detail: entryLine(one.entry),
    paid: at(one, one.paid, "savings.paid", "savings.paidFor"),
    day: dayOf(one.collectedAt, now),
    reference: reference && {
      shop: at(reference, reference.total, "savings.at", "savings.atFor"),
      when: {
        text: confirmed(formatConfirmedAt(reference.confirmedAt, { now, start: false }), formatAmount),
        spoken: confirmed(tb("daily.on", { when: formatFullDateTime(reference.confirmedAt) }), spokenAmount),
      },
    },
    saved:
      reference && reference.saved > 0 ? amounts((amount) => tb("savings.saved", { amount }), reference.saved) : null,
    givenBack:
      givenBack === null ? null : amounts((amount) => tb("payments.refund.confirmed.amount", { amount }), givenBack),
    simulated: one.simulated,
  };
}

/** The total proved, over every purchase. */
export const totalOf = (total: number): Said => ({ text: formatAmount(total), spoken: spokenAmount(total) });
