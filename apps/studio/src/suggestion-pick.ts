// What of a buyer's suggestion its page works from (T9, T13): S02 / Suggestion's record
// (app/(studio)/catalogue/suggestions/[id]/page.tsx) reads the suggestion rebuilt here from the
// contract's fields, one by one, at every level (StudioCatalogSuggestion and the objects it holds). The contract gives Studio nothing
// of the buyer, and a field the API adds later (a buyer's name or phone among them) reaches no page
// until it's named here: src/suggestion-pick.test.ts plants one at each level and checks every
// example of the contract comes back whole. Operators are by name alone already (src/api.ts `call`,
// src/operators.ts); a name is all that's kept of one here too.
import type { SuggestionBody } from "./api.ts";

type Described = SuggestionBody["suggested"];
type Attribute = NonNullable<Described["attributes"]>[number];
type Exchange = SuggestionBody["exchanges"][number];
type GroupRef = SuggestionBody["duplicates"][number];
type BranchRef = NonNullable<GroupRef["branch"]>;
type Operator = NonNullable<SuggestionBody["decided_by"]>;

function operatorOf(operator: Operator): Operator {
  return operator.display_name === undefined ? {} : { display_name: operator.display_name };
}

function branchOf(branch: BranchRef): BranchRef {
  return {
    id: branch.id,
    merchant_id: branch.merchant_id,
    name: branch.name,
    zone: { id: branch.zone.id, name: branch.zone.name },
  };
}

function attributeOf(attribute: Attribute): Attribute {
  const common = {
    key: attribute.key,
    label: attribute.label,
    display: attribute.display,
    on_card: attribute.on_card,
  };
  switch (attribute.type) {
    case "choice":
      return { type: "choice", ...common, value: attribute.value };
    case "number":
      return { type: "number", ...common, value: attribute.value };
    case "boolean":
      return { type: "boolean", ...common, value: attribute.value };
  }
}

function describedOf(described: Described): Described {
  return {
    ...(described.category_id === undefined ? {} : { category_id: described.category_id }),
    product_name: described.product_name,
    ...(described.brand === undefined ? {} : { brand: described.brand }),
    ...(described.details === undefined ? {} : { details: described.details }),
    ...(described.attributes === undefined ? {} : { attributes: described.attributes.map(attributeOf) }),
  };
}

/** Studio's note and its operator on a request alone, the correction on an answer alone, as the
 * contract describes them: a field on the other kind is left out. */
function exchangeOf(exchange: Exchange): Exchange {
  const request = exchange.kind === "request";
  return {
    kind: exchange.kind,
    message: exchange.message,
    ...(!request || exchange.reason === undefined ? {} : { reason: exchange.reason }),
    ...(!request || exchange.by === undefined ? {} : { by: operatorOf(exchange.by) }),
    ...(request || exchange.corrected === undefined ? {} : { corrected: describedOf(exchange.corrected) }),
    at: exchange.at,
  };
}

function groupRefOf(ref: GroupRef): GroupRef {
  return {
    id: ref.id,
    source: ref.source,
    ...(ref.branch === undefined ? {} : { branch: branchOf(ref.branch) }),
  };
}

/** The suggestion with the contract's fields alone, each nested object rebuilt the same way. */
export function pickSuggestion(suggestion: SuggestionBody): SuggestionBody {
  return {
    id: suggestion.id,
    suggested: describedOf(suggestion.suggested),
    ...(suggestion.current === undefined ? {} : { current: describedOf(suggestion.current) }),
    ...(suggestion.feature === undefined ? {} : { feature: suggestion.feature }),
    status: suggestion.status,
    exchanges: suggestion.exchanges.map(exchangeOf),
    duplicates: suggestion.duplicates.map(groupRefOf),
    ...(suggestion.entry === undefined
      ? {}
      : { entry: { id: suggestion.entry.id, kind: suggestion.entry.kind, title: suggestion.entry.title } }),
    ...(suggestion.reason === undefined ? {} : { reason: suggestion.reason }),
    version: suggestion.version,
    created_at: suggestion.created_at,
    ...(suggestion.decided_at === undefined ? {} : { decided_at: suggestion.decided_at }),
    ...(suggestion.decided_by === undefined ? {} : { decided_by: operatorOf(suggestion.decided_by) }),
  };
}
