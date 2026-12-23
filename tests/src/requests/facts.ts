// A scripted answer of the language model in Trouve-moi ça and Mes produits (response version 2; ADR-069): facts,
// each with the words that say it.

import type { FACT_HOWS } from "@monbro/api/testing";

export type How = (typeof FACT_HOWS)[number];
export type Said = string | number | boolean | null;

export interface Fact {
  readonly said: string;
  readonly what: string;
  readonly how: How;
  readonly value: Said;
}

export const factOf = (said: string, what: string, value: Said, how: How = "must"): Fact => ({
  said,
  what,
  how,
  value,
});

/** The model's answer, as it writes it. */
export const answerOf = (...facts: readonly Fact[]): string => JSON.stringify({ facts });
