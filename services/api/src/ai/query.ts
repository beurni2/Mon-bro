// A guidance message's query by meaning (Stage 2A slice 3b, part 3; ai §6.2, §6.3, §15.1; T8, T68;
// docs/plans/stage-2a-retrieval.md section 4): what of the buyer's words the embedding model reads, and
// the key its vector is kept under. The words come here already without contact details
// (`withoutContactDetails`, as the language model reads them), and the mark left where one was is taken
// out too; this takes out every amount written in figures as well, so no budget reaches the embedding
// model, whether the buyer wrote it or not: a number next to F CFA, francs or a word that sets a ceiling
// (« maximum », « budget », « moins de »…), any number of 1 000 or more standing on its own, and one
// written in thousands or millions (« 50k », « 50 mille », « 1,5 million »). An amount spelled out loses
// its thousands, its millions and its currency (« cinquante mille francs » reads « cinquante »). A size
// stays, glued to its unit or spaced from it (« 2000W », « 2 000 W », « 10 000 mAh », « 128 Go »), and so
// do smaller numbers, a resolution and a model's number (« 55 pouces », « 4K », « iPhone 13 », « RT-2000 »):
// products are found by them. A number just before an amount, with nothing between, may go with it
// (« iPhone 13 128 000 F » reads « iPhone »): more goes, never less. Nothing is kept but the text's words.

import { createHash } from "node:crypto";
import { REMOVED } from "@monbro/domain/text";
import type { ActiveModel } from "./models.ts";

/** What stands where an amount was taken out. */
const GONE = " ";

// The magnitudes people write an amount in: « mille », « million(s) », « milliard(s) ».
const MAGNITUDE = String.raw`(?:mille|millions?|milliards?)`;
// A number as people write an amount: digits in groups of three after spaces (normal, no-break or narrow
// no-break), dots or commas, or digits alone, with "k" or a magnitude.
const NUMBER = String.raw`\d{1,3}(?:[\s\u00a0\u202f.,]\d{3})+|\d+(?:[.,]\d+)?(?:\s?(?:k|${MAGNITUDE})(?![\p{L}\p{N}]))?`;
const CURRENCY = String.raw`(?:f\s?cfa|fcfa|cfa|xof|francs?|frs?|f)(?![\p{L}\p{N}])`;
const CEILING = String.raw`(?:maximum|max|budget|moins\s+de|pas\s+plus\s+de|au\s+plus|jusqu['’]?\s?[àa]|environ|prix|autour\s+de|vers)`;
// The units a size is written in, after its number, spaced or not: never one a currency shares.
const UNIT = String.raw`(?:w|kw|kva|v|ah|mah|wh|kwh|btu|go|gb|to|tb|mo|mb|l|litres?|ml|cl|kg|mm|cm|pouces?|hz|mhz|ghz|mp|mpx|tours?|tr|rpm|cv|cc|ch)`;
// Not glued to a letter or a figure on either side, nor joined to one by a hyphen, a slash or a dot
// (« RT-2000 », « A/2000 »).
const ALONE_BEFORE = String.raw`(?<![\p{L}\p{N}])(?<![\p{L}\p{N}][-/_.])`;
const ALONE_AFTER = String.raw`(?![\p{L}\p{N}])(?![-/_][\p{L}\p{N}])`;

const BEFORE_CURRENCY = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${NUMBER})\s*${CURRENCY}`, "giu");
const AFTER_CEILING = new RegExp(String.raw`(?<![\p{L}\p{N}])(${CEILING})\s*:?\s*(?:${NUMBER})(?![\p{L}\p{N}])`, "giu");
// A number of four digits or more, alone and not a size: in groups of three, or digits alone.
const LARGE = new RegExp(
  String.raw`${ALONE_BEFORE}(?:\d{1,3}(?:[\s.,]\d{3})+|\d{4,})${ALONE_AFTER}(?!\s?${UNIT}(?![\p{L}\p{N}]))`,
  "giu",
);
// Thousands and millions: « 50k » (two figures or more: « 4K » is a resolution), « 50 mille », « 1,5 million ».
const THOUSANDS = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:\d{2,}(?:[.,]\d+)?\s?k|\d+(?:[.,]\d+)?\s?${MAGNITUDE})(?![\p{L}\p{N}])`,
  "giu",
);
// What an amount spelled out leaves: its magnitude and its currency, words of their own.
const SPELLED = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${MAGNITUDE}|f\s?cfa|fcfa|cfa|xof|francs?)(?![\p{L}\p{N}])`,
  "giu",
);

/** `words` without an amount or a contact detail's mark, its spaces made one: what the embedding model reads (T8, T68). */
export function queryText(words: string): string {
  return words
    .normalize("NFKC")
    .replaceAll(REMOVED, GONE)
    .replace(BEFORE_CURRENCY, GONE)
    .replace(AFTER_CEILING, (_match, ceiling: string) => `${ceiling} `)
    .replace(LARGE, GONE)
    .replace(THOUSANDS, GONE)
    .replace(SPELLED, GONE)
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * The key a query's vector is kept under in `app.ai_cache` (0039): its account, its session, the
 * embedding model and the text, so no other account or session ever reads it (T68), and a language
 * answer's key (./prompts.ts `cacheKey`) never meets it.
 */
export function queryKey(
  owner: { readonly userId: string; readonly sessionId: string },
  model: ActiveModel,
  text: string,
): Buffer {
  const hash = createHash("sha256");
  for (const field of ["embedding", owner.userId, owner.sessionId, model.provider, model.model, text]) {
    const bytes = Buffer.from(field, "utf8");
    hash.update(`${String(bytes.length)}:`);
    hash.update(bytes);
  }
  return hash.digest();
}
