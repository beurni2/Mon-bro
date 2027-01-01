// M08 · Confirmer mes prix in words (spec §6; cat §9.2; handoff 6's M08; docs/plans/stage-3-shop-prices.md):
// where each line stands at the server's time, what it says, and which lines may be ticked. The
// screen only draws what these give.
// - A price counts from its confirmation to its last instant, 24 hours later, whatever the copy on the
//   phone says (T2): the server's answer, or the clock, whichever ends it first.
// - A line is ticked only when confirming it again is all there is to do: the last price said in stock,
//   passed or not. One said unavailable, one never priced, one Mon Bro withdrew and one out of stock in
//   Mes produits are each settled on their own line (ux §16, "Treat unavailable variants separately"),
//   so a box ticked as the page opens never puts them back on sale.
// - A price of more than seven days is never ticked for the shop, and one that ended before today says since when: the
//   shop ticks it once it has checked it (the founder, 1 January 2027; FQ172).
import {
  formatAmount,
  formatConfirmedAt,
  formatDateTime,
  formatDay,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import { MOST_CONFIRMED, type OwnPrice, type PriceChange } from "../api/prices.ts";
import type { HiddenReason, PriceSaid } from "../api/priceSaid.ts";
import { tp } from "../copy/index.ts";
import type { PhotoView } from "../screens/Products.tsx";
import { grouped } from "./catalogWords.ts";
import { cardLine } from "./productWords.ts";

/** Where a line stands, the first that applies. */
export type PriceState =
  /** Mes produits says it's out of stock: changed there. */
  | "inProducts"
  | "never"
  /** Said here, for this list alone. */
  | "unavailable"
  | "withdrawn"
  | "expired"
  /** Confirmed, and the counted stock has no free unit. */
  | "noUnit"
  /** Buyers see it. */
  | "shown";

/** `now`: the server's time, in milliseconds (`useServerNow`). */
export function priceStateOf(price: PriceSaid, now: number): PriceState {
  if (price.reason === "product_unavailable") return "inProducts";
  if (price.last === undefined) return "never";
  if (price.last.availability === "unavailable") return "unavailable";
  if (price.withdrawn !== undefined) return "withdrawn";
  if (price.reason === "expired" || now >= Date.parse(price.last.expiresAt)) return "expired";
  if (price.reason === "no_free_unit") return "noUnit";
  return "shown";
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after its confirmation a price is still ticked as the page opens. */
const FRESH_MS = 7 * DAY_MS;
/** One confirmed more than seven days ago. It ended 24 hours after its confirmation (T2), which is all the list says. */
const isOld = (price: PriceSaid, now: number) =>
  price.last !== undefined && now - (Date.parse(price.last.expiresAt) - DAY_MS) > FRESH_MS;

const TICKED: readonly PriceState[] = ["expired", "noUnit", "shown"];
export const mayTick = (state: PriceState) => TICKED.includes(state);

/** What's done on the line itself: its price given or changed here, its availability in Mes produits there. */
export const wayOf = (state: PriceState) => (state === "inProducts" ? "products" : state === "never" ? "add" : "edit");

/** What a shop does first comes first: the prices to confirm again or to correct, those buyers see, the
 * soonest over first, those too old to be ticked for it, those out of stock, then those never given; each by the server's
 * order. So what's ticked as the page opens is at its top. */
const RANK: Record<PriceState, number> = {
  withdrawn: 0,
  expired: 0,
  noUnit: 1,
  shown: 1,
  unavailable: 3,
  inProducts: 3,
  never: 4,
};
const OLD = 2;
export const byNeed = (prices: readonly OwnPrice[], now: number): string[] =>
  prices
    .map((price, index) => {
      const state = priceStateOf(price, now);
      const rank = state === "expired" && isOld(price, now) ? OLD : RANK[state];
      return { id: price.variant.id, rank, end: rank === 1 ? Date.parse(price.last?.expiresAt ?? "") : 0, index };
    })
    .sort((a, b) => a.rank - b.rank || a.end - b.end || a.index - b.index)
    .map((one) => one.id);

const at = (now: number) => new Date(now).toISOString();
const inSentence = (one: string, now: number) => formatConfirmedAt(one, { now: at(now), start: false });

/** « jusqu’à aujourd’hui à 18 h », « jusqu’à demain à 08:10 »: a price ends within 24 hours, so a later
 * day is said by its date. */
export function untilWords(end: string, now: number): string {
  if (sameDay(end, now)) return tp("prices.until", { when: inSentence(end, now) });
  const date = formatDateTime(end, { now: at(now) });
  if (!sameDay(end, now + DAY_MS)) return tp("prices.untilDate", { when: date });
  return tp("prices.untilTomorrow", { time: date.slice(date.lastIndexOf("à ") + 2) });
}
/** The branch's day (`formatConfirmedAt`'s own reading of it). */
const sameDay = (one: string, now: number) =>
  formatConfirmedAt(one, { now: at(now), start: true }) !== formatDateTime(one, { now: at(now) });
export const sameBranchDay = (one: number, now: number) => sameDay(at(one), now);

export type PriceLine = {
  id: string;
  photo: PhotoView;
  title: string;
  /** The pack: its card's line (T4). */
  detail?: string | undefined;
  /** « 14 000 F CFA », « Aucun prix ». */
  price: string;
  /** Why buyers don't see it; none for a price that's only to confirm again, nor for one never given. */
  says?: string | undefined;
  /** What Mon Bro withdrew stands out. */
  critical?: boolean | undefined;
  /** The whole line, for a screen reader. */
  spoken: string;
  state: PriceState;
};

/** `hidden`: none of the branch's prices reaches buyers, so no line says until when they see it. */
export function priceLineOf(price: OwnPrice, now: number, hidden = false): PriceLine {
  const state = priceStateOf(price, now);
  const title = price.variant.title;
  const detail = cardLine({ ...price.variant });
  const amount = price.last === undefined ? tp("prices.none") : formatAmount(price.last.amount);
  const says = saysOf(price, state, hidden, now);
  return {
    id: price.variant.id,
    photo: price.variant.image ?? null,
    title,
    ...(detail === "" ? {} : { detail }),
    price: amount,
    ...(says?.text ? { says: says.text } : {}),
    ...(state === "withdrawn" ? { critical: true } : {}),
    spoken: [title, detail, price.last === undefined ? amount : spokenAmount(price.last.amount), says?.spoken]
      .filter(Boolean)
      .join(", "),
    state,
  };
}

function saysOf(price: OwnPrice, state: PriceState, hidden: boolean, now: number) {
  const same = (text: string) => ({ text, spoken: text });
  const end = price.last?.expiresAt ?? "";
  switch (state) {
    case "never":
      return null;
    case "inProducts":
      return same(tp(price.last === undefined ? "prices.notInProducts" : "prices.inProducts"));
    case "unavailable":
      return same(tp("prices.unavailable"));
    case "withdrawn":
      return same(tp(`prices.withdrawn.${price.withdrawn ?? "different_amount"}`));
    case "noUnit":
      return same(tp("prices.noUnit"));
    case "expired":
      return hidden
        ? same(tp("prices.inStock"))
        : {
            // One of yesterday and one of weeks ago aren't the same to confirm.
            text:
              end !== "" && sameDay(end, now)
                ? tp("prices.expired")
                : tp("prices.expiredSince", { day: formatDay(end, { now: at(now) }) }),
            spoken: tp("prices.expiredSpoken", { when: formatFullDateTime(end) }),
          };
    case "shown":
      return hidden
        ? same(tp("prices.inStock"))
        : { text: null, spoken: tp("prices.untilSpoken", { when: formatFullDateTime(end) }) };
  }
}

/** The lines ticked as the page opens (ADR-108), each at its version: all that confirming again settles, those to see to
 * first, but for a price of more than seven days (FQ172), unless the shop ticked it itself (`ticks`), and for what was
 * unticked or confirmed today at that version (`decided`). */
export function preselected(
  prices: readonly OwnPrice[],
  decided: ReadonlyMap<string, number>,
  now: number,
  ticks: ReadonlyMap<string, number> = new Map(),
): ReadonlyMap<string, number> {
  const open = new Map(
    prices
      .filter(
        (one) =>
          mayTick(priceStateOf(one, now)) &&
          (!isOld(one, now) || ticks.get(one.variant.id) === one.version) &&
          decided.get(one.variant.id) !== one.version,
      )
      .map((one) => [one.variant.id, one]),
  );
  return new Map(
    byNeed([...open.values()], now)
      .slice(0, MOST_CONFIRMED)
      .map((id) => [id, open.get(id)?.version ?? 0]),
  );
}

/** Why buyers see none of the branch's prices, in a title. */
export const hiddenTitle = (reason: HiddenReason) => tp(`prices.hidden.${reason}`);

/** « Confirmer les 2 prix », « Confirmer ce prix ». */
export const confirmWord = (count: number) =>
  count === 0
    ? tp("prices.confirm")
    : count === 1
      ? tp("prices.confirmOne")
      : tp("prices.confirmMany", { count: grouped(count) });

const counted = (
  one: "prices.doneOne" | "prices.leftOne",
  many: "prices.doneMany" | "prices.leftMany",
  count: number,
) => tp(count === 1 ? one : many, { count: grouped(count) });

/** What a confirmation did: « 2 prix confirmés. 1 prix reste à vérifier. » (ux §16), then what left the
 * list. */
export function resultWords(done: number, toCheck: number, gone: readonly string[]): string {
  return [
    done > 0 ? counted("prices.doneOne", "prices.doneMany", done) : null,
    toCheck > 0 ? counted("prices.leftOne", "prices.leftMany", toCheck) : null,
    ...gone.map((title) => tp("prices.gone", { title })),
  ]
    .filter(Boolean)
    .join(" ");
}

/** The line as it's sent: in stock at its last amount, unchanged (T2). */
export const sameAgain = (price: OwnPrice): PriceChange => ({
  availability: "in_stock",
  variant_id: price.variant.id,
  expected_version: price.version,
  amount_xof: price.last?.amount ?? 0,
});
