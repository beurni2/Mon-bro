// "Modifier ma recherche"'s rules (docs/plans/stage-2-app-requests.md, part 4f), apart from its
// screen so they're tested alone: a published request read back into B06's fields, what the buyer
// changed since the form opened, the edit `updateIntent` takes from it, whether that edit is
// material (spec §4; T26), and whether a request read again holds it (a try whose answer never came).
// - Only what the buyer changed goes: each field is compared with the form as it opened, built by
//   the same rules from the same product, so a catalog that moved since makes no change by itself.
//   The requirements go whole when one changed (the contract's list replaces the old one), with the
//   product's current version when the catalog moved since the request named it (T64). A new
//   product (part 4g) goes with its version and the requirements whole, always.
// - The request's photo is kept by its id as a mark: it never goes back; a new one goes by its
//   upload's id, and removing it sends an empty list.
// - The budget goes only when changed, in the edit's body and nowhere else (T8).
import type { IntentBody, IntentChangeBody } from "../api/shapes.ts";
import {
  budgetOf,
  descriptionOf,
  mayRequire,
  quantityOf,
  requirementsOf,
  termsFor,
  type Answer,
  type ComposeProduct,
  type RequirementInput,
  type SchemaAttribute,
  type Terms,
} from "./terms.ts";

/** A number as French writes it in a field ("1,5"). */
const typedNumber = (value: number) => String(value).replace(".", ",");

/** The request's fields as B06 shows them: the buyer's own answers from its explicit and confirmed
 * requirements (a family's values the product states are the product's, fixed), the condition, quantity,
 * warranty, alternatives, description, the private budget (T8) and its photo, by its id. Fitted to
 * the product and schema read now, as a kept draft is. */
export function termsOfIntent(intent: IntentBody, product: ComposeProduct, open: readonly SchemaAttribute[]): Terms {
  const asked = new Set(open.map((one) => one.key));
  const answers: Record<string, Answer> = {};
  for (const requirement of intent.requirements) {
    if (requirement.source === "default" || !asked.has(requirement.key)) continue;
    answers[requirement.key] = {
      value: requirement.type === "number" ? typedNumber(requirement.value) : String(requirement.value),
      required: requirement.importance === "required" && mayRequire(product),
    };
  }
  const quantity = String(intent.quantity);
  return termsFor(
    product,
    {
      entryId: product.id,
      answers,
      condition: intent.condition,
      quantity,
      warranty: intent.warranty,
      alternatives: intent.accepts_alternatives,
      // The product's title stands for no description (FQ106): the field opens empty.
      description: intent.description === intent.product.title ? "" : intent.description,
      budget: String(intent.max_total_xof),
      budgetFor: quantity,
      photoId: intent.photos[0]?.id ?? null,
    },
    open,
  );
}

const sameRequirements = (a: readonly RequirementInput[], b: readonly RequirementInput[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/** What the buyer changed since the form opened (`base`), as `updateIntent` takes it: empty when
 * nothing did. Built only from fields that passed B06's checks. */
export function changeOf(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  base: Terms,
  terms: Terms,
  /** The catalog version the request names now. */
  namedVersion: number,
  /** Part 4g: `product` isn't the request's product but the one the buyer chose instead. */
  newProduct = false,
): IntentChangeBody {
  const requirements = requirementsOf(product, schema, terms);
  const changedRequirements = newProduct || !sameRequirements(requirements, requirementsOf(product, schema, base));
  const quantity = quantityOf(terms.quantity);
  const budget = budgetOf(terms.budget);
  const description = terms.description.trim();
  const names = newProduct || (changedRequirements && product.version !== namedVersion);
  // No description written goes as the product's title (FQ106), so it follows the product named: a
  // new one's title, or the title of its newer version.
  const described = description !== base.description.trim() || (names && description === "");
  return {
    ...(names ? { product: { entry_id: product.id, version: product.version } } : {}),
    ...(changedRequirements ? { requirements } : {}),
    ...(terms.condition !== base.condition ? { condition: terms.condition } : {}),
    ...(quantity !== null && quantity !== quantityOf(base.quantity) ? { quantity } : {}),
    ...(budget !== null && budget !== budgetOf(base.budget) ? { max_total_xof: budget } : {}),
    ...(described ? { description: descriptionOf(product, terms) } : {}),
    ...(terms.alternatives !== base.alternatives ? { accepts_alternatives: terms.alternatives } : {}),
    ...(terms.warranty !== base.warranty ? { warranty: terms.warranty } : {}),
    ...(terms.photoId !== base.photoId ? { photo_upload_ids: terms.photoId ? [terms.photoId] : [] } : {}),
  };
}

/** The request's requirements an edit of its requirements would drop without the buyer having
 * touched them: the form never held them, because the catalog no longer asks or allows them. The
 * review lists them, so nothing leaves the request unsaid. */
export function droppedOf(
  intent: IntentBody,
  /** The requirements of the form as it opened, and of the edit. */
  kept: readonly { key: string }[],
  sent: readonly { key: string }[] | undefined,
  /** Part 4g: for a new product, the old product's own values (a family's, `default`) aren't the
   * buyer's: they go with it unsaid. */
  newProduct = false,
): IntentBody["requirements"] {
  if (!sent) return [];
  const keys = new Set([...kept, ...sent].map((one) => one.key));
  return intent.requirements.filter((one) => !keys.has(one.key) && !(newProduct && one.source === "default"));
}

/** Whether nothing changed. */
export const isEmpty = (change: IntentChangeBody) => Object.keys(change).length === 0;

/** A material edit: a new revision, and the offers received wait for their shop (spec §4; T26).
 * The description, photos and budget aren't. */
export const isMaterial = (change: IntentChangeBody) =>
  change.product !== undefined ||
  change.requirements !== undefined ||
  change.condition !== undefined ||
  change.quantity !== undefined ||
  change.warranty !== undefined ||
  change.accepts_alternatives !== undefined;

/** Whether the edit lowers the budget: offers above it leave the buyer's results alone (T8). */
export const lowersBudget = (change: IntentChangeBody, base: Terms) => {
  const was = budgetOf(base.budget);
  return change.max_total_xof !== undefined && was !== null && change.max_total_xof < was;
};

/** A requirement's fields as sent, in one order, from one as read or as sent (a read's label and
 * display are the server's). */
const asSent = (requirement: Comparable) => ({
  type: requirement.type,
  key: requirement.key,
  importance: requirement.importance,
  source: requirement.source,
  value: requirement.value,
});

type Comparable = { type: string; key: string; importance: string; source: string; value: string | number | boolean };

const byKey = (list: readonly Comparable[]) =>
  JSON.stringify(list.map(asSent).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));

/** Whether the request as read holds every field of the edit: after a try whose answer never came,
 * then VERSION_CONFLICT, it says the try went through. A photo is checked against the request as
 * the edit opened it (`opened`): removed, none is left; added or replaced, one is there that wasn't
 * (the request names its photo by its own id, not by the upload's). */
export function holds(intent: IntentBody, change: IntentChangeBody, opened: IntentBody): boolean {
  if (
    change.product &&
    (intent.product.entry_id !== change.product.entry_id || intent.product.version !== change.product.version)
  )
    return false;
  if (change.requirements && byKey(intent.requirements) !== byKey(change.requirements)) return false;
  if (change.condition !== undefined && intent.condition !== change.condition) return false;
  if (change.quantity !== undefined && intent.quantity !== change.quantity) return false;
  if (change.max_total_xof !== undefined && intent.max_total_xof !== change.max_total_xof) return false;
  if (change.description !== undefined && intent.description !== change.description) return false;
  if (change.accepts_alternatives !== undefined && intent.accepts_alternatives !== change.accepts_alternatives)
    return false;
  if (change.warranty !== undefined && intent.warranty !== change.warranty) return false;
  if (change.photo_upload_ids !== undefined) {
    if (intent.photos.length !== change.photo_upload_ids.length) return false;
    const was = new Set(opened.photos.map((one) => one.id));
    if (intent.photos.some((one) => was.has(one.id))) return false;
  }
  return true;
}
