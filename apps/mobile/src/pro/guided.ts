// What M07 draws of a Mes produits search session, apart from its screen so it's tested alone
// (Stage 2A slice 5; ai §3, §12.2, §19; cat §5.2; T65, T67; docs/plans/stage-2a-app-pro-search.md).
// - `selectionStepOf`: the step to draw, only through the app's own components and strings (T47,
//   T67): a component and question key Mes produits' mode answers, with the ids each needs, every
//   option among the category's published schema's choices, every category among the catalog's,
//   every product among the session's candidates. Anything else is M07 / Guidage indisponible, the
//   catalog's search by the words, never text from the answer.
// - `productsOf`: the candidates M07 lists to tick, models only (FQ53: a family can't be registered),
//   in the step's order; a step whose candidates are all families is the catalog's search. The answer
//   ticks nothing (T65, T67): « Je vends ce produit » opens F06 as a search's result does.
// - `unconfirmedOf`: each value the session understood that waits for the shop, drawn « À confirmer »
//   with « Confirmer » and « Retirer » (FQ99's default; ai §5.1, §11.2; T67, T70).
import { ownCard, type OwnCard } from "../api/products.ts";
import type { ProductSelectionGuidanceBody, SelectionAnswerBody } from "../api/shapes.ts";
import type { SchemaAttribute } from "../requests/terms.ts";

type Session = ProductSelectionGuidanceBody;

/** A question M07 asks above the products, each answered with no model call (ai §4.2). */
export type ProQuestion =
  | { kind: "category"; options: { id: string; name: string }[] }
  | {
      kind: "choice";
      key: string;
      label: string;
      /** The schema's choices offered, or null for a yes or no. */
      options: { value: string; label: string }[] | null;
      skippable: boolean;
    }
  | { kind: "condition"; skippable: boolean }
  | { kind: "number"; key: string; label: string; unit?: string | undefined; skippable: boolean };

/** What M07 draws for the session's step. */
export type ProStep =
  /** The field alone: nothing searched yet. */
  | { kind: "describe" }
  /** One question, with the products found so far under it. */
  | { kind: "question"; question: ProQuestion }
  /** The products to tick. */
  | { kind: "products" }
  /** No product matches: M07 / Aucun résultat, with the shop's own proposal. */
  | { kind: "none" }
  /** M07 / Guidage indisponible: the catalog's search by the words. */
  | { kind: "manual" };

const MANUAL: ProStep = { kind: "manual" };
const PRODUCTS: ProStep = { kind: "products" };

/** The products step, unless every candidate is a family M07 can't list: then the catalog's search,
 * never « Aucun produit trouvé » for products the catalog has (T53). */
const listedOr = (session: Session): ProStep =>
  session.candidates.length > 0 && productsOf(session).length === 0 ? MANUAL : PRODUCTS;

/** The question keys each component answers in Mes produits' mode (ai §12.1's allowlist; the
 * contract's GuidanceQuestion). */
const PAIRS: Readonly<Record<string, readonly string[]>> = {
  describe: ["describe_product"],
  choose_category: ["choose_category"],
  choose_product: ["choose_product"],
  choose_value: ["choose_attribute", "choose_condition"],
  enter_value: ["enter_attribute"],
  confirm_values: ["confirm_values"],
  review: ["review_selection"],
  no_match: ["no_match"],
  manual: ["manual_form"],
};

/** The category whose schema names the step's attribute: the one the session understood. */
export const selectionCategoryOf = (session: Session): string | null => session.filters.category?.category.id ?? null;

/** What the step needs read before it's drawn: the category's schema, or the catalog's categories. */
export function selectionNeedsOf(session: Session): "schema" | "categories" | null {
  const { question } = session.step;
  if (question === "choose_attribute" || question === "enter_attribute") return "schema";
  if (question === "choose_category") return "categories";
  return null;
}

/** Whether ids repeat: a step that names one twice isn't drawn. */
const repeats = (ids: readonly string[]) => new Set(ids).size !== ids.length;

/** What a step's question is drawn from: the catalog's categories, or the category's published schema. */
export type Known = {
  categories?: readonly { id: string; name: string }[] | undefined;
  schema?: readonly SchemaAttribute[] | undefined;
};

/** A category's question, or an attribute's, in the catalog's own names, labels and choices (T67), for M07 and
 * for Le Prix du Jour's search (src/daily/dayGuided.ts): null when the catalog doesn't back it, undefined
 * while what it's drawn from isn't read yet. */
export function catalogQuestionOf(
  step: Pick<Session["step"], "question" | "category_ids" | "attribute_key" | "option_values" | "skippable">,
  known: Known,
): Extract<ProQuestion, { kind: "category" | "choice" | "number" }> | null | undefined {
  if (step.question === "choose_category") {
    const ids = step.category_ids;
    if (!ids || ids.length < 2 || repeats(ids)) return null;
    if (!known.categories) return undefined;
    const options = ids.flatMap((id) => known.categories?.filter((one) => one.id === id).slice(0, 1) ?? []);
    if (options.length !== ids.length) return null;
    return { kind: "category", options: options.map(({ id, name }) => ({ id, name })) };
  }
  const { attribute_key: key, option_values: values, skippable } = step;
  if (!key) return null;
  if (!known.schema) return undefined;
  const attribute = known.schema.find((one) => one.key === key);
  if (!attribute) return null;
  const { label } = attribute;
  if (step.question === "enter_attribute")
    return attribute.type === "number" && !values
      ? { kind: "number", key, label, unit: attribute.unit, skippable }
      : null;
  if (attribute.type === "boolean") return values ? null : { kind: "choice", key, label, options: null, skippable };
  if (attribute.type !== "choice" || !values || values.length < 2 || repeats(values)) return null;
  const options = values.flatMap((value) => attribute.choices.filter((one) => one.value === value).slice(0, 1));
  if (options.length !== values.length) return null;
  return {
    kind: "choice",
    key,
    label,
    options: options.map((one) => ({ value: one.value, label: one.label })),
    skippable,
  };
}

/** The step to draw, or null while `selectionNeedsOf` isn't read yet. */
export function selectionStepOf(session: Session, known: Known): ProStep | null {
  const { step } = session;
  if (!PAIRS[step.component]?.includes(step.question)) return MANUAL;
  switch (step.question) {
    case "describe_product":
      return { kind: "describe" };
    case "choose_product": {
      const ids = step.entry_ids;
      if (!ids || repeats(ids)) return MANUAL;
      const found = ids.map((id) => session.candidates.find((one) => one.entry.id === id));
      if (found.some((one) => one === undefined || one.entry.status !== "published")) return MANUAL;
      return listedOr(session);
    }
    case "choose_category":
    case "choose_attribute":
    case "enter_attribute": {
      const question = catalogQuestionOf(step, known);
      if (question === undefined) return null;
      return question === null ? MANUAL : { kind: "question", question };
    }
    case "choose_condition":
      return step.attribute_key
        ? MANUAL
        : { kind: "question", question: { kind: "condition", skippable: step.skippable } };
    case "confirm_values":
    case "review_selection":
      return listedOr(session);
    case "no_match":
      return { kind: "none" };
    default:
      return MANUAL;
  }
}

/** The products M07 lists, models only and published, in the step's order when it names them, else
 * best first. A family isn't listed: M07 registers models (FQ53). */
export function productsOf(session: Session): OwnCard[] {
  const { candidates, step } = session;
  const ordered =
    step.question === "choose_product" && step.entry_ids
      ? step.entry_ids.flatMap((id) => candidates.filter((one) => one.entry.id === id))
      : candidates;
  return ordered.flatMap((one) =>
    one.entry.kind === "variant" && one.entry.status === "published" ? [ownCard(one.entry)] : [],
  );
}

/** A value the session understood that waits for the shop, in the catalog's own words: a category's
 * name, a brand as the catalog spells it, an attribute's label and value as Studio wrote them. */
export type ProPending =
  | { field: "category"; name: string }
  | { field: "brand"; brand: string }
  | { field: "attribute"; key: string; label: string; display: string }
  | { field: "condition"; condition: "new" | "used" };

export type ProPendingRow = {
  id: string;
  row: ProPending;
  /** The same value sent back as a tap (ai §4.2). */
  confirm: SelectionAnswerBody;
  /** The filter removed. */
  clear: SelectionAnswerBody;
};

/** A value waits for the shop while the session says so: every inferred value, and a brand, a unit
 * or a reference heard in a recording (the contract's `confirmation_required`). */
const waits = (value: { confirmation_required: boolean; source: string }) =>
  value.confirmation_required || value.source === "inferred";

/** The values understood that wait for the shop, in the filters' order: category, brand, each
 * attribute, condition. M07 draws them above the products, which stay listed (FQ99's default): they
 * only narrow what the shop ticks, and nothing is ticked or registered for it (T65, T67). */
export function unconfirmedOf(session: Session): ProPendingRow[] {
  const { filters } = session;
  const rows: ProPendingRow[] = [];
  if (filters.category && waits(filters.category))
    rows.push({
      id: "category",
      row: { field: "category", name: filters.category.category.name },
      confirm: { kind: "category", category_id: filters.category.category.id },
      clear: { kind: "clear", field: "category" },
    });
  if (filters.brand && waits(filters.brand))
    rows.push({
      id: "brand",
      row: { field: "brand", brand: filters.brand.value },
      confirm: { kind: "brand", brand: filters.brand.value },
      clear: { kind: "clear", field: "brand" },
    });
  for (const one of filters.attributes) {
    if (!waits(one)) continue;
    const { value } = one;
    rows.push({
      id: `attribute-${value.key}`,
      row: { field: "attribute", key: value.key, label: value.label, display: value.display },
      confirm: {
        kind: "attribute",
        value:
          value.type === "number"
            ? { type: "number", key: value.key, value: Number(value.value) }
            : value.type === "boolean"
              ? { type: "boolean", key: value.key, value: value.value === true }
              : { type: "choice", key: value.key, value: String(value.value) },
      },
      clear: { kind: "clear", field: "attribute", key: value.key },
    });
  }
  if (filters.condition && waits(filters.condition))
    rows.push({
      id: "condition",
      row: { field: "condition", condition: filters.condition.value },
      confirm: { kind: "condition", condition: filters.condition.value },
      clear: { kind: "clear", field: "condition" },
    });
  return rows;
}
