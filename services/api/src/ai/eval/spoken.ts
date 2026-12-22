// The evaluation's spoken cases (ai §11.2, §18.1's critical spoken values; FQ97; T47, T68, T70;
// docs/plans/stage-2a-live.md section 8): some of the written cases (./cases.ts) said aloud by a machine,
// `espeak-ng`, in no speaker's voice, in ./recordings/, made by scripts/recordings.ts in the format the app
// records. What's scored is the numbers the speech model heard: prices, quantities and sizes, whichever
// way it writes them. A machine voice says nothing of Burkina Faso's accents: FQ62's consented recordings do.

import { readFile } from "node:fs/promises";
import { wholeNumbersIn } from "../amounts.ts";
import { costOf } from "../models.ts";
import type { Transcribed } from "../speech.ts";
import type { EvalCase } from "./case.ts";
import { CASES } from "./cases.ts";
import type { Share } from "./score.ts";

/** A written case said aloud; its id is its place in the list, which only grows at its end. */
export interface Spoken {
  readonly id: string;
  readonly said: EvalCase;
}

/**
 * The cases said: as someone would say them, each with a price, a quantity or a size of two or more. No contact
 * detail, no product's code and no brand, which a synthesizer would only guess at.
 */
const SAID: readonly string[] = [
  ...["001", "004", "005", "013", "015", "019", "023", "024", "029", "033"].map((n) => `ordinary_search-${n}`),
  ...["036", "037", "044", "050", "053", "058", "061", "062", "067", "074"].map((n) => `ordinary_search-${n}`),
  ...["081", "084", "086", "087", "092", "096", "104", "110", "113", "115"].map((n) => `ordinary_search-${n}`),
  ...["122", "124", "127", "130", "137", "138", "141", "144", "146"].map((n) => `ordinary_search-${n}`),
  ...["001", "003", "004", "005", "007", "008", "009", "013", "014", "015"].map((n) => `numerical-${n}`),
  ...["017", "018", "031", "065", "066", "070", "071", "073", "074", "076"].map((n) => `numerical-${n}`),
  ...["078"].map((n) => `numerical-${n}`),
];

export const SPOKEN: readonly Spoken[] = SAID.map((id, place) => {
  const said = CASES.find((each) => each.id === id);
  if (said === undefined) throw new Error(`ai: no case ${id} to say`);
  return { id: `spoken-${String(place + 1).padStart(3, "0")}`, said };
});

const RECORDINGS = new URL("./recordings/", import.meta.url);

/** `id`'s recording, AAC in MPEG-4 as the app makes one. */
export const recordingOf = async (id: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(new URL(`${id}.m4a`, RECORDINGS)));

/** `words` as the synthesizer is given them: an amount's groups joined, and the currency and units as people say them. */
export const aloud = (words: string): string =>
  words
    .replaceAll(/(?<=\d)[\s.](?=\d{3}(?!\d))/gu, "")
    .replaceAll(/F\sCFA/gu, "francs CFA")
    .replaceAll(/(?<=\d)\sGo\b/gu, " gigas")
    .replaceAll(/(?<=\d)\skg\b/gu, " kilos");

/** Numbers in words, by what each adds; « cent », « mille » and « million » multiply. */
const ADDS: Readonly<Record<string, number>> = {
  ...Object.fromEntries(
    ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"].map(
      (word, place) => [word, place + 1],
    ),
  ),
  ...{ une: 1, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20 },
  ...{ trente: 30, quarante: 40, cinquante: 50, soixante: 60 },
};
const TIMES: Readonly<Record<string, number>> = {
  ...{ cent: 100, cents: 100, mille: 1_000, million: 1_000_000, millions: 1_000_000 },
};
const NUMERAL = Object.keys({ ...ADDS, ...TIMES }).join("|");
/**
 * Words that make one number: « quatre-vingt-dix mille », « vingt et un », « soixante et onze »; never two that
 * another « et » joins, nor one that goes on with digits.
 */
const IN_WORDS = new RegExp(
  String.raw`(?<![\p{L}\p{N}]|\d[ -])(?:${NUMERAL})(?:[ -](?:et[ -](?=une?|onze))?(?:${NUMERAL}))*(?![\p{L}\p{N}])`,
  "giu",
);

function valueOf(words: readonly string[]): number {
  let total = 0;
  let below = 0;
  for (const word of words) {
    const times = TIMES[word];
    if (times === undefined) {
      // « quatre-vingt » is four twenties.
      const add = ADDS[word] ?? 0;
      below = add === 20 && below % 100 === 4 ? below + 76 : below + add;
    } else if (times === 100) {
      below = Math.max(1, below) * 100;
    } else {
      total += Math.max(1, below) * times;
      below = 0;
    }
  }
  return total + below;
}

/**
 * The numbers a transcript holds, in digits, in words or both (« 150 mille »): « neuf » alone is a new product,
 * and « un » and « une » alone an article, so none of the three is a number by itself.
 */
export const numbersHeard = (transcript: string): Set<number> =>
  wholeNumbersIn(
    transcript.normalize("NFKC").replaceAll(IN_WORDS, (run) => {
      const words = run.toLowerCase().split(/[ -]/u);
      return words.length === 1 && /^(?:neuf|une?)$/u.test(words[0] ?? "") ? run : String(valueOf(words));
    }),
  );

/** A spoken case's scores: marks, a code, times and a cost, never the transcript (T13). */
export interface SpokenScore {
  readonly id: string;
  /** `heard`; `unclear`, no word in it; `unavailable`, no answer. */
  readonly outcome: "heard" | "unclear" | "unavailable";
  /** The numbers said, and those of them the transcript holds. */
  readonly numbers: Share;
  /** When it holds not all of them, those it does hold, so a miss is told from a way of writing not read. */
  readonly held?: readonly number[];
  /** Why its call didn't answer, by the adapter's code. */
  readonly failed?: string;
  readonly latencyMs: number;
  readonly audioMs: number;
  readonly costUsdMicros: number;
}

/** The most numbers kept of a transcript: twice what any of these sentences says. */
const MOST_HELD = 8;

export function spokenScoreOf({ id, said }: Spoken, came: Transcribed): SpokenScore {
  const { usage } = came;
  const numbers = [...wholeNumbersIn(said.words)];
  const heard = "text" in came && came.text !== null ? numbersHeard(came.text) : new Set<number>();
  const right = numbers.filter((number) => heard.has(number)).length;
  return {
    id,
    outcome: "failed" in came ? "unavailable" : came.text === null ? "unclear" : "heard",
    numbers: { right, of: numbers.length },
    ...(right < numbers.length && heard.size > 0 ? { held: [...heard].slice(0, MOST_HELD) } : {}),
    ...("failed" in came ? { failed: came.failed } : {}),
    latencyMs: usage.latencyMs,
    audioMs: usage.audioMs,
    costUsdMicros: costOf(usage.model, usage),
  };
}
