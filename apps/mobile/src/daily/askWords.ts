// « Demander le prix » in the buyer's words (tu), as handoff 6 draws B12 and B08 (Stage 3, slice 5;
// docs/plans/stage-3-ask-price.md). The screens only draw what these give.
// - A private answer is said as one, with its shop, when it was given and until when it holds (T11; FQ110);
//   past its last instant it leaves, whatever was read (T2). A public price stands apart, as the shops' own.
// - What's asked says how many shops will read it and what they won't: never which (T73).
import {
  formatAmount,
  formatConfirmedAt,
  formatDateTime,
  formatFullDateTime,
  spokenAmount,
} from "@monbro/domain/format";

import type { Asked, AskedDetail, AskedSummary, PrivateAnswer } from "../api/inquiries.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { entryLine } from "../requests/termWords.ts";
import { counts, priceViewOf, shopsWords, zonesText, type DayPriceView } from "./dayWords.ts";

/** « à Pissy et à Patte d’Oie ». */
const atZones = (zones: readonly Named[]) => zonesText(zones.map(({ name }) => tb("ask.at", { zone: name })));

/** « Réponse privée de Maison Awa », « d’Alimentation Wend ». */
const answerOf = (shop: string) =>
  tb(/^[aeiou]/iu.test(shop.normalize("NFD")) ? "ask.answerOfVowel" : "ask.answerOf", { shop });

type Named = { id: string; name: string };

/** Whether the shops can still answer at the server's time (milliseconds). */
export const isOpen = (asked: Pick<Asked, "state" | "expiresAt">, now: number) =>
  asked.state === "open" && now < Date.parse(asked.expiresAt);

const untilOf = (words: "ask.until" | "ask.waiting", at: string, now: number): Said => ({
  text: tb(words, { date: formatDateTime(at, { now: new Date(now).toISOString() }) }),
  spoken: tb(words, { date: formatFullDateTime(at) }),
});

/** How many private answers hold now; null once one ended since the count, which only a new read makes again
 * (T2). */
export const answersNow = ({ answers, answersUntil }: Pick<AskedSummary, "answers" | "answersUntil">, now: number) =>
  answersUntil !== null && now >= Date.parse(answersUntil) ? null : answers;

/** Whether something a request's line says has ended since it was read: its time, an answer or a price. */
export const endedSince = (asked: AskedSummary, now: number) =>
  (asked.state === "open" && !isOpen(asked, now)) ||
  answersNow(asked, now) === null ||
  (asked.shopsUntil !== null && now >= Date.parse(asked.shopsUntil));

export const endsOf = (asked: AskedSummary) =>
  [asked.expiresAt, asked.answersUntil, asked.shopsUntil].filter((end) => end !== null);

export const answersWords = (count: number) => (count === 1 ? tb("ask.answersOne") : tb("ask.answers", { count }));

/** What asking would do now, on a pack's page without a price (B11 / Aucun prix, B12 / Envoyée). */
export type AskWords = {
  /** Already asked: until when the shops may answer. */
  sent: Said | null;
  /** The zones a press would ask in; none left, or no shop there, no button. */
  zones: readonly Named[];
  /** `line`: who would read it; null while they're being counted, which holds the button. */
  button: { label: string; line: string | null } | null;
  /** « Aucune boutique de ces zones ne vend ce produit… ». */
  nobody: string | null;
};

/** `shops`: how many would read it in the zones not asked yet; null when it can't be known (a guest, a read
 * that failed), which holds nobody back: the server counts again; undefined while it's being read. */
export function askWordsOf(
  zones: readonly Named[],
  asked: Pick<Asked, "state" | "expiresAt" | "zones"> | null,
  shops: number | null | undefined,
  now: number,
): AskWords {
  const open = asked && isOpen(asked, now) ? asked : null;
  const left = zonesToAsk(zones, asked, now);
  const names = atZones(left);
  const line = () => {
    if (shops === undefined) return null;
    if (shops === null) return tb("ask.someShops");
    return shops === 1 ? tb("ask.shopsOne") : tb("ask.shops", { count: shops });
  };
  return {
    sent: open ? untilOf("ask.until", open.expiresAt, now) : null,
    zones: left,
    button:
      left.length === 0 || shops === 0
        ? null
        : { label: open ? tb("ask.also", { zones: names }) : tb("ask.button"), line: line() },
    nobody: left.length === 0 || shops !== 0 ? null : open ? tb("ask.nobodyAlso", { zones: names }) : tb("ask.nobody"),
  };
}

/** The zones shown that an open request doesn't have yet (D7: more may be added to it); all of them
 * without one. */
export const zonesToAsk = (
  zones: readonly Named[],
  asked: Pick<Asked, "state" | "expiresAt" | "zones"> | null,
  now: number,
) => zones.filter((zone) => !(asked && isOpen(asked, now) && asked.zones.some((one) => one.id === zone.id)));

export type AnswerView = {
  id: string;
  publicId: string | null;
  /** « Réponse privée de Maison Awa ». */
  title: string;
  shop: string;
  zone: string;
  amount: string;
  /** « Répondu aujourd’hui à 10:30. Ce prix est pour toi, jusqu’au 4 décembre à 10:30. » */
  says: string;
  spoken: string;
  reservable: boolean;
};

export type AskedView = {
  entry: BuyerEntry;
  detail: string;
  answers: readonly AnswerView[];
  /** The lowest price a shop published for everyone: apart, and labelled so. */
  retail: DayPriceView | null;
  /** Without an answer that holds: shops may still answer, none did in time, the last one's time is over, or
   * the pack isn't followed any more. `unknown`: it was open when read and its time is over since, so only a
   * new read tells whether a shop answered meanwhile. */
  stands: "waiting" | "none" | "over" | "notFollowed" | "unknown" | null;
  until: Said | null;
  /** How much of what was read has ended since: read again (T2). */
  over: number;
};

const answerViewOf = (answer: PrivateAnswer, now: number): AnswerView => {
  const title = answerOf(answer.shop.name);
  const nowText = new Date(now).toISOString();
  return {
    id: answer.id,
    publicId: answer.shop.publicId,
    title,
    shop: answer.shop.name,
    zone: answer.shop.zone,
    amount: formatAmount(answer.amount),
    says: tb("ask.answered", {
      when: formatConfirmedAt(answer.answeredAt, { now: nowText, start: false }),
      date: formatDateTime(answer.expiresAt, { now: nowText }),
    }),
    spoken: [
      title,
      answer.shop.zone,
      spokenAmount(answer.amount),
      tb("ask.answered", {
        when: tb("daily.on", { when: formatFullDateTime(answer.answeredAt) }),
        date: formatFullDateTime(answer.expiresAt),
      }),
    ].join(". "),
    reservable: answer.reservable,
  };
};

/** One request as of now (B12 / Réponse privée, Prix publié). */
export function askedViewOf(asked: AskedDetail, now: number): AskedView {
  const holding = asked.answers.filter((one) => counts(one, now));
  const lowest = asked.lowest && counts(asked.lowest, now) ? asked.lowest : null;
  const open = isOpen(asked, now);
  const stands = (): AskedView["stands"] => {
    if (holding.length > 0) return null;
    if (asked.state === "not_followed") return "notFollowed";
    if (open) return "waiting";
    if (asked.state === "open") return "unknown";
    if (lowest) return null;
    return asked.answered ? "over" : "none";
  };
  const state = stands();
  return {
    entry: asked.entry,
    detail: entryLine(asked.entry),
    answers: holding.map((one) => answerViewOf(one, now)),
    retail: lowest ? priceViewOf(lowest, now) : null,
    stands: state,
    until: state === "waiting" ? untilOf("ask.until", asked.expiresAt, now) : null,
    over:
      asked.answers.length -
      holding.length +
      (asked.lowest && !lowest ? 1 : 0) +
      (asked.state === "open" && !open ? 1 : 0),
  };
}

/** What a change on a request's page says aloud: how many answers hold now, or that none does any more. */
export function askedNews({ answers, stands }: Pick<AskedView, "answers" | "stands">): string | undefined {
  if (answers.length > 0) return answersWords(answers.length);
  if (stands === "over") return tb("ask.over");
  return stands === "none" ? tb("ask.noneBody") : undefined;
}

export type AskedRowView = {
  id: string;
  title: string;
  /** Null when only a new read tells where it stands. */
  line: string | null;
  spoken: string;
  /** « Demander à nouveau » in its place: nothing's left to open. */
  again: boolean;
};

/** A request's line in « Mes prix demandés » (B08 / Prix demandés). */
export function askedRowOf(asked: AskedSummary, now: number): AskedRowView {
  const same = (text: string) => ({ text, spoken: text });
  const answers = answersNow(asked, now);
  const says = (): Said | null => {
    if (answers !== null && answers > 0) return same(answersWords(answers));
    if (asked.state === "not_followed") return same(tb("ask.notFollowed"));
    if (endedSince(asked, now)) return null;
    if (asked.shops > 0) return same(tb("ask.published", { shops: shopsWords(asked.shops) }));
    if (isOpen(asked, now)) return untilOf("ask.waiting", asked.expiresAt, now);
    return same(tb(asked.answered ? "ask.over" : "ask.none"));
  };
  const line = says();
  return {
    id: asked.id,
    title: asked.entry.title,
    line: line?.text ?? null,
    spoken: line ? `${asked.entry.title}. ${line.spoken}` : asked.entry.title,
    again: asked.answers === 0 && asked.shops === 0 && asked.state === "expired",
  };
}
