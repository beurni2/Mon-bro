// M09 · Prix demandés in words (vous), as handoff 6 draws them (Stage 3, slice 6; spec §6; T1, T2, T10, T11;
// docs/plans/stage-3-answer-price.md): who still waits for a price, whose answer holds and whose turn it is,
// all by the server's time; the screens only draw what these give.
// - A buyer is « Client 1 », their place among those who ask, and when they asked: never anything else of
//   them (T8, FQ48).
// - An answer's amount is only ever said beside that client's place; the price for everyone is said apart.
import {
  formatAmount,
  formatConfirmedAt,
  formatDateTime,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { AskedPack, Asker, GivenAnswer } from "../api/branch-inquiries.ts";
import type { OwnPrice } from "../api/prices.ts";
import { tp } from "../copy/index.ts";
import type { PhotoView } from "../screens/Products.tsx";
import { grouped } from "./catalogWords.ts";
import { priceStateOf, untilWords } from "./priceWords.ts";
import { cardLine } from "./productWords.ts";

/** A line as a screen shows it and as a screen reader hears it. */
type Said = { text: string; spoken: string };

const at = (now: number) => new Date(now).toISOString();

/** The branch's answer a buyer reads now; null with none, one taken back or one past its last instant. */
export const heldBy = (asker: Asker, now: number): GivenAnswer | null =>
  asker.answer?.held === true && now < Date.parse(asker.answer.expiresAt) ? asker.answer : null;
/** Whether the branch may still answer them, and hasn't. */
const waits = (asker: Asker, now: number) => now < Date.parse(asker.expiresAt) && heldBy(asker, now) === null;

const byTurn = (a: Asker, b: Asker) =>
  Date.parse(a.askedAt) - Date.parse(b.askedAt) || (a.id < b.id ? -1 : Number(a.id > b.id));

/** Those who wait for a price, the first who asked first. */
export const waitingOf = (pack: AskedPack, now: number) => pack.askers.filter((one) => waits(one, now)).sort(byTurn);
/** Those the branch's answer still holds for, in the same order. */
export const answeredOf = (pack: AskedPack, now: number) =>
  pack.askers.filter((one) => heldBy(one, now) !== null).sort(byTurn);

/** In the order the page turns to them: a buyer whose answer the shop took back comes after those it never
 * answered. */
export const turnsOf = (pack: AskedPack, now: number) => {
  const waiting = waitingOf(pack, now);
  return [...waiting.filter((one) => !one.answer), ...waiting.filter((one) => one.answer)];
};

/** The row but for some of its buyers, who no longer count. */
export function without(pack: AskedPack, ids: ReadonlySet<string>): AskedPack {
  const askers = pack.askers.filter((one) => !ids.has(one.id));
  return { ...pack, askers, count: pack.count - (pack.askers.length - askers.length) };
}

/** « Client 1 sur 2 »: a buyer's place among those who wait or hold an answer. The row gives fifty at most;
 * the others count too. */
export function placeOf(pack: AskedPack, id: string, now: number): { number: number; count: number } {
  const all = [...waitingOf(pack, now), ...answeredOf(pack, now)].sort(byTurn);
  return { number: all.findIndex((one) => one.id === id) + 1, count: all.length + pack.count - pack.askers.length };
}

/** Every instant at which something said here ends. */
export const endsOf = (packs: readonly AskedPack[]): string[] =>
  packs.flatMap(({ askers, price }) => [
    ...askers.flatMap((one) => [one.expiresAt, ...(one.answer ? [one.answer.expiresAt] : [])]),
    ...(price.last ? [price.last.expiresAt] : []),
  ]);

export type AskedRow = {
  /** The pack's variant. */
  id: string;
  title: string;
  /** What tells it from another row of the same title (T4). */
  detail: string | null;
  /** « 2 clients demandent ce prix », or once each is answered « Réponse envoyée ». */
  line: string;
  /** « Jusqu’au 4 décembre à 10 h », while somebody waits. */
  until: string | null;
  /** The last instant the first of those who wait can be answered; null once none waits. */
  endsAt: string | null;
  /** The catalog's photo of the product. */
  photo: PhotoView;
  spoken: string;
};

/** A row a pack, in the server's order; one that nobody waits for and no answer holds for says nothing. */
export function askedRowsOf(packs: readonly AskedPack[], now: number): AskedRow[] {
  const titles = packs.map((one) => one.variant.title);
  return packs.flatMap((pack) => {
    const { id, title } = pack.variant;
    const [first, ...others] = waitingOf(pack, now);
    const answered = answeredOf(pack, now).length;
    if (!first && answered === 0) return [];
    const detail = titles.filter((one) => one === title).length > 1 ? cardLine(pack.variant) : "";
    const waiting = 1 + others.length + pack.moreWaiting;
    const line = first
      ? tp(waiting === 1 ? "asked.clientsOne" : "asked.clients", { count: grouped(waiting) })
      : tp(answered === 1 ? "asked.answeredOne" : "asked.answered", { count: grouped(answered) });
    const until = first ? tp("asked.until", { date: formatDateTime(first.expiresAt, { now: at(now) }) }) : null;
    const ends = first ? tp("asked.until", { date: formatFullDateTime(first.expiresAt) }) : null;
    return [
      {
        id,
        title,
        detail: detail === "" ? null : detail,
        line,
        until,
        endsAt: first?.expiresAt ?? null,
        photo: pack.variant.image ?? null,
        spoken: [title, detail, line, ends].filter(Boolean).join(". "),
      },
    ];
  });
}

/** « Client 1 sur 2 · demandé aujourd’hui à 10 h »; when they asked alone, with one buyer. */
export function askerLineOf(pack: AskedPack, asker: Asker, now: number): Said {
  const { number, count } = placeOf(pack, asker.id, now);
  const when = formatConfirmedAt(asker.askedAt, { now: at(now), start: false });
  const full = formatFullDateTime(asker.askedAt);
  if (count === 1) return { text: tp("asked.one", { when }), spoken: tp("asked.oneSpoken", { when: full }) };
  const place = { number: grouped(number), count: grouped(count) };
  return {
    text: tp("asked.place", { ...place, when }),
    spoken: tp("asked.placeSpoken", { ...place, when: full }),
  };
}

/** « Réponse envoyée à ce client · 13 800 F CFA ». */
export const sentLineOf = (answer: GivenAnswer): Said => ({
  text: tp("asked.sent", { amount: formatAmount(answer.amount) }),
  spoken: tp("asked.sent", { amount: spokenAmount(answer.amount) }),
});

/** An answer that holds, among « Vos réponses ». */
export type MineRow = {
  /** The buyer's request it answers. */
  id: string;
  /** « Client 1 ». */
  title: string;
  /** « 13 800 F CFA · visible jusqu’à demain à 10:30 ». */
  line: string;
  spoken: string;
  /** What « Retirer » takes back, for a screen reader. */
  takeBack: string;
};

/** The answers that hold but for one, shown apart. */
export const minesOf = (pack: AskedPack, but: string | null, now: number): MineRow[] =>
  answeredOf(pack, now).flatMap((one) => {
    const answer = heldBy(one, now);
    if (answer === null || one.id === but) return [];
    const number = grouped(placeOf(pack, one.id, now).number);
    const title = tp("asked.client", { number });
    const amount = spokenAmount(answer.amount);
    return [
      {
        id: one.id,
        title,
        line: [formatAmount(answer.amount), untilWords(answer.expiresAt, now)].join(" · "),
        spoken: [title, amount, tp("asked.untilSpoken", { when: formatFullDateTime(answer.expiresAt) })].join(", "),
        takeBack: tp("asked.takeBackOf", { number, amount }),
      },
    ];
  });

/** Another price was confirmed while this one was being typed: which, or only that it changed. */
export function changedPriceOf(price: OwnPrice): { words: string; spoken: string } {
  const amount = price.last?.availability === "in_stock" ? price.last.amount : undefined;
  const say = (shown?: string) =>
    shown === undefined ? tp("asked.errors.publishChanged") : tp("asked.errors.publishOther", { amount: shown });
  return amount === undefined
    ? { words: say(), spoken: say() }
    : { words: say(formatAmount(amount)), spoken: say(spokenAmount(amount)) };
}

/** Where the shop's price for everyone stands, beside its private answers: what buyers read now; whether
 * publishing one would show it to them; one confirmed that they don't see, and why (out of stock in Mes
 * produits, or no free unit); or nothing, with none confirmed and that to settle in Boutique first. */
export function retailOf(price: OwnPrice, now: number): { shown: Said } | "publish" | null {
  const state = priceStateOf(price, now);
  if (state === "inProducts" || state === "noUnit") {
    if (price.last === undefined || now >= Date.parse(price.last.expiresAt)) return null;
    const { amount } = price.last;
    const words = state === "noUnit" ? "asked.retailNoUnit" : "asked.retailOut";
    return {
      shown: { text: tp(words, { amount: formatAmount(amount) }), spoken: tp(words, { amount: spokenAmount(amount) }) },
    };
  }
  if (state !== "shown" || price.last === undefined) return "publish";
  const { amount, expiresAt } = price.last;
  return {
    shown: {
      text: tp("asked.retail", { amount: formatAmount(amount), until: untilWords(expiresAt, now) }),
      spoken: tp("asked.retail", {
        amount: spokenAmount(amount),
        until: tp("asked.untilSpoken", { when: formatFullDateTime(expiresAt) }),
      }),
    },
  };
}
