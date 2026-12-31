// B06's rules (docs/plans/stage-2-app-requests.md, part 4b), apart from its screen so they're tested
// alone: what the chosen product fixes, the buyer's answers on the category's other attributes and
// the requirements they make (ai §5.1, §5.2; cat §2.1, §8.1), what the product allows as its
// condition, and the amounts and counts typed (spec §4). Nothing here sends anything: part 4c
// sends the terms these make, with the zones, to `previewIntent` and `createIntent`.
// - A family's required attributes are its need, which every request for it states (the
//   contract's `required_attribute_keys`): one the family states is drawn fixed and sent as required
//   with the family's own value (source `default`: the product's, kept); one it leaves open is the
//   buyer's to answer, with no "Je ne sais pas", and sent as required. Every attribute a model states
//   is the model itself: drawn fixed, never sent.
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

/** The entry the draft names, read again when the composer opens (T64, T71); or, `wanted`, the buyer's own words for a
 * product the catalog doesn't know, which state nothing and have no entry (ADR-094: `wantedProduct`). */
export type ComposeProduct = {
  kind: "family" | "variant" | "wanted";
  id: string;
  title: string;
  /** Its published version, which the request names (T64). */
  version: number;
  categoryId: string;
  /** A model's brand; none for a family or a generic entry. */
  brand?: string | undefined;
  image?: BuyerImage | undefined;
  /** All its photos, the first the same as `image`. */
  photos?: readonly BuyerImage[] | undefined;
  stated: readonly Stated[];
  /** A family's attributes that every request for it states (cat §2.1); none for a model. */
  required: readonly string[];
  /** The conditions a request for a model may ask; both for a family. */
  conditions: readonly ("new" | "used")[];
};

/** The id of a product in the buyer's own words, on this phone alone: nothing of it is sent. */
export const WANTED = "wanted";

/** The product as the buyer wrote it (ADR-094): nothing is asked or stated of it. */
export const wantedProduct = (words: string): ComposeProduct => ({
  kind: "wanted",
  id: WANTED,
  title: words,
  version: 0,
  categoryId: "",
  stated: [],
  required: [],
  conditions: ["new", "used"],
});

/** A request's product as its pages name it: an entry of the catalog, or, `wanted`, the buyer's own words, which have no
 * entry and no photo (ADR-094). */
export type AskedProduct = Pick<ComposeProduct, "kind" | "title" | "image"> & {
  id?: string | undefined;
  brand?: string | undefined;
};

/** The buyer's answer on one open attribute: a choice's value, "true" or "false" for a feature, a
 * number as typed; and whether it's required. An attribute with no answer is "Je ne sais pas".
 * Stage 2A's guidance (src/requests/guided.ts) marks a value it proposed and the buyer confirmed,
 * or a default the buyer kept, so `createIntent` says where it came from (ai §5.1); an answer the
 * buyer gives or changes in B06 has none: it's their own (`explicit`). */
export type Answer = { value: string; required: boolean; source?: "confirmed" | "default" | undefined };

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
  /** The quantity the budget was typed for: another one says the amount doesn't follow (F08). */
  budgetFor: string;
  /** The reference photo's upload, by its id alone, once the server has it. */
  photoId: string | null;
};

/** A requirement as `createIntent` and `previewIntent` take it (the contract's RequirementInput). */
type Source = "explicit" | "confirmed" | "default";
export type RequirementInput =
  | { type: "choice"; key: string; importance: "required" | "preferred"; source: Source; value: string }
  | { type: "number"; key: string; importance: "required" | "preferred"; source: Source; value: number }
  | { type: "boolean"; key: string; importance: "required" | "preferred"; source: Source; value: boolean };

/** The contract's limits: a description (noteText 1000), a quantity, a budget (amountXof). */
export const MOST_DESCRIPTION = 1000;
export const MOST_QUANTITY = 1000;
export const MOST_BUDGET = 1_000_000_000;
/** The currency as the formatter writes it after an amount ("F CFA", T48). */
export const CURRENCY = formatAmount(0).replace(/^0\s/u, "");
/** Figures a count or an amount may hold as typed, a decimal part included (refused, not joined). */
const QUANTITY_DIGITS = 4;
const BUDGET_DIGITS = 10;
const DECIMALS = 2;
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

/** A family's required attributes it doesn't state: the buyer answers each, and none may be "Je ne
 * sais pas" (every request for the family states them). None for a model. */
export function neededOf(product: ComposeProduct): string[] {
  if (product.kind !== "family") return [];
  const stated = new Set(product.stated.map((one) => one.key));
  return product.required.filter((key) => !stated.has(key));
}

/** What the catalog states of a product, each said once under its title: a value as the catalog writes
 * it ("43 pouces"), a feature by its name ("Smart TV"), left out where the title already says it. A
 * value with no word of its own takes its attribute's name ("Ports HDMI 2"), and a feature the model
 * doesn't have says so ("Wi-Fi : Non"). `yes`: a feature's value; none for another attribute. */
export function statedWords(
  title: string,
  stated: readonly { label: string; display: string; yes?: boolean | undefined }[],
): string[] {
  return unsaid(
    title,
    stated.map((one) =>
      one.yes === true
        ? one.label
        : one.yes === false
          ? `${one.label}\u00a0: ${one.display}`
          : /\p{L}/u.test(one.display)
            ? one.display
            : `${one.label} ${one.display}`,
    ),
  );
}

/** The words a product's title doesn't already say. */
export function unsaid(title: string, words: readonly string[]): string[] {
  // "43″" says "43 pouces" too.
  const plain = (text: string) =>
    ` ${text.replaceAll("″", " pouces ").replace(/\s+/gu, " ").trim().toLocaleLowerCase("fr")} `;
  const said = plain(title);
  return words.filter((one) => !said.includes(plain(one)));
}

/** The description as it goes to the server and as shops read it: the buyer's words or, when they
 * wrote none, the catalog's own title of the product (FQ106: spec §4 and the contract want one). */
export const descriptionOf = (product: Pick<ComposeProduct, "title">, terms: Pick<Terms, "description">): string =>
  terms.description.trim() || product.title;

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
 * answers, each preferred unless marked required on a family or one the family requires. "Je ne
 * sais pas" (no answer) and an answer that isn't one of its attribute's values send nothing. */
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
  const needed = neededOf(product);
  const answered: RequirementInput[] = [];
  for (const attribute of openOf(product, schema)) {
    const answer = terms.answers[attribute.key];
    if (!answer) continue;
    const value = valueOf(attribute, answer);
    if (value === null) continue;
    answered.push({
      ...typed(attribute.type, value),
      key: attribute.key,
      importance: needed.includes(attribute.key) || (answer.required && mayRequire(product)) ? "required" : "preferred",
      source: answer.source ?? "explicit",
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

/** What's typed or pasted into a count or an amount, cleaned: spaces and a written "F CFA" go, the
 * figures stay, at most `max` before a decimal comma and two after it. A decimal part is kept as
 * typed, to be refused (F09), never joined to the whole part ("150 000,50" isn't 15 000 050). */
const figures = (text: string, max: number) => {
  const plain = text.replace(/[\s\u00a0\u202f]/g, "").replace(/f?cfa$/i, "");
  const [whole = "", ...rest] = plain.replace(/[^\d.,]/g, "").split(/[.,]/);
  const kept = whole.replace(/^0+(?=\d)/, "").slice(0, max);
  return rest.length === 0 ? kept : `${kept},${rest.join("").slice(0, DECIMALS)}`;
};
export const quantityText = (text: string) => figures(text, QUANTITY_DIGITS);
export const budgetText = (text: string) => figures(text, BUDGET_DIGITS);

/** A whole count or amount as typed, or null for none or a decimal one. */
const wholeOf = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);
export const quantityOf = (text: string) => wholeOf(text);
export const budgetOf = (text: string) => wholeOf(text);

/** Whole figures grouped by three with narrow no-break spaces ("150 000", "1 000", T48). */
const grouped = (digits: string) => digits.replace(/\B(?=(?:\d{3})+$)/g, "\u202f");

/** A count as a sentence writes it ("1 000"). */
export const countText = (count: number) => grouped(String(count));

/** The budget as its field shows it, the whole part grouped ("150 000", T48); the field writes
 * "F CFA" after it. A decimal part stays as typed, to be refused. */
export const budgetGrouped = (text: string) => {
  const [whole = "", decimals] = budgetText(text).split(",");
  return decimals === undefined ? grouped(whole) : `${grouped(whole)},${decimals}`;
};

/** The budget typed after an edit of the field as shown: a narrow no-break space erased (its
 * grouping put back at once) erases the figure before it, as the buyer meant. */
export function budgetEdited(shown: string, text: string): string {
  const next = budgetText(text);
  // Only an erased space leaves the figures as they were, with the field one character shorter.
  if (next !== budgetText(shown) || text.length !== shown.length - 1 || next.includes(",")) return next;
  let at = 0;
  while (at < text.length && text[at] === shown[at]) at += 1;
  // The space stood at `at`: the figure before it goes.
  const before = shown.slice(0, at).replace(/\D/g, "").length;
  if (before === 0) return next;
  return budgetText(next.slice(0, before - 1) + next.slice(before));
}

export type Problem = "attribute" | "quantity" | "budget" | "budgetWhole" | "budgetTooBig";

/** Whether a number answer isn't a number. */
export const isBadNumber = (attribute: SchemaAttribute, answer: Answer | undefined) =>
  attribute.type === "number" && answer !== undefined && numberOf(answer.value) === null;

/** The open attributes that stop going on, in the screen's order: a number answer that isn't one,
 * or an attribute the family requires left unanswered. */
export function badAttributes(
  open: readonly SchemaAttribute[],
  terms: Pick<Terms, "answers">,
  needed: readonly string[] = [],
): string[] {
  return open
    .filter((one) => {
      const answer = terms.answers[one.key];
      return isBadNumber(one, answer) || (answer === undefined && needed.includes(one.key));
    })
    .map((one) => one.key);
}

/** What stops going on: the screen gives the first of them the focus, in its own order (ux §03). No
 * description isn't one (FQ106). */
export function problemsOf(
  terms: Terms,
  open: readonly SchemaAttribute[] = [],
  needed: readonly string[] = [],
): Problem[] {
  const problems: Problem[] = [];
  if (badAttributes(open, terms, needed).length > 0) problems.push("attribute");
  const quantity = quantityOf(terms.quantity);
  if (quantity === null || quantity < 1 || quantity > MOST_QUANTITY) problems.push("quantity");
  const budget = budgetOf(terms.budget);
  if (terms.budget.includes(",")) problems.push("budgetWhole");
  else if (budget === null || budget < 1) problems.push("budget");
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
    budgetFor: "1",
    photoId: null,
  };
}

/** A kept answer as the schema read now still takes it: an open attribute's, a choice among its
 * values or a feature's yes or no (a number stays as typed, its own check says if it isn't one),
 * "Obligatoire" only where it may be. Anything else is "Je ne sais pas" again. */
function fits(open: readonly SchemaAttribute[], product: ComposeProduct, answers: Terms["answers"]) {
  const fitted: Record<string, Answer> = {};
  for (const attribute of open) {
    const answer = answers[attribute.key];
    if (!answer) continue;
    if (attribute.type !== "number" && valueOf(attribute, answer) === null) continue;
    fitted[attribute.key] = {
      value: answer.value,
      required: answer.required && mayRequire(product),
      ...(answer.source ? { source: answer.source } : {}),
    };
  }
  return fitted;
}

/** A kept draft's fields for the product read now: another product's answers go, so do answers the
 * schema read now no longer takes (when given), and a condition it doesn't allow gives way to its
 * first. */
export function termsFor(
  product: ComposeProduct,
  kept: Terms | null | undefined,
  open?: readonly SchemaAttribute[],
): Terms {
  if (!kept) return newTerms(product);
  const conditions = conditionsOf(product);
  const answers = kept.entryId === product.id ? kept.answers : {};
  return {
    ...kept,
    entryId: product.id,
    answers: open ? fits(open, product, answers) : answers,
    condition: conditions.includes(kept.condition) ? kept.condition : (conditions[0] ?? "new"),
  };
}

/** An answer as the preview writes it: a choice's label, yes or no, or a number with its unit and
 * how it's compared. */
export type ShownValue =
  | { kind: "choice"; label: string }
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "number"; value: string; unit?: string | undefined; comparison: "equal" | "at_least" | "at_most" };

/** What shops will read of the terms (B07 · Vérifie ta recherche; T14): what the product fixes, by
 * label and value ("Écran", "43 pouces"); the features a family requires ("Smart TV"); the buyer's
 * requirements; and each preference, answered or "Je ne sais pas" (null). A model's stated values
 * are all fixed; it requires no feature and takes preferences alone (cat §8.1). */
export type Shown = {
  fixed: { key: string; label: string; display: string }[];
  features: { key: string; label: string }[];
  required: { key: string; label: string; value: ShownValue }[];
  preferences: { key: string; label: string; value: ShownValue | null }[];
};

/** A number as French writes it ("1,5"). */
const frenchNumber = (value: number) => String(value).replace(".", ",");

function shownValue(attribute: SchemaAttribute, answer: Answer): ShownValue | null {
  switch (attribute.type) {
    case "choice": {
      const choice = attribute.choices.find((one) => one.value === answer.value);
      return choice ? { kind: "choice", label: choice.label } : null;
    }
    case "boolean":
      return answer.value === "true" ? { kind: "yes" } : answer.value === "false" ? { kind: "no" } : null;
    case "number": {
      const value = numberOf(answer.value);
      return value === null
        ? null
        : { kind: "number", value: frenchNumber(value), unit: attribute.unit, comparison: attribute.comparison };
    }
  }
}

export function shownOf(product: ComposeProduct, schema: readonly SchemaAttribute[], terms: Terms): Shown {
  const family = product.kind === "family";
  const fixed = fixedOf(product);
  const features = family ? fixed.filter((one) => one.type === "boolean" && one.value === true) : [];
  const needed = neededOf(product);
  const required: Shown["required"] = [];
  const preferences: Shown["preferences"] = [];
  for (const attribute of openOf(product, schema)) {
    const answer = terms.entryId === product.id ? terms.answers[attribute.key] : undefined;
    const value = answer ? shownValue(attribute, answer) : null;
    const isRequired =
      value !== null && (needed.includes(attribute.key) || (answer?.required === true && mayRequire(product)));
    if (isRequired) required.push({ key: attribute.key, label: attribute.label, value });
    else preferences.push({ key: attribute.key, label: attribute.label, value });
  }
  return {
    fixed: fixed
      .filter((one) => !features.includes(one))
      .map((one) => ({ key: one.key, label: one.label, display: one.display })),
    features: features.map((one) => ({ key: one.key, label: one.label })),
    required,
    preferences,
  };
}
