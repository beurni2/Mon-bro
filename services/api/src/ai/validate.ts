// A language model's answer, validated before anything reads it (ai §4.2, §12.2; CAT-09; T47, T67, T68; ADR-069;
// docs/plans/stage-2a-messages.md section 4, docs/plans/stage-2a-guidance-shape.md). The answer is a proposal.
// Trouve-moi ça's and Mes produits' is a list of facts, each with the user's own words that say it (./facts.ts),
// and the server alone says what they mean: every id among those the context gave, every key and value of the
// context's schema for its category, every number among the numbers of its quote (or the value of a Studio value
// term the context holds); a value its quote doesn't carry waits for the user's tap; and two facts that don't go
// together are the question to ask. The private offer's is a form's values, every number among the words'.
// Nothing in either is text the app shows: ids, keys, values and enums only, so no sentence, link, price, plan,
// campaign or commentary can pass (T47, T67). Anything else is a problem, named by a code that carries none of
// the model's text, for the one repair (ai §12.2).

import { attributesFit, type ValueInput } from "../catalog-entry-rules.ts";
import type { Attribute } from "../category-schema.ts";
import { inFigures, wholeNumbersIn } from "./amounts.ts";
import {
  ABOUT,
  alike,
  carriedAt,
  contentOf,
  factsIn,
  isDetail,
  LINKS,
  isObject,
  negationOf,
  notKnown,
  numberSaid,
  OPTIONAL,
  runOf,
  wordsOf,
  writtenAt,
  type Fact,
  type Word,
} from "./facts.ts";
import { leftOut, tellsNothing } from "./left-out.ts";
import { OFFER_TOTAL_MAX, VALID_FOR_MAX_DAYS, VALID_FOR_MAX_HOURS, WARRANTY_MAX_MONTHS } from "./offer.ts";
import type { Importance, PackSize, Wanted } from "./sessions.ts";
import { folded } from "./text.ts";
import { singular } from "./vocabulary.ts";

export type SaidSource = "explicit" | "inferred";
export type Next = "clarify" | "review_requirements" | "retrieve_matches" | "manual_input_required";
export type Reason = "ambiguous_term" | "conflicting_values" | "negation" | "unknown_specification";
export type Field = "condition" | "quantity";

/** What the model may ask about (ai §5.2): its reason, with categories, an attribute's key, or a field. */
export interface Clarification {
  readonly reason: Reason;
  readonly category_ids?: readonly string[];
  readonly key?: string;
  readonly field?: Field;
}

/** A validated answer (response version 4): what the words said, by ids, keys and values. */
export interface Interpretation {
  readonly category?: { readonly id: string; readonly source: SaidSource };
  readonly product?: { readonly entry_id: string; readonly version: number; readonly source: SaidSource };
  readonly requirements: readonly (ValueInput & { readonly importance: Importance; readonly source: SaidSource })[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: Wanted; readonly source: SaidSource };
  readonly quantity?: { readonly value: number; readonly source: SaidSource };
  readonly max_total_xof?: { readonly value: number; readonly source: "explicit" };
  readonly clarification?: Clarification;
}

/** The next actions an offer's answer may name (ai §12.2). */
const NEXT: readonly Next[] = ["clarify", "review_requirements", "retrieve_matches", "manual_input_required"];
const SOURCES: readonly SaidSource[] = ["explicit", "inferred"];
/** The contract's amountXof's ceiling (an attribute's number's too), and IntentGuidanceTerms' quantity's. */
export const MAX_AMOUNT = 1_000_000_000;
const MAX_QUANTITY = 1000;
/** The most categories a question offers (the contract's). */
const MAX_ASKED = 5;

/** The context as the model was given it (./prompts.ts `contextOf`), the fields validation reads. */
interface Given {
  readonly categories: readonly { readonly id: string; readonly name: string; readonly parent_id?: string }[];
  readonly products: readonly {
    readonly entry_id: string;
    readonly version: number;
    readonly title: string;
    readonly category_id: string;
  }[];
  readonly schemas: readonly { readonly category_id: string; readonly attributes: readonly Attribute[] }[];
  readonly terms: { readonly category_id?: string; readonly entry_id?: string };
  readonly vocabulary?: readonly GivenTerm[];
  readonly words: string;
}

/** A Studio term as the context gave it (./vocabulary.ts `contextTerm`). */
interface GivenTerm {
  readonly phrase: string;
  readonly kind: string;
  readonly category_id?: string;
  readonly key?: string;
  readonly value?: unknown;
}

/**
 * Whether a value term the context holds gives `key` the value `value` in `categoryId`: Studio's approved
 * words for that value, which the words hold (docs/plans/stage-2a-studio-ai.md section 3), so a number the
 * term gives counts as said.
 */
const termGives = (
  vocabulary: readonly GivenTerm[] | undefined,
  categoryId: string | undefined,
  key: string,
  value: unknown,
) =>
  categoryId !== undefined &&
  (vocabulary ?? []).some(
    (term) =>
      term.kind === "attribute_value" && term.category_id === categoryId && term.key === key && term.value === value,
  );

/**
 * What validation says of an answer: what it holds, with the problems of what was said but can't be held, or
 * the problems alone when nothing can. `invented` counts the facts nobody said, left out; `quoted`, beside
 * problems, is where the words hold each of the others, so a repair that leaves one out is seen; and whether it was
 * `misplaced`, under another category's key or none though one takes its unit, so that calling it a detail
 * (`isDetail`) puts it right.
 */
export type Quoted = readonly { readonly at: readonly number[]; readonly misplaced: boolean }[];
export type Checked<I> = (
  { readonly ok: I; readonly problems?: readonly string[] } | { readonly problems: readonly string[] }
) & { readonly invented?: number; readonly quoted?: Quoted };

/** What an answer holds beside the things it says: its question, and the words no fact of it holds. */
const BESIDE = ["clarification", "whole"];
/** How many things a partial answer holds, these aside: of two, the fuller is used (../guidance-messages.ts). */
export const heldIn = (said: unknown): number =>
  Object.entries(said as object).reduce(
    (sum, [name, each]: [string, unknown]) => sum + (BESIDE.includes(name) ? 0 : Array.isArray(each) ? each.length : 1),
    0,
  );

/** A value of a category's attribute as the words say it: a wish is preferred, anything else required. */
type Valued = ValueInput & { readonly importance: Importance; readonly source: SaidSource };

const wanted = ({ how }: Fact) => how === "must" || how === "wish";
const sorted = (problems: readonly string[]) => [...new Set(problems)].sort();

/** A category and those above it, as the context lists them. */
function lineOf(categories: Given["categories"], id: string): string[] {
  const line: string[] = [];
  for (let at: string | undefined = id; at !== undefined && !line.includes(at);) {
    line.push(at);
    at = categories.find((each) => each.id === at)?.parent_id;
  }
  return line;
}

/** Whether a negation takes the words' value away, or may put it right. */
const refuses = (negation: ReturnType<typeof negationOf>) => negation !== undefined && negation !== "doubtful";

/** Every place of the clause a quote starts in. */
const clauseOf = (words: readonly Word[], at: readonly number[]) =>
  [...words.keys()].filter((place) => words[place]?.clause === words[at[0] ?? 0]?.clause);

/** What the facts say of the category: one, or several to ask between; or that no category holds it. */
interface Categories {
  readonly ids: readonly string[];
  /** Whether a negation may be about the one category said. */
  readonly doubtful: boolean;
  readonly nowhere: boolean;
}

/**
 * The categories the facts name. One above another is the same thing said wider (« un frigo » as
 * Électroménager too, « de l'électroménager, un frigo »), so the narrower stands alone, unless words of its own
 * say something else (« frigo ou ventilateur »). One the words refuse isn't looked for, unless they
 * describe it there: « pas de riz brisé », « pas de téléphone d'occasion » refuse only what describes it.
 */
function categoriesSaid(
  { named, keyed, words, names }: Read,
  categories: Given["categories"],
  problems: string[],
): Categories {
  const places = new Map<string, readonly number[]>();
  const doubted = new Set<string>();
  let nowhere = false;
  const nameOf = (id: string) => categories.find((each) => each.id === id)?.name ?? "";
  for (const { how, at, value } of named.filter((fact) => fact.what === "CATEGORY")) {
    if (how === "unknown") {
      nowhere = true;
      continue;
    }
    if (typeof value !== "string" || !categories.some((each) => each.id === value)) {
      problems.push("category");
      continue;
    }
    const core = carriedAt(words, at, nameOf(value)) ?? contentOf(words, at);
    const negation = negationOf(words, core, names);
    const clause = clauseOf(words, core);
    // A detail describes what it follows: « pas de riz de 50 kg », not « un téléphone de 300 grammes pas de télé ».
    const end = core.at(-1) ?? 0;
    const described = [...named, ...keyed].some(
      ({ what, at: quoted }) =>
        what !== "CATEGORY" && quoted.some((place) => clause.includes(place) && (!isDetail(what) || place > end)),
    );
    if ((how === "not" || refuses(negation)) && !described) continue;
    if (negation !== undefined || orAnother(words, core)) doubted.add(value);
    places.set(value, [...(places.get(value) ?? []), ...at]);
  }
  const wider = (id: string, than: string) => {
    const at = places.get(id) ?? [];
    return (
      lineOf(categories, than).includes(id) &&
      (at.some((place) => places.get(than)?.includes(place)) || carriedAt(words, at, nameOf(id)) !== null)
    );
  };
  const all = [...places.keys()];
  const ids = all.filter((id) => !all.some((other) => other !== id && wider(id, other)));
  return { ids, doubtful: ids.some((id) => doubted.has(id)), nowhere: nowhere && ids.length === 0 };
}

/** « Neuf » after these says nothing new: « comme neuf », « remis à neuf ». */
const NOT_NEW = new Set(["comme", "quasi", "quasiment", "presque", "remis", "remise", "a", "cent", "mille", "vingt"]);
/** « Neuf » before a plural, a number or a unit is nine: « neuf téléphones », « neuf ans »; not before these. */
const AFTER_NEW = new Set(["sans", "dans", "plus", "moins", "mais", "tres", "sous", "jamais"]);
/** « Une occasion », « à l'occasion de » are the noun. */
const NOT_USED = new Set(["l", "une", "cette", "chaque", "toute", "grande", "quelle"]);
const USED = [
  ...["occasion", "occase", "usagee", "reconditionne", "reconditionnee", "france au revoir"],
  ...["seconde main", "deuxieme main", "2eme main", "2e main"],
];

/**
 * Where a fact's words say new or used; any others (« comme neuf », « usage », which is « usagé » or not) are the
 * model's reading, and wait for a tap.
 */
function conditionAt(
  words: readonly Word[],
  at: readonly number[],
  condition: "new" | "used",
): readonly number[] | null {
  const near = (place: number, by: number) =>
    words[place + by]?.clause === words[place]?.clause ? (words[place + by]?.text ?? "") : "";
  if (condition === "new") {
    const place = at.find((each) => {
      const after = near(each, 1);
      const counted = /^(?:cents?|mil.*)$|.{3}[sx]$/u.test(after) || unitOf(after) !== undefined;
      const nine = counted && !AFTER_NEW.has(after);
      const word = words[each]?.text ?? "";
      return /^neu(?:fs?|ves?)$/u.test(word) && !NOT_NEW.has(near(each, -1)) && !(word === "neuf" && nine);
    });
    return place === undefined ? null : [place];
  }
  for (const phrase of USED) {
    const run = runOf(words, at, phrase);
    if (run !== null && !NOT_USED.has(near(run[0] ?? 0, -1))) return run;
  }
  return null;
}

/**
 * The condition the facts say, whose words say it or not, and the question two of them or a refusal leave: none
 * when the words say the other one too (« neuf, pas d'occasion »).
 */
function conditionSaid<W extends Wanted>(
  { named, words, names }: Read,
  among: readonly W[],
  problems: string[],
): { readonly value?: { readonly value: W; readonly source: SaidSource }; readonly asks?: Clarification } {
  const found: { readonly value: W; readonly source: SaidSource }[] = [];
  const refused: W[] = [];
  for (const { value: said, how, at } of named.filter((each) => each.what === "CONDITION" && each.how !== "unknown")) {
    const value = among.find((each) => each === said);
    if (value === undefined) {
      problems.push("condition");
      continue;
    }
    const isNew = conditionAt(words, at, "new");
    const isUsed = conditionAt(words, at, "used");
    // Both named are « either »; so is « peu importe l'état », which « la couleur importe peu » isn't.
    const cores =
      value === "either"
        ? isNew !== null && isUsed !== null
          ? [isNew, isUsed]
          : [carriedAt(words, clauseOf(words, at), "importe état")]
        : [value === "new" ? (isUsed === null ? isNew : null) : isNew === null ? isUsed : null];
    const negations = cores.map((core) => (core === null ? "doubtful" : negationOf(words, core, names)));
    const alone = value === "either" || !cores.some((core) => core !== null && orAnother(words, core));
    if (how === "not" || negations.some(refuses)) refused.push(value);
    else found.push({ value, source: negations.includes("doubtful") || !alone ? "inferred" : "explicit" });
  }
  const [first] = found;
  if (refused.some((value) => first === undefined || first.value === value)) {
    return { asks: { reason: "negation", field: "condition" } };
  }
  if (first === undefined) return {};
  return found.some((each) => each.value !== first.value)
    ? { asks: { reason: "conflicting_values", field: "condition" } }
    : { value: first };
}

/** What the facts say of a category's attributes, by key. */
interface Attributes {
  readonly values: readonly Valued[];
  readonly unknown: readonly string[];
  /** The first key the words give two values, refuse without another one, or say something unread of. */
  readonly asks?: Clarification;
  /** The facts under a key the category doesn't have. */
  readonly strays: readonly Fact[];
  /** Where the words hold a measure that one of its keys takes and none says. */
  readonly unkeyed: readonly (readonly number[])[];
  /**
   * Whether every fact under a key the category doesn't have is only what a pack weighs or holds, which none of its
   * keys is in: « 25 kg » of rice as « poids_kg », « 5 litres » of oil as a fridge's capacity.
   */
  readonly packs: boolean;
}

/** The places of `at` whose words hold a figure. */
const figuresAt = (words: readonly Word[], at: readonly number[]) =>
  at.filter((place) => /\d/u.test(words[place]?.text ?? ""));

/** Units a number may be said in, as people write them: beside another than the attribute's, it isn't its value. */
const UNITS = [
  ...[["pouce", "po"], ["mm"], ["cm"], ["m", "metre"], ["g", "gr", "gramme"], ["kg", "kilo", "kilogramme"]],
  ...[["ml"], ["cl"], ["l", "litre"], ["mo"], ["go", "gb", "giga"], ["to"], ["w", "watt"], ["an"], ["mois"]],
] as const;
const unitOf = (word = "") => {
  const said = word.toLowerCase();
  const either = [said, said.replace(/(?<=.{2})s$/u, "")];
  return UNITS.find((unit) => unit.some((name) => either.includes(name)));
};

/**
 * The unit of the figure at `place`, after it in its clause: « 20l », « 5 litres ». One letter is a unit only for
 * litres and watts, never where it's the start of a word: « j'en veux 2, l'une pour ma mère ».
 */
function measuredIn(words: readonly Word[], text: string, place: number): ReturnType<typeof unitOf> {
  const [figure, next] = [words[place], words[place + 1]];
  if (!/^\d+$/u.test(figure?.text ?? "") || next === undefined || next.clause !== figure?.clause) return undefined;
  const letter = new RegExp(`(?<![\\d.,])${figure.text} ?[lw](?![\\p{L}\\p{N}'’])`, "iu");
  return next.text.length > 1 || letter.test(text) ? unitOf(next.text) : undefined;
}

/** What a pack weighs or holds is said in one of these. */
const PACK_UNITS = ["g", "kg", "ml", "cl", "l"].map((name) => unitOf(name));

/** Whether every figure `value` the words hold is a measure's, by its unit. */
function onlyMeasured(words: readonly Word[], text: string, value: Fact["value"]): boolean {
  const places = [...words.keys()].filter((place) => words[place]?.text === String(value));
  return places.length > 0 && places.every((place) => measuredIn(words, text, place) !== undefined);
}

/**
 * Whether « ou » joins the words at `core` to others, their unit aside: « 32 ou 43 pouces », « noir ou blanc »,
 * whose other one the model may have left out. « Ou plus » is no other.
 */
function orAnother(words: readonly Word[], core: readonly number[]): boolean {
  const [first = 0, last = first] = [core[0], core.at(-1)];
  const word = (place: number) => (words[place]?.clause === words[first]?.clause ? (words[place]?.text ?? "") : "");
  let before = first - 1;
  while (LINKS.has(word(before))) before -= 1;
  const after = unitOf(word(last + 1)) === undefined ? last + 1 : last + 2;
  const within = words.slice(first + 1, last).some((each) => each.text === "ou");
  return within || word(before) === "ou" || (word(after) === "ou" && word(after + 1) !== "plus");
}

/**
 * Whether the words give the number at `core` as the most: « pas plus de 43 pouces », « 43 pouces maximum ». Most
 * keys read theirs as the least, and the context doesn't say which.
 */
function atMost(words: readonly Word[], core: readonly number[]): boolean {
  const [first = 0, last = first] = [core[0], core.at(-1)];
  const said = (from: number, to: number) =>
    words
      .slice(Math.max(0, from), to)
      .filter((each) => each.clause === words[first]?.clause)
      .map((each) => each.text)
      .join(" ");
  return (
    /(?:^| )(?:pas plus|au plus|(?<!au )(?<!pas )moins|(?<!\d )max(?:i|imum)?)(?: de?)?$/u.test(
      said(first - 4, first),
    ) || /^(?:\p{L}+ )?(?:max(?:i|imum)?|au plus)(?! \d)(?: |$)/u.test(said(last + 1, last + 5))
  );
}

/** Whether the words give `value` in another unit than the attribute's alone: « 33 cl » isn't 33 litres. */
function inAnotherUnit(words: readonly Word[], value: number, unit: string | undefined): boolean {
  const mine = unitOf(unit);
  const last = String(value).split(".").at(-1);
  const said = words.flatMap(({ text }, place) =>
    text === last ? [unitOf(words[place + 1]?.text)].filter((each) => each !== undefined) : [],
  );
  return mine !== undefined && said.length > 0 && !said.includes(mine);
}

/** Where a fact's words carry `value` of `attribute`, or null: for a number, its figures or the whole quote. */
function valueAt(
  { at }: Fact,
  words: readonly Word[],
  attribute: Attribute,
  value: ValueInput,
): readonly number[] | null {
  if (attribute.type === "number") {
    const figures = figuresAt(words, at);
    return figures.length === 0 ? contentOf(words, at) : figures;
  }
  const names =
    attribute.type === "boolean"
      ? [attribute.label, attribute.key]
      : [String(value.value), attribute.choices.find((choice) => choice.value === value.value)?.label ?? ""];
  for (const name of names) {
    const places = carriedAt(words, at, name);
    if (places !== null) return places;
  }
  return null;
}

/**
 * The attributes' values the facts say, against the schema of `categoryId`, the category the terms will hold. A
 * number is one its quote holds, or Studio's term gives; in letters or in another unit, it waits. A choice or a
 * yes the words don't carry (« connectée » for the Wi-Fi) is the model's reading, `inferred`, and waits too; so
 * does a value a negation may be about, and a no nobody refused. A key is unknown when they say they don't know
 * it; words the model couldn't read, and no other fact did (« un grand frigo »), are a question about it.
 */
function attributesSaid(
  { keyed, named, words, names }: Read,
  categoryId: string | undefined,
  { schemas, vocabulary, words: text }: Pick<Given, "schemas" | "vocabulary" | "words">,
  problems: string[],
): Attributes {
  const schema = schemas.find((each) => each.category_id === categoryId)?.attributes;
  const values: Valued[] = [];
  const unknown: string[] = [];
  const unread: string[] = [];
  const readAt = new Set(
    [...named, ...keyed].filter(({ how, what }) => how !== "unknown" && !isDetail(what)).flatMap(({ at }) => at),
  );
  const refused: { readonly key: string; readonly value: Fact["value"]; readonly corrects: boolean }[] = [];
  const twice: string[] = [];
  const strays: Fact[] = [];
  // A measure one of its keys takes, which none of them says: « 200 litres » as a fridge's PACK, or under a key it
  // hasn't. Its need would be lost in silence. « 200 litres, avec un congélateur de 50 litres » says its own.
  const sizes = (schema ?? []).flatMap((each) =>
    each.type === "number" ? [{ key: each.key, unit: unitOf(each.unit) }] : [],
  );
  const missing = sizes.filter(
    ({ unit }) => !sizes.some((each) => each.unit === unit && keyed.some(({ what }) => what === each.key)),
  );
  const unkeyedAt = ({ at }: Fact) =>
    at.filter((place) => {
      const unit = measuredIn(words, text, place);
      return unit !== undefined && missing.some((each) => each.unit === unit);
    });
  for (const fact of keyed) {
    const another = schemas.some(({ attributes }) => attributes.some((each) => each.key === fact.what));
    if (schema === undefined && another) {
      problems.push("no_category");
      break;
    }
    const attribute = schema?.find((each) => each.key === fact.what);
    if (schema === undefined || attribute === undefined) {
      // Another category's, or made up: the shape the model was asked for doesn't keep it from that.
      strays.push(fact);
      if (unkeyedAt(fact).length > 0) continue;
      if (another) problems.push("key");
      else problems.push("made_up_key");
      continue;
    }
    const { key, type } = attribute;
    if (fact.how === "unknown") {
      if (notKnown(words, fact.at)) unknown.push(key);
      else if (contentOf(words, fact.at).some((place) => !readAt.has(place))) unread.push(key);
      continue;
    }
    if (fact.how === "not") {
      refused.push({ key, value: fact.value, corrects: false });
      continue;
    }
    const value = { type, key, value: fact.value } as ValueInput;
    if (
      typeof value.value !== { choice: "string", number: "number", boolean: "boolean" }[type] ||
      !attributesFit([value], schema) ||
      (value.type === "number" && (value.value < 0 || value.value > MAX_AMOUNT))
    ) {
      problems.push("value");
      continue;
    }
    const core = valueAt(fact, words, attribute, value);
    // « Le wifi serait un plus, pas obligatoire » says a wish twice.
    const about = fact.how === "wish" ? [...names, ...OPTIONAL] : names;
    const negation = negationOf(words, core ?? contentOf(words, fact.at), about);
    // « non 43 » puts a number right, « non raffinée » refuses a word.
    const taken = refuses(negation) && !(negation === "corrected" && value.type === "number");
    if (taken && value.value !== false) {
      refused.push({ key, value: fact.value, corrects: negation === "corrected" });
      continue;
    }
    let source: SaidSource;
    if (termGives(vocabulary, categoryId, key, value.value)) source = "explicit";
    else if (value.type === "number") {
      const said = numberSaid(fact, words, text, value.value);
      if (said === null) {
        problems.push("number_not_said");
        continue;
      }
      const unit = attribute.type === "number" ? attribute.unit : undefined;
      source = inAnotherUnit(words, value.value, unit) || atMost(words, core ?? []) ? "inferred" : said;
    } else source = core !== null && (value.value !== false || taken) ? "explicit" : "inferred";
    // « Pas besoin de wifi » isn't a television without it: only « sans » or « pas de » is.
    if (negation === "doubtful" || negation === "unneeded" || (core !== null && orAnother(words, core))) {
      source = "inferred";
    }
    const before = values.find((each) => each.key === key);
    if (before === undefined) {
      values.push({ ...value, importance: fact.how === "wish" ? "preferred" : "required", source });
    } else if (before.value !== value.value) twice.push(key);
  }
  const unkeyed = [...named.filter(({ what }) => what === "PACK"), ...strays]
    .map(unkeyedAt)
    .filter((places) => places.length > 0);
  if (unkeyed.length > 0) problems.push("unkeyed");
  const isPack = ({ at }: Fact) => {
    const figures = figuresAt(words, at);
    return figures.length > 0 && figures.every((place) => PACK_UNITS.includes(measuredIn(words, text, place)));
  };
  const packs = schema !== undefined && !sizes.some(({ unit }) => PACK_UNITS.includes(unit)) && strays.every(isPack);
  // A refusal beside another value of the key asks nothing, unless it may put that value right.
  const other = (key: string) => values.find((value) => value.key === key)?.value;
  const corrected = refused.find(
    ({ key, value, corrects }) => corrects && other(key) !== undefined && other(key) !== value,
  );
  const conflict = twice[0] ?? corrected?.key;
  const no = refused.find(({ key, value }) => {
    const held = other(key);
    return held === undefined || typeof held === "boolean" || value === null || value === held;
  })?.key;
  const asks: Clarification | undefined =
    conflict !== undefined
      ? { reason: "conflicting_values", key: conflict }
      : no !== undefined
        ? { reason: "negation", key: no }
        : unread[0] !== undefined && other(unread[0]) === undefined
          ? { reason: "unknown_specification", key: unread[0] }
          : undefined;
  return {
    values: values.filter((each) => !twice.includes(each.key) && each.key !== corrected?.key),
    unknown: [...new Set(unknown)].filter((key) => other(key) === undefined),
    ...(asks === undefined ? {} : { asks }),
    strays,
    unkeyed,
    packs,
  };
}

/** An answer's facts about what the mode names in capitals, and those about an attribute's key. */
interface Read {
  readonly words: readonly Word[];
  readonly named: readonly Fact[];
  readonly keyed: readonly Fact[];
  /** What a negation may be about beside a fact's own words: the context's yeses, choices and brands. */
  readonly names: readonly string[];
}

/**
 * The answer read, with its problems, or its one problem when it's no list of facts. `before` is where its first
 * try quoted each fact: a repair that says nothing more of one of those places left out something the words say
 * (`dropped`, a code no model is sent: there's no second repair). One about no key of the context's isn't kept
 * for that, nor a detail, unless it holds a measure a key takes: leaving it out is the right repair. Calling it a
 * detail, or giving it a key made up, says it only when it was `misplaced`: said of a value the server refused, it
 * would lose the need in silence.
 */
function read(
  text: string,
  { words, schemas, brands = [] }: Pick<Given, "words" | "schemas"> & { readonly brands?: readonly string[] },
  about: readonly string[],
  before: Quoted = [],
) {
  const answer = factsIn(text, words);
  if ("broken" in answer) return answer;
  const { facts, problems } = answer;
  const attributes = schemas.flatMap((schema) => schema.attributes);
  const known = facts.filter(
    ({ what }) => !isDetail(what) && (about.includes(what) || attributes.some(({ key }) => key === what)),
  );
  const dropped = before.some(
    ({ at: places, misplaced }) =>
      !(misplaced ? facts : known).some(({ at }) => places.some((place) => at.includes(place))),
  );
  return {
    ...answer,
    problems: [...problems, ...(dropped ? ["dropped"] : [])],
    known,
    named: facts.filter((fact) => about.includes(fact.what)),
    keyed: facts.filter((fact) => !about.includes(fact.what)),
    names: [
      ...["neuf", "neuve", ...USED, ...brands],
      ...attributes.flatMap((each) =>
        each.type === "boolean"
          ? [each.label]
          : each.type === "choice"
            ? each.choices.flatMap(({ value, label }) => [value, label])
            : [],
      ),
    ],
  };
}

/** Where the words hold each fact a repair is to say again. */
const quotesOf = (known: readonly Fact[], { strays, unkeyed }: Attributes): Quoted => [
  ...known.map((fact) => ({ at: fact.at, misplaced: strays.includes(fact) })),
  ...unkeyed.map((at) => ({ at, misplaced: true })),
];

/**
 * `said` with its problems and what nobody said. When something was said that can't be held, and nothing else is
 * asked, the question is what the user meant (`unknown_specification`), unless it's a pack's size alone (`packs`), which
 * says no more than a `PACK`. With nothing held or asked either, the problems alone.
 */
function checked<I extends { readonly clarification?: Clarification }>(
  said: I,
  problems: readonly string[],
  invented: number,
  quoted: Quoted,
  packs: boolean,
): Checked<I> {
  const left = invented === 0 ? {} : { invented };
  if (problems.length === 0) return { ok: said, ...left };
  const counts = { problems: sorted(problems), quoted, ...left };
  const empty = Object.values(said).every((value) => Array.isArray(value) && value.length === 0);
  if (empty) return counts;
  const silent = packs && problems.every((problem) => problem === "key" || problem === "made_up_key");
  return { ok: { ...(silent ? {} : { clarification: { reason: "unknown_specification" } }), ...said }, ...counts };
}

/**
 * `text`, the model's raw answer to a buyer's words, against `context`, the JSON text it was given; `before`, when
 * it's a repair (`read`).
 */
export function validated(text: string, context: string, before?: Quoted): Checked<Interpretation> {
  const given = JSON.parse(context) as Given;
  const answer = read(text, given, ABOUT.individual_search, before);
  if ("broken" in answer) return { problems: [answer.broken] };
  const { named, keyed, words, problems } = answer;
  let { invented } = answer;
  const about = (what: string) => named.filter((fact) => fact.what === what && wanted(fact));
  const held = given.terms.category_id;
  const { ids: categories, doubtful, nowhere } = categoriesSaid(answer, given.categories, problems);

  // The product: the one entry named, in a category said when one is. The buyer always confirms it, by its
  // picture: the words may say a size, a colour or a brand that another entry has too (ai §5.2).
  const entries = new Map<string, Given["products"][number]>();
  for (const { at, value } of about("PRODUCT")) {
    const known = given.products.find((each) => each.entry_id === value);
    if (known === undefined) problems.push("product");
    else {
      // Its title's words among the quote's: « pas le Novaphone A5 » refuses it.
      const title = wordsOf(known.title).map(({ text: word }) => word);
      const own = at.filter((place) => title.includes(words[place]?.text ?? ""));
      const negation = negationOf(words, own.length === 0 ? contentOf(words, at) : own, answer.names);
      if (!refuses(negation)) entries.set(known.entry_id, known);
    }
  }
  const [entry] = entries.size === 1 ? entries.values() : [];
  const line = entry === undefined ? [] : lineOf(given.categories, entry.category_id);
  const fits = entry !== undefined && (categories.length === 0 || categories.some((id) => line.includes(id)));
  if (entry !== undefined && !fits) problems.push("product_category");
  const product = fits ? { entry_id: entry.entry_id, version: entry.version, source: "inferred" as const } : undefined;
  // Several entries of one category name that one, and choose none.
  const [shared, ...others] = new Set([...entries.values()].map((each) => each.category_id));

  // The category: the one said; of several, the product's, else a question between them; with none said, the
  // products' when it isn't in the one the terms hold, for the merge to weigh against what the buyer chose
  // (./sessions.ts `interpreted`). Said is the model's word: one the buyer's words don't name still waits
  // (../intent-guidance.ts `asHeard`).
  const [first] = categories;
  const of = shared === undefined || others.length > 0 ? undefined : shared;
  const moves =
    first === undefined && of !== undefined && (held === undefined || !lineOf(given.categories, of).includes(held));
  const category =
    first !== undefined && categories.length === 1
      ? { id: first, source: doubtful ? ("inferred" as const) : ("explicit" as const) }
      : of !== undefined && moves
        ? { id: of, source: "explicit" as const }
        : of !== undefined && categories.length > 1 && fits
          ? { id: of, source: "inferred" as const }
          : undefined;
  const between = categories.length > 1 && !fits;

  // Between categories, whose attributes the words give isn't known yet.
  const categoryId = (fits ? entry.category_id : undefined) ?? category?.id ?? held;
  const attributes = attributesSaid(
    between ? { ...answer, named: [], keyed: [] } : answer,
    categoryId,
    given,
    problems,
  );
  const condition = conditionSaid(answer, ["new", "used", "either"], problems);

  // Never a measure's own number, whether a key holds it or not: « 43 pouces » isn't 43 televisions, nor 43 F CFA,
  // and « 5 litres » of oil isn't 5 cans. In « 5 bidons de 5 litres », the first 5 has no unit, so it may be one.
  const measured = ({ at, value }: Fact) =>
    keyed.some((fact) => fact.value === value && figuresAt(words, fact.at).some((place) => at.includes(place))) ||
    onlyMeasured(words, given.words, value);

  const counts = new Map<number, SaidSource>();
  for (const fact of about("QUANTITY")) {
    const { value, at } = fact;
    if (measured(fact)) invented += 1;
    else if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_QUANTITY) {
      problems.push("quantity");
    } else {
      const only = value === 1 && at.some((place) => ["seul", "seule"].includes(words[place]?.text ?? ""));
      const how = only ? "inferred" : numberSaid(fact, words, given.words, value);
      if (how !== null) counts.set(value, how);
      // « une télé »: one is what a request asks for anyway.
      else if (value !== 1) problems.push("number_not_said");
    }
  }
  const [count] = counts.size === 1 ? counts : [];

  // A budget is only ever said (T8), and waits for the buyer's tap whatever says it. Of two (« entre 60 000 et
  // 85 000 », « 150 000, non, 120 000 »), the last.
  let budget: Interpretation["max_total_xof"];
  for (const fact of about("BUDGET")) {
    const { value } = fact;
    if (measured(fact)) invented += 1;
    else if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_AMOUNT) {
      problems.push("budget");
    } else if (numberSaid(fact, words, given.words, value) === null) problems.push("number_not_said");
    else budget = { value, source: "explicit" };
  }

  const clarification: Clarification | undefined = between
    ? { reason: "ambiguous_term", category_ids: categories.slice(0, MAX_ASKED) }
    : (attributes.asks ??
      condition.asks ??
      (counts.size > 1
        ? { reason: "conflicting_values", field: "quantity" }
        : nowhere && entries.size === 0
          ? { reason: "unknown_specification" }
          : undefined));
  return checked(
    {
      ...(category === undefined ? {} : { category }),
      ...(product === undefined ? {} : { product }),
      requirements: attributes.values,
      unknown_keys: attributes.unknown,
      ...(condition.value === undefined ? {} : { condition: condition.value }),
      ...(count === undefined ? {} : { quantity: { value: count[0], source: count[1] } }),
      ...(budget === undefined ? {} : { max_total_xof: budget }),
      ...(clarification === undefined ? {} : { clarification }),
    },
    problems,
    invented,
    quotesOf(answer.known, attributes),
    attributes.packs,
  );
}

// ---- Mes produits' search (merchant_product_selection, response version 4; docs/plans/stage-2a-merchant.md
// section 3): filters on the published catalog alone, so no product, quantity, budget or price passes.

/** A validated answer in Mes produits' mode: the filters the words said, by ids, keys and values. */
export interface SelectionInterpretation {
  readonly category?: { readonly id: string; readonly source: SaidSource };
  readonly brand?: { readonly value: string; readonly source: SaidSource };
  readonly attributes: readonly (ValueInput & { readonly source: SaidSource })[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: "new" | "used"; readonly source: SaidSource };
  readonly clarification?: Clarification;
}

/** The context as the model was given it in Mes produits' mode (./prompts.ts `selectionContextOf`). */
interface SelectionGiven extends Omit<Given, "products" | "terms"> {
  readonly brands: readonly string[];
  readonly filters: { readonly category_id?: string };
}

/** A value as a filter keeps it: it has no importance, since a wish narrows as a need does. */
const filterOf = ({ type, key, value, source }: Valued) =>
  ({ type, key, value, source }) as ValueInput & { readonly source: SaidSource };

/** The one of `known` that `value` is, whatever its accents, its spaces and the order of its words: « 25% de brisures ». */
function knownAs(value: Fact["value"], known: readonly string[]): string | undefined {
  const same = (name: string) =>
    wordsOf(name)
      .map(({ text }) => singular(text))
      .filter((text) => !LINKS.has(text))
      .sort()
      .join(" ");
  if (typeof value !== "string") return undefined;
  const nearer = [(name: string) => name, folded, same];
  return nearer
    .map((as) => (as(value) === "" ? undefined : known.find((each) => as(each) === as(value))))
    .find((each) => each !== undefined);
}

/** A brand or a grade, as the context spells it: one of the catalog's (`known`), never a new one; of two, neither. */
function spelledSaid(
  { named, words, names }: Read,
  what: "BRAND" | "GRADE",
  known: readonly string[],
  unknown: () => void,
): { readonly value: string; readonly source: SaidSource } | undefined {
  const found = new Map<string, SaidSource>();
  for (const { at, value } of named.filter((fact) => fact.what === what && wanted(fact))) {
    const name = knownAs(value, known);
    const core = carriedAt(words, at, name ?? "");
    const negation = negationOf(words, core ?? contentOf(words, at), names);
    if (name === undefined) unknown();
    else if (!refuses(negation)) {
      const sure = core !== null && negation === undefined && !orAnother(words, core);
      found.set(name, sure ? "explicit" : "inferred");
    }
  }
  const [only] = found.size === 1 ? found : [];
  return only === undefined ? undefined : { value: only[0], source: only[1] };
}

/** `text`, the model's raw answer in Mes produits' mode, against `context`; `before`, when it's a repair (`read`). */
export function validatedSelection(text: string, context: string, before?: Quoted): Checked<SelectionInterpretation> {
  const given = JSON.parse(context) as SelectionGiven;
  const answer = read(text, given, ABOUT.merchant_product_selection, before);
  if ("broken" in answer) return { problems: [answer.broken] };
  const { problems, invented } = answer;
  const { ids: categories, doubtful, nowhere } = categoriesSaid(answer, given.categories, problems);
  const [first] = categories;
  const between = categories.length > 1;

  const brand = spelledSaid(answer, "BRAND", given.brands, () => problems.push("brand"));

  const attributes = attributesSaid(
    between ? { ...answer, named: [], keyed: [] } : answer,
    first ?? given.filters.category_id,
    given,
    problems,
  );
  const condition = conditionSaid(answer, ["new", "used"], problems);
  const clarification: Clarification | undefined = between
    ? { reason: "ambiguous_term", category_ids: categories.slice(0, MAX_ASKED) }
    : (attributes.asks ??
      condition.asks ??
      (nowhere && brand === undefined ? { reason: "unknown_specification" } : undefined));
  return checked(
    {
      ...(first === undefined || between
        ? {}
        : { category: { id: first, source: doubtful ? "inferred" : "explicit" } }),
      ...(brand === undefined ? {} : { brand }),
      attributes: attributes.values.map(filterOf),
      unknown_keys: attributes.unknown,
      ...(condition.value === undefined ? {} : { condition: condition.value }),
      ...(clarification === undefined ? {} : { clarification }),
    },
    problems,
    invented,
    quotesOf(answer.known, attributes),
    attributes.packs,
  );
}

// ---- Le Prix du Jour's search (daily_price_search, response version 4; docs/plans/stage-3-price-guidance.md section
// 3): what a followed pack is called, its brand, grade and size, and its category's values. No price passes.

/** A validated answer in Le Prix du Jour's mode: the filters the words said, by names, ids, keys and values. */
export interface DailyInterpretation extends Omit<SelectionInterpretation, "condition"> {
  readonly name?: { readonly value: string; readonly source: SaidSource };
  readonly grade?: { readonly value: string; readonly source: SaidSource };
  readonly size?: { readonly value: PackSize; readonly source: SaidSource };
  /**
   * All the words that may call it, when no fact holds some of them (./left-out.ts): « huile d'olive » of a name or a
   * category « huile », or those left out alone. Whoever looks for the packs says what comes of it (../price-guidance.ts).
   */
  readonly whole?: string;
}

/** The context as the model was given it in Le Prix du Jour's mode (./prompts.ts `dailyContextOf`). */
interface DailyGiven extends SelectionGiven {
  readonly names: readonly string[];
  readonly grades: readonly string[];
}

/** The longest name a filter holds (the contract's DailyPriceFilters). */
const MAX_NAME = 100;
/** A size as people write it: « 25 kg », « 1,5 litre », « 33cl », « 4x25kg ». */
const SIZE_UNIT = String.raw`(kgs?|kilos?|kilogrammes?|g|grs?|grammes?|ml|millilitres?|cl|centilitres?|litres?|l)(?![\p{L}\p{N}'’])`;
const SIZE = new RegExp(String.raw`(?:(?<![\p{L}\p{N}])|(?<=\d ?x))(\d{1,6})(?:[.,](\d{1,3}))? ?${SIZE_UNIT}`, "giu");
/** « Un kilo », « un litre »: here « un » is a number. */
const ONE = /(?<![\p{L}\p{N}])une? (?=(?:kilo|kilogramme|litre)(?!\p{L}))/giu;

/** What joins two numbers of one range, one fraction or one list: « 5 à 10 kg », « 1/2 litre », « 5 kg, 10 kg », « 1 kg 500 g ». */
const JOINT = String.raw`(?: ?[-–/⁄+,] ?| (?:à|a|et|ou) | ?)`;
/** A number of three figures at most just before, alone or with its unit: « 2 500 g », never the price of « 15 000 25 kg ». */
const NUMBER_BEFORE = new RegExp(String.raw`(?<!\d|\d[ .])\d{1,3}(?:[.,]\d{1,3})? ?(?:${SIZE_UNIT})?${JOINT}$`, "iu");
const SIZE_AFTER = new RegExp(String.raw`^${JOINT}\d{1,6}(?:[.,]\d{1,3})? ?${SIZE_UNIT}`, "iu");
/** A number after without a unit, which may be the rest of the size (« 1 kg 500 »), and is no amount of money. */
const NUMBER_AFTER =
  /^(?: ?([-–/⁄+]) ?| (à|a|ou) | et | ?)(\d{1,3})(?![\d]|[ .,]\d{3}(?!\d)| ?(?:f|frs?|francs?|f ?cfa|cfa|xof|mil|mille)(?!\p{L}))/iu;
const PART_AFTER = /^ et (?:demie?|quart|trois[ -]quarts)(?!\p{L})/iu;
const LAST_OF_CLAUSE = /^ ?(?:$|[,;:.!?()\n])/u;

/** What stands before a size that is only a bound or an idea of it: « à partir de 5 kg », « en dessous de 10 kg ». */
const ABOUT_BEFORE =
  /(?:^| )(?:au moins|au plus|min(?:i|imum)?|max(?:i|imum)?|plus|moins|(?:plus|moins) (?:grande?|petite?|grosse?|gros|lourde?)s?|superieure?s? a|inferieure?s? a|(?:au|en) dessus|(?:au|en) dessous|a partir|jusqu a|environ|vers|presque|pres|autour|a peu pres|de l ordre|dans les)(?: (?:de|d|que))?$/u;
/** And what stands after it: « 25 kg ou plus », « 25 kg minimum »; not « 25 kg au moins cher ». */
const ABOUT_AFTER =
  /^(?:(?:ou|et) (?:plus|moins|au dela|(?:au|en) dessus|(?:au|en) dessous)|au plus|au moins(?! cher)|min(?:i|imum)?|max(?:i|imum)?|environ|a peu pres)(?! \d)(?: |$)/u;

/**
 * How the words give a size: `whole`; `unsure`, beside a number that may be its own (« 25 kg 2 sacs »); or `unclear`,
 * one of a range or a list, a part of one, a bound, or two of 500 g for « 2 500 g », which is no pack's size.
 */
type SizeHeard = "whole" | "unsure" | "unclear";

/** The sizes `text` holds, in the catalog's units (33 cl is 330 ml), each as the words around it give it. */
function sizesIn(text: string): readonly { readonly value: PackSize; readonly heard: SizeHeard }[] {
  const said = text.normalize("NFKC").replaceAll(/\s+/gu, " ");
  return [...said.matchAll(SIZE)]
    .map((match) => {
      const [all, whole = "", decimals = "", unit = ""] = match;
      const [before, after] = [said.slice(0, match.index), said.slice(match.index + all.length)];
      return { value: sizeOf(whole, decimals, unit), heard: heardSize(before, decimals, unit, after) };
    })
    .filter(({ value }) => value.value > 0);
}

function sizeOf(whole: string, decimals: string, unit: string): PackSize {
  const value = Number(`${whole}.${decimals === "" ? "0" : decimals}`);
  const said = unit.toLowerCase();
  // In hundredths of a millilitre, so 33,3 cl is 333 ml and not a neighbour of it.
  if (said.startsWith("c")) return { value: Math.round(value * 1_000) / 100, unit: "ml" };
  return { value, unit: said.startsWith("k") ? "kg" : said.startsWith("g") ? "g" : said.startsWith("m") ? "ml" : "l" };
}

function heardSize(before: string, decimals: string, unit: string, after: string): SizeHeard {
  const weight = (each: string) => /^[kg]/iu.test(each);
  // « 25 kg, 5 litres »: a weight and a volume are never one range.
  const joined = (found: RegExpExecArray | null) =>
    found !== null && (found[1] === undefined || weight(found[1]) === weight(unit));
  if (joined(NUMBER_BEFORE.exec(before)) || joined(SIZE_AFTER.exec(after)) || PART_AFTER.test(after)) return "unclear";
  // « 5.000 g » is 5 g or 5 000.
  if (decimals.length === 3 && !/^(?:k|l)/iu.test(unit)) return "unclear";
  if (/[<>≤≥~≈±] ?$/u.test(before) || /^ ?\+/u.test(after)) return "unclear";
  const clause = (part: string, at: number) => folded(part.split(/[,;:!?()\n]|\.(?=\s|$)/u).at(at) ?? "");
  if (ABOUT_BEFORE.test(clause(before, -1)) || ABOUT_AFTER.test(clause(after, 0))) return "unclear";
  const number = NUMBER_AFTER.exec(after);
  if (number === null) return "whole";
  const [all, sign, word, figures = ""] = number;
  const its = figures.length === 3 || LAST_OF_CLAUSE.test(after.slice(all.length));
  return its || sign !== undefined || word !== undefined ? "unclear" : "unsure";
}

/**
 * The size the `PACK` facts say, and those under a key the category doesn't have (`strays`: « poids_kg »), read from
 * the words themselves, never from the model's value: in figures, `explicit`; in letters (« vingt-cinq kilos »),
 * beside a negation or `unsure` (`SizeHeard`), a reading that waits for a tap. Two sizes, one « ou » another, or one
 * the words leave `unclear` are none: the packs found then say which there are.
 */
function packSizeSaid(
  { named, words, names }: Read,
  strays: readonly Fact[],
  text: string,
): DailyInterpretation["size"] {
  const found = new Map<string, { readonly value: PackSize; readonly source: SaidSource }>();
  for (const fact of [...named.filter((each) => each.what === "PACK"), ...strays].filter(wanted)) {
    const core = contentOf(words, fact.at);
    const negation = negationOf(words, core, names);
    if (refuses(negation) || orAnother(words, core)) return undefined;
    // A quote may be the figures alone (« 25 » of « 25 kg »): the word right after them is their unit, or none is.
    const [last, next] = [words[fact.at.at(-1) ?? -1], words[(fact.at.at(-1) ?? -1) + 1]];
    const quote = next !== undefined && next.clause === last?.clause ? `${fact.said} ${next.text}` : fact.said;
    const quoted = keysOf(lettersRead(quote));
    const sizes = sizesIn(lettersRead(text)).filter(({ value }) => quoted.includes(sizeKey(value)));
    if (sizes.some(({ heard }) => heard === "unclear")) return undefined;
    const written = keysOf(text);
    for (const { value, heard } of sizes) {
      const sure = written.includes(sizeKey(value)) && negation === undefined && heard === "whole";
      found.set(sizeKey(value), { value, source: sure ? "explicit" : "inferred" });
    }
  }
  return found.size === 1 ? [...found.values()][0] : undefined;
}
const sizeKey = ({ value, unit }: PackSize) => `${String(value)} ${unit}`;
const keysOf = (text: string) => sizesIn(text).map(({ value }) => sizeKey(value));
const lettersRead = (text: string) => inFigures(text.replaceAll(ONE, "1 "));

/**
 * The name a followed product is called by, of the words of `called` (the catalog's own) that those of `name` start,
 * four letters or more of one, a shorter one whole; or null when one of them starts none.
 */
function calledSo(name: string, called: string): string | null {
  const words = wordsOf(called);
  const places = wordsOf(name).map(({ text }) => {
    const part = singular(text);
    return words.findIndex((each) => (part.length < 4 ? singular(each.text) === part : each.text.startsWith(part)));
  });
  if (places.length === 0 || places.includes(-1)) return null;
  return [...new Set(places)].map((place) => writtenAt(called, [place])).join(" ");
}

/** What a product is called, and where the words say it. */
interface Called {
  readonly said: NonNullable<DailyInterpretation["name"]>;
  readonly at: readonly number[];
}

/**
 * The product's name the `NAME` facts give, the first of them (one search at a time, which the page shows), with where
 * the words say it: the buyer's own words as they wrote them, `explicit`; or the catalog's for them (`calledSo`), a
 * reading that waits for a tap. Neither is a problem, since nothing says where it came from; the model's own spelling
 * is never kept (T67).
 */
function nameSaid({ named, words, names }: Read, given: DailyGiven, problems: string[]): Called | undefined {
  for (const { at, value } of named.filter((fact) => fact.what === "NAME" && wanted(fact))) {
    const core = typeof value === "string" ? carriedAt(words, at, value) : null;
    const places = core ?? contentOf(words, at);
    const name =
      core !== null
        ? spelledAs(given.words, words, core)
        : typeof value === "string"
          ? given.names.map((each) => calledSo(value, each)).find((each) => each !== null)
          : undefined;
    if (name === undefined || name.length > MAX_NAME) {
      problems.push("name");
      continue;
    }
    const negation = negationOf(words, places, names);
    if (refuses(negation)) continue;
    const sure = core !== null && negation === undefined && !orAnother(words, core);
    return { said: { value: name, source: sure ? "explicit" : "inferred" }, at: places };
  }
  return undefined;
}

/** The words at `core` as the buyer wrote them, with the small ones that lead to one: « huile de palme », « riz parfumé » of « riz blanc parfumé ». */
function spelledAs(text: string, words: readonly Word[], core: readonly number[]): string {
  const [first, last] = [Math.min(...core), Math.max(...core)];
  // Never the « l » of « 5l ».
  const small = (place: number) => LINKS.has(words[place]?.text ?? "") && !/^\d/u.test(words[place - 1]?.text ?? "");
  const leads = (place: number): boolean => small(place) && (core.includes(place + 1) || leads(place + 1));
  const runs: number[][] = [];
  for (let place = first; place <= last; place += 1) {
    if (!core.includes(place) && !leads(place)) continue;
    const run = runs.at(-1);
    if (run?.at(-1) === place - 1 && words[place]?.clause === words[place - 1]?.clause) run.push(place);
    else runs.push([place]);
  }
  return runs.map((run) => writtenAt(text, run)).join(" ");
}

/** Whether `fact` is a grade that no followed pack has: « parfumé », « de bonne qualité ». */
const isStrange = (fact: Fact, grades: readonly string[]) =>
  fact.what === "GRADE" && wanted(fact) && knownAs(fact.value, grades) === undefined;

/**
 * The places each value of `answer` takes: its own words, however much its quote holds (« bidon d'huile d'olive de 5
 * litres » says 5 litres, « huile d'olive » of the category « Huiles » says « huile »). With them go a key's label
 * (« écran 43 pouces »), a word Studio lists as unclear, which has a question of its own, and a product they refuse.
 */
function heldBy({ words, named, keyed, names }: Read, given: DailyGiven): ReadonlySet<number> {
  const text = (place: number) => words[place]?.text ?? "";
  const counted = (place: number) => /^\d/u.test(inFigures(text(place)));
  const labels = given.schemas.flatMap(({ attributes }) => attributes).map(({ key, label }) => [key, label] as const);
  const own = (fact: Fact): readonly number[] => {
    const { what, at, value } = fact;
    if (what === "NAME") {
      const name = contentOf(words, at);
      return !wanted(fact) || refuses(negationOf(words, name, names)) ? name : [];
    }
    if (what === "BRAND" || what === "GRADE") {
      const name = knownAs(value, what === "BRAND" ? given.brands : given.grades);
      return name === undefined ? [] : (carriedAt(words, at, name) ?? contentOf(words, at));
    }
    if (what === "PACK" || typeof value === "number") return at.filter((place) => counted(place) || counted(place - 1));
    if (what === "CATEGORY") return calledBy(words, at, given.categories.find(({ id }) => id === value)?.name ?? "");
    return (typeof value === "string" ? carriedAt(words, at, value) : null) ?? contentOf(words, at);
  };
  const labelled = labels
    .filter(([key]) => keyed.some(({ what }) => what === key))
    .flatMap(([, label]) => placesLike(words, [...words.keys()], label));
  const unclear = (given.vocabulary ?? [])
    .filter(({ kind }) => kind === "clarify")
    .flatMap(({ phrase }) => runOf(words, [...words.keys()], phrase) ?? []);
  const values = [...named.filter(({ what }) => what !== "OTHER"), ...keyed];
  return new Set([...values.flatMap(own), ...labelled, ...unclear]);
}

/** Those of `at` that say one of the words of `name`, small ones aside. */
const placesLike = (words: readonly Word[], at: readonly number[], name: string) => {
  const known = wordsOf(name).filter(({ text }) => !LINKS.has(text));
  return at.filter((place) => known.some(({ text }) => alike(words[place]?.text ?? "", text)));
};
/** Those of `at` that say the category called `name`: its own words, or all of them for another word of it. */
function calledBy(words: readonly Word[], at: readonly number[], name: string): readonly number[] {
  const own = placesLike(words, at, name);
  return own.length === 0 ? contentOf(words, at) : own;
}

/**
 * The one category in play that takes every value said, when the words say neither a name nor a category: « Hisense 43
 * pouces avec Wi-Fi », « le Polarix de 200 litres ». The keys are the model's, so it's a reading.
 */
function categoryOfKeys({ named, keyed }: Read, schemas: Given["schemas"]): string | undefined {
  if (named.some(({ what }) => what === "NAME" || what === "CATEGORY")) return undefined;
  const takes = (schema: Given["schemas"][number], key: string) => schema.attributes.some((each) => each.key === key);
  const keys = keyed.map(({ what }) => what).filter((key) => schemas.some((schema) => takes(schema, key)));
  const [only, another] = schemas.filter((schema) => keys.every((key) => takes(schema, key)));
  return keys.length === 0 || another !== undefined ? undefined : only?.category_id;
}

/** Words that go from one product to another: « du riz et de l'huile ». */
const TO_ANOTHER = new Set(["et", "ou", "puis", "plus", "aussi", "ainsi", "avec"]);
/** Signs that do, never one in a number (« 1/2 », « 1,5 »): those that join, and those that end a clause. */
const JOINING = /(?<!\d)[+/&]|[+/&](?!\d)/gu;
const ENDING = /(?<!\d)[,;:.!?\n]|[,;:.!?\n](?!\d)/gu;

/**
 * `answer`'s facts about the product named at `name` alone. When the words name another one apart from it, by the last
 * of `TO_ANOTHER` or the sign between the two, what they say on its side of that is the other's: « du riz et 5 litres
 * d'huile Dorée », « de l'huile Dorée de 5 litres et du riz ». A category joined to it is another too (« du riz et de
 * l'huile Dinor »), but one a clause apart may be its own (« une boisson, du Coca »). With nothing between two names
 * (« riz huile 5 litres »), the second is one of the words left out (./left-out.ts).
 */
function aboutIt(
  answer: Read,
  name: readonly number[],
  given: DailyGiven,
): { readonly its: Read; readonly from: number; readonly to: number } {
  const { named, keyed, words } = answer;
  const after = (signs: RegExp) =>
    [...given.words.matchAll(signs)].map(({ index }) => wordsOf(given.words.slice(0, index)).length);
  const [joined, ended] = [after(JOINING), after(ENDING)];
  const goesToAnother = (place: number) => words[place]?.but === true || TO_ANOTHER.has(words[place]?.text ?? "");
  let [from, to] = [0, words.length];
  for (const { at, what } of named.filter((fact) => ["NAME", "CATEGORY"].includes(fact.what) && wanted(fact))) {
    const other = contentOf(words, at);
    if (other.some((place) => name.includes(place))) continue;
    const [one, two] = (other[0] ?? 0) < (name[0] ?? 0) ? [other, name] : [name, other];
    const [end, start] = [one.at(-1) ?? 0, two[0] ?? 0];
    const apart = [...words.keys()].findLast(
      (place) =>
        place > end &&
        place <= start &&
        (joined.includes(place) ||
          (what === "NAME" && ended.includes(place)) ||
          (place < start && goesToAnother(place))),
    );
    if (apart === undefined) continue;
    const same = other.some((place) => name.some((each) => words[each]?.text === words[place]?.text));
    // The same product said again, a clause apart: « du riz, riz parfumé 25 kg ».
    if (same && !joined.includes(apart) && !goesToAnother(apart)) continue;
    if (two === other) to = Math.min(to, apart);
    else from = Math.max(from, apart);
  }
  const its = ({ at }: Fact) => at.every((place) => from <= place && place < to);
  return { its: { ...answer, named: named.filter(its), keyed: keyed.filter(its) }, from, to };
}

/** `text`, the model's raw answer in Le Prix du Jour's mode, against `context`; `before`, when it's a repair (`read`). */
export function validatedDaily(text: string, context: string, before?: Quoted): Checked<DailyInterpretation> {
  const given = JSON.parse(context) as DailyGiven;
  const all = read(text, { ...given, brands: [...given.brands, ...given.grades] }, ABOUT.daily_price_search, before);
  if ("broken" in all) return { problems: [all.broken] };
  const { problems, invented, words } = all;
  const called = nameSaid(all, given, problems);
  const name = called?.said;
  const { its, from, to } =
    called === undefined ? { its: all, from: 0, to: words.length } : aboutIt(all, called.at, given);
  const { ids: categories, doubtful, nowhere } = categoriesSaid(its, given.categories, problems);
  // A name finds the packs by itself: two categories it may be in ask nothing, and are neither held.
  const between = categories.length > 1;
  const taking = given.filters.category_id === undefined ? categoryOfKeys(its, given.schemas) : undefined;
  const [first = taking] = between ? [] : categories;
  // With no name, its category's own words call it.
  const kind = its.named.find(({ what, value }) => what === "CATEGORY" && value === first);
  const own =
    called?.at ??
    (kind === undefined ? [] : calledBy(words, kind.at, given.categories.find(({ id }) => id === first)?.name ?? ""));
  const kinds = new Set(
    [...given.names, ...given.categories.map((each) => each.name)].map((name) =>
      singular(wordsOf(name)[0]?.text ?? ""),
    ),
  );
  const left = leftOut(given.words, words, { called: own, held: heldBy(its, given), from, to, kinds });
  // A grade no pack has is one of the words left out, and says nothing when it's « de bonne qualité ».
  const beside = ({ at, value }: Fact) =>
    ((typeof value === "string" ? carriedAt(words, at, value) : null) ?? contentOf(words, at)).every(
      (place) => own.includes(place) || left.includes(place) || tellsNothing(words[place]?.text ?? ""),
    );
  const answer = { ...its, named: its.named.filter((fact) => !isStrange(fact, given.grades) || !beside(fact)) };
  const brand = spelledSaid(answer, "BRAND", given.brands, () => problems.push("brand"));
  const grade = spelledSaid(answer, "GRADE", given.grades, () => problems.push("grade"));
  const attributes = attributesSaid(
    between ? { ...answer, named: [], keyed: [] } : answer,
    first ?? given.filters.category_id,
    given,
    problems,
  );
  const size = packSizeSaid(answer, attributes.strays, given.words);
  const nothing = [name, brand, grade, size].every((value) => value === undefined);
  const clarification: Clarification | undefined =
    between && name === undefined
      ? { reason: "ambiguous_term", category_ids: categories.slice(0, MAX_ASKED) }
      : (attributes.asks ?? (nowhere && nothing ? { reason: "unknown_specification" } : undefined));
  return checked(
    {
      ...(name === undefined ? {} : { name }),
      ...(first === undefined
        ? {}
        : { category: { id: first, source: doubtful || taking === first ? "inferred" : "explicit" } }),
      ...(brand === undefined ? {} : { brand }),
      ...(grade === undefined ? {} : { grade }),
      ...(size === undefined ? {} : { size }),
      ...(left.length === 0 ? {} : { whole: spelledAs(given.words, words, [...own, ...left]).slice(0, MAX_NAME) }),
      attributes: attributes.values.map(filterOf),
      unknown_keys: attributes.unknown,
      ...(clarification === undefined ? {} : { clarification }),
    },
    problems,
    invented,
    quotesOf(all.known, attributes),
    attributes.packs,
  );
}

// ---- A lead's private offer (merchant_private_offer, response version 1; docs/plans/stage-2a-merchant.md
// section 4): the form's structured values alone, so no note, fee, quantity, budget, stock or photo key passes.

/** A validity the shop said, in days or hours from the server's clock (T1): never an instant the model computed. */
export type ValidFor = ({ readonly days: number } | { readonly hours: number }) & { readonly source: SaidSource };

/** A validated answer in the private offer's mode: the registration by id, the numbers the words said. */
export interface OfferInterpretation {
  readonly registration_id?: { readonly value: string; readonly source: SaidSource };
  readonly unit_price_xof?: { readonly value: number; readonly source: SaidSource };
  readonly warranty_months?: { readonly value: number; readonly source: SaidSource };
  readonly valid_for?: ValidFor;
  /** An attribute key of the lead's requirements the shop asked about (`explain_requirement`). */
  readonly explain?: string;
  readonly next: Next;
}

const OFFER_KEYS = ["registration_id", "unit_price_xof", "warranty_months", "valid_for", "explain", "next"];

/** The context as the model was given it in the private offer's mode (./prompts.ts `offerContextOf`). */
interface OfferGiven {
  readonly lead: { readonly quantity: number; readonly requirements: readonly { readonly key: string }[] };
  readonly registrations: readonly { readonly registration_id: string }[];
  readonly words: string;
}

const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));

/**
 * `text`, the model's raw answer in the private offer's mode, against `context`, the JSON text it was given:
 * a registration among the context's; a unit price, a warranty and a validity each a whole number the words
 * hold ("never a value the shop didn't state", T67), within the form's ranges (a total for the lead's
 * quantity at most 1 000 000 000 F CFA, 0 to 60 months, 1 to 30 days or 1 to 720 hours); an explanation of
 * one of the lead's requirements; and the next action.
 */
export function validatedOffer(text: string, context: string): Checked<OfferInterpretation> {
  const given = JSON.parse(context) as OfferGiven;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["not_json"] };
  }
  if (!isObject(raw)) return { problems: ["not_object"] };
  const problems: string[] = [];
  if (!only(raw, OFFER_KEYS)) problems.push("unknown_key");
  const said = wholeNumbersIn(given.words);
  const next = raw["next"];
  if (typeof next !== "string" || !(NEXT as readonly string[]).includes(next)) problems.push("next");
  const source = (value: unknown): value is SaidSource =>
    typeof value === "string" && (SOURCES as readonly string[]).includes(value);
  /** A whole number the words hold, from `min` to `max`, as {"value", "source"}. */
  const number = (value: unknown, min: number, max: number) =>
    isObject(value) &&
    only(value, ["value", "source"]) &&
    typeof value["value"] === "number" &&
    Number.isSafeInteger(value["value"]) &&
    value["value"] >= min &&
    value["value"] <= max &&
    said.has(value["value"]) &&
    source(value["source"])
      ? { value: value["value"], source: value["source"] }
      : undefined;

  let registration: OfferInterpretation["registration_id"];
  if (raw["registration_id"] !== undefined) {
    const value = raw["registration_id"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      typeof value["value"] === "string" &&
      given.registrations.some((each) => each.registration_id === value["value"]) &&
      source(value["source"])
    ) {
      registration = { value: value["value"], source: value["source"] };
    } else problems.push("registration_id");
  }

  let price: OfferInterpretation["unit_price_xof"];
  if (raw["unit_price_xof"] !== undefined) {
    price = number(raw["unit_price_xof"], 1, Math.floor(OFFER_TOTAL_MAX / Math.max(1, given.lead.quantity)));
    if (price === undefined) problems.push("unit_price_xof");
  }

  let warranty: OfferInterpretation["warranty_months"];
  if (raw["warranty_months"] !== undefined) {
    warranty = number(raw["warranty_months"], 0, WARRANTY_MAX_MONTHS);
    if (warranty === undefined) problems.push("warranty_months");
  }

  let validFor: ValidFor | undefined;
  if (raw["valid_for"] !== undefined) {
    const value = raw["valid_for"];
    if (isObject(value) && source(value["source"])) {
      const days = only(value, ["days", "source"])
        ? number({ value: value["days"], source: value["source"] }, 1, VALID_FOR_MAX_DAYS)
        : undefined;
      const hours = only(value, ["hours", "source"])
        ? number({ value: value["hours"], source: value["source"] }, 1, VALID_FOR_MAX_HOURS)
        : undefined;
      if (days !== undefined) validFor = { days: days.value, source: days.source };
      else if (hours !== undefined) validFor = { hours: hours.value, source: hours.source };
    }
    if (validFor === undefined) problems.push("valid_for");
  }

  let explain: string | undefined;
  if (raw["explain"] !== undefined) {
    const value = raw["explain"];
    if (typeof value === "string" && given.lead.requirements.some((each) => each.key === value)) explain = value;
    else problems.push("explain");
  }

  if (problems.length > 0) return { problems: [...new Set(problems)].sort() };
  return {
    ok: {
      ...(registration === undefined ? {} : { registration_id: registration }),
      ...(price === undefined ? {} : { unit_price_xof: price }),
      ...(warranty === undefined ? {} : { warranty_months: warranty }),
      ...(validFor === undefined ? {} : { valid_for: validFor }),
      ...(explain === undefined ? {} : { explain }),
      next: next as Next,
    },
  };
}
