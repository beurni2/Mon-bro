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
import { wholeNumbersIn } from "./amounts.ts";
import {
  ABOUT,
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
  type Fact,
  type Word,
} from "./facts.ts";
import { OFFER_TOTAL_MAX, VALID_FOR_MAX_DAYS, VALID_FOR_MAX_HOURS, WARRANTY_MAX_MONTHS } from "./offer.ts";
import type { Importance, Wanted } from "./sessions.ts";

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

/** How many things a partial answer holds, its question aside: of two, the fuller is used (../guidance-messages.ts). */
export const heldIn = (said: unknown): number =>
  Object.entries(said as object).reduce(
    (sum, [name, each]: [string, unknown]) =>
      sum + (name === "clarification" ? 0 : Array.isArray(each) ? each.length : 1),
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

/** `text`, the model's raw answer in Mes produits' mode, against `context`; `before`, when it's a repair (`read`). */
export function validatedSelection(text: string, context: string, before?: Quoted): Checked<SelectionInterpretation> {
  const given = JSON.parse(context) as SelectionGiven;
  const answer = read(text, given, ABOUT.merchant_product_selection, before);
  if ("broken" in answer) return { problems: [answer.broken] };
  const { named, words, problems, invented } = answer;
  const { ids: categories, doubtful, nowhere } = categoriesSaid(answer, given.categories, problems);
  const [first] = categories;
  const between = categories.length > 1;

  // The brand, as the context spells it: one of the catalog's, never a new one; of two, neither.
  const brands = new Map<string, SaidSource>();
  for (const { at, value } of named.filter((fact) => fact.what === "BRAND" && wanted(fact))) {
    const brand = given.brands.find((each) => each === value);
    const core = carriedAt(words, at, brand ?? "");
    const negation = negationOf(words, core ?? contentOf(words, at), answer.names);
    if (brand === undefined) problems.push("brand");
    else if (!refuses(negation)) {
      const sure = core !== null && negation === undefined && !orAnother(words, core);
      brands.set(brand, sure ? "explicit" : "inferred");
    }
  }
  const [brand] = brands.size === 1 ? brands : [];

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
      ...(brand === undefined ? {} : { brand: { value: brand[0], source: brand[1] } }),
      // A filter has no importance: a wish narrows as a need does.
      attributes: attributes.values.map(
        ({ type, key, value, source }) =>
          ({ type, key, value, source }) as ValueInput & { readonly source: SaidSource },
      ),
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
