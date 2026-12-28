// Stage 2A, S14's and S13's AI answers for Studio's smoke tests that the contract's examples don't
// give (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each
// against the contract): the contract's own models and spending (packages/contracts
// src/fixtures/ai.ts), with a provider's account id, token, endpoint and a prompt's text planted at
// their top and on every row, fields no Studio answer carries (T57), to show none of them ever
// reaches a page (T9); and S13's usage over the periods the contract's examples leave out, unmet
// searches over two pages, and the catalog's measures with nothing waiting, with a search's words, a
// transcript, a budget, a phone and an account planted (T68).
import type { WebFixture } from "./fixtures.ts";

/** What the answers plant: none of it may reach a page's HTML or its server components' payload. */
export const PLANTED_AI = {
  account_id: "cf_acct_PLANTED_7e1d",
  token: "PLANTED-cf-token-93ab",
  endpoint: "https://api.cloudflare.com/client/v4/accounts/PLANTED/ai/run",
  prompt_text: "PLANTED consigne : réponds en JSON",
} as const;

const SERVER_TIME = "2026-12-02T08:40:00Z";
const SINCE = "2026-12-01T10:00:00Z";

const models = [
  ["language", "@cf/ibm-granite/granite-4.0-h-micro"],
  ["embedding", "@cf/google/embeddinggemma-2"],
  ["speech", "@cf/openai/whisper-large-v3-turbo"],
].map(([role, model]) => ({ role, provider: "cloudflare_workers_ai", model, since: SINCE, ...PLANTED_AI }));

const GRANITE = "@cf/ibm-granite/granite-4.0-h-micro";
const GEMMA = "@cf/google/embeddinggemma-2";
const WHISPER = "@cf/openai/whisper-large-v3-turbo";

/** What S13's answers must never carry, planted to show none of it reaches a page (T68; FQ94): a
 * search's words, a transcript, a budget, a phone and an account. */
export const PLANTED_USE = {
  query: "PLANTED frigo pas cher",
  transcript: "PLANTED je cherche un frigo",
  budget_fcfa: 987_654,
  phone: "+22670PLANTED",
  account_id: "acc_PLANTED_9f2",
} as const;

/** A usage row, counting nothing unless told, as the contract's examples build theirs. */
const usage = (fields: object) => ({
  provider: "cloudflare_workers_ai",
  requests: 0,
  input_tokens: 0,
  output_tokens: 0,
  audio_seconds: 0,
  cache_hits: 0,
  errors: 0,
  policy_rejects: 0,
  cost_usd_micros: 0,
  ...fields,
  ...PLANTED_USE,
});

/** A set of figures as the API counts a period, a mode or a model (the rows' sums, worked out here
 * by hand so each fixture adds up; latencies are the calls', which rows can't give). */
const figures = (fields: object) => ({
  requests: 0,
  input_tokens: 0,
  output_tokens: 0,
  audio_seconds: 0,
  cache_hits: 0,
  errors: 0,
  policy_rejects: 0,
  cost_usd_micros: 0,
  ...fields,
});

const prompts = [
  "individual_search",
  "merchant_product_selection",
  "merchant_private_offer",
  "merchant_offering_plan_creation",
].map((mode) => ({
  mode,
  prompt_version: 1,
  response_version: 1,
  since: SINCE,
  ...PLANTED_AI,
}));

export const AI_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S14 / IA / Modèles et consignes, Workers AI's models with the planted fields.
  "web-ai-models-planted": {
    operation: "getStudioAiModels",
    method: "GET",
    path: "/v1/studio/ai/models",
    status: 200,
    body: { models, prompts, server_time: SERVER_TIME, ...PLANTED_AI },
  },
  // S14 / IA / Budget past 80 %, the planted fields at its top and on each threshold.
  "web-ai-budget-planted": {
    operation: "getStudioAiBudget",
    method: "GET",
    path: "/v1/studio/ai/budget",
    status: 200,
    body: {
      month: "2026-12",
      limit_usd_micros: 25_000_000,
      spent_usd_micros: 21_000_000,
      used_basis_points: 8400,
      thresholds: [
        { threshold: 50, crossed_at: "2026-12-01T14:00:00Z", ...PLANTED_AI },
        { threshold: 80, crossed_at: "2026-12-02T07:30:00Z", ...PLANTED_AI },
        { threshold: 100, ...PLANTED_AI },
      ],
      stopped: false,
      resumes_at: "2027-01-01T00:00:00Z",
      server_time: SERVER_TIME,
      ...PLANTED_AI,
    },
  },
  // S13 / IA / Vue d'ensemble, last month: every mode, the indexing, and the test adapter,
  // with what a usage answer must never carry planted on every row and at its top (T68).
  "web-ai-usage-last-month": {
    operation: "getStudioAiUsage",
    method: "GET",
    path: "/v1/studio/ai/usage",
    status: 200,
    body: {
      period: "last_month",
      from: "2026-11-01T00:00:00Z",
      to: "2026-12-01T00:00:00Z",
      rows: [
        usage({
          mode: "merchant_private_offer",
          role: "language",
          model: GRANITE,
          requests: 140,
          input_tokens: 28_000,
          output_tokens: 5_600,
          errors: 1,
          latency_median_ms: 800,
          latency_p95_ms: 2100,
          cost_usd_micros: 60_400,
        }),
        usage({
          mode: "merchant_offering_plan_creation",
          role: "language",
          model: GRANITE,
          requests: 42,
          input_tokens: 12_600,
          output_tokens: 4_200,
          errors: 1,
          latency_median_ms: 1400,
          latency_p95_ms: 3600,
          cost_usd_micros: 24_800,
        }),
        usage({
          mode: "individual_search",
          role: "speech",
          model: WHISPER,
          requests: 246,
          audio_seconds: 2475,
          errors: 1,
          latency_median_ms: 1800,
          latency_p95_ms: 4000,
          cost_usd_micros: 30_120,
        }),
        usage({
          mode: "individual_search",
          role: "language",
          model: GRANITE,
          requests: 800,
          input_tokens: 160_000,
          output_tokens: 32_000,
          cache_hits: 250,
          errors: 3,
          policy_rejects: 2,
          latency_median_ms: 900,
          latency_p95_ms: 2400,
          cost_usd_micros: 300_250,
        }),
        usage({
          mode: "daily_price_search",
          role: "language",
          model: GRANITE,
          requests: 14,
          input_tokens: 2_800,
          output_tokens: 560,
          latency_median_ms: 850,
          latency_p95_ms: 1900,
          cost_usd_micros: 5_200,
        }),
        usage({
          role: "embedding",
          model: GEMMA,
          requests: 194,
          input_tokens: 8_000,
          errors: 1,
          latency_median_ms: 120,
          latency_p95_ms: 800,
          cost_usd_micros: 9_000,
        }),
        usage({
          mode: "merchant_product_selection",
          role: "language",
          provider: "fake",
          model: "fake",
          requests: 40,
          input_tokens: 8_000,
          output_tokens: 1_600,
          latency_median_ms: 100,
          latency_p95_ms: 200,
        }),
        usage({
          mode: "merchant_product_selection",
          role: "language",
          model: GRANITE,
          requests: 300,
          input_tokens: 60_000,
          output_tokens: 12_000,
          cache_hits: 90,
          errors: 2,
          latency_median_ms: 1200,
          latency_p95_ms: 2800,
          cost_usd_micros: 110_000,
        }),
      ],
      // The rows above added up by hand, the test adapter's apart; each cache share is the hits over
      // a language model's calls and the hits together, in hundredths of a percent, rounded down.
      total: figures({
        requests: 1736,
        input_tokens: 271_400,
        output_tokens: 54_360,
        audio_seconds: 2475,
        cache_hits: 340,
        errors: 9,
        policy_rejects: 2,
        latency_median_ms: 900,
        latency_p95_ms: 2600,
        cost_usd_micros: 539_770,
        cache_share_basis_points: 2078,
        ...PLANTED_USE,
      }),
      by_mode: [
        figures({
          mode: "individual_search",
          requests: 1046,
          input_tokens: 160_000,
          output_tokens: 32_000,
          audio_seconds: 2475,
          cache_hits: 250,
          errors: 4,
          policy_rejects: 2,
          latency_median_ms: 1000,
          latency_p95_ms: 3200,
          cost_usd_micros: 330_370,
          cache_share_basis_points: 2380,
          ...PLANTED_USE,
        }),
        figures({
          mode: "daily_price_search",
          requests: 14,
          input_tokens: 2_800,
          output_tokens: 560,
          latency_median_ms: 850,
          latency_p95_ms: 1900,
          cost_usd_micros: 5_200,
          cache_share_basis_points: 0,
        }),
        figures({
          mode: "merchant_product_selection",
          requests: 300,
          input_tokens: 60_000,
          output_tokens: 12_000,
          cache_hits: 90,
          errors: 2,
          latency_median_ms: 1200,
          latency_p95_ms: 2800,
          cost_usd_micros: 110_000,
          cache_share_basis_points: 2307,
        }),
        figures({
          mode: "merchant_private_offer",
          requests: 140,
          input_tokens: 28_000,
          output_tokens: 5_600,
          errors: 1,
          latency_median_ms: 800,
          latency_p95_ms: 2100,
          cost_usd_micros: 60_400,
          cache_share_basis_points: 0,
        }),
        figures({
          mode: "merchant_offering_plan_creation",
          requests: 42,
          input_tokens: 12_600,
          output_tokens: 4_200,
          errors: 1,
          latency_median_ms: 1400,
          latency_p95_ms: 3600,
          cost_usd_micros: 24_800,
          cache_share_basis_points: 0,
        }),
        figures({
          requests: 194,
          input_tokens: 8_000,
          errors: 1,
          latency_median_ms: 120,
          latency_p95_ms: 800,
          cost_usd_micros: 9_000,
        }),
      ],
      by_model: [
        figures({
          role: "language",
          provider: "cloudflare_workers_ai",
          model: GRANITE,
          requests: 1296,
          input_tokens: 263_400,
          output_tokens: 54_360,
          cache_hits: 340,
          errors: 7,
          policy_rejects: 2,
          latency_median_ms: 900,
          latency_p95_ms: 2400,
          cost_usd_micros: 500_650,
          cache_share_basis_points: 2078,
          ...PLANTED_USE,
        }),
        figures({
          role: "embedding",
          provider: "cloudflare_workers_ai",
          model: GEMMA,
          requests: 194,
          input_tokens: 8_000,
          errors: 1,
          latency_median_ms: 120,
          latency_p95_ms: 800,
          cost_usd_micros: 9_000,
        }),
        figures({
          role: "speech",
          provider: "cloudflare_workers_ai",
          model: WHISPER,
          requests: 246,
          audio_seconds: 2475,
          errors: 1,
          latency_median_ms: 1800,
          latency_p95_ms: 4000,
          cost_usd_micros: 30_120,
        }),
      ],
      test_adapter: figures({
        requests: 40,
        input_tokens: 8_000,
        output_tokens: 1_600,
        latency_median_ms: 100,
        latency_p95_ms: 200,
        ...PLANTED_USE,
      }),
      server_time: SERVER_TIME,
      ...PLANTED_USE,
    },
  },
  // S13 / IA / Vue d'ensemble / Vide: nothing used today.
  "web-ai-usage-today-none": {
    operation: "getStudioAiUsage",
    method: "GET",
    path: "/v1/studio/ai/usage",
    status: 200,
    body: {
      period: "today",
      from: "2026-12-02T00:00:00Z",
      to: SERVER_TIME,
      total: figures({}),
      by_mode: [],
      by_model: [],
      rows: [],
      server_time: SERVER_TIME,
    },
  },
  // The last 7 days with only the test adapter's answers: no provider called, nothing spent.
  "web-ai-usage-7-days-test": {
    operation: "getStudioAiUsage",
    method: "GET",
    path: "/v1/studio/ai/usage",
    status: 200,
    body: {
      period: "last_7_days",
      from: "2026-11-26T00:00:00Z",
      to: SERVER_TIME,
      total: figures({}),
      by_mode: [],
      by_model: [],
      test_adapter: figures({ requests: 15, audio_seconds: 45, latency_median_ms: 3, latency_p95_ms: 6 }),
      rows: [
        usage({ mode: "individual_search", role: "language", provider: "fake", model: "fake", requests: 12 }),
        usage({
          mode: "individual_search",
          role: "speech",
          provider: "fake",
          model: "fake",
          requests: 3,
          audio_seconds: 45,
        }),
      ],
      server_time: SERVER_TIME,
    },
  },
  // S13 / Recherches sans résultat, a first page with a next one, a search with no category, and
  // the accounts, zone, time and words a search had planted (FQ94; T68).
  "web-unmet-first-page": {
    operation: "listStudioUnmetSearches",
    method: "GET",
    path: "/v1/studio/ai/unmet-searches",
    status: 200,
    body: {
      items: [
        {
          category: { id: "cat_ventilateurs", name: "Ventilateurs" },
          term: "ventilateur sur pied",
          searches: 1_204,
          last_searched_on: "2026-12-02",
          ...PLANTED_USE,
        },
        { term: "pagne wax hollandais", searches: 3, last_searched_on: "2026-12-01", ...PLANTED_USE },
      ],
      next_cursor: "page-2/after+wax",
      server_time: SERVER_TIME,
      ...PLANTED_USE,
    },
  },
  // A term with what looks like a phone number, which FQ94 says the API takes out: Studio refuses the
  // answer rather than show it (T13, T68).
  "web-unmet-term-digits": {
    operation: "listStudioUnmetSearches",
    method: "GET",
    path: "/v1/studio/ai/unmet-searches",
    status: 200,
    body: {
      items: [{ term: "frigo 70 12 34 56", searches: 4, last_searched_on: "2026-12-02" }],
      server_time: SERVER_TIME,
    },
  },
  // A page's cursor the API no longer takes (an old link): INVALID_REQUEST naming `cursor`.
  "web-unmet-bad-cursor": {
    operation: "listStudioUnmetSearches",
    method: "GET",
    path: "/v1/studio/ai/unmet-searches",
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_unmet_cursor",
      param: "cursor",
    },
  },
  // S13 / Catalogue et demande today: submissions waiting, the oldest left out (the contract allows it).
  "web-catalog-measures-today": {
    operation: "getStudioCatalogMeasures",
    method: "GET",
    path: "/v1/studio/catalog-measures",
    status: 200,
    body: {
      period: "today",
      published_entries: 33,
      registered_entries: 21,
      selection_sessions: 4,
      selection_completed: 1,
      unmet_searches: 2,
      submissions_open: 3,
      duplicates_merged: 0,
      irrelevant_reports: 0,
      eligibility_denials: 0,
      server_time: SERVER_TIME,
    },
  },
  // S13 / Catalogue et demande, last month, with nothing waiting and no oldest submission.
  "web-catalog-measures-last-month": {
    operation: "getStudioCatalogMeasures",
    method: "GET",
    path: "/v1/studio/catalog-measures",
    status: 200,
    body: {
      period: "last_month",
      published_entries: 1_250,
      registered_entries: 980,
      selection_sessions: 0,
      selection_completed: 0,
      unmet_searches: 0,
      submissions_open: 0,
      duplicates_merged: 0,
      irrelevant_reports: 0,
      eligibility_denials: 0,
      server_time: SERVER_TIME,
      ...PLANTED_USE,
    },
  },
};
