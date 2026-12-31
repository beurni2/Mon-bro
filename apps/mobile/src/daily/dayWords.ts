// Le Prix du Jour in the buyer's words (tu), as handoff 6 draws B10 and B11 (Stage 3, slice 4a;
// docs/plans/stage-3-app-compare.md). The screens only draw what these give.
// - A price counts to its last instant and not at it, whatever the copy on the phone says (T2): what's
//   past leaves the list, the count and the range together, at the server's time.
// - Every amount names its shop, its zone and when it was confirmed (T4). « dès 14 000 F » stands for
//   several shops: their page has their names and hours.
// - Nothing says these are the city's prices: they're those of the shops counted (cat §9.1).
import {
  formatAmount,
  formatAmountShort,
  formatConfirmedAt,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { DayComparison, DayPack, DayPrice } from "../api/daily.ts";
import type { BuyerEntry } from "../api/requests.ts";
import type { FrontProduct } from "../api/storefront.ts";
import { tb } from "../copy/index.ts";
import { folded } from "../prefs/search.ts";
import { grouped } from "../pro/catalogWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";

/** The most zones named one by one. */
const MOST_NAMED = 4;

/** « Gounghin et Pissy »; past four, the first three and how many others. */
export function zonesText(names: readonly string[]): string {
  if (names.length > MOST_NAMED)
    return tb("daily.zonesMore", { zones: names.slice(0, 3).join(", "), count: names.length - 3 });
  const last = names.at(-1) ?? "";
  return names.length < 2 ? last : tb("daily.zonesLast", { zones: names.slice(0, -1).join(", "), last });
}

/** Whether a price still counts at the server's time (milliseconds). */
export const counts = (price: Pick<DayPrice, "expiresAt">, now: number) => now < Date.parse(price.expiresAt);

export const shopsWords = (count: number) => (count === 1 ? tb("daily.shopsOne") : tb("daily.shops", { count }));

export type DayPackView = {
  id: string;
  entry: BuyerEntry;
  /** What the title leaves out: its brand, what its card states; empty for most. */
  detail: string;
  /** « 3 boutiques · dès 14 000 F », « Aucun prix récent ». */
  line: string;
  spoken: string;
};

/** Whether a count of shops is still the server's: the first of the prices it counts hasn't ended (T2). */
export const countHolds = ({ shopsUntil }: { shopsUntil?: string }, now: number) =>
  shopsUntil === undefined || now < Date.parse(shopsUntil);

/** What the pages of prices read again for: how many of these packs say less than the server did, their
 * lowest price or their count past its last instant. */
export const pastOf = (packs: readonly DayPack[], now: number) =>
  packs.filter((one) => one.lowest && (!counts(one.lowest, now) || !countHolds(one, now))).length;
/** Every instant at which something they say ends. */
export const endsOfPacks = (packs: readonly DayPack[]) =>
  packs.flatMap((one) => [one.lowest?.expiresAt, one.shopsUntil].filter((end) => end !== undefined));

/** A pack's line in the list. Its lowest price past its last instant, the next one isn't known until
 * the list is read again: no amount is said. A count no longer known, the lowest price stands alone. Nor is « Aucun prix récent » from an old copy (`noneKnown`,
 * src/daily/read.ts). */
function pricesLine(pack: DayPack, now: number, noneKnown: boolean): Said {
  const { shops, lowest } = pack;
  const same = (text: string) => ({ text, spoken: text });
  if (lowest === null) return same(tb(noneKnown ? "daily.none" : "daily.outdated"));
  if (!counts(lowest, now)) return same(tb("daily.outdated"));
  if (shops > 1 && !countHolds(pack, now))
    return {
      text: tb("daily.packLowest", { amount: formatAmountShort(lowest.amount) }),
      spoken: tb("daily.packLowest", { amount: spokenAmount(lowest.amount) }),
    };
  const words = shops === 1 ? "daily.packOne" : "daily.packFrom";
  return {
    text: tb(words, { shops: shopsWords(shops), amount: formatAmountShort(lowest.amount) }),
    spoken: tb(words, { shops: shopsWords(shops), amount: spokenAmount(lowest.amount) }),
  };
}

export function packViewOf(pack: DayPack, now: number, noneKnown = true): DayPackView {
  const detail = entryLine(pack.entry);
  const line = pricesLine(pack, now, noneKnown);
  return {
    id: pack.entry.id,
    entry: pack.entry,
    detail,
    line: line.text,
    spoken: [pack.entry.title, detail, line.spoken].filter(Boolean).join(". "),
  };
}

/** « aujourd’hui à 08:40 », and the full date for a screen reader (T4). */
export const confirmedWhen = (at: string, now: number): Said => ({
  text: formatConfirmedAt(at, { now: new Date(now).toISOString(), start: false }),
  spoken: tb("daily.on", { when: formatFullDateTime(at) }),
});

/** `confirmed`: when its lowest price was; `tile`: the same on its card, a price alone on its line (`shops` null when
 * their count is no longer known). Both null once that price has passed its last instant. `press`: what a press does, in
 * the price's place: « Demander le prix », of a shop's product without one (B31). */
export type HomePackView = DayPackView & {
  confirmed: string | null;
  tile: { price: string; confirmed: string; shops: string | null } | null;
  press?: string;
};

/** A pack on its card (B04, B10): its line, and when its lowest price was confirmed, since no shop is named beside
 * it. */
export function homePackViewOf(pack: DayPack, now: number, noneKnown = true): HomePackView {
  const view = packViewOf(pack, now, noneKnown);
  if (pack.lowest === null || !counts(pack.lowest, now)) return { ...view, confirmed: null, tile: null };
  const when = confirmedWhen(pack.lowest.confirmedAt, now);
  const words = pack.shops === 1 ? "daily.onlyConfirmed" : "daily.lowestConfirmed";
  const amount = formatAmountShort(pack.lowest.amount);
  return {
    ...view,
    confirmed: tb(words, { when: when.text }),
    tile: {
      price: pack.shops === 1 ? amount : tb("daily.packLowest", { amount }),
      confirmed: tb("daily.tileConfirmed", { when: when.text }),
      shops: pack.shops === 1 || countHolds(pack, now) ? shopsWords(pack.shops) : null,
    },
    spoken: `${view.spoken}. ${tb(words, { when: when.spoken })}`,
  };
}

const NUMBER = /[\d.,]/u;

/** Whether a word is in a text, a number being that number: « 5 » isn't in « 25 kg ». */
function holds(text: string, word: string): boolean {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const cut = (inside: string, beside: string | undefined) =>
      /\d/u.test(inside) && beside !== undefined && NUMBER.test(beside);
    if (!cut(word.charAt(0), text[at - 1]) && !cut(word.slice(-1), text[at + word.length])) return true;
  }
  return false;
}

/** Whether a pack answers every word, in any order, accents and case aside; « 25kg » finds « 25 kg ». */
function answers({ entry }: DayPack, words: readonly string[]): boolean {
  const said = folded([entry.title, entry.brand ?? "", ...entry.attributes.map((one) => one.display)].join(" "));
  const tight = said.replace(/ /gu, "");
  return words.every((word) => holds(said, word) || holds(tight, word));
}

/** The packs that answer what was typed. None but for its numbers (« riz 5 kg »): the product's other
 * formats, said as such (B10 / Format non suivi). */
export function findPacks(packs: readonly DayPack[], typed: string): { packs: DayPack[]; otherFormats: boolean } {
  const words = folded(typed).split(" ").filter(Boolean);
  const exact = packs.filter((pack) => answers(pack, words));
  const plain = words.filter((word) => !/\d/u.test(word));
  if (exact.length > 0 || plain.length === 0 || plain.length === words.length)
    return { packs: exact, otherFormats: false };
  const others = packs.filter((pack) => answers(pack, plain));
  return { packs: others, otherFormats: others.length > 0 };
}

export type DayPriceView = {
  id: string;
  publicId: string;
  /** « Alimentation Wend · Pissy ». */
  shop: string;
  amount: string;
  /** « En stock · confirmé aujourd’hui à 08:40 ». */
  says: string;
  spoken: string;
  /** « Réserver » in place of « Voir la boutique ». */
  reservable: boolean;
};

export type DayPricesView = {
  entry: BuyerEntry;
  detail: string;
  /** « 3 boutiques · 14 000 à 15 000 F CFA »; null with no price that counts. */
  summary: Said | null;
  prices: readonly DayPriceView[];
  /** « Les 100 prix les plus bas sont affichés. », when more shops have one. */
  capped: string | null;
  /** How many of the prices read have passed their last instant since. */
  over: number;
};

export const priceViewOf = (price: DayPrice, now: number): DayPriceView => {
  const shop = tb("daily.place", { shop: price.shop.name, zone: price.shop.zone });
  const when = confirmedWhen(price.confirmedAt, now);
  return {
    id: price.id,
    publicId: price.shop.publicId,
    shop,
    amount: formatAmount(price.amount),
    says: tb("daily.confirmed", { when: when.text }),
    spoken: [shop, spokenAmount(price.amount), tb("daily.confirmed", { when: when.spoken })].join(". "),
    reservable: price.reservable,
  };
};

/** The count and the range of the prices shown, those past the first hundred included while they are the
 * server's: from `shopsUntil` on, one of those not shown may have ended, and neither is known. */
export function pricesViewOf(comparison: DayComparison, now: number): DayPricesView {
  const { entry, prices } = comparison;
  const rows = prices.filter((one) => counts(one, now));
  const over = prices.length - rows.length;
  const [first] = rows;
  const further = comparison.shops > prices.length;
  const last = !further ? rows.at(-1)?.amount : countHolds(comparison, now) ? comparison.highest : null;
  let summary: Said | null = null;
  if (first && last != null) {
    const shops = shopsWords(comparison.shops - over);
    summary =
      first.amount === last
        ? {
            text: tb("daily.packOne", { shops, amount: formatAmount(last) }),
            spoken: tb("daily.packOne", { shops, amount: spokenAmount(last) }),
          }
        : {
            text: tb("daily.range", { shops, lowest: grouped(first.amount), highest: formatAmount(last) }),
            spoken: tb("daily.rangeSpoken", {
              shops,
              lowest: spokenAmount(first.amount),
              highest: spokenAmount(last),
            }),
          };
  }
  return {
    entry,
    detail: entryLine(entry),
    summary,
    prices: rows.map((one) => priceViewOf(one, now)),
    capped: rows.length > 0 && further ? tb("daily.lowestShown", { count: rows.length }) : null,
    over,
  };
}

/** What a shop sells, on its page (B31), in the server's order: a pack's card as Le Prix du Jour draws it, with this shop's
 * price alone and when it was confirmed (T4), those with a price that still counts first (T2); for the others, « Demander le
 * prix ». `id` is the pack's. */
export function shopProductsOf(products: readonly FrontProduct[], now: number): HomePackView[] {
  const views = products.map(({ entry, price }): HomePackView => {
    const detail = entryLine(entry);
    const card = { id: entry.id, entry, detail };
    const spoken = (words: string[]) => [entry.title, detail, ...words].filter(Boolean).join(". ");
    if (price === null || !counts(price, now)) {
      const ask = tb("shop.noPrice");
      return { ...card, line: "", confirmed: null, tile: null, press: ask, spoken: spoken([ask]) };
    }
    const when = confirmedWhen(price.confirmedAt, now);
    const confirmed = tb("daily.tileConfirmed", { when: when.text });
    return {
      ...card,
      line: formatAmount(price.amount),
      confirmed,
      tile: { price: formatAmountShort(price.amount), confirmed, shops: null },
      spoken: spoken([spokenAmount(price.amount), tb("daily.confirmed", { when: when.spoken })]),
    };
  });
  return [...views.filter((one) => one.tile), ...views.filter((one) => !one.tile)];
}
