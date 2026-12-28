// The model each AI role uses and the prompt and response versions each guidance mode answers with
// (ai §2.2, §12.1, §17; ADR-047; FQ59): code, not a setting, so a change of either is a PR the founder
// approves after its evaluation, and each usage row keeps the versions its call used. Every role is the test
// adapter, `fake`, deterministic and free, everywhere (FQ93); `dev`'s evaluation alone reads the candidates.

export type AiRole = "language" | "embedding" | "speech";
export type AiProvider = "fake" | "cloudflare_workers_ai";
export type AiMode =
  | "individual_search"
  | "merchant_product_selection"
  | "merchant_private_offer"
  | "daily_price_search"
  | "merchant_offering_plan_creation";

export interface ActiveModel {
  readonly role: AiRole;
  readonly provider: AiProvider;
  readonly model: string;
  /** When it became active: the PR that made it so. */
  readonly since: string;
  /** Its price in whole micro-dollars (FQ95): per thousand tokens in and out, per audio second; whole numbers. */
  readonly prices: { readonly inputPer1k: number; readonly outputPer1k: number; readonly perAudioSecond: number };
}

export interface ActivePrompt {
  readonly mode: AiMode;
  readonly promptVersion: number;
  readonly responseVersion: number;
  readonly since: string;
}

const FREE = { inputPer1k: 0, outputPer1k: 0, perAudioSecond: 0 } as const;
/** The most a usage row's count column holds (Postgres's `integer`). */
const MAX_COUNT = 2_147_483_647;
// api/st2a-ai-budget: the test adapter for every role.
const SINCE = "2026-12-19T00:00:00Z";
// Trouve-moi ça's and Mes produits' answer is a list of what the words say (api/st2a-guidance-shape; ADR-069), where
// a detail no key holds has a fact of its own (api/st2a-instructions; docs/plans/stage-2a-other-details.md), and so has
// what a pack weighs or holds (api/st2a-pack-sizes; docs/plans/stage-2a-pack-sizes.md).
const FACTS_SINCE = "2026-12-24T08:00:00Z";
// Le Prix du Jour's own (api/st3-price-guidance; docs/plans/stage-3-price-guidance.md).
const DAILY_SINCE = "2026-12-25T01:00:00Z";
// A plan's terms (api/st6-guided-terms), and what a shop says vaguely of them (api/st6-terms-words;
// docs/plans/stage-6-guided-terms.md section 6).
const TERMS_SINCE = "2026-12-28T21:00:00Z";

export const ACTIVE_MODELS: readonly ActiveModel[] = [
  { role: "language", provider: "fake", model: "fake", since: SINCE, prices: FREE },
  { role: "embedding", provider: "fake", model: "fake", since: SINCE, prices: FREE },
  { role: "speech", provider: "fake", model: "fake", since: SINCE, prices: FREE },
];

/** What `dev`'s evaluation reads: each language candidate, one run each, and one model for the two other roles. */
export interface EvaluatedModels {
  readonly languages: readonly ActiveModel[];
  readonly embedding: ActiveModel;
  readonly speech: ActiveModel;
}

/**
 * The language models the evaluation can compare (ai §2.2; docs/plans/stage-2a-models.md), the spec's first. The
 * founder chose the third on 23 December 2026 (ADR-070). Prices from Workers AI's pricing page, read on 22 and 23
 * December 2026: US$0.017, 0.10 and 0.351 a million tokens in, and US$0.112, 0.30 and 0.555 out.
 */
export const LANGUAGE_CANDIDATES = [
  {
    role: "language",
    provider: "cloudflare_workers_ai",
    model: "@cf/ibm-granite/granite-4.0-h-micro",
    since: "2026-12-22T00:00:00Z",
    prices: { inputPer1k: 17, outputPer1k: 112, perAudioSecond: 0 },
  },
  {
    role: "language",
    provider: "cloudflare_workers_ai",
    model: "@cf/google/gemma-4-26b-a4b-it",
    since: "2026-12-23T00:00:00Z",
    prices: { inputPer1k: 100, outputPer1k: 300, perAudioSecond: 0 },
  },
  {
    role: "language",
    provider: "cloudflare_workers_ai",
    model: "@cf/mistralai/mistral-small-3.1-24b-instruct",
    since: "2026-12-23T00:00:00Z",
    prices: { inputPer1k: 351, outputPer1k: 555, perAudioSecond: 0 },
  },
] as const satisfies readonly ActiveModel[];

/**
 * What `dev`'s evaluation reads, and nothing else (FQ59, FQ93; docs/plans/stage-2a-live.md): the language model
 * chosen, alone, so every case and the recordings. The embedding's and the speech model's prices, from the
 * same page on 22 December 2026: US$0.0017 a million tokens, rounded up to whole micro-dollars a thousand, and
 * US$0.000513 a minute of audio, rounded up to whole micro-dollars a second.
 */
export const EVALUATED_MODELS = {
  languages: [LANGUAGE_CANDIDATES[2]],
  embedding: {
    role: "embedding",
    provider: "cloudflare_workers_ai",
    model: "@cf/google/embeddinggemma-2",
    since: "2026-12-22T00:00:00Z",
    prices: { inputPer1k: 2, outputPer1k: 0, perAudioSecond: 0 },
  },
  speech: {
    role: "speech",
    provider: "cloudflare_workers_ai",
    model: "@cf/openai/whisper-large-v3-turbo",
    since: "2026-12-22T00:00:00Z",
    prices: { inputPer1k: 0, outputPer1k: 0, perAudioSecond: 9 },
  },
} as const satisfies EvaluatedModels;

export const ACTIVE_PROMPTS: readonly ActivePrompt[] = [
  { mode: "individual_search", promptVersion: 5, responseVersion: 4, since: FACTS_SINCE },
  { mode: "merchant_product_selection", promptVersion: 5, responseVersion: 4, since: FACTS_SINCE },
  { mode: "merchant_private_offer", promptVersion: 1, responseVersion: 1, since: SINCE },
  { mode: "daily_price_search", promptVersion: 1, responseVersion: 4, since: DAILY_SINCE },
  { mode: "merchant_offering_plan_creation", promptVersion: 2, responseVersion: 4, since: TERMS_SINCE },
];

/** The active model for `role`. */
export function modelFor(role: AiRole): ActiveModel {
  const model = ACTIVE_MODELS.find((m) => m.role === role);
  if (!model) throw new Error(`ai: no active model for ${role}`);
  return model;
}

/**
 * What a call costs at `model`'s prices, in whole micro-dollars, in integers throughout (FQ95), rounded up
 * so the month's spending is never undercounted.
 */
export function costOf(
  model: ActiveModel,
  used: { readonly inputTokens: number; readonly outputTokens: number; readonly audioMs: number },
): number {
  const counts = [used.inputTokens, used.outputTokens, used.audioMs];
  const prices = [model.prices.inputPer1k, model.prices.outputPer1k, model.prices.perAudioSecond];
  // The counts as their columns hold them (integer), the prices as whole micro-dollars.
  if (!counts.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_COUNT)) {
    throw new Error("ai: a call's counts are whole numbers a usage row holds");
  }
  if (!prices.every((n) => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error("ai: a model's prices are whole numbers");
  }
  // Each count's price is per thousand of it (tokens; milliseconds for a price per second).
  const thousandths = counts.reduce((sum, n, i) => sum + BigInt(n) * BigInt(prices[i] ?? 0), 0n);
  const cost = (thousandths + 999n) / 1000n;
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ai: a call's cost is past what is counted exactly");
  return Number(cost);
}
