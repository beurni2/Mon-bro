// The language role's adapter (ai §2.1, §2.2, §12; ADR-047; T68, T69): one interface the orchestrator
// calls (../intent-guidance.ts), so a provider is reached only through its adapter and its keys stay on the
// server. `dev`'s evaluation reads Cloudflare's (./workers-ai.ts; FQ93); everything else runs the test
// adapter, `fake` (./models.ts): deterministic, free, and reading nothing but what it is given. Its rules read the context
// the orchestrator built (./prompts.ts): the words, the offered categories, the published entries named,
// their schemas, the terms and Studio's vocabulary the words hold; they answer in the response's shape (./validate.ts), which the server
// validates as it would a real model's. Under test it keeps every call it received, for the leak scanner
// (T68), and plays a script first: an answer, a failure, a timeout, or a wait until the test releases it.

import { modelFor, type ActiveModel, type AiMode } from "./models.ts";
import { OFFER_TOTAL_MAX, VALID_FOR_MAX_DAYS, VALID_FOR_MAX_HOURS, WARRANTY_MAX_MONTHS } from "./offer.ts";

/** One call: the mode's instructions, the context as JSON text, and with a repair the last answer's problems. */
export interface LanguageCall {
  readonly mode: AiMode;
  readonly instructions: string;
  readonly context: string;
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

/** How long the server waits for one call (ai §15.3): then the call is a timeout, with no other try. */
export const MODEL_TIMEOUT_MS = 8_000;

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

/** Lower case, without accents, every run of anything but letters and digits one space. */
export function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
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

/** Asks the first question found, keeping it: the fake's one clarification. */
type Ask = (value: Record<string, unknown>) => void;

/**
 * The category the words name (one whose name a word starts, or a category term names, the deepest), else
 * the one the named entries share; two to five named, a question; none named and no entry's category, a
 * clarify term's question when the session holds no category. `held` is the category the session holds: named again, nothing.
 */
function categoryOf(
  context: Pick<Context, "categories" | "products" | "vocabulary">,
  wanted: readonly string[],
  held: string | undefined,
  ask: Ask,
): { readonly id: string | undefined; readonly said?: Record<string, unknown> } {
  const termed = new Set(context.vocabulary.flatMap((term) => (term.kind === "category" ? [term.category_id] : [])));
  const byName = context.categories.filter(
    (category) => termed.has(category.id) || wanted.some((token) => startsAWord(category.name, token)),
  );
  const deepest = byName.filter((category) => !byName.some((other) => other.parent_id === category.id));
  const named = context.products.filter((product) => wanted.some((token) => startsAWord(product.title, token)));
  if (deepest.length === 1 && deepest[0]?.id !== held) {
    const id = deepest[0]?.id;
    return { id, said: { id, source: "explicit" } };
  }
  const clarify = context.vocabulary.find((term) => term.kind === "clarify");
  if (deepest.length >= 2 && deepest.length <= 5) {
    ask({ reason: "ambiguous_term", category_ids: deepest.map((each) => each.id) });
  } else if (deepest.length === 0 && held === undefined) {
    const shared = [...new Set(named.map((product) => product.category_id))];
    if (shared.length === 1) return { id: shared[0], said: { id: shared[0], source: "inferred" } };
    if (clarify?.category_ids !== undefined) ask({ reason: "ambiguous_term", category_ids: [...clarify.category_ids] });
  }
  return { id: held };
}

/** The schema's values the words state: a number before its unit, a yes named, a choice by its label; a negation or two choices, a question. */
function valuesOf(
  schema: readonly ContextAttribute[],
  words: string,
  tokens: readonly string[],
  ask: Ask,
): Record<string, unknown>[] {
  const values: Record<string, unknown>[] = [];
  const raw = words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  for (const attribute of schema) {
    if (attribute.type === "number" && attribute.unit !== undefined) {
      const unit = folded(attribute.unit);
      for (const match of raw.matchAll(NUMBER_UNIT)) {
        const word = match[2] ?? "";
        if (
          word === unit ||
          (word.length >= 2 && unit.startsWith(word)) ||
          (unit.length >= 2 && word.startsWith(unit))
        ) {
          values.push({ key: attribute.key, value: Number((match[1] ?? "").replace(",", ".")), source: "explicit" });
          break;
        }
      }
    } else if (attribute.type === "boolean") {
      const at = placeOf(tokens, attribute.label);
      if (at >= 0 && negatedAt(tokens, at)) ask({ reason: "negation", key: attribute.key });
      else if (at >= 0) values.push({ key: attribute.key, value: true, source: "explicit" });
    } else if (attribute.type === "choice") {
      const found = (attribute.choices ?? []).flatMap((choice) => {
        const at = placeOf(tokens, choice.label);
        return at >= 0 ? [{ choice, at }] : [];
      });
      if (found.some((each) => negatedAt(tokens, each.at))) ask({ reason: "negation", key: attribute.key });
      else if (found.length > 1) ask({ reason: "conflicting_values", key: attribute.key });
      else if (found[0] !== undefined) {
        values.push({ key: attribute.key, value: found[0].choice.value, source: "explicit" });
      }
    }
  }
  return values;
}

/** The values Studio's value terms the words hold give in `categoryId`, those of keys not found already. */
function termValues(
  vocabulary: readonly ContextTerm[],
  categoryId: string | undefined,
  found: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const keys = new Set(found.map((value) => value["key"]));
  return vocabulary.flatMap((term) => {
    if (term.kind !== "attribute_value" || term.category_id !== categoryId || keys.has(term.key)) return [];
    keys.add(term.key);
    return [{ key: term.key, value: term.value, source: "explicit" }];
  });
}

/** The condition the words say: neuf or occasion; both, a question. */
function conditionOf(tokens: readonly string[], ask: Ask): Record<string, unknown> | undefined {
  const isNew = tokens.some((token) => ["neuf", "neuve", "neufs", "neuves"].includes(token));
  const isUsed = tokens.some((token) => ["occasion", "occasions", "usage", "usagee", "usages"].includes(token));
  if (isNew && isUsed) ask({ reason: "conflicting_values", field: "condition" });
  else if (isNew || isUsed) return { value: isNew ? "new" : "used", source: "explicit" };
  return undefined;
}

/**
 * The fake's answer to `call` (docs/plans/stage-2a-messages.md section 5; docs/plans/stage-2a-merchant.md
 * section 3 for Mes produits): what the words name by the catalog's own words, nothing else. It reads the
 * context the server built and answers JSON in the mode's response.
 */
export function fakeAnswer(call: LanguageCall): string {
  if (call.mode === "merchant_product_selection") return fakeSelectionAnswer(call);
  if (call.mode === "merchant_private_offer") return fakeOfferAnswer(call);
  const context = JSON.parse(call.context) as Context;
  const text = folded(context.words);
  const tokens = text.split(" ").filter(Boolean);
  const wanted = looked(tokens);
  const answer: Record<string, unknown> = {};
  let clarification: Record<string, unknown> | undefined;
  const ask: Ask = (value) => {
    clarification ??= value;
  };

  const found = categoryOf(context, wanted, context.terms.category_id, ask);
  const category = found.id;
  if (found.said !== undefined) answer["category"] = found.said;
  // The product: the one entry of that category the words name.
  const named = context.products.filter((product) => wanted.some((token) => startsAWord(product.title, token)));
  const inCategory = named.filter((product) => product.category_id === category);
  const product = inCategory.length === 1 ? inCategory[0] : undefined;
  if (category !== undefined && context.terms.entry_id === undefined && product !== undefined) {
    answer["product"] = { entry_id: product.entry_id, version: product.version, source: "inferred" };
  }

  // The values: the schema of the product's category, else the category's.
  const schemaOf = product?.category_id ?? category;
  const schema = context.schemas.find((each) => each.category_id === schemaOf)?.attributes ?? [];
  const stated = valuesOf(schema, context.words, tokens, ask);
  const requirements = [...stated, ...termValues(context.vocabulary, schemaOf, stated)].map((value) => ({
    key: value["key"],
    value: value["value"],
    importance: "required",
    source: value["source"],
  }));
  if (requirements.length > 0) answer["requirements"] = requirements;

  const condition = conditionOf(tokens, ask);
  if (condition !== undefined) answer["condition"] = condition;

  // The budget: an amount after "max", "budget"…, or before "F", "FCFA"…; two different, a question.
  const amounts = new Set(
    [...text.matchAll(BUDGET_BEFORE), ...text.matchAll(BUDGET_AFTER)].map((match) =>
      Number((match[1] ?? "").replaceAll(" ", "")),
    ),
  );
  if (amounts.size > 1) ask({ reason: "conflicting_values", field: "max_total_xof" });
  else if (amounts.size === 1) answer["max_total_xof"] = { value: [...amounts][0], source: "explicit" };

  const understood = Object.keys(answer).length > 0;
  return JSON.stringify({
    ...answer,
    next: clarification !== undefined ? "clarify" : understood ? "retrieve_matches" : "manual_input_required",
    ...(clarification === undefined ? {} : { clarification }),
  });
}

/** Mes produits' context, as the fake reads it (../ai/prompts.ts `selectionContextOf`). */
interface SelectionContext extends Pick<Context, "categories" | "products" | "schemas" | "vocabulary" | "words"> {
  readonly brands: readonly string[];
  readonly filters: { readonly category_id?: string; readonly brand?: string };
}

/**
 * The fake's answer in Mes produits' mode: the category and the values as for the buyer, the one brand of
 * the context's whose words the text holds, and the condition. It reads no amount: no key takes one.
 */
function fakeSelectionAnswer(call: LanguageCall): string {
  const context = JSON.parse(call.context) as SelectionContext;
  const tokens = folded(context.words).split(" ").filter(Boolean);
  const wanted = looked(tokens);
  const answer: Record<string, unknown> = {};
  let clarification: Record<string, unknown> | undefined;
  const ask: Ask = (value) => {
    clarification ??= value;
  };
  const found = categoryOf(context, wanted, context.filters.category_id, ask);
  if (found.said !== undefined) answer["category"] = found.said;
  const brands = context.brands.filter((brand) => placeOf(tokens, brand) >= 0);
  const brand = brands.length === 1 ? brands[0] : undefined;
  if (brand !== undefined && brand !== context.filters.brand) answer["brand"] = { value: brand, source: "explicit" };
  const schema = context.schemas.find((each) => each.category_id === found.id)?.attributes ?? [];
  const stated = valuesOf(schema, context.words, tokens, ask);
  const attributes = [...stated, ...termValues(context.vocabulary, found.id, stated)];
  if (attributes.length > 0) answer["attributes"] = attributes;
  const condition = conditionOf(tokens, ask);
  if (condition !== undefined) answer["condition"] = condition;
  const understood = Object.keys(answer).length > 0;
  return JSON.stringify({
    ...answer,
    next: clarification !== undefined ? "clarify" : understood ? "retrieve_matches" : "manual_input_required",
    ...(clarification === undefined ? {} : { clarification }),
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
