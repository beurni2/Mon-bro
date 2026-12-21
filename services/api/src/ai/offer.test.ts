// The private offer's draft and its next step (ai §4.1, §4.2, §5.1; T1, T8, T22, T67;
// docs/plans/stage-2a-merchant.md section 4): what a tap changes, with its source, what it refuses, the
// step M06 draws, the status, and what the shop's words merge, never replacing what the shop chose.
import { describe, expect, it } from "vitest";
import {
  appliedOffer,
  firstDraft,
  interpretedOffer,
  nextOfferStep,
  OFFER_TOTAL_MAX,
  offerStatusOf,
  priceFits,
  saysSomething,
  stepAfterOfferWords,
  validityFits,
  warrantyFits,
  type Draft,
  type LeadFacts,
} from "./offer.ts";
import type { Refused } from "./sessions.ts";
import type { OfferInterpretation } from "./validate.ts";

const HOUR = 3_600_000_000n;
const NOW = 1_800_000_000_000_000n;
const LEAD: LeadFacts = {
  quantity: 2,
  expiresUs: NOW + 72n * HOUR,
  warrantyRequired: false,
  matches: ["reg_exact", "reg_alt"],
  requirementKeys: ["ecran_pouces", "wifi"],
};
const ONE: LeadFacts = { ...LEAD, matches: ["reg_exact"] };

const EXPLICIT = { source: "explicit", confirmation_required: false } as const;
const CONFIRMED = { source: "confirmed", confirmation_required: false } as const;
const SAID = { source: "explicit", confirmation_required: false, said: true } as const;
const WAITS = { source: "explicit", confirmation_required: true, said: true } as const;
const GUESSED = { source: "inferred", confirmation_required: true, said: true } as const;

function ok(result: Draft | Refused): Draft {
  if ("refusal" in result) throw new Error(`refused: ${result.facts.param}`);
  return result;
}
const said = (
  value: Omit<OfferInterpretation, "next"> = {},
  next: OfferInterpretation["next"] = "review_requirements",
): OfferInterpretation => ({
  ...value,
  next,
});

describe("what an offer may carry", () => {
  it("takes a whole unit price from 1 whose total for the quantity is within the cap", () => {
    expect(priceFits(1, 2)).toBe(true);
    expect(priceFits(OFFER_TOTAL_MAX / 2, 2)).toBe(true);
    expect(priceFits(OFFER_TOTAL_MAX / 2 + 1, 2)).toBe(false);
    expect(priceFits(0, 1)).toBe(false);
    expect(priceFits(-5, 1)).toBe(false);
    expect(priceFits(12.5, 1)).toBe(false);
    expect(priceFits(Number.MAX_SAFE_INTEGER + 1, 1)).toBe(false);
  });

  it("takes a warranty from 0 to 60 months, never none when the request asks for one", () => {
    expect(warrantyFits(0, LEAD)).toBe(true);
    expect(warrantyFits(60, LEAD)).toBe(true);
    expect(warrantyFits(61, LEAD)).toBe(false);
    expect(warrantyFits(-1, LEAD)).toBe(false);
    expect(warrantyFits(1.5, LEAD)).toBe(false);
    expect(warrantyFits(0, { warrantyRequired: true })).toBe(false);
    expect(warrantyFits(6, { warrantyRequired: true })).toBe(true);
  });

  it("takes a validity after the server's clock and at most the request's expiry (T1)", () => {
    expect(validityFits(NOW + 1n, NOW, LEAD)).toBe(true);
    expect(validityFits(LEAD.expiresUs, NOW, LEAD)).toBe(true);
    expect(validityFits(LEAD.expiresUs + 1n, NOW, LEAD)).toBe(false);
    expect(validityFits(NOW, NOW, LEAD)).toBe(false);
    expect(validityFits(NOW - HOUR, NOW, LEAD)).toBe(false);
  });
});

describe("a tap", () => {
  it("sets each field as explicit, the validity in epoch microseconds", () => {
    const draft = ok(
      appliedOffer(
        firstDraft(),
        { registration_id: "reg_alt", unit_price_xof: 145_000, warranty_months: 6, valid_until: NOW + 24n * HOUR },
        LEAD,
        NOW,
      ),
    );
    expect(draft).toEqual({
      registration_id: { value: "reg_alt", ...EXPLICIT },
      unit_price_xof: { value: 145_000, ...EXPLICIT },
      warranty_months: { value: 6, ...EXPLICIT },
      valid_until: { value: (NOW + 24n * HOUR).toString(), ...EXPLICIT },
    });
  });

  it("confirms a value that waited when it repeats it, and replaces it as explicit when it doesn't", () => {
    const heard: Draft = {
      unit_price_xof: { value: 145_000, ...WAITS },
      valid_until: { value: (NOW + 24n * HOUR).toString(), ...WAITS },
      registration_id: { value: "reg_exact", ...GUESSED },
    };
    const confirmed = ok(appliedOffer(heard, { unit_price_xof: 145_000, valid_until: NOW + 24n * HOUR }, LEAD, NOW));
    expect(confirmed.unit_price_xof).toEqual({ value: 145_000, ...CONFIRMED });
    expect(confirmed.valid_until).toEqual({ value: (NOW + 24n * HOUR).toString(), ...CONFIRMED });
    expect(confirmed.registration_id).toEqual({ value: "reg_exact", ...GUESSED });
    const replaced = ok(appliedOffer(heard, { unit_price_xof: 140_000, registration_id: "reg_alt" }, LEAD, NOW));
    expect(replaced.unit_price_xof).toEqual({ value: 140_000, ...EXPLICIT });
    expect(replaced.registration_id).toEqual({ value: "reg_alt", ...EXPLICIT });
  });

  it("keeps a tapped value explicit when the same value is tapped again", () => {
    const draft: Draft = { warranty_months: { value: 6, ...EXPLICIT } };
    expect(ok(appliedOffer(draft, { warranty_months: 6 }, LEAD, NOW)).warranty_months).toEqual({
      value: 6,
      ...EXPLICIT,
    });
  });

  it("refuses, naming the field, a registration the lead doesn't match, a price, a warranty or a validity that doesn't fit", () => {
    const refusal = (answer: Parameters<typeof appliedOffer>[1], lead = LEAD) =>
      appliedOffer(firstDraft(), answer, lead, NOW);
    expect(refusal({ registration_id: "reg_other" })).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "registration_id" },
    });
    expect(refusal({ unit_price_xof: OFFER_TOTAL_MAX })).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "unit_price_xof" },
    });
    expect(refusal({ unit_price_xof: 0 })).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "unit_price_xof" } });
    expect(refusal({ warranty_months: 0 }, { ...LEAD, warrantyRequired: true })).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "warranty_months" },
    });
    expect(refusal({ valid_until: LEAD.expiresUs + 1n })).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "valid_until" },
    });
    expect(refusal({ valid_until: NOW })).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "valid_until" } });
  });

  it("changes nothing when any field is refused", () => {
    const draft: Draft = { unit_price_xof: { value: 145_000, ...WAITS } };
    expect(appliedOffer(draft, { unit_price_xof: 140_000, warranty_months: 99 }, LEAD, NOW)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "warranty_months" },
    });
  });
});

describe("the next step", () => {
  it("holds at confirm_values while a value waits, whatever else the draft holds", () => {
    const draft: Draft = {
      registration_id: { value: "reg_exact", ...EXPLICIT },
      unit_price_xof: { value: 145_000, ...WAITS },
    };
    expect(nextOfferStep(draft, LEAD)).toEqual({
      component: "confirm_values",
      question: "confirm_values",
      skippable: false,
    });
  });

  it("offers the matches to choose among, at most ten, drawn with choose_product", () => {
    const many = Array.from({ length: 12 }, (_, place) => `reg_${String(place)}`);
    expect(nextOfferStep(firstDraft(), { matches: many })).toEqual({
      component: "choose_product",
      question: "choose_registration",
      registration_ids: many.slice(0, 10),
      skippable: false,
    });
  });

  it("asks for the words with one match or a registration chosen, and reviews once a price is set", () => {
    expect(nextOfferStep(firstDraft(), ONE)).toEqual({
      component: "describe",
      question: "describe_offer",
      skippable: false,
    });
    const chosen: Draft = { registration_id: { value: "reg_alt", ...EXPLICIT } };
    expect(nextOfferStep(chosen, LEAD).question).toBe("describe_offer");
    const priced: Draft = { ...chosen, unit_price_xof: { value: 145_000, ...CONFIRMED } };
    expect(nextOfferStep(priced, LEAD)).toEqual({ component: "review", question: "review_offer", skippable: false });
  });

  it("carries the reason given", () => {
    expect(nextOfferStep(firstDraft(), ONE, "conflicting_values").reason).toBe("conflicting_values");
  });
});

describe("the status (ai §4.1)", () => {
  it("is created first, ready for review with a registration and a price, else awaiting the shop", () => {
    expect(offerStatusOf(firstDraft(), true)).toBe("created");
    expect(offerStatusOf(firstDraft(), false)).toBe("awaiting_clarification");
    const priced: Draft = {
      registration_id: { value: "reg_exact", ...EXPLICIT },
      unit_price_xof: { value: 145_000, ...WAITS },
    };
    expect(offerStatusOf(priced, false)).toBe("ready_for_review");
    expect(offerStatusOf({ unit_price_xof: { value: 145_000, ...EXPLICIT } }, false)).toBe("awaiting_clarification");
  });
});

describe("the shop's words (ai §4.2; T67)", () => {
  it("merges a registration, a warranty as said, and a price and a validity that wait for a tap", () => {
    const merged = interpretedOffer(
      firstDraft(),
      said({
        registration_id: { value: "reg_alt", source: "explicit" },
        unit_price_xof: { value: 145_000, source: "explicit" },
        warranty_months: { value: 6, source: "explicit" },
        valid_for: { days: 2, source: "explicit" },
      }),
      LEAD,
      NOW,
    );
    expect(merged).toEqual({
      draft: {
        registration_id: { value: "reg_alt", ...SAID },
        unit_price_xof: { value: 145_000, ...WAITS },
        warranty_months: { value: 6, ...SAID },
        valid_until: { value: (NOW + 48n * HOUR).toString(), ...WAITS },
      },
      conflicting: false,
    });
  });

  it("makes an inferred value wait, and every value from a transcript (T70)", () => {
    const guessed = interpretedOffer(
      firstDraft(),
      said({ registration_id: { value: "reg_exact", source: "inferred" } }),
      LEAD,
      NOW,
    );
    expect(guessed.draft.registration_id).toEqual({ value: "reg_exact", ...GUESSED });
    const spoken = interpretedOffer(
      firstDraft(),
      said({ warranty_months: { value: 6, source: "explicit" } }),
      LEAD,
      NOW,
      true,
    );
    expect(spoken.draft.warranty_months).toEqual({ value: 6, ...WAITS });
  });

  it("never replaces a chosen value, and marks the contradiction", () => {
    const draft: Draft = {
      unit_price_xof: { value: 145_000, ...CONFIRMED },
      registration_id: { value: "reg_exact", ...EXPLICIT },
    };
    const merged = interpretedOffer(
      draft,
      said({
        unit_price_xof: { value: 150_000, source: "explicit" },
        warranty_months: { value: 6, source: "explicit" },
      }),
      LEAD,
      NOW,
    );
    expect(merged.conflicting).toBe(true);
    expect(merged.draft.unit_price_xof).toEqual({ value: 145_000, ...CONFIRMED });
    expect(merged.draft.warranty_months).toEqual({ value: 6, ...SAID });
    const same = interpretedOffer(draft, said({ unit_price_xof: { value: 145_000, source: "explicit" } }), LEAD, NOW);
    expect(same).toEqual({ draft, conflicting: false });
  });

  it("replaces a value from earlier words", () => {
    const draft: Draft = { unit_price_xof: { value: 145_000, ...WAITS } };
    const merged = interpretedOffer(draft, said({ unit_price_xof: { value: 140_000, source: "explicit" } }), LEAD, NOW);
    expect(merged).toEqual({ draft: { unit_price_xof: { value: 140_000, ...WAITS } }, conflicting: false });
  });

  it("merges nothing that doesn't fit: a registration not matched, a total past the cap, no warranty when one is asked, a validity past the expiry", () => {
    const merged = interpretedOffer(
      firstDraft(),
      said({
        registration_id: { value: "reg_other", source: "explicit" },
        unit_price_xof: { value: OFFER_TOTAL_MAX, source: "explicit" },
        warranty_months: { value: 0, source: "explicit" },
        valid_for: { days: 4, source: "explicit" },
      }),
      { ...LEAD, warrantyRequired: true },
      NOW,
    );
    expect(merged).toEqual({ draft: {}, conflicting: false });
    const hours = interpretedOffer(firstDraft(), said({ valid_for: { hours: 72, source: "explicit" } }), LEAD, NOW);
    expect(hours.draft.valid_until?.value).toBe(LEAD.expiresUs.toString());
  });

  it("knows when the words said anything the draft takes", () => {
    expect(saysSomething(said())).toBe(false);
    expect(saysSomething(said({ explain: "wifi" }, "clarify"))).toBe(false);
    expect(saysSomething(said({ valid_for: { hours: 3, source: "explicit" } }))).toBe(true);
  });
});

describe("the step after the words", () => {
  it("explains a requirement of the lead's when asked, and never another key", () => {
    const merged = { draft: firstDraft(), conflicting: false };
    expect(stepAfterOfferWords(merged, said({ explain: "wifi" }, "clarify"), LEAD, false)).toEqual({
      component: "explain",
      question: "explain_requirement",
      attribute_key: "wifi",
      skippable: false,
    });
    expect(stepAfterOfferWords(merged, said({ explain: "budget" }, "clarify"), ONE, false).component).toBe("manual");
  });

  it("opens the form when asked, or when nothing was understood and the draft holds nothing", () => {
    const empty = { draft: firstDraft(), conflicting: false };
    expect(stepAfterOfferWords(empty, said({}, "manual_input_required"), LEAD, true)).toEqual({
      component: "manual",
      question: "manual_form",
      skippable: false,
    });
    expect(stepAfterOfferWords(empty, said(), ONE, false).component).toBe("manual");
    const held = { draft: { warranty_months: { value: 6, ...EXPLICIT } }, conflicting: false };
    expect(stepAfterOfferWords(held, said(), ONE, false).question).toBe("describe_offer");
  });

  it("goes on as after a tap, marked conflicting_values when the words contradicted a chosen value", () => {
    const draft: Draft = { unit_price_xof: { value: 145_000, ...WAITS } };
    expect(stepAfterOfferWords({ draft, conflicting: true }, said(), LEAD, true)).toEqual({
      component: "confirm_values",
      question: "confirm_values",
      reason: "conflicting_values",
      skippable: false,
    });
  });
});
