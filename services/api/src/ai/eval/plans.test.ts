// A plan's sentences as data (./cases/plans.ts; docs/plans/stage-6-guided-terms.md section 6): each label is what the
// server reads by itself of the words a right model quotes, both ways, so no label asks for what no model could get.

import { describe, expect, it } from "vitest";
import { readTerms, validatedTerms } from "../campaign.ts";
import { withoutContacts } from "../contacts.ts";
import { termsContextOf } from "../prompts.ts";
import { PLAN_ADVERSARIAL, PLAN_VAGUE, PLANS, PLANS_AT } from "./cases/plans.ts";

describe("a plan's sentences", () => {
  it.each(
    [...PLANS, ...PLAN_ADVERSARIAL, ...PLAN_VAGUE].map(({ id, words, labels }) => ({ id, words, plan: labels.plan })),
  )("$id: « $words »", ({ words, plan }) => {
    const facts = plan?.facts ?? [];
    for (const { said } of facts) expect(words).toContain(said);
    const context = termsContextOf(withoutContacts(words));
    const checked = validatedTerms(JSON.stringify({ facts }), context);
    if (!("ok" in checked)) throw new Error(`refused: ${JSON.stringify(checked)}`);
    const cleaned = (JSON.parse(context) as { readonly words: string }).words;
    expect(readTerms(checked.ok, cleaned, PLANS_AT)).toEqual({
      heard: plan?.heard,
      unsure: plan?.unsure,
    });
  });
});
