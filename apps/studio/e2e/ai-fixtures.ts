// Stage 2A, S14's AI answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against
// the contract): the contract's own models and spending (packages/contracts src/fixtures/ai.ts), with
// a provider's account id, token, endpoint and a prompt's text planted at their top and on every row,
// fields no Studio answer carries (T57), to show none of them ever reaches a page (T9).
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

const prompts = ["individual_search", "merchant_product_selection", "merchant_private_offer"].map((mode) => ({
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
};
