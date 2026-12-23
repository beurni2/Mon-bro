// M06's guided offer in words (Stage 2A slice 6; ai §7.2, §12.1; T8, T20, T22, T67;
// docs/plans/stage-2a-app-offer-guidance.md section 2): what the composer draws for a session's
// answer, the values it proposes for the form, and their words. Nothing here is the model's text:
// only the private offer's own question keys are drawn, each value is checked against the lead as
// the branch read it and the form's own rules, and every word comes from `pro.json` (T47, T67). The
// fees, their labels and the note are never proposed: the session's draft doesn't hold them, and the
// form keeps them the shop's own typing.
import { formatAmount, formatDateTime } from "@monbro/domain/format";

import type { LeadDetail, OwnRequirement } from "../api/leads.ts";
import type { OfferGuidanceBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import type { MatchView, Said } from "../screens/Leads.tsx";
import type { DescribeCard } from "../screens/OfferGuide.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { leadConditionWord, requiredLine, valueWord } from "./leadWords.ts";
import { isWarranty, MAX_TOTAL, validityUntil } from "./offerWords.ts";
import { conditionWord } from "./productWords.ts";

/** The form's fields a session may propose (OfferGuidanceDraft), by the form's own names. */
export type GuidedField = "registration" | "unitPrice" | "warranty" | "validity";
export const GUIDED_FIELDS: readonly GuidedField[] = ["registration", "unitPrice", "warranty", "validity"];

/** A value the session proposes, as the form would hold it. */
export type Proposal = { field: GuidedField; value: string };

type Draft = OfferGuidanceBody["draft"];

/** The values of a session's draft the form can take, in the form's order, whatever their source:
 * each is shown « à confirmer » until the shop confirms, changes or removes it (the plan's section
 * 2.4). A registration that isn't one of the lead's matches, a price the form refuses, a warranty
 * the request doesn't allow, or a validity not after the server's time now (`now`, T1) or past the
 * request's expiry isn't proposed: the shop fills that field. */
export function proposalsOf(
  draft: Draft,
  lead: Pick<LeadDetail, "matches" | "warranty" | "expiresAt" | "quantity">,
  now: number,
): Proposal[] {
  const proposals: Proposal[] = [];
  const registration = draft.registration_id?.value;
  if (registration !== undefined && lead.matches.some((one) => one.registration === registration))
    proposals.push({ field: "registration", value: registration });
  const price = draft.unit_price_xof?.value;
  if (price !== undefined && Number.isSafeInteger(price) && price >= 1 && price * lead.quantity <= MAX_TOTAL)
    proposals.push({ field: "unitPrice", value: String(price) });
  const months = draft.warranty_months?.value;
  if (months !== undefined && isWarranty(months, lead.warranty === "required"))
    proposals.push({ field: "warranty", value: String(months) });
  const until = draft.valid_until?.value;
  const exact =
    until === undefined ? null : validityUntil(new Date(Date.parse(until)).toISOString(), now, lead.expiresAt);
  if (exact !== null) proposals.push({ field: "validity", value: exact });
  return proposals;
}

/** The private offer's own question keys (ai §12.1's allowlist): another mode's is never drawn (T66). */
const OFFER_QUESTIONS = [
  "describe_offer",
  "choose_registration",
  "confirm_values",
  "explain_requirement",
  "review_offer",
  "manual_form",
];
const ENDED = ["completed", "discarded", "expired"];

/** Where an answer takes the composer: the form with the values (`form`), with the manual line
 * (`manual`) or with Guidage indisponible's (`unavailable`, the values kept when the session holds
 * any), M06 / Explication on one of the lead's requirements, or a new session for an ended one
 * (`again`). */
export type OfferRoute =
  | { kind: "form" }
  | { kind: "manual" }
  | { kind: "unavailable" }
  | { kind: "explain"; key: string }
  | { kind: "again" };

/** The route of a session's answer (T67): only the private offer's keys, an explanation only of a
 * requirement the lead itself states, and the form whenever the session holds something to
 * propose. */
export function offerRouteOf(
  session: Pick<OfferGuidanceBody, "status" | "step" | "draft">,
  lead: Pick<LeadDetail, "matches" | "warranty" | "expiresAt" | "quantity" | "requirements">,
  now: number,
): OfferRoute {
  if (session.status === "failed") return { kind: "unavailable" };
  if (ENDED.includes(session.status)) return { kind: "again" };
  const { step } = session;
  if (!OFFER_QUESTIONS.includes(step.question)) return { kind: "unavailable" };
  if (step.question === "explain_requirement" || step.component === "explain") {
    const key = step.attribute_key;
    const known =
      step.question === "explain_requirement" &&
      step.component === "explain" &&
      key !== undefined &&
      lead.requirements.some((one) => one.key === key);
    return known ? { kind: "explain", key } : { kind: "unavailable" };
  }
  // The step `manual` or `no_match` (ai §12.2), or nothing the form can take: the form with the manual
  // line. Values the session still holds that the form takes are proposed, without that line.
  return proposalsOf(session.draft, lead, now).length > 0 ? { kind: "form" } : { kind: "manual" };
}

/** A proposal as M06 / Offre préremplie draws it (F27): its field's name, its value in words, where
 * it came from, and, for a registration, the match's card. */
export type ProposalView = {
  field: GuidedField;
  title: string;
  value: string;
  origin: string;
  match?: MatchView | undefined;
  /** Confirmed: « Confirmé », its « Confirmer » done; else « à confirmer ». */
  confirmed: boolean;
};

/** The words of each proposal, with the lead's matches as the form shows them (`matches`). */
export function proposedViewOf(
  proposal: Proposal,
  confirmed: boolean,
  context: {
    matches: readonly MatchView[];
    conditions: Readonly<Record<string, "new" | "used">>;
    /** The price's own label on the form: « Votre prix pour un article » when several are asked. */
    priceLabel: string;
    serverTime: string;
  },
): ProposalView {
  const fromWords = tp("offers.guide.fromWords");
  switch (proposal.field) {
    case "registration": {
      const match = context.matches.find((one) => one.registration === proposal.value);
      const condition = context.conditions[proposal.value];
      return {
        field: "registration",
        title: tp("offers.guide.product"),
        value: tp("offers.guide.matched", { condition: condition ? conditionWord(condition) : "" }),
        origin: tp("offers.guide.fromMatches"),
        match,
        confirmed,
      };
    }
    case "unitPrice":
      return {
        field: "unitPrice",
        title: context.priceLabel,
        value: formatAmount(Number(proposal.value)),
        origin: fromWords,
        confirmed,
      };
    case "warranty": {
      const months = Number(proposal.value);
      return {
        field: "warranty",
        title: tp("offers.compose.warranty"),
        value: months > 0 ? tp("leads.months", { count: months }) : tp("offers.compose.warrantyNone"),
        origin: fromWords,
        confirmed,
      };
    }
    case "validity":
      return {
        field: "validity",
        title: tp("offers.compose.validity"),
        value: formatDateTime(proposal.value, { now: context.serverTime }),
        origin: fromWords,
        confirmed,
      };
  }
}

/** « 3 valeurs à confirmer ». */
export const waitingWords = (count: number) =>
  tp(count <= 1 ? "offers.guide.waitingOne" : "offers.guide.waitingMany", { count });

/** M06 / Explication (F28), from the lead's own requirement in the app's words (T67): the catalog
 * holds no approved explanation of an attribute yet, so none is drawn. */
export type ExplainView = { title: string; value: string; meaning: string; of: Said };

export function explainOf(requirement: OwnRequirement, reference: string): ExplainView {
  const of = (shown: string) => tp("offers.guide.explainOf", { reference: shown });
  const required = requirement.importance === "required";
  return {
    title: tp(required ? "offers.guide.explainRequired" : "offers.guide.explainPreferred", {
      label: requirement.label,
    }),
    value: valueWord(requirement),
    meaning: tp(required ? "offers.guide.meansRequired" : "offers.guide.meansPreferred"),
    of: { text: of(shownReference(reference)), spoken: of(spokenReference(reference)) },
  };
}

/** F26's card of the request, as the branch reads it (T8: no budget, no buyer). */
export function describeCardOf(
  lead: Pick<LeadDetail, "reference" | "product" | "condition" | "quantity" | "requirements">,
): DescribeCard {
  const reference = (shown: string) => tp("leads.reference", { reference: shown });
  const required = requiredLine(lead.requirements);
  return {
    reference: { text: reference(shownReference(lead.reference)), spoken: reference(spokenReference(lead.reference)) },
    product: tp("offers.guide.leadLine", {
      title: lead.product.title,
      condition: leadConditionWord(lead.condition).toLocaleLowerCase("fr"),
      count: lead.quantity,
    }),
    required: required === null ? null : tp("offers.guide.requiredLine", { values: required }),
  };
}
