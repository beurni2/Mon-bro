// The language role's adapter (ai §2.1, §2.2, §12; ADR-047; T68, T69): one interface the orchestrator
// calls (../intent-guidance.ts), so a provider is reached only through its adapter and its keys stay on the
// server. `dev`'s evaluation reads Cloudflare's (./workers-ai.ts; FQ93); everything else runs the test
// adapter, `fake` (./models.ts): deterministic, free, and reading nothing but what it is given. Its rules read the context
// the orchestrator built (./prompts.ts): the words, the offered categories, the published entries named,
// their schemas, the terms and Studio's vocabulary the words hold; they answer in the response's shape (./validate.ts), which the server
// validates as it would a real model's. Under test it keeps every call it received, for the leak scanner
// (T68), and plays a script first: an answer, a failure, a timeout, or a wait until the test releases it.

import type { TObject } from "typebox";
import type { Fact } from "./facts.ts";
import { modelFor, type ActiveModel, type AiMode } from "./models.ts";
import { OFFER_TOTAL_MAX, VALID_FOR_MAX_DAYS, VALID_FOR_MAX_HOURS, WARRANTY_MAX_MONTHS } from "./offer.ts";
import { folded } from "./text.ts";

/** One call: the mode's instructions, the context as JSON text, the answer's shape, and with a repair the last answer's problems. */
export interface LanguageCall {
  readonly mode: AiMode;
  readonly instructions: string;
  readonly context: string;
  /** The answer's JSON Schema for this context (./responses.ts `shapeOf`), for a provider that can hold a model to it. */
  readonly shape: TObject;
  /** The problems the last answer had, by code (./validate.ts), for the one repair (ai §12.2). */
  readonly problems?: readonly string[];
}

/** What the model answered, as raw text, and what it counted. */
export interface LanguageAnswer {
  readonly text: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** `code` as a failure keeps and publishes it: one an adapter made; a text, a provider's perhaps, is `error` (T13, T57). */
export const failureCode = (code: string): string => (/^[a-z0-9_]{1,40}$/u.test(code) ? code : "error");

/** A call that didn't answer: the provider refused or failed (`error`), or took too long (`timeout`). */
export class ModelFailure extends Error {
  readonly outcome: "error" | "timeout";
  /** Which failure, by its code (`failureCode`), which the evaluation publishes. */
  readonly code: string;
  constructor(outcome: "error" | "timeout", code: string = outcome) {
    super(`ai: the language model's call ended in ${outcome}`);
    this.outcome = outcome;
    this.code = failureCode(code);
  }
}

export interface LanguageAdapter {
  readonly model: ActiveModel;
  /** Answers one call, or throws ModelFailure; `signal` aborts once the server stops waiting. */
  interpret(call: LanguageCall, signal?: AbortSignal): Promise<LanguageAnswer>;
}

/**
 * How long the server waits for one call (ai §15.3): then the call is a timeout. A model answers in a second or two, or
 * hardly ever: a message's first silent call is made once more, and never again (../guidance-messages.ts `readWords`),
 * so nobody waits longer than twice this for one answer.
 */
export const MODEL_TIMEOUT_MS = 4_000;

/** `adapter`'s answer to `call`, or ModelFailure("timeout") after `ms`, whatever the adapter does meanwhile. */
export async function interpretWithin(
  adapter: LanguageAdapter,
  call: LanguageCall,
  ms: number = MODEL_TIMEOUT_MS,
): Promise<LanguageAnswer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ModelFailure("timeout"));
    }, ms);
  });
  try {
    return await Promise.race([adapter.interpret(call, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** A step of a test's script: an answer's text, a failure, or a wait for the test, then a step. */
export type Scripted =
  string | { readonly fail: "error" | "timeout" } | { readonly wait: Promise<void>; readonly then?: Scripted };

export interface FakeLanguage extends LanguageAdapter {
  /** Every call received, in order (only when made with `keep`). */
  readonly received: LanguageCall[];
  /** Answers the next calls from `steps`, in order, before the rules. */
  script(...steps: Scripted[]): void;
}

/** The test adapter: the rules below, and under test a script, the calls received and another model's name. */
export function fakeLanguage(options: { readonly keep?: boolean; readonly model?: ActiveModel } = {}): FakeLanguage {
  const received: LanguageCall[] = [];
  const steps: Scripted[] = [];
  const play = async (step: Scripted, call: LanguageCall): Promise<string> => {
    if (typeof step === "string") return step;
    if ("fail" in step) throw new ModelFailure(step.fail);
    await step.wait;
    return step.then === undefined ? fakeAnswer(call) : play(step.then, call);
  };
  return {
    model: options.model ?? modelFor("language"),
    received,
    script(...more) {
      steps.push(...more);
    },
    async interpret(call) {
      if (options.keep === true) received.push(call);
      const step = steps.shift();
      const text = step === undefined ? fakeAnswer(call) : await play(step, call);
      return {
        text,
        inputTokens: Math.ceil((call.instructions.length + call.context.length) / 4),
        outputTokens: Math.ceil(text.length / 4),
      };
    },
  };
}

// ---- The fake's rules.

interface Context {
  readonly categories: readonly { readonly id: string; readonly name: string; readonly parent_id?: string }[];
  readonly products: readonly {
    readonly entry_id: string;
    readonly version: number;
    readonly kind: string;
    readonly title: string;
    readonly category_id: string;
  }[];
  readonly schemas: readonly { readonly category_id: string; readonly attributes: readonly ContextAttribute[] }[];
  readonly terms: { readonly category_id?: string; readonly entry_id?: string };
  readonly vocabulary: readonly ContextTerm[];
  readonly words: string;
}

/** Studio's term as the context gives it (./vocabulary.ts `contextTerm`). */
interface ContextTerm {
  readonly phrase: string;
  readonly kind: "category" | "attribute_value" | "clarify";
  readonly category_id?: string;
  readonly key?: string;
  readonly value?: string | number | boolean;
  readonly category_ids?: readonly string[];
}

interface ContextAttribute {
  readonly key: string;
  readonly label: string;
  readonly type: "choice" | "number" | "boolean";
  readonly unit?: string;
  readonly choices?: readonly { readonly value: string; readonly label: string }[];
}

/** Words that name nothing to look for. */
const STOP = new Set([
  "avec",
  "pour",
  "dans",
  "sans",
  "plus",
  "moins",
  "comme",
  "veux",
  "voudrais",
  "cherche",
  "besoin",
  "maximum",
  "budget",
  "francs",
  "fcfa",
  "merci",
  "bonjour",
  "neuf",
  "neuve",
  "occasion",
]);

const NEGATIONS = new Set(["pas", "sans", "aucun", "aucune"]);

/** The words worth looking for: four letters or more, not a stop word. */
const looked = (tokens: readonly string[]) => tokens.filter((token) => /^\p{L}{4,}$/u.test(token) && !STOP.has(token));

const startsAWord = (text: string, token: string) =>
  folded(text)
    .split(" ")
    .some((word) => word.startsWith(token));

/** Where `phrase`'s folded words stand in `tokens`, or -1. */
function placeOf(tokens: readonly string[], phrase: string): number {
  const words = folded(phrase).split(" ").filter(Boolean);
  if (words.length === 0) return -1;
  const compact = words.join("");
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === compact) return i;
    if (words.every((word, k) => tokens[i + k] === word)) return i;
  }
  return -1;
}

const negatedAt = (tokens: readonly string[], at: number) =>
  NEGATIONS.has(tokens[at - 1] ?? "") || (tokens[at - 1] === "de" && NEGATIONS.has(tokens[at - 2] ?? ""));

/** Amounts written in the words: digits, maybe in groups of three. */
const AMOUNT = String.raw`(\d{1,3}(?: \d{3})+|\d+)`;
const BUDGET_BEFORE = new RegExp(String.raw`\b(?:max|maximum|budget|jusqu a|pas plus de|au plus)\s+${AMOUNT}\b`, "gu");
const BUDGET_AFTER = new RegExp(String.raw`\b${AMOUNT}\s+(?:f|fcfa|cfa|francs|f cfa|max|maximum)\b`, "gu");
const NUMBER_UNIT = /(\d+(?:[.,]\d+)?)\s*([\p{L}]+)/gu;

/** What the fake says: a list of facts, as the instructions ask of a model (./facts.ts). */
type Say = (said: string, what: string, value: Fact["value"], how?: Fact["how"]) => void;
const factsBy = (tell: (say: Say) => void): string => {
  const facts: (Pick<Fact, "said" | "what" | "value"> & { readonly how?: Fact["how"] })[] = [];
  tell((said, what, value, how) => facts.push({ said, what, ...(how === undefined ? {} : { how }), value }));
  return JSON.stringify({ facts });
};

/**
 * The categories the words name (one whose name a word starts, or a category term names, the deepest), else the
 * one the named entries share, else a clarify term's when the session holds none: each a fact, by the word that
 * says it. `held` is the category the session holds: named again, nothing. The category the terms will hold.
 */
function sayCategory(
  context: Pick<Context, "categories" | "products" | "vocabulary">,
  wanted: readonly string[],
  held: string | undefined,
  say: Say,
): string | undefined {
  const saying = (category: Context["categories"][number]) =>
    context.vocabulary.find((term) => term.kind === "category" && term.category_id === category.id)?.phrase ??
    wanted.find((token) => startsAWord(category.name, token));
  const byName = context.categories.filter((category) => saying(category) !== undefined);
  const deepest = byName.filter((category) => !byName.some((other) => other.parent_id === category.id));
  const [only] = deepest;
  if (deepest.length === 1 && only?.id === held) return held;
  if (deepest.length > 0 && deepest.length <= 5) {
    for (const category of deepest) say(saying(category) ?? "", "CATEGORY", category.id);
    return deepest.length === 1 ? only?.id : held;
  }
  if (deepest.length > 5 || held !== undefined) return held;
  const word = wanted.find((token) => context.products.some((product) => startsAWord(product.title, token)));
  const named = context.products.filter((product) => wanted.some((token) => startsAWord(product.title, token)));
  const shared = [...new Set(named.map((product) => product.category_id))];
  if (shared.length === 1 && shared[0] !== undefined && word !== undefined) {
    say(word, "CATEGORY", shared[0]);
    return shared[0];
  }
  const clarify = context.vocabulary.find((term) => term.kind === "clarify");
  for (const id of clarify?.category_ids ?? []) say(clarify?.phrase ?? "", "CATEGORY", id);
  return undefined;
}

/**
 * The schema's values the words state: a number before its unit, a yes named, a choice by its label, each refused
 * after a negation; then those Studio's value terms give in the category, of the keys not said already.
 */
function sayValues(
  context: Pick<Context, "schemas" | "vocabulary" | "words">,
  categoryId: string | undefined,
  tokens: readonly string[],
  say: Say,
): void {
  const raw = context.words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const said = new Set<string>();
  for (const attribute of context.schemas.find((each) => each.category_id === categoryId)?.attributes ?? []) {
    const phrase = (label: string, value: string | true) => {
      const at = placeOf(tokens, label);
      if (at < 0) return;
      said.add(attribute.key);
      say(folded(label), attribute.key, value, negatedAt(tokens, at) ? "not" : undefined);
    };
    if (attribute.type === "number" && attribute.unit !== undefined) {
      const unit = folded(attribute.unit);
      for (const [all, number = "", word = ""] of raw.matchAll(NUMBER_UNIT)) {
        const near = (word.length >= 2 && unit.startsWith(word)) || (unit.length >= 2 && word.startsWith(unit));
        if (word !== unit && !near) continue;
        said.add(attribute.key);
        say(all, attribute.key, Number(number.replace(",", ".")));
        break;
      }
    } else if (attribute.type === "boolean") phrase(attribute.label, true);
    else if (attribute.type === "choice") {
      for (const choice of attribute.choices ?? []) phrase(choice.label, choice.value);
    }
  }
  for (const { kind, category_id: category, phrase, key = "", value = null } of context.vocabulary) {
    if (kind !== "attribute_value" || category !== categoryId || said.has(key)) continue;
    said.add(key);
    say(phrase, key, value);
  }
}

/** The condition the words say, by the word: neuf, occasion. */
function sayCondition(tokens: readonly string[], say: Say): void {
  const isNew = tokens.find((token) => ["neuf", "neuve", "neufs", "neuves"].includes(token));
  const isUsed = tokens.find((token) => ["occasion", "occasions", "usage", "usagee", "usages"].includes(token));
  if (isNew !== undefined) say(isNew, "CONDITION", "new");
  if (isUsed !== undefined) say(isUsed, "CONDITION", "used");
}

/**
 * The fake's answer to `call` (docs/plans/stage-2a-messages.md section 5; docs/plans/stage-2a-merchant.md
 * section 3 for Mes produits): what the words name by the catalog's own words, nothing else. It reads the
 * context the server built and answers JSON in the mode's response.
 */
export function fakeAnswer(call: LanguageCall): string {
  if (call.mode === "merchant_product_selection") return fakeSelectionAnswer(call);
  if (call.mode === "merchant_private_offer") return fakeOfferAnswer(call);
  if (call.mode === "daily_price_search") return fakeDailyAnswer(call);
  if (call.mode === "merchant_offering_plan_creation") return fakeTermsAnswer(call);
  const context = JSON.parse(call.context) as Context;
  const text = folded(context.words);
  const tokens = text.split(" ").filter(Boolean);
  const wanted = looked(tokens);
  return factsBy((say) => {
    const category = sayCategory(context, wanted, context.terms.category_id, say);
    // The product: the one entry of that category the words name.
    const word = (title: string) => wanted.find((token) => startsAWord(title, token));
    const named = context.products.filter(
      (product) => product.category_id === category && word(product.title) !== undefined,
    );
    const [product] = named;
    if (named.length === 1 && product !== undefined && context.terms.entry_id === undefined) {
      say(word(product.title) ?? "", "PRODUCT", product.entry_id);
    }
    sayValues(context, category, tokens, say);
    sayCondition(tokens, say);
    // The budget: an amount after "max", "budget"…, or before "F", "FCFA"…
    for (const amounts of [BUDGET_BEFORE, BUDGET_AFTER]) {
      for (const [, amount = ""] of text.matchAll(amounts)) say(amount, "BUDGET", Number(amount.replaceAll(" ", "")));
    }
  });
}

/** Mes produits' context, as the fake reads it (../ai/prompts.ts `selectionContextOf`). */
interface SelectionContext extends Pick<Context, "categories" | "products" | "schemas" | "vocabulary" | "words"> {
  readonly brands: readonly string[];
  readonly filters: { readonly category_id?: string; readonly brand?: string };
}

/** Words of a question about a price, which name no product. */
const PRICE_ASKED = new Set([
  "combien",
  "prix",
  "coute",
  "coutent",
  "aujourd",
  "hui",
  "jour",
  "les",
  "des",
  "une",
  "est",
  "sac",
  "kilos",
  "litres",
]);
/** Small words inside a product's name (« huile d'arachide »). */
const INSIDE = new Set(["d", "de", "du", "en", "a"]);
/** The first of `words` in `tokens`, with those right after it. */
function firstRun(tokens: readonly string[], words: readonly string[]): string[] {
  const run: string[] = [];
  for (const token of tokens.slice(tokens.findIndex((each) => words.includes(each)))) {
    if (words.includes(token)) run.push(token);
    else if (!INSIDE.has(token)) break;
  }
  return run;
}
const PACK_SAID = /(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?|g|grammes?|ml|cl|litres?|l)\b/giu;

/**
 * The fake's answer in Le Prix du Jour's mode (docs/plans/stage-3-price-guidance.md section 3): the brand and the
 * grade of a pack followed, as its context spells them; the words left that a followed product's name holds, else those
 * worth looking for; a size; the category and its values, as in the other modes.
 */
function fakeDailyAnswer(call: LanguageCall): string {
  const context = JSON.parse(call.context) as Omit<Context, "products" | "terms"> & {
    readonly names: readonly string[];
    readonly brands: readonly string[];
    readonly grades: readonly string[];
    readonly filters: { readonly category_id?: string };
  };
  const tokens = folded(context.words).split(" ").filter(Boolean);
  return factsBy((say) => {
    const left = new Set(
      tokens.filter((token) => /^\p{L}{3,}$/u.test(token) && !STOP.has(token) && !PRICE_ASKED.has(token)),
    );
    for (const [what, list] of [
      ["BRAND", context.brands],
      ["GRADE", context.grades],
    ] as const) {
      const said = list.find((name) => placeOf(tokens, name) >= 0);
      if (said === undefined) continue;
      say(folded(said), what, said);
      for (const word of folded(said).split(" ")) left.delete(word);
    }
    const known = [...left].filter((token) => context.names.some((name) => startsAWord(name, token)));
    const category = sayCategory({ ...context, products: [] }, looked(tokens), context.filters.category_id, say);
    const named = firstRun(tokens, known.length > 0 || category !== undefined ? known : [...left]);
    if (named.length > 0) say(named.join(" "), "NAME", named.join(" "));
    for (const [said] of context.words.matchAll(PACK_SAID)) say(said, "PACK", null);
    sayValues(context, category, tokens, say);
  });
}

/**
 * The fake's answer in Mes produits' mode: the category and the values as for the buyer, the brands of the
 * context's whose words the text holds, and the condition. It reads no amount: no fact takes one.
 */
function fakeSelectionAnswer(call: LanguageCall): string {
  const context = JSON.parse(call.context) as SelectionContext;
  const tokens = folded(context.words).split(" ").filter(Boolean);
  return factsBy((say) => {
    const category = sayCategory(context, looked(tokens), context.filters.category_id, say);
    for (const brand of context.brands) {
      if (brand !== context.filters.brand && placeOf(tokens, brand) >= 0) say(folded(brand), "BRAND", brand);
    }
    sayValues(context, category, tokens, say);
    sayCondition(tokens, say);
  });
}

/** What a plan's term is about, by the first of these its words hold; a price is an amount none of them is about. */
const TERMS_SAID: readonly (readonly [what: string, words: RegExp])[] = [
  ["PICKUP", /\b(?:retraits?|retirer|recuperer|recuperation|chercher|collecter?)\b/u],
  ["DEPOSIT", /\b(?:acomptes?|avances?)\b/u],
  ["WARRANTY", /\bgaranti(?:e|s|es)?\b/u],
  ["END", /\b(?:fin|finit|finira|termine|ferme|cloture)\b/u],
  ["FULL", /\b(?:tout payer|paie tout|payer tout|en entier|totalite|prix entier|paiement complet)\b/u],
  ["MINIMUM", /\b(?:au moins|minimum)\b/u],
];

/** The fake's answer about a plan's terms: each part of the words, between two signs, by what it holds. */
function fakeTermsAnswer(call: LanguageCall): string {
  const { words } = JSON.parse(call.context) as { readonly words: string };
  return factsBy((say) => {
    for (const part of words.split(/[,;.:!?\n]+(?=\s|$)/u)) {
      const text = folded(part);
      const amounts = [...text.matchAll(new RegExp(String.raw`\b${AMOUNT}\b`, "gu"))].map(([, one = ""]) =>
        amountOf(one),
      );
      const [what] = TERMS_SAID.find(([, holds]) => holds.test(text)) ?? [];
      const most = Math.max(...amounts);
      if (what === "END" || what === "PICKUP" || what === "FULL") say(part.trim(), what, null);
      else if (what !== undefined) say(part.trim(), what, amounts[0] ?? null);
      else if (amounts.length > 0 && /\b(?:pieces?|unites?)\b/u.test(text) && most < 500)
        say(part.trim(), "PLACES", most);
      else if (most >= 500) say(part.trim(), "PRICE", most);
    }
  });
}

/** The private offer's context, as the fake reads it (../ai/prompts.ts `offerContextOf`). */
interface OfferContext {
  readonly lead: {
    readonly quantity: number;
    readonly requirements: readonly { readonly key: string; readonly label: string }[];
  };
  readonly registrations: readonly {
    readonly registration_id: string;
    readonly title: string;
    readonly condition: "new" | "used";
  }[];
  readonly words: string;
}

/** A unit price: an amount before "F", "FCFA", "francs", "l'unité"…, or after "prix". */
const PRICE_AFTER = new RegExp(
  String.raw`\b${AMOUNT}\s+(?:f cfa|fcfa|cfa|francs|f|l unite|par unite|l une|la piece|chacun)\b`,
  "gu",
);
const PRICE_BEFORE = new RegExp(String.raw`\bprix(?: de)?\s+${AMOUNT}\b`, "gu");
/** A warranty in months: "garantie 6 mois", "6 mois de garantie". */
const WARRANTY = /\bgarantie(?: de)?\s+(\d+)\s+mois\b|\b(\d+)\s+mois(?: de)? garantie\b/gu;
/** A validity: "valable 3 jours", "valable pendant 48 heures". */
const VALIDITY = /\bvalable(?: pendant)?\s+(\d+)\s+(jours?|heures?|h)\b/gu;
/** Words that ask what a requirement means. */
const ASKING = /\b(?:que veut dire|ca veut dire|c est quoi|explique|expliquez|signifie)\b/u;

const amountOf = (text: string) => Number(text.replaceAll(" ", ""));

/**
 * The fake's answer in the private offer's mode: the one unit price, warranty and validity the words state
 * by the patterns above, within the bounds the server's validation keeps (two different prices, none); the
 * registration whose title or condition the words name, or the lead's only one, inferred, once the words
 * say anything else; and the requirement whose label the words ask about. It never computes a value: each
 * number is one the words hold.
 */
function fakeOfferAnswer(call: LanguageCall): string {
  const context = JSON.parse(call.context) as OfferContext;
  const text = folded(context.words);
  const tokens = text.split(" ").filter(Boolean);
  const wanted = looked(tokens);
  const answer: Record<string, unknown> = {};
  const prices = new Set(
    [...text.matchAll(PRICE_AFTER), ...text.matchAll(PRICE_BEFORE)].map((m) => amountOf(m[1] ?? "")),
  );
  const [price] = prices;
  if (prices.size === 1 && price !== undefined && price >= 1 && price * context.lead.quantity <= OFFER_TOTAL_MAX) {
    answer["unit_price_xof"] = { value: price, source: "explicit" };
  }
  const warranties = new Set([...text.matchAll(WARRANTY)].map((m) => Number(m[1] ?? m[2])));
  const [warranty] = warranties;
  if (warranties.size === 1 && warranty !== undefined && warranty <= WARRANTY_MAX_MONTHS) {
    answer["warranty_months"] = { value: warranty, source: "explicit" };
  }
  const [validity] = [...text.matchAll(VALIDITY)];
  if (validity !== undefined) {
    const count = Number(validity[1]);
    const days = (validity[2] ?? "").startsWith("j");
    if (count >= 1 && count <= (days ? VALID_FOR_MAX_DAYS : VALID_FOR_MAX_HOURS)) {
      answer["valid_for"] = days ? { days: count, source: "explicit" } : { hours: count, source: "explicit" };
    }
  }
  const isNew = tokens.some((token) => ["neuf", "neuve", "neufs", "neuves"].includes(token));
  const isUsed = tokens.some((token) => ["occasion", "occasions"].includes(token));
  const named = context.registrations.filter(
    (registration) =>
      wanted.some((token) => startsAWord(registration.title, token)) ||
      (isNew && !isUsed && registration.condition === "new") ||
      (isUsed && !isNew && registration.condition === "used"),
  );
  const [only] = context.registrations;
  if (named.length === 1) answer["registration_id"] = { value: named[0]?.registration_id, source: "explicit" };
  else if (context.registrations.length === 1 && only !== undefined && Object.keys(answer).length > 0) {
    answer["registration_id"] = { value: only.registration_id, source: "inferred" };
  }
  const asked = ASKING.test(text)
    ? context.lead.requirements.find(
        (requirement) =>
          placeOf(tokens, requirement.label) >= 0 ||
          looked(folded(requirement.label).split(" ")).some((word) => tokens.includes(word)),
      )
    : undefined;
  if (asked !== undefined) answer["explain"] = asked.key;
  const understood = Object.keys(answer).length > 0;
  return JSON.stringify({
    ...answer,
    next: asked !== undefined ? "clarify" : understood ? "review_requirements" : "manual_input_required",
  });
}
