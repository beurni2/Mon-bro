// The language role's adapter (ai §2.1, §2.2, §12; ADR-047; T68, T69): one interface the orchestrator
// calls (../intent-guidance.ts), so a provider is reached only through its adapter and its keys stay on the
// server. Until slice 7c's Cloudflare adapter, every environment runs the test adapter, `fake`
// (./models.ts): deterministic, free, and reading nothing but what it is given. Its rules read the context
// the orchestrator built (./prompts.ts): the words, the offered categories, the published entries named,
// their schemas and the terms; they answer in the response's shape (./validate.ts), which the server
// validates as it would a real model's. Under test it keeps every call it received, for the leak scanner
// (T68), and plays a script first: an answer, a failure, a timeout, or a wait until the test releases it.

import { modelFor, type ActiveModel, type AiMode } from "./models.ts";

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

/** A call that didn't answer: the provider refused or failed (`error`), or took too long (`timeout`). */
export class ModelFailure extends Error {
  readonly outcome: "error" | "timeout";
  constructor(outcome: "error" | "timeout") {
    super(`ai: the language model's call ended in ${outcome}`);
    this.outcome = outcome;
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

/** The test adapter: the rules below, and under test a script and the calls received. */
export function fakeLanguage(options: { readonly keep?: boolean } = {}): FakeLanguage {
  const received: LanguageCall[] = [];
  const steps: Scripted[] = [];
  const play = async (step: Scripted, call: LanguageCall): Promise<string> => {
    if (typeof step === "string") return step;
    if ("fail" in step) throw new ModelFailure(step.fail);
    await step.wait;
    return step.then === undefined ? fakeAnswer(call) : play(step.then, call);
  };
  return {
    model: modelFor("language"),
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
  readonly words: string;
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

/**
 * The fake's answer to `call` (docs/plans/stage-2a-messages.md section 5): what the words name by the
 * catalog's own words, nothing else. It reads the context the server built and answers JSON.
 */
export function fakeAnswer(call: LanguageCall): string {
  const context = JSON.parse(call.context) as Context;
  const text = folded(context.words);
  const tokens = text.split(" ").filter(Boolean);
  const wanted = looked(tokens);
  const answer: Record<string, unknown> = {};
  let clarification: Record<string, unknown> | undefined;
  const ask = (value: Record<string, unknown>) => {
    clarification ??= value;
  };

  // The category: one its name names, else the one the named entries share; two to five, a question.
  const byName = context.categories.filter((category) => wanted.some((token) => startsAWord(category.name, token)));
  const deepest = byName.filter((category) => !byName.some((other) => other.parent_id === category.id));
  const named = context.products.filter((product) => wanted.some((token) => startsAWord(product.title, token)));
  let category: string | undefined = context.terms.category_id;
  if (deepest.length === 1 && deepest[0]?.id !== context.terms.category_id) {
    category = deepest[0]?.id;
    answer["category"] = { id: category, source: "explicit" };
  } else if (deepest.length >= 2 && deepest.length <= 5) {
    ask({ reason: "ambiguous_term", category_ids: deepest.map((each) => each.id) });
  } else if (deepest.length === 0 && context.terms.category_id === undefined) {
    const shared = [...new Set(named.map((product) => product.category_id))];
    if (shared.length === 1) {
      category = shared[0];
      answer["category"] = { id: category, source: "inferred" };
    }
  }
  // The product: the one entry of that category the words name.
  const inCategory = named.filter((product) => product.category_id === category);
  const product = inCategory.length === 1 ? inCategory[0] : undefined;
  if (category !== undefined && context.terms.entry_id === undefined && product !== undefined) {
    answer["product"] = { entry_id: product.entry_id, version: product.version, source: "inferred" };
  }

  // The values: the schema of the product's category, else the category's.
  const schemaOf = product?.category_id ?? category;
  const schema = context.schemas.find((each) => each.category_id === schemaOf)?.attributes ?? [];
  const requirements: Record<string, unknown>[] = [];
  const raw = context.words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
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
          const value = Number((match[1] ?? "").replace(",", "."));
          requirements.push({ key: attribute.key, value, importance: "required", source: "explicit" });
          break;
        }
      }
    } else if (attribute.type === "boolean") {
      const at = placeOf(tokens, attribute.label);
      if (at >= 0 && negatedAt(tokens, at)) ask({ reason: "negation", key: attribute.key });
      else if (at >= 0)
        requirements.push({ key: attribute.key, value: true, importance: "required", source: "explicit" });
    } else if (attribute.type === "choice") {
      const found = (attribute.choices ?? []).flatMap((choice) => {
        const at = placeOf(tokens, choice.label);
        return at >= 0 ? [{ choice, at }] : [];
      });
      if (found.some((each) => negatedAt(tokens, each.at))) ask({ reason: "negation", key: attribute.key });
      else if (found.length > 1) ask({ reason: "conflicting_values", key: attribute.key });
      else if (found[0] !== undefined) {
        requirements.push({
          key: attribute.key,
          value: found[0].choice.value,
          importance: "required",
          source: "explicit",
        });
      }
    }
  }
  if (requirements.length > 0) answer["requirements"] = requirements;

  // The condition.
  const isNew = tokens.some((token) => ["neuf", "neuve", "neufs", "neuves"].includes(token));
  const isUsed = tokens.some((token) => ["occasion", "occasions", "usage", "usagee", "usages"].includes(token));
  if (isNew && isUsed) ask({ reason: "conflicting_values", field: "condition" });
  else if (isNew || isUsed) answer["condition"] = { value: isNew ? "new" : "used", source: "explicit" };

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
