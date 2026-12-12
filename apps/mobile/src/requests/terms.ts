// B06's rules (docs/plans/stage-2-app-requests.md, part 4b), apart from its screen so they're tested
// alone: what the chosen product fixes, the buyer's answers on the category's other attributes and
// the requirements they make (ai §5.1, §5.2; cat §2.1, §8.1), what the product allows as its
// condition, and the amounts and counts typed (spec §4). Nothing here sends anything: part 4c
// sends the terms these make, with the zones, to `previewIntent` and `createIntent`.
// - A family's required attributes are its need: drawn fixed, and sent as required with the
//   family's own value (source `default`: the product's, kept). Every attribute a model states is
//   the model itself: drawn fixed, never sent.
// - Every other attribute of the category's schema is the buyer's to answer, "Je ne sais pas" until
//   they pick: an answer is sent as preferred, or as required when the buyer marks it so, on a
//   family only (a model's unstated value never meets a requirement, cat §8.1). "Je ne sais pas" is
//   no requirement at all, and is never sent (ai §5.2).
// - The budget is whole F CFA (T32), a total for the quantity, private to the buyer (T8).
import { formatAmount } from "@monbro/domain/format";

import type { BuyerImage } from "../api/requests.ts";

export type Condition = "new" | "used" | "either";
export type Warranty = "not_needed" | "preferred" | "required";

/** One attribute of a category's schema, as the composer asks it. */
export type SchemaAttribute =
  | { type: "choice"; key: string; label: string; choices: readonly { value: string; label: string }[] }
  | {
      type: "number";
      key: string;
      label: string;
      unit?: string | undefined;
      comparison: "equal" | "at_least" | "at_most";
    }
  | { type: "boolean"; key: string; label: string };

/** A value the product states, as the catalog wrote it ("Écran", "43 pouces"). */
export type Stated = {
  type: "choice" | "number" | "boolean";
  key: string;
  label: string;
  display: string;
  value: string | number | boolean;
};

/** The entry the draft names, read again when the composer opens (T64, T71). */
export type ComposeProduct = {
  kind: "family" | "variant";
  id: string;
  title: string;
  /** Its published version, which the request names (T64). */
  version: number;
  categoryId: string;
  /** A model's brand; none for a family or a generic entry. */
  brand?: string | undefined;
  image?: BuyerImage | undefined;
  stated: readonly Stated[];
  /** A family's attributes that every request for it states (cat §2.1); none for a model. */
  required: readonly string[];
  /** The conditions a request for a model may ask; both for a family. */
  conditions: readonly ("new" | "used")[];
};

/** The buyer's answer on one open attribute: a choice's value, "true" or "false" for a feature, a
 * number as typed; and whether it's required. An attribute with no answer is "Je ne sais pas". */
export type Answer = { value: string; required: boolean };

/** The composer's fields, as the draft keeps them: amounts and counts as typed, so a half-typed
 * field comes back as it was. */
export type Terms = {
  /** The product the answers are about: another product's answers aren't its. */
  entryId: string;
  answers: Readonly<Record<string, Answer>>;
  condition: Condition;
  quantity: string;
  warranty: Warranty;
  alternatives: boolean;
  description: string;
  budget: string;
  /** The reference photo's upload, by its id alone, once the server has it. */
  photoId: string | null;
};

/** A requirement as `createIntent` and `previewIntent` take it (the contract's RequirementInput). */
export type RequirementInput =
  | { type: "choice"; key: string; importance: "required" | "preferred"; source: "explicit" | "default"; value: string }
  | { type: "number"; key: string; importance: "required" | "preferred"; source: "explicit" | "default"; value: number }
  | {
      type: "boolean";
      key: string;
      importance: "required" | "preferred";
      source: "explicit" | "default";
      value: boolean;
    };

/** The contract's limits: a description (noteText 1000), a quantity, a budget (amountXof). */
export const MOST_DESCRIPTION = 1000;
export const MOST_QUANTITY = 1000;
export const MOST_BUDGET = 1_000_000_000;
/** Digits a count or an amount may hold as typed. */
const QUANTITY_DIGITS = 4;
const BUDGET_DIGITS = 10;
/** The longest number answer typed ("1 500,25"). */
export const MOST_NUMBER = 12;

/** What the product fixes: a family's required attributes it states, or everything a model states. */
export function fixedOf(product: ComposeProduct): Stated[] {
  return product.kind === "family"
    ? product.stated.filter((one) => product.required.includes(one.key))
    : [...product.stated];
}

/** The schema's attributes the buyer answers: those the product doesn't fix, in the schema's order. */
export function openOf(product: ComposeProduct, schema: readonly SchemaAttribute[]): SchemaAttribute[] {
  const fixed = new Set(fixedOf(product).map((one) => one.key));
  return schema.filter((one) => !fixed.has(one.key));
}

/** Whether the buyer may make an answer a requirement: on a family only (cat §8.1). */
export const mayRequire = (product: ComposeProduct) => product.kind === "family";

/** The conditions the product allows, with "either" when both are. */
export function conditionsOf(product: ComposeProduct): Condition[] {
  const allowed = (["new", "used"] as const).filter((one) => product.conditions.includes(one));
  return allowed.length === 2 ? [...allowed, "either"] : allowed.length === 1 ? allowed : ["new", "used", "either"];
}

/** A number as typed, French or not ("1,5", "1.5"), or null for none or anything else. */
export function numberOf(text: string): number | null {
  const plain = text.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const value = Number(plain);
  return Number.isFinite(value) ? value : null;
}

/** An answer's value in its attribute's type, or null when it isn't one of its values. */
function valueOf(attribute: SchemaAttribute, answer: Answer): string | number | boolean | null {
  switch (attribute.type) {
    case "choice":
      return attribute.choices.some((one) => one.value === answer.value) ? answer.value : null;
    case "boolean":
      return answer.value === "true" ? true : answer.value === "false" ? false : null;
    case "number":
      return numberOf(answer.value);
  }
}

/** The request's requirements: a family's required attributes with its values, then the buyer's
 * answers, each preferred unless marked required on a family. "Je ne sais pas" (no answer) and an
 * answer that isn't one of its attribute's values send nothing. */
export function requirementsOf(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Pick<Terms, "entryId" | "answers">,
): RequirementInput[] {
  const fixed: RequirementInput[] =
    product.kind === "family"
      ? fixedOf(product).map((one) => ({
          ...typed(one.type, one.value),
          key: one.key,
          importance: "required" as const,
          source: "default" as const,
        }))
      : [];
  if (terms.entryId !== product.id) return fixed;
  const answered: RequirementInput[] = [];
  for (const attribute of openOf(product, schema)) {
    const answer = terms.answers[attribute.key];
    if (!answer) continue;
    const value = valueOf(attribute, answer);
    if (value === null) continue;
    answered.push({
      ...typed(attribute.type, value),
      key: attribute.key,
      importance: answer.required && mayRequire(product) ? "required" : "preferred",
      source: "explicit",
    });
  }
  return [...fixed, ...answered];
}

/** A value with its type, as the contract's tagged union wants it. */
function typed(type: Stated["type"], value: string | number | boolean) {
  if (type === "number") return { type, value: Number(value) } as const;
  if (type === "boolean") return { type, value: value === true } as const;
  return { type, value: String(value) } as const;
}

/** Digits only, at most `max`: what's typed or pasted into a count or an amount, cleaned. */
const digits = (text: string, max: number) =>
  text
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, max);
export const quantityText = (text: string) => digits(text, QUANTITY_DIGITS);
export const budgetText = (text: string) => digits(text, BUDGET_DIGITS);

/** A whole count or amount as typed, or null for none. */
const wholeOf = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);
export const quantityOf = (text: string) => wholeOf(text);
export const budgetOf = (text: string) => wholeOf(text);

/** The budget's digits as its field shows them, grouped by three with narrow no-break spaces
 * ("150 000", T48); the field writes "F CFA" after them. */
export const budgetGrouped = (text: string) => budgetText(text).replace(/\B(?=(?:\d{3})+$)/g, "\u202f");

/** The budget as a summary writes it ("150 000 F CFA"), or null for none. */
export const budgetWritten = (text: string) => {
  const value = budgetOf(text);
  return value === null || value > MOST_BUDGET ? null : formatAmount(value);
};

export type Problem = "number" | "quantity" | "budget" | "budgetTooBig" | "description";

/** The open number attributes whose answer isn't a number, in the screen's order. */
export function badNumbers(open: readonly SchemaAttribute[], terms: Pick<Terms, "answers">): string[] {
  return open
    .filter((one) => {
      const answer = terms.answers[one.key];
      return one.type === "number" && answer !== undefined && numberOf(answer.value) === null;
    })
    .map((one) => one.key);
}

/** What stops going on, in the screen's order: the first takes the focus (ux §03). */
export function problemsOf(terms: Terms, open: readonly SchemaAttribute[] = []): Problem[] {
  const problems: Problem[] = [];
  if (badNumbers(open, terms).length > 0) problems.push("number");
  const quantity = quantityOf(terms.quantity);
  if (quantity === null || quantity < 1 || quantity > MOST_QUANTITY) problems.push("quantity");
  if (terms.description.trim() === "") problems.push("description");
  const budget = budgetOf(terms.budget);
  if (budget === null || budget < 1) problems.push("budget");
  else if (budget > MOST_BUDGET) problems.push("budgetTooBig");
  return problems;
}

/** A new draft's fields for a product: Neuf (or the one condition a model allows), one, no
 * warranty asked, alternatives welcome (F06), and every attribute "Je ne sais pas". */
export function newTerms(product: ComposeProduct): Terms {
  return {
    entryId: product.id,
    answers: {},
    condition: conditionsOf(product)[0] ?? "new",
    quantity: "1",
    warranty: "not_needed",
    alternatives: true,
    description: "",
    budget: "",
    photoId: null,
  };
}

/** A kept draft's fields for the product read now: another product's answers go, and a condition
 * it doesn't allow gives way to its first. */
export function termsFor(product: ComposeProduct, kept: Terms | null | undefined): Terms {
  if (!kept) return newTerms(product);
  const conditions = conditionsOf(product);
  return {
    ...kept,
    entryId: product.id,
    answers: kept.entryId === product.id ? kept.answers : {},
    condition: conditions.includes(kept.condition) ? kept.condition : (conditions[0] ?? "new"),
  };
}
