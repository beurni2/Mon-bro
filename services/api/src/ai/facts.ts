// What a language model answers for Trouve-moi ça, Mes produits, Le Prix du Jour and a plan's terms (response version 4; ADR-069; T67; ai
// §12.2; docs/plans/stage-2a-guidance-shape.md): one list of facts, each a thing the words say, with the
// exact words that say it. Nothing in it names what the words leave out, so there is no empty field to fill.
// Here an answer is read into its facts, whatever the mode: its shape, then the user's words each fact quotes. A
// fact whose quote isn't there was said by nobody: it's left out and counted, never held. From then on the
// server reads the user's words at that place, never the model's quote. What the facts mean (ids, keys, values,
// questions) is ./validate.ts's.

import { inFigures, modelsApart, numbersIn, wholeNumbersIn } from "./amounts.ts";
import { folded } from "./text.ts";
import { singular } from "./vocabulary.ts";

/** How the words say a fact: needed (what a fact without its « how » is), only wished for, refused, or not known. */
export const HOWS = ["must", "wish", "not", "unknown"] as const;
export type How = (typeof HOWS)[number];

/**
 * What a fact may be about beside an attribute's key, in capitals, as no key ever is (`^[a-z][a-z0-9_]*$`). The two
 * last are what nothing else in the context holds (`isDetail`): `PACK`, what a sack, a can or a box of it weighs or
 * holds (« 5 litres » of an oil whose schema has no size), and `OTHER`, anything else. Le Prix du Jour alone reads a
 * `PACK`'s size, as its packs differ by it (./validate.ts `packSizeSaid`). A plan's terms have no key: its facts are
 * about these alone (./campaign.ts).
 */
export const ABOUT = {
  individual_search: ["CATEGORY", "PRODUCT", "CONDITION", "QUANTITY", "BUDGET", "PACK", "OTHER"],
  merchant_product_selection: ["CATEGORY", "BRAND", "CONDITION", "PACK", "OTHER"],
  daily_price_search: ["NAME", "CATEGORY", "BRAND", "GRADE", "PACK", "OTHER"],
  merchant_offering_plan_creation: [
    "PLACES",
    "MINIMUM",
    "PRICE",
    "DEPOSIT",
    "FULL",
    "WARRANTY",
    "END",
    "PICKUP",
    "OTHER",
  ],
} as const;

/**
 * Whether a fact is a detail no key holds. The server holds nothing of it: the search reads the words all the same, and
 * saying so only keeps a model from calling it something it isn't (docs/plans/stage-2a-other-details.md, -pack-sizes.md).
 */
export const isDetail = (what: string): boolean => what === "PACK" || what === "OTHER";

/** The most facts an answer holds: more than one message says, and what 256 tokens can write. */
export const MAX_FACTS = 12;

/** One of the user's words, folded, and its clause: between two signs, or from « mais ». */
export interface Word {
  readonly text: string;
  readonly clause: number;
  /** « Mais », which opens a clause, and not « maïs ». */
  readonly but?: true;
}

export interface Fact {
  /** The model's quote, for its numbers alone, which must be the words' too (`numberSaid`). */
  readonly said: string;
  readonly what: string;
  readonly how: How;
  readonly value: string | number | boolean | null;
  /** The places, in order, of the user's words it quotes. */
  readonly at: readonly number[];
}

export interface Facts {
  readonly words: readonly Word[];
  readonly facts: readonly Fact[];
  /** The facts left out because the words don't hold their quote. */
  readonly invented: number;
}

type Json = Record<string, unknown>;
export const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const FACT_KEYS = ["said", "what", "value"];
const isFact = (value: unknown): value is Omit<Fact, "at" | "how"> & { readonly how?: How } =>
  isObject(value) &&
  FACT_KEYS.every((key) => key in value) &&
  Object.keys(value).every((key) => key === "how" || FACT_KEYS.includes(key)) &&
  typeof value["said"] === "string" &&
  typeof value["what"] === "string" &&
  (!("how" in value) || (HOWS as readonly unknown[]).includes(value["how"])) &&
  (value["value"] === null || ["string", "number", "boolean"].includes(typeof value["value"]));

/** The folded words of `text`; a number apart from its unit (« 128go », « 4x25kg », « x2 »), a model's name whole (« A05 »). */
const tokensOf = (text: string) =>
  folded(text)
    .replaceAll(/(?<![a-z])x(?=\d)/gu, " x ")
    .replaceAll(/(?<=\d)(?=[a-z])/gu, " ")
    .split(" ")
    .filter(Boolean);
/** Small words that say nothing by themselves. */
export const LINKS = new Set(["de", "d", "du", "des", "le", "la", "les", "l", "un", "une", "en", "et", "avec"]);

/** « Maïs », by its « ï », after a small word, before a figure or alone: « farine de mais », « farine mais 5 kg », « farine, mais ». */
const MAIZE =
  /(?<!\p{L})maïs(?!\p{L})|(?<=(?<!\p{L})(?:de|du|le|au|en)\s)mais(?!\p{L})|(?<!\p{L})mais(?=\s+\d)|^\s*mais\s*$/giu;

export function wordsOf(text: string): readonly Word[] {
  const words: Word[] = [];
  let clause = 0;
  for (const part of text.split(/[,;:.!?()\n]+(?=\s|$)|[()]/u)) {
    clause += 1;
    const read = tokensOf(part.normalize("NFC").replaceAll(MAIZE, "maize"));
    for (const [at, token] of tokensOf(part).entries()) {
      const but = token === "mais" && read[at] !== "maize";
      if (but && at > 0) clause += 1;
      words.push({ text: token, clause, ...(but ? { but } : {}) });
    }
  }
  return words;
}

/**
 * Where `text` says the words `wordsOf` made of it, from the first of `at` to the last: from which letter, and up to
 * which. Two of them written as one (« 128go ») are taken together.
 */
export function spanOf(text: string, at: readonly number[]): readonly [from: number, to: number] {
  const [first, last] = [Math.min(...at), Math.max(...at)];
  let place = 0;
  let from = 0;
  let to = 0;
  for (const run of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const next = place + tokensOf(run[0]).length;
    if (place <= first) from = run.index;
    if (place <= last) to = run.index + run[0].length;
    place = next;
  }
  return [from, to];
}

/** What `text` says there, as it's written: its own letters, accents and spaces. */
export const writtenAt = (text: string, at: readonly number[]): string =>
  text.slice(...spanOf(text, at)).replaceAll(/\s+/gu, " ");

/** Whether one letter apart, left out, added or another: « televizeur ». */
function oneApart(a: string, b: string): boolean {
  let same = 0;
  while (same < a.length && a[same] === b[same]) same += 1;
  const [restA, restB] = [a.slice(same), b.slice(same)];
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}

/**
 * Whether two folded words are one: a plural aside; a word of four letters or more with up to three more at its
 * end (« noir » and « noire », « maxi » and « maximum », never « télé » and « téléphone »); a letter wrong in one
 * of six or more. A word with a figure is only itself.
 */
export function alike(one: string, other: string): boolean {
  const [a, b] = [singular(one), singular(other)];
  if (a === b) return true;
  if (/\d/u.test(a + b)) return false;
  const shorter = Math.min(a.length, b.length);
  const ending = Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a));
  return (shorter >= 4 && ending) || (shorter >= 6 && oneApart(a, b));
}

/** The first places of `at` whose words, one after another, are `phrase`, however it's spaced (« wi fi », « wifi »). */
export function runOf(words: readonly Word[], at: readonly number[], phrase: string): readonly number[] | null {
  const whole = tokensOf(phrase).map(singular).join("");
  if (whole === "") return null;
  for (const first of at) {
    let read = "";
    for (let end = first; at.includes(end) && read.length < whole.length; end += 1) {
      read += singular(words[end]?.text ?? "");
      if (read === whole) return Array.from({ length: end - first + 1 }, (_, place) => first + place);
    }
  }
  return null;
}

/** The places of `at` that hold `name`: run together, or each of its words somewhere, small ones aside. */
function heldAt(words: readonly Word[], at: readonly number[], name: string): readonly number[] | null {
  const run = runOf(words, at, name);
  if (run !== null) return run;
  const places: number[] = [];
  for (const token of tokensOf(name)) {
    if (LINKS.has(token)) continue;
    const place = at.find((each) => alike(words[each]?.text ?? "", token));
    if (place === undefined) return null;
    places.push(place);
  }
  return places.length === 0 ? null : places.sort((a, b) => a - b);
}

/** Those that say `name`: its words together, one other among them at most (« gris très clair »), small ones aside. */
export function carriedAt(words: readonly Word[], at: readonly number[], name: string): readonly number[] | null {
  const places = heldAt(words, at, name);
  if (places === null) return null;
  const run = words.slice(places[0], (places.at(-1) ?? 0) + 1).filter(({ text }) => !LINKS.has(text));
  return run.length <= places.length + 1 ? places : null;
}

/** A quote's own words: neither small nor a negation, when it has others. */
export function contentOf(words: readonly Word[], at: readonly number[]): readonly number[] {
  const content = at.filter((place) => {
    const word = words[place]?.text ?? "";
    return !LINKS.has(word) && !NEGATIONS.has(word);
  });
  return content.length === 0 ? at : content;
}

/** `text`, the model's raw answer, as its facts about `words`; or its problems, when it isn't one list of facts. */
export function factsIn(
  text: string,
  words: string,
): (Facts & { readonly problems: readonly string[] }) | { readonly broken: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { broken: "not_json" };
  }
  if (!isObject(raw)) return { broken: "not_object" };
  const list = raw["facts"];
  if (Object.keys(raw).length !== 1 || !Array.isArray(list) || list.length > MAX_FACTS) return { broken: "facts" };
  const held = wordsOf(words);
  const everywhere = [...held.keys()];
  const facts: Fact[] = [];
  const problems: string[] = [];
  let invented = 0;
  for (const each of list as unknown[]) {
    if (!isFact(each)) {
      problems.push("fact");
      continue;
    }
    // The words in their order, or each of them somewhere: a model that writes « maximum 150 mille » for
    // « 150 mille maxi » quotes words the user wrote.
    const at = heldAt(held, everywhere, each.said);
    if (at === null) invented += 1;
    else facts.push({ said: each.said, what: each.what, how: each.how ?? "must", value: each.value, at });
  }
  return { words: held, facts, invented, problems };
}

const MAGNITUDES = new Set(["k", "kf", "mil", "mille", "milles", "million", "millions"]);

/**
 * How the words say `value`, which the fact quotes: in figures; in letters, or in figures that may be read
 * another way (« 43 165 000 », « A43 »), so it's a reading that waits for a tap; or not at all. A quote of the
 * figures alone (« 60 » of « 60k ») is read with the thousands after them, wherever the words have both.
 */
export function numberSaid(
  { said, at }: Pick<Fact, "said" | "at">,
  words: readonly Word[],
  text: string,
  value: number,
): "explicit" | "inferred" | null {
  const figures = new Set(at.map((place) => words[place]?.text ?? "").filter((word) => /^\d+$/u.test(word)));
  const quotes = [
    said,
    ...words.flatMap((word, place) => {
      const next = words[place + 1]?.text ?? "";
      return figures.has(word.text) && MAGNITUDES.has(next) ? [`${word.text} ${next}`] : [];
    }),
  ];
  const both = (numbers: (words: string) => Set<number>) =>
    quotes.some((quote) => numbers(quote).has(value)) && numbers(text).has(value);
  if (both(numbersIn)) {
    return !Number.isInteger(value) || both((each) => wholeNumbersIn(modelsApart(each))) ? "explicit" : "inferred";
  }
  if (both((each) => numbersIn(inFigures(each)))) return "inferred";
  // « Neuf téléphones »: nine, or new.
  const nine = value === 9 && [said, text].every((each) => tokensOf(each).includes("neuf"));
  return nine ? "inferred" : null;
}

/** Words that refuse, as people write them (« pa de wifi », « ss wifi »). */
export const NEGATIONS: ReadonlySet<string> = new Set([
  ...["pas", "pa", "non", "jamais", "aucun", "aucune", "rien", "ni"],
  ...["sans", "san", "ss", "sauf", "excepte", "hormis"],
]);
/** « Pas besoin de wifi », « pas forcément le wifi »: what they don't need, which isn't what they won't have. */
const UNNEEDED = new Set(["besoin", "forcement", "obligatoirement", "vraiment"]);
/** What may stand between a negation and what it refuses: « sans le wifi », « pas du tout de wifi ». */
const REFUSING = new Set([...LINKS, ...UNNEEDED, "tout"]);
/** « pas cher », « pas trop grand », « pas plus de 90 000 », « aucune idée », « jamais servi » refuse nothing. */
const IDIOMS = new Set([
  ...["cher", "chere", "chers", "cheres", "trop", "plus", "moins", "mal", "grave", "idee"],
  ...["utilise", "utilisee", "servi", "ouvert", "ouverte"],
]);
/** « je ne sais pas si… », « pourquoi pas… » leave all their clause in doubt. */
const DOUBTING = new Set(["sais", "sait", "connais", "pourquoi"]);
/** « pas de », « pas un », « sans » say something new after what they follow: « wifi pas de bluetooth ». */
const NEW_AFTER_PAS = new Set(["de", "d", "des", "un", "une"]);
const NEW_ALWAYS = new Set(["aucun", "aucune", "ni", "sans", "san", "ss", "sauf", "excepte", "hormis"]);
/** « Pas obligatoire »: whatever comes between, it's about what they asked for; and a wish says it too. */
export const OPTIONAL = ["oblige", "obligatoire", "necessaire", "indispensable", "important", "essentiel"];
/** What may open the clause of a negation about the one before it: « wifi, c'est pas obligé ». */
const OPENING = new Set(["mais", "c", "ce", "est", "n"]);

/**
 * What the words' negations do to those at `core`: `refused`, just before them (« pas de wifi »); `unneeded`, the
 * same of what they can do without (« pas besoin de wifi », « avec ou sans wifi »); `corrected`, a « non » there,
 * which may refuse them or put them right (« 32 pouces, non 43 »); `doubtful`, one that may be about them: elsewhere in their clause, or opening the next one (« wifi : non », « le wifi c'est pas la
 * peine »). One about something else leaves them alone: one of `names`, which the context gives (« noir, pas
 * blanc »), or a new thing. In doubt a value waits for a tap, so a rule too few costs a tap at most.
 */
export function negationOf(
  words: readonly Word[],
  core: readonly number[],
  names: readonly string[],
): "refused" | "unneeded" | "corrected" | "doubtful" | undefined {
  const first = core[0] ?? 0;
  const clause = words[first]?.clause ?? 0;
  // The next clause's « non » is about what was said last: « 120 000, non », not the television before it.
  const after = words.slice((core.at(-1) ?? 0) + 1).filter((each) => each.clause === clause && !LINKS.has(each.text));
  let doubtful = false;
  for (const [at, { text, clause: own }] of words.entries()) {
    if (!NEGATIONS.has(text) || core.includes(at)) continue;
    const word = (place: number) => {
      const each = words[place];
      return each?.clause === own ? each.text : "";
    };
    let of = at + 1;
    while (REFUSING.has(word(of)) || (word(of) === "trop" && LINKS.has(word(of + 1)))) of += 1;
    if (IDIOMS.has(word(of))) continue;
    const doubts = DOUBTING.has(word(at - 1));
    if (of === first && word(of) !== "" && !doubts) {
      if (text === "non") return "corrected";
      const spares =
        ["ou", "meme"].includes(word(at - 1)) || words.slice(at, of).some((each) => UNNEEDED.has(each.text));
      return spares ? "unneeded" : "refused";
    }
    if (at < first) {
      // « non je veux le wifi » answers something else; « sans pied avec wifi » says a new thing.
      if (own !== clause || text === "non" || words.slice(at, first).some((each) => each.text === "avec")) continue;
      const joined = ["ou", "et"].includes(word(first - 1));
      if (doubts || joined || !names.some((name) => startsAt(words, of, name))) doubtful = true;
    } else {
      const opens = words.slice(0, at).every((each) => each.clause !== own || OPENING.has(each.text));
      const about = after.length <= 1 || OPTIONAL.includes(word(of));
      if (own !== clause && !(own === clause + 1 && opens && about)) continue;
      const another = NEW_ALWAYS.has(text)
        ? word(of) !== ""
        : NEW_AFTER_PAS.has(word(at + 1)) && word(at - 1) !== "est";
      if (core.includes(of) || doubts || !(another || names.some((name) => startsAt(words, of, name)))) {
        doubtful = true;
      }
    }
  }
  return doubtful ? "doubtful" : undefined;
}

/**
 * What the words refuse, to the end of the clause or to what they join to it: each place with the negation's own
 * (« pas » for « huile » and « palme » of « pas d'huile de palme »). « Non, je veux… » answers, and « pas cher » refuses nothing.
 */
export function refusals(words: readonly Word[]): ReadonlyMap<number, number> {
  const refused = new Map<number, number>();
  for (const [at, { text, clause }] of words.entries()) {
    const word = (place: number) => (words[place]?.clause === clause ? words[place].text : "");
    const answers = text === "non" && word(at - 1) === "";
    if (!NEGATIONS.has(text) || answers || DOUBTING.has(word(at - 1))) continue;
    let of = at + 1;
    while (REFUSING.has(word(of))) of += 1;
    if (IDIOMS.has(word(of))) continue;
    for (; word(of) !== "" && !["et", "avec"].includes(word(of)); of += 1) if (!refused.has(of)) refused.set(of, at);
  }
  return refused;
}

/** Whether the words say `name` from `place` on. */
const startsAt = (words: readonly Word[], place: number, name: string) =>
  carriedAt(words, [place, place + 1, place + 2, place + 3], name)?.[0] === place;

/** The words that say « I don't know », or go with them, and nothing of what isn't known. */
const NOT_KNOWN = new Set(["importe", "idee", "ignore", "egal", "egale"]);
const BESIDE_IT = new Set([
  ...[...LINKS, ...NEGATIONS, ...NOT_KNOWN, ...DOUBTING],
  ...["je", "j", "ne", "n", "m", "me", "moi", "ca", "c", "est", "mais", "peu", "plus", "trop", "encore"],
]);

/**
 * Whether the words say they don't know what's at `at`: « je ne sais pas » itself, what comes after it (« peu
 * importe la taille »), else before (« la taille aucune idée »), else in the clause beside (« la taille, je ne
 * sais pas »).
 */
export function notKnown(words: readonly Word[], at: readonly number[]): boolean {
  return words.some(({ text, clause }, place) => {
    const doubts = DOUBTING.has(text) && ["pas", "pa", "plus", "rien"].includes(words[place + 1]?.text ?? "");
    if (!NOT_KNOWN.has(text) && !doubts) return false;
    if (at.includes(place)) return true;
    const about = [...words.entries()]
      .filter(([, each]) => each.clause === clause && !BESIDE_IT.has(each.text))
      .map(([each]) => each);
    const after = about.filter((each) => each > place);
    if (after.length > 0) return after.some((each) => at.includes(each));
    if (about.length > 0) return about.some((each) => at.includes(each));
    return at.some((each) => Math.abs((words[each]?.clause ?? 0) - clause) <= 1);
  });
}
