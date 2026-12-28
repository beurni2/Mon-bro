// A shop's words on a plan's terms without their contact details, as a model may read them (T68; M13;
// docs/plans/stage-6-guided-terms.md section 2). `withoutContactDetails` takes eight figures with no letter between them
// for a phone number, and prices said one after another (« 15 000, 12 000 à partir de 10 ») have ten. So a sum in groups
// of three and a whole date are kept, unless the figures around them could make a phone number of them.

import { withoutContactDetails } from "@monbro/domain/text";

/** The fewest figures of a phone number (packages/domain/src/text/phone.ts `PHONE_DIGITS`). */
const PHONE = 8;
/** « 04/01/2027 »; « 15 000 » or « 1.500.000 », a multiple of 5 as francs are. */
const DATE = String.raw`(?:0?[1-9]|[12]\d|3[01])/(?:0?[1-9]|1[0-2])/20\d\d`;
const SUM = String.raw`(?:\d(?:[ .]\d{3}){2}|\d{1,3}[ .]\d{3})(?<=[05])`;
const KEPT = new RegExp(String.raw`(?<![\d+/])(?:${DATE}|${SUM})(?![\d/])`, "gu");

/** « 150 000, 10 acheteurs »: the figures after a sum count something else. */
const COUNTED = /^[,;] \d{1,3} (?:acheteurs?|personnes?|clients?|gens|pi[èe]ces?|places?|jours?|mois)(?!\p{L})/iu;

const figuresIn = (text: string): number => text.replaceAll(/\D/gu, "").length;
/** The figures of `gap` on its sum's side, before a letter or a colon. */
const beside = (gap: string, side: "before" | "after"): number =>
  figuresIn((side === "before" ? /[^\p{L}:]*$/u : /^[^\p{L}:]*/u).exec(gap)?.[0] ?? "");

export function withoutContacts(text: string): string {
  const words = text.normalize("NFKC").replaceAll(/[\p{Cf}\p{Mn}\p{Me}]/gu, "");
  const sums = [...words.matchAll(KEPT)].map(({ 0: its, index }) => ({ its, from: index, to: index + its.length }));
  let kept = "";
  let read = 0;
  for (const [place, { its, from, to }] of sums.entries()) {
    const before = words.slice(sums[place - 1]?.to ?? 0, from);
    const after = words.slice(to, sums[place + 1]?.from);
    // « 226 700 12 345 »: two groups with only a space between them may be one number.
    const joined = [before === " " ? sums[place - 1] : undefined, after === " " ? sums[place + 1] : undefined];
    const around =
      beside(before, "before") +
      (COUNTED.test(after) ? 0 : beside(after, "after")) +
      joined.reduce((sum, one) => sum + figuresIn(one?.its ?? ""), 0);
    if (its.includes("/") ? around > 0 : around + figuresIn(its) >= PHONE) continue;
    kept += withoutContactDetails(words.slice(read, from)) + its;
    read = to;
  }
  return kept + withoutContactDetails(words.slice(read));
}
