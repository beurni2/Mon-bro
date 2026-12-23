// The embedding role's adapter (ai §6.3, §17; ADR-047, ADR-048; T57, T68, T69): one interface the
// catalog's indexing (../catalog-index.ts) and a guidance message's query (../intent-guidance.ts) call, so
// a provider is reached only through its adapter and its keys stay on the server. `dev`'s evaluation runs
// Cloudflare's (./workers-ai.ts; FQ93); every other call runs the test adapter, `fake` (./models.ts):
// deterministic and free, its vector the text's folded words hashed into 768 dimensions and normalised, so
// texts sharing words are near (it says nothing of a real model's quality, ADR-048). It reads nothing but the text it's given: a
// version's title, aliases, brand, model and grade (cat §11.2), or the buyer's words without contact
// details or amounts (./query.ts `queryText`). Under test it keeps every text it received,
// for the leak scanner (T68), and plays a script first: a vector, a failure, or a wait until the test
// releases it.

import { createHash } from "node:crypto";
import { folded } from "./text.ts";
import { modelFor, type ActiveModel } from "./models.ts";

/** The vector's length: `app.catalog_embedding.embedding`'s (db/migrations/0040), embeddinggemma's. */
export const DIMENSIONS = 768;

/** How long the worker waits for one call: then it's `timed_out`, counted as one of the job's tries. */
export const EMBEDDING_TIMEOUT_MS = 30_000;

/** Why a call didn't answer a vector, in Studio's words (the contract's IndexingFailure; T13, T57). */
export type EmbeddingFailureKind = "provider_unavailable" | "provider_refused" | "invalid_output" | "timed_out";

/** A call that didn't answer a valid vector, by its kind alone: never the provider's text (T13, T57). */
export class EmbeddingFailure extends Error {
  readonly kind: EmbeddingFailureKind;
  constructor(kind: EmbeddingFailureKind) {
    super(`ai: the embedding call ended in ${kind}`);
    this.kind = kind;
  }
}

/** What the model answered, unchecked, and what it counted. */
export interface EmbeddingAnswer {
  readonly vector: unknown;
  readonly inputTokens: number;
}

/** What a text is, which a model may embed otherwise: a published version's own, or a query's words. */
export type EmbeddingUse = "document" | "query";

export interface EmbeddingAdapter {
  readonly model: ActiveModel;
  /** Embeds one text, or throws EmbeddingFailure; `signal` aborts once the worker stops waiting. */
  embed(text: string, use: EmbeddingUse, signal?: AbortSignal): Promise<EmbeddingAnswer>;
}

/**
 * The furthest a published entry's vector may be from the query's, by cosine distance and by model, to join
 * the language model's context (../guidance-messages.ts `meantProducts`): the test adapter's on words in
 * common; embeddinggemma's on the evaluation's own distances, the smallest that finds the product named in every
 * case that names one, « 2 ventilos » and « tél neuf » the furthest (ADR-048; ai §6.3;
 * docs/plans/stage-2a-live.md section 7). No distance reaches the app.
 */
const MEANING_DISTANCE: Readonly<Record<string, number>> = { fake: 0.75, "@cf/google/embeddinggemma-2": 0.33 };

/** `model`'s limit; a model without one is refused, rather than find everything or nothing. */
export function meaningDistance(model: string): number {
  const distance = MEANING_DISTANCE[model];
  if (distance === undefined) throw new Error(`ai: ${model} has no MEANING_DISTANCE`);
  return distance;
}

/** The largest magnitude pgvector stores: its elements are single-precision floats. */
const FLOAT4_MAX = 3.4028234663852886e38;

/**
 * `vector` if it's DIMENSIONS finite numbers within a single-precision float's range, not all zero (a vector
 * pgvector stores and cosine distance can read); else null.
 */
export function validVector(vector: unknown): number[] | null {
  if (!Array.isArray(vector) || vector.length !== DIMENSIONS) return null;
  const numbers: number[] = [];
  let zero = true;
  for (const value of vector) {
    if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > FLOAT4_MAX) return null;
    if (value !== 0) zero = false;
    numbers.push(value);
  }
  return zero ? null : numbers;
}

/** A checked vector as pgvector's text input, `[0.1,0.2,…]`. */
export function vectorText(vector: readonly number[]): string {
  return `[${vector.join(",")}]`;
}

/**
 * `adapter`'s checked vector for `text` and its tokens, or EmbeddingFailure: `timed_out` after `ms`, whatever
 * the adapter does meanwhile, `invalid_output` for an answer that isn't a vector cosine distance can read.
 */
export async function embedWithin(
  adapter: EmbeddingAdapter,
  text: string,
  use: EmbeddingUse,
  ms: number = EMBEDDING_TIMEOUT_MS,
): Promise<{ readonly vector: number[]; readonly inputTokens: number }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new EmbeddingFailure("timed_out"));
    }, ms);
  });
  try {
    const answer = await Promise.race([adapter.embed(text, use, controller.signal), timeout]);
    const vector = validVector(answer.vector);
    // A count the month's usage can't hold is no answer either (ai_usage keeps whole tokens).
    const counted = Number.isSafeInteger(answer.inputTokens) && answer.inputTokens >= 0;
    if (vector === null || !counted) throw new EmbeddingFailure("invalid_output");
    return { vector, inputTokens: answer.inputTokens };
  } finally {
    clearTimeout(timer);
  }
}

/** The fake's vector of `text`: each folded word hashed to a dimension and a sign, then normalised. */
export function fakeVector(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  const words = folded(text)
    .split(" ")
    .filter((word) => word !== "");
  for (const word of words.length === 0 ? [""] : words) {
    const hash = createHash("sha256").update(word).digest();
    const dimension = hash.readUInt16BE(0) % DIMENSIONS;
    vector[dimension] = (vector[dimension] ?? 0) + ((hash[2] ?? 0) % 2 === 0 ? 1 : -1);
  }
  let norm = Math.hypot(...vector);
  // Words that cancel out still make a vector: the empty word's dimension.
  if (norm === 0) {
    vector[0] = 1;
    norm = 1;
  }
  return vector.map((value) => value / norm);
}

/** A step of a test's script: a vector's raw answer, a failure, or a wait for the test, then a step. */
export type ScriptedEmbedding =
  | { readonly vector: unknown }
  | { readonly fail: EmbeddingFailureKind }
  | { readonly wait: Promise<void>; readonly then?: ScriptedEmbedding };

export interface FakeEmbedding extends EmbeddingAdapter {
  /** Every text received, in order (only when made with `keep`). */
  readonly received: string[];
  /** Answers the next calls from `steps`, in order, before the rule. */
  script(...steps: ScriptedEmbedding[]): void;
}

/** The test adapter: the rule above, and under test a script, the texts received and another model's name. */
export function fakeEmbedding(options: { readonly keep?: boolean; readonly model?: ActiveModel } = {}): FakeEmbedding {
  const received: string[] = [];
  const steps: ScriptedEmbedding[] = [];
  const play = async (step: ScriptedEmbedding, text: string): Promise<unknown> => {
    if ("vector" in step) return step.vector;
    if ("fail" in step) throw new EmbeddingFailure(step.fail);
    await step.wait;
    return step.then === undefined ? fakeVector(text) : play(step.then, text);
  };
  return {
    model: options.model ?? modelFor("embedding"),
    received,
    script(...more) {
      steps.push(...more);
    },
    async embed(text) {
      if (options.keep === true) received.push(text);
      const step = steps.shift();
      const vector = step === undefined ? fakeVector(text) : await play(step, text);
      return { vector, inputTokens: Math.ceil(text.length / 4) };
    },
  };
}
