// What B05 draws of a Trouve-moi ça session, apart from its screen so it's tested alone (Stage 2A
// slice 3; ai §4.2, §5.1, §5.2, §12.2; T8, T17, T67; docs/plans/stage-2a-app-guidance.md).
// - `stepOf`: the step to draw, only through the app's own components and strings (T47, T67): a
//   component and question key the buyer's mode answers, with the ids each needs, every entry among
//   the session's candidates, every option among the category's published schema's choices, every
//   category among the catalog's. Anything else is the manual form, never text from the answer.
// - `rowsOf`: what was understood (B05 / Corriger l'extraction), each value with whether it waits for
//   the buyer's tap, each requirement under its schema's label and choice (`stepOf` draws the manual
//   form when one isn't the published schema's); `confirmOf` sends the same value back, which
//   confirms it, and `clearOf` removes it (ai §4.2: a tap, no model call).
// - `composedOf`: at "Continuer", the draft's product and B06's fields from the values the buyer
//   confirmed, over the fields B06 kept for the same product. A value still to confirm never goes on
//   (T67); the description stays the buyer's own typing (FQ66), and no zone comes from here (T17).
import { buyerEntry, type BuyerEntry } from "../api/requests.ts";
import type { GuidanceAnswerBody, IntentGuidanceBody } from "../api/shapes.ts";
import type { Chosen } from "./draft.ts";
import type { Answer, Condition, SchemaAttribute, Terms } from "./terms.ts";

type Session = IntentGuidanceBody;
type SessionTerms = Session["terms"];
type Requirement = SessionTerms["requirements"][number];

/** What B05 draws for the session's step. */
export type Step =
  | { kind: "describe" }
  | { kind: "category"; options: { id: string; name: string }[]; skippable: boolean }
  | { kind: "product"; entries: BuyerEntry[]; counts: Record<string, number> }
  | {
      kind: "choice";
      key: string;
      label: string;
      /** The schema's choices offered, or null for a yes or no. */
      options: { value: string; label: string }[] | null;
      skippable: boolean;
    }
  | { kind: "condition"; skippable: boolean }
  | { kind: "number"; key: string; label: string; unit?: string | undefined; skippable: boolean }
  | { kind: "quantity" }
  | { kind: "review" }
  | { kind: "none" }
  | { kind: "manual" };

const MANUAL: Step = { kind: "manual" };

/** The question keys each component answers in the buyer's mode (ai §12.1's allowlist). */
const PAIRS: Readonly<Record<string, readonly string[]>> = {
  describe: ["describe_need"],
  choose_category: ["choose_category"],
  choose_product: ["choose_product"],
  choose_value: ["choose_attribute", "choose_condition"],
  enter_value: ["enter_attribute", "enter_quantity"],
  confirm_values: ["confirm_values"],
  review: ["review_request"],
  no_match: ["no_match"],
  manual: ["manual_form"],
};

/** The category whose schema names the session's attributes: its product's, else its own. */
export const categoryOf = (session: Session): string | null =>
  session.terms.product?.entry.category_id ?? session.terms.category?.category.id ?? null;

/** What the step needs read before it's drawn: the category's schema (an attribute's question, or
 * what was understood with its requirements), the catalog's categories. */
export function needsOf(session: Session): "schema" | "categories" | null {
  const { question } = session.step;
  if (question === "choose_attribute" || question === "enter_attribute") return "schema";
  if ((question === "confirm_values" || question === "review_request") && session.terms.requirements.length > 0)
    return "schema";
  if (question === "choose_category") return "categories";
  return null;
}

/** Whether ids repeat: a step that names one twice isn't drawn. */
const repeats = (ids: readonly string[]) => new Set(ids).size !== ids.length;

/** Whether a requirement is one the category's published schema takes: its key, its type, and for a
 * choice one of its values. */
function inSchema(one: Requirement, schema: readonly SchemaAttribute[]): boolean {
  const attribute = schema.find((each) => each.key === one.value.key);
  if (!attribute || attribute.type !== one.value.type) return false;
  if (attribute.type === "choice") return attribute.choices.some((choice) => choice.value === one.value.value);
  if (attribute.type === "number") return typeof one.value.value === "number";
  return typeof one.value.value === "boolean";
}

/** The step to draw, or null while `needsOf` isn't read yet. */
export function stepOf(
  session: Session,
  known: {
    categories?: readonly { id: string; name: string }[] | undefined;
    schema?: readonly SchemaAttribute[] | undefined;
  },
): Step | null {
  const { step } = session;
  if (!PAIRS[step.component]?.includes(step.question)) return MANUAL;
  switch (step.question) {
    case "describe_need":
      return { kind: "describe" };
    case "choose_category": {
      const ids = step.category_ids;
      if (!ids || ids.length < 2 || repeats(ids)) return MANUAL;
      if (!known.categories) return null;
      const options = ids.map((id) => known.categories?.find((one) => one.id === id));
      if (options.some((one) => one === undefined)) return MANUAL;
      return {
        kind: "category",
        options: options.map((one) => ({ id: one?.id ?? "", name: one?.name ?? "" })),
        skippable: step.skippable,
      };
    }
    case "choose_product": {
      const ids = step.entry_ids;
      if (!ids || repeats(ids)) return MANUAL;
      const found = ids.map((id) => session.candidates.find((one) => one.entry.id === id));
      if (found.some((one) => one === undefined || one.entry.status !== "published")) return MANUAL;
      const counts: Record<string, number> = {};
      for (const one of found) if (one) counts[one.entry.id] = one.registrations;
      return { kind: "product", entries: found.flatMap((one) => (one ? [buyerEntry(one.entry)] : [])), counts };
    }
    case "choose_attribute":
    case "enter_attribute": {
      const key = step.attribute_key;
      if (!key) return MANUAL;
      if (!known.schema) return null;
      const attribute = known.schema.find((one) => one.key === key);
      if (!attribute) return MANUAL;
      if (step.question === "enter_attribute")
        return attribute.type === "number" && !step.option_values
          ? { kind: "number", key, label: attribute.label, unit: attribute.unit, skippable: step.skippable }
          : MANUAL;
      if (attribute.type === "boolean")
        return step.option_values
          ? MANUAL
          : { kind: "choice", key, label: attribute.label, options: null, skippable: step.skippable };
      if (attribute.type !== "choice") return MANUAL;
      const values = step.option_values;
      if (!values || values.length < 2 || repeats(values)) return MANUAL;
      const options = values.map((value) => attribute.choices.find((one) => one.value === value));
      if (options.some((one) => one === undefined)) return MANUAL;
      return {
        kind: "choice",
        key,
        label: attribute.label,
        options: options.map((one) => ({ value: one?.value ?? "", label: one?.label ?? "" })),
        skippable: step.skippable,
      };
    }
    case "choose_condition":
      return step.attribute_key ? MANUAL : { kind: "condition", skippable: step.skippable };
    case "enter_quantity":
      return step.attribute_key ? MANUAL : { kind: "quantity" };
    case "confirm_values":
    case "review_request": {
      const { requirements } = session.terms;
      if (requirements.length === 0) return { kind: "review" };
      if (repeats(requirements.map((one) => one.value.key))) return MANUAL;
      if (!known.schema) return null;
      const schema = known.schema;
      return requirements.every((one) => inSchema(one, schema)) ? { kind: "review" } : MANUAL;
    }
    case "no_match":
      return { kind: "none" };
    default:
      return MANUAL;
  }
}

/** How much an answer to the step matters: a preference may be skipped, a missing value may not. */
export const importanceOf = (skippable: boolean) => (skippable ? "preferred" : "required");

/** One value understood, as B05 / Corriger l'extraction draws it, and whether it waits for a tap. */
export type Row =
  | { field: "category"; id: string; name: string; pending: boolean }
  | { field: "product"; entry: BuyerEntry; entryId: string; version: number; pending: boolean }
  | {
      field: "requirement";
      key: string;
      label: string;
      display: string;
      importance: "required" | "preferred";
      value: Requirement["value"];
      pending: boolean;
    }
  | { field: "condition"; value: Condition; pending: boolean }
  | { field: "quantity"; value: number; pending: boolean }
  | { field: "max_total_xof"; value: number; pending: boolean };

/** A value waits for the buyer while the session says so (ai §5.1; T67). */
const waits = (value: { confirmation_required: boolean; source: string }) =>
  value.confirmation_required || value.source === "inferred";

/** What was understood, in the screen's order: the product (or its category while none is chosen),
 * each requirement under its schema's label (and a choice under its schema's label), the condition,
 * the quantity and the budget (the buyer's own, T8). */
export function rowsOf(terms: SessionTerms, schema?: readonly SchemaAttribute[]): Row[] {
  const rows: Row[] = [];
  if (terms.product)
    rows.push({
      field: "product",
      entry: buyerEntry(terms.product.entry),
      entryId: terms.product.entry.id,
      version: terms.product.entry.version,
      pending: waits(terms.product),
    });
  else if (terms.category)
    rows.push({
      field: "category",
      id: terms.category.category.id,
      name: terms.category.category.name,
      pending: waits(terms.category),
    });
  for (const one of terms.requirements) {
    const attribute = schema?.find((each) => each.key === one.value.key);
    const choice =
      attribute?.type === "choice" ? attribute.choices.find((each) => each.value === one.value.value) : undefined;
    rows.push({
      field: "requirement",
      key: one.value.key,
      label: attribute?.label ?? one.value.label,
      display: choice?.label ?? one.value.display,
      importance: one.importance,
      value: one.value,
      pending: waits(one),
    });
  }
  if (terms.condition) rows.push({ field: "condition", value: terms.condition.value, pending: waits(terms.condition) });
  if (terms.quantity) rows.push({ field: "quantity", value: terms.quantity.value, pending: waits(terms.quantity) });
  if (terms.max_total_xof)
    rows.push({ field: "max_total_xof", value: terms.max_total_xof.value, pending: waits(terms.max_total_xof) });
  return rows;
}

/** Whether "Continuer" may go on: a product chosen, and nothing waiting for the buyer. */
export const readyToGo = (terms: SessionTerms) =>
  terms.product !== undefined && !rowsOf(terms).some((row) => row.pending);

/** The tap that confirms a row's value: the same value sent back (ai §4.2). */
export function confirmOf(row: Row): GuidanceAnswerBody {
  switch (row.field) {
    case "category":
      return { kind: "category", category_id: row.id };
    case "product":
      return { kind: "product", entry_id: row.entryId, version: row.version };
    case "requirement": {
      const { value } = row;
      const input =
        value.type === "number"
          ? { type: "number" as const, key: value.key, value: Number(value.value) }
          : value.type === "boolean"
            ? { type: "boolean" as const, key: value.key, value: value.value === true }
            : { type: "choice" as const, key: value.key, value: String(value.value) };
      return { kind: "requirement", value: input, importance: row.importance };
    }
    case "condition":
      return { kind: "condition", condition: row.value };
    case "quantity":
      return { kind: "quantity", quantity: row.value };
    case "max_total_xof":
      return { kind: "max_total_xof", max_total_xof: row.value };
  }
}

/** The tap that removes a row's value: the session asks again only if it's required. */
export const clearOf = (row: Row): GuidanceAnswerBody =>
  row.field === "requirement"
    ? { kind: "clear", field: "requirement", key: row.key }
    : { kind: "clear", field: row.field };

/** A requirement's value as B06 keeps an answer: a choice's value, "true" or "false", a number as
 * French writes it. */
function answerText(value: Requirement["value"]): string {
  if (value.type === "number") return String(value.value).replace(".", ",");
  if (value.type === "boolean") return value.value === true ? "true" : "false";
  return String(value.value);
}

/** Where a value came from, as B06 keeps it for `createIntent`: none for the buyer's own. */
const sourceOf = (source: string): Answer["source"] =>
  source === "confirmed" ? "confirmed" : source === "default" ? "default" : undefined;

/** The draft's product and B06's fields from what the buyer confirmed, over `kept` (B06's fields)
 * when they're of the same product; null without a confirmed product. A value still to confirm is
 * left out, never sent on (T67). */
export function composedOf(
  terms: SessionTerms,
  kept: Terms | null | undefined,
): { chosen: Chosen; terms: Terms } | null {
  const product = terms.product;
  if (!product || waits(product)) return null;
  const entry = product.entry;
  const base: Terms =
    kept?.entryId === entry.id
      ? kept
      : {
          entryId: entry.id,
          answers: {},
          condition: "new",
          quantity: "1",
          warranty: "not_needed",
          alternatives: true,
          description: "",
          budget: "",
          budgetFor: "1",
          photoId: null,
        };
  // B06's answers stay, but not a key the buyer said they don't know, nor one a session gave (it
  // carries its source) that the buyer since removed from the session.
  const inSession = new Set(terms.requirements.map((one) => one.value.key));
  const answers: Record<string, Answer> = Object.fromEntries(
    Object.entries(base.answers).filter(
      ([key, answer]) => !terms.unknown_keys.includes(key) && (answer.source === undefined || inSession.has(key)),
    ),
  );
  for (const one of terms.requirements) {
    if (waits(one)) continue;
    const source = sourceOf(one.source);
    answers[one.value.key] = {
      value: answerText(one.value),
      required: one.importance === "required",
      ...(source ? { source } : {}),
    };
  }
  const quantity = terms.quantity && !waits(terms.quantity) ? String(terms.quantity.value) : base.quantity;
  const budget = terms.max_total_xof && !waits(terms.max_total_xof) ? terms.max_total_xof : null;
  return {
    chosen: { kind: entry.kind, id: entry.id, title: entry.title, version: entry.version },
    terms: {
      ...base,
      answers,
      condition: terms.condition && !waits(terms.condition) ? terms.condition.value : base.condition,
      quantity,
      ...(budget ? { budget: String(budget.value), budgetFor: quantity } : {}),
    },
  };
}
