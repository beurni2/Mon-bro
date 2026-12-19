// What M07 draws of a Mes produits search session, apart from its screen so it's tested alone
// (Stage 2A slice 5; ai §3, §12.2, §19; cat §5.2; T65, T67; docs/plans/stage-2a-app-pro-search.md).
// - `selectionStepOf`: the step to draw, only through the app's own components and strings (T47,
//   T67): a component and question key Mes produits' mode answers, with the ids each needs, every
//   option among the category's published schema's choices, every category among the catalog's,
//   every product among the session's candidates. Anything else is M07 / Guidage indisponible, the
//   catalog's search by the words, never text from the answer.
// - `productsOf`: the candidates M07 lists to tick, models only (FQ53: a family can't be registered),
//   in the step's order. The answer ticks nothing (T65, T67): « Je vends ce produit » opens F06 as a
//   search's result does.
import { ownCard, type OwnCard } from "../api/products.ts";
import type { ProductSelectionGuidanceBody } from "../api/shapes.ts";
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

/** The step to draw, or null while `selectionNeedsOf` isn't read yet. */
export function selectionStepOf(
  session: Session,
  known: {
    categories?: readonly { id: string; name: string }[] | undefined;
    schema?: readonly SchemaAttribute[] | undefined;
  },
): ProStep | null {
  const { step } = session;
  if (!PAIRS[step.component]?.includes(step.question)) return MANUAL;
  switch (step.question) {
    case "describe_product":
      return { kind: "describe" };
    case "choose_category": {
      const ids = step.category_ids;
      if (!ids || ids.length < 2 || repeats(ids)) return MANUAL;
      if (!known.categories) return null;
      const options = ids.map((id) => known.categories?.find((one) => one.id === id));
      if (options.some((one) => one === undefined)) return MANUAL;
      return {
        kind: "question",
        question: { kind: "category", options: options.map((one) => ({ id: one?.id ?? "", name: one?.name ?? "" })) },
      };
    }
    case "choose_product": {
      const ids = step.entry_ids;
      if (!ids || repeats(ids)) return MANUAL;
      const found = ids.map((id) => session.candidates.find((one) => one.entry.id === id));
      return found.some((one) => one === undefined || one.entry.status !== "published") ? MANUAL : { kind: "products" };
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
          ? {
              kind: "question",
              question: {
                kind: "number",
                key,
                label: attribute.label,
                unit: attribute.unit,
                skippable: step.skippable,
              },
            }
          : MANUAL;
      if (attribute.type === "boolean")
        return step.option_values
          ? MANUAL
          : {
              kind: "question",
              question: { kind: "choice", key, label: attribute.label, options: null, skippable: step.skippable },
            };
      if (attribute.type !== "choice") return MANUAL;
      const values = step.option_values;
      if (!values || values.length < 2 || repeats(values)) return MANUAL;
      const options = values.map((value) => attribute.choices.find((one) => one.value === value));
      if (options.some((one) => one === undefined)) return MANUAL;
      return {
        kind: "question",
        question: {
          kind: "choice",
          key,
          label: attribute.label,
          options: options.map((one) => ({ value: one?.value ?? "", label: one?.label ?? "" })),
          skippable: step.skippable,
        },
      };
    }
    case "choose_condition":
      return step.attribute_key
        ? MANUAL
        : { kind: "question", question: { kind: "condition", skippable: step.skippable } };
    case "confirm_values":
    case "review_selection":
      return { kind: "products" };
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
