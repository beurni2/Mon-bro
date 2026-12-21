// A lead's private offer guidance: the draft and its next step, as pure functions (ai §4.2, §5.1, §7.2;
// T1, T8, T22, T67; docs/plans/stage-2a-merchant.md section 4). The handlers in ../offer-guidance.ts read
// the session, the lead as `getLead` shows it and the branch's matching registrations, and these decide:
// what a tap changes and the step M06 draws next, by component, question key and ids alone (T47, T67). The
// draft is the contract's OfferGuidanceDraft: the registration among the lead's matches, the unit price,
// the warranty and the validity, each with its source. Never the note, the fees, the quantity (the
// request's), photos or stock (T22): `createOffer` alone sends an offer, under its own key. The draft never
// reads the buyer's budget, so a price above it is answered exactly as one below it (T8). A price or a
// validity read from the shop's words waits for a tap whatever its source (the contract's
// `confirmation_required`); what the shop tapped or confirmed is never replaced (ai §4.2).

import { chosen, heard, invalid, tapped, type Refused, type Sourced, type Step } from "./sessions.ts";
import type { OfferInterpretation } from "./validate.ts";

/** The draft as `app.ai_session.terms` keeps it in the private offer's mode; the validity in epoch microseconds. */
export interface Draft {
  readonly registration_id?: { readonly value: string } & Sourced;
  readonly unit_price_xof?: { readonly value: number } & Sourced;
  readonly warranty_months?: { readonly value: number } & Sourced;
  readonly valid_until?: { readonly value: string } & Sourced;
}

/** What the draft's rules read of the lead, at the session's revision, and of the branch's matches. */
export interface LeadFacts {
  /** The request's quantity, which the offer answers as it is (T22). */
  readonly quantity: number;
  /** The request's expiry, in epoch microseconds: a validity is at most it. */
  readonly expiresUs: bigint;
  /** Whether the request asks for a warranty: then none (0 months) isn't one. */
  readonly warrantyRequired: boolean;
  /** The branch's registrations the lead matches (`leads.ts` `leadMatches`), exact then alternatives. */
  readonly matches: readonly string[];
  /** The attribute keys of the lead's requirements, which an explanation may name. */
  readonly requirementKeys: readonly string[];
}

/** A tap (the contract's OfferGuidanceAnswer): at least one field, the validity already in epoch microseconds. */
export interface OfferAnswer {
  readonly registration_id?: string;
  readonly unit_price_xof?: number;
  readonly warranty_months?: number;
  readonly valid_until?: bigint;
}

/**
 * The largest comparable total an offer may have, in whole F CFA (T32; the contract's `unit_price_xof`):
 * `createOffer`'s (../offers.ts) and the draft's alike.
 */
export const OFFER_TOTAL_MAX = 1_000_000_000;
/** The longest warranty an offer may carry, in months. */
export const WARRANTY_MAX_MONTHS = 60;
/** The longest validity words may propose: a request lives at most 30 days. */
export const VALID_FOR_MAX_DAYS = 30;
export const VALID_FOR_MAX_HOURS = VALID_FOR_MAX_DAYS * 24;
/** The registrations a step offers at most (the contract's GuidanceStep.registration_ids). */
const STEP_REGISTRATIONS = 10;

/** Whether `price` is a unit price the offer may carry for `quantity` units: whole, at least 1, the total capped. */
export const priceFits = (price: number, quantity: number): boolean =>
  Number.isSafeInteger(price) && price >= 1 && price * quantity <= OFFER_TOTAL_MAX;

/** Whether `months` is a warranty the lead allows: 0 to 60 months, not none when the request asks for one. */
export const warrantyFits = (months: number, lead: Pick<LeadFacts, "warrantyRequired">): boolean =>
  Number.isSafeInteger(months) &&
  months >= 0 &&
  months <= WARRANTY_MAX_MONTHS &&
  !(lead.warrantyRequired && months === 0);

/** Whether `until` is a validity the offer may carry at `nowUs`: after it, and at most the request's expiry (T1). */
export const validityFits = (until: bigint, nowUs: bigint, lead: Pick<LeadFacts, "expiresUs">): boolean =>
  until > nowUs && until <= lead.expiresUs;

/**
 * The draft after a tap, or INVALID_REQUEST naming the first field that doesn't fit, in the form's order: a
 * registration that isn't one of the lead's matches; a price that isn't whole, at least 1, or whose total
 * for the request's quantity passes the cap; a warranty the lead doesn't allow; a validity not after
 * `nowUs`, the server's clock read after the locks, or past the request's expiry. A value the same as the
 * one held confirms it; another replaces it as explicit.
 */
export function appliedOffer(draft: Draft, answer: OfferAnswer, lead: LeadFacts, nowUs: bigint): Draft | Refused {
  let next: Draft = draft;
  if (answer.registration_id !== undefined) {
    if (!lead.matches.includes(answer.registration_id)) return invalid("registration_id");
    const same = draft.registration_id?.value === answer.registration_id;
    next = { ...next, registration_id: { value: answer.registration_id, ...tapped(same, draft.registration_id) } };
  }
  if (answer.unit_price_xof !== undefined) {
    if (!priceFits(answer.unit_price_xof, lead.quantity)) return invalid("unit_price_xof");
    const same = draft.unit_price_xof?.value === answer.unit_price_xof;
    next = { ...next, unit_price_xof: { value: answer.unit_price_xof, ...tapped(same, draft.unit_price_xof) } };
  }
  if (answer.warranty_months !== undefined) {
    if (!warrantyFits(answer.warranty_months, lead)) return invalid("warranty_months");
    const same = draft.warranty_months?.value === answer.warranty_months;
    next = { ...next, warranty_months: { value: answer.warranty_months, ...tapped(same, draft.warranty_months) } };
  }
  if (answer.valid_until !== undefined) {
    if (!validityFits(answer.valid_until, nowUs, lead)) return invalid("valid_until");
    const value = answer.valid_until.toString();
    const same = draft.valid_until?.value === value;
    next = { ...next, valid_until: { value, ...tapped(same, draft.valid_until) } };
  }
  return next;
}

const waiting = (draft: Draft): boolean =>
  [draft.registration_id, draft.unit_price_xof, draft.warranty_months, draft.valid_until].some(
    (value) => value !== undefined && value.confirmation_required,
  );

/** Whether the draft holds what an offer can't go without from the session: a registration and a price. */
const drafted = (draft: Draft): boolean => draft.registration_id !== undefined && draft.unit_price_xof !== undefined;

/**
 * The step M06 draws next (docs/plans/stage-2a-merchant.md section 4), the first that applies: a value
 * waiting for a tap; with more than one match and no registration, the matches to choose among (drawn with
 * `choose_product`, its ids the contract's `registration_ids`); a registration and a price, the review;
 * otherwise the words box. `reason`, when given, says why the step asks (a chosen value the words
 * contradicted: `conflicting_values`).
 */
export function nextOfferStep(draft: Draft, lead: Pick<LeadFacts, "matches">, reason?: string): Step {
  const why = reason === undefined ? {} : { reason };
  if (waiting(draft)) return { component: "confirm_values", question: "confirm_values", ...why, skippable: false };
  if (draft.registration_id === undefined && lead.matches.length > 1) {
    return {
      component: "choose_product",
      question: "choose_registration",
      ...why,
      registration_ids: lead.matches.slice(0, STEP_REGISTRATIONS),
      skippable: false,
    };
  }
  if (drafted(draft)) return { component: "review", question: "review_offer", ...why, skippable: false };
  return { component: "describe", question: "describe_offer", ...why, skippable: false };
}

/**
 * The status a draft makes (ai §4.1): `created` before any answer; ready for review once it holds a
 * registration and a price, whatever still waits for a tap (the contract's example); otherwise awaiting
 * the shop.
 */
export function offerStatusOf(draft: Draft, first: boolean): string {
  if (first) return "created";
  return drafted(draft) ? "ready_for_review" : "awaiting_clarification";
}

// ---- The shop's words.

/** The draft after the words, and whether they contradicted a value the shop chose. */
export interface MergedOffer {
  readonly draft: Draft;
  readonly conflicting: boolean;
}

/**
 * The draft after a validated answer (ai §4.2's mergeAllowedPatch and preserveConfirmedFields; T67): a
 * value the shop tapped or confirmed is never replaced, and a different one proposed merges nothing and
 * marks the step `conflicting_values`; a value from earlier words, or none, is replaced. A price and a
 * validity read from words wait for a tap whatever their source; the validity is `valid_for` from the
 * server's clock (`nowUs`, T1), proposed only when it fits the lead, else left to M06's form. Values
 * `spoken`, from a transcript, wait too (T70), though M06 takes no voice in Stage 2A.
 */
export function interpretedOffer(
  draft: Draft,
  said: OfferInterpretation,
  lead: LeadFacts,
  nowUs: bigint,
  spoken = false,
): MergedOffer {
  let next: Draft = draft;
  let conflicting = false;
  const merge = <K extends keyof Draft>(
    field: K,
    value: NonNullable<Draft[K]>["value"] | undefined,
    source: "explicit" | "inferred",
    waits: boolean,
  ) => {
    if (value === undefined) return;
    const before = next[field];
    if (before?.value === value) return;
    if (chosen(before)) {
      conflicting = true;
      return;
    }
    next = { ...next, [field]: { value, ...heard(source, waits || spoken) } };
  };
  const registration = said.registration_id;
  if (registration !== undefined && lead.matches.includes(registration.value)) {
    merge("registration_id", registration.value, registration.source, false);
  }
  const price = said.unit_price_xof;
  if (price !== undefined && priceFits(price.value, lead.quantity)) {
    merge("unit_price_xof", price.value, price.source, true);
  }
  const warranty = said.warranty_months;
  if (warranty !== undefined && warrantyFits(warranty.value, lead)) {
    merge("warranty_months", warranty.value, warranty.source, false);
  }
  const validFor = said.valid_for;
  if (validFor !== undefined) {
    const span = "days" in validFor ? BigInt(validFor.days) * 86_400_000_000n : BigInt(validFor.hours) * 3_600_000_000n;
    const until = nowUs + span;
    if (validityFits(until, nowUs, lead)) merge("valid_until", until.toString(), validFor.source, true);
  }
  return { draft: next, conflicting };
}

/** Whether an answer says anything the draft takes. */
export const saysSomething = (said: OfferInterpretation): boolean =>
  said.registration_id !== undefined ||
  said.unit_price_xof !== undefined ||
  said.warranty_months !== undefined ||
  said.valid_for !== undefined;

/**
 * The step after the shop's words, the first that applies: an explanation of one of the lead's
 * requirements, when asked (drawn with `explain`, from the catalog's approved words: T67); the manual form
 * when the model asked for it, or when nothing usable was understood and the draft holds nothing; otherwise
 * `nextOfferStep`, as after a tap, marked `conflicting_values` when the words contradicted a chosen value.
 */
export function stepAfterOfferWords(
  merged: MergedOffer,
  said: OfferInterpretation,
  lead: LeadFacts,
  understood: boolean,
): Step {
  if (said.explain !== undefined && lead.requirementKeys.includes(said.explain)) {
    return { component: "explain", question: "explain_requirement", attribute_key: said.explain, skippable: false };
  }
  const empty = Object.keys(merged.draft).length === 0;
  if (said.next === "manual_input_required" || (!understood && empty)) {
    return { component: "manual", question: "manual_form", skippable: false };
  }
  return nextOfferStep(merged.draft, lead, merged.conflicting ? "conflicting_values" : undefined);
}

/** A session's first draft: empty, since nothing is proposed before the shop speaks or taps. */
export const firstDraft = (): Draft => ({});
