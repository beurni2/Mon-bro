// What of a shop's proposal reaches the browser (T9): S02 / Proposition hands the proposal to its
// steps (app/(studio)/catalogue/[id]/flow.tsx), and a decision's answer comes back through its
// server action, so both are rebuilt here from the contract's fields, one by one, at every level
// (StudioCatalogProposal and the objects it holds). A field the API adds later reaches no page until
// it's named here: src/proposal-pick.test.ts plants one at each level and checks every example of
// the contract comes back whole, so a field the contract adds fails that test until it's chosen.
// Operators are by name alone already (src/api.ts `call`, src/operators.ts); a name is all that's
// kept of one here too.
import type { ProposalBody } from "./api.ts";

type Described = ProposalBody["proposed"];
type Exchange = NonNullable<ProposalBody["exchanges"]>[number];
type GroupRef = NonNullable<ProposalBody["duplicates"]>[number];
type Attribute = NonNullable<Described["attributes"]>[number];
type BranchRef = ProposalBody["branch"];
type Registration = NonNullable<ProposalBody["registration"]>;
type Operator = NonNullable<ProposalBody["decided_by"]>;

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
  const { pack } = described;
  return {
    category_id: described.category_id,
    product_name: described.product_name,
    ...(described.brand === undefined ? {} : { brand: described.brand }),
    ...(described.grade === undefined ? {} : { grade: described.grade }),
    ...(described.model === undefined ? {} : { model: described.model }),
    ...(described.gtin === undefined ? {} : { gtin: described.gtin }),
    pack: {
      count: pack.count,
      ...(pack.container === undefined ? {} : { container: pack.container }),
      ...(pack.size === undefined ? {} : { size: { value: pack.size.value, unit: pack.size.unit } }),
    },
    specs: described.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })),
    ...(described.attributes === undefined ? {} : { attributes: described.attributes.map(attributeOf) }),
  };
}

function exchangeOf(exchange: Exchange): Exchange {
  return {
    kind: exchange.kind,
    message: exchange.message,
    ...(exchange.reason === undefined ? {} : { reason: exchange.reason }),
    ...(exchange.by === undefined ? {} : { by: operatorOf(exchange.by) }),
    ...(exchange.corrected === undefined ? {} : { corrected: describedOf(exchange.corrected) }),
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

function registrationOf(registration: Registration): Registration {
  return registration.outcome === "registered"
    ? { outcome: "registered", branch_product_id: registration.branch_product_id }
    : { outcome: "not_registered", reason: registration.reason };
}

/** The proposal with the contract's fields alone, each nested object rebuilt the same way. */
export function pickProposal(proposal: ProposalBody): ProposalBody {
  return {
    id: proposal.id,
    merchant: { id: proposal.merchant.id, business_name: proposal.merchant.business_name },
    branch: branchOf(proposal.branch),
    proposed: describedOf(proposal.proposed),
    ...(proposal.note === undefined ? {} : { note: proposal.note }),
    photos: proposal.photos.map((photo) => ({
      id: photo.id,
      url: photo.url,
      width: photo.width,
      height: photo.height,
    })),
    status: proposal.status,
    possible_duplicates: proposal.possible_duplicates.map((ref) => ({ id: ref.id, label: ref.label })),
    created_at: proposal.created_at,
    ...(proposal.variant === undefined ? {} : { variant: { id: proposal.variant.id, label: proposal.variant.label } }),
    ...(proposal.reason === undefined ? {} : { reason: proposal.reason }),
    ...(proposal.decided_at === undefined ? {} : { decided_at: proposal.decided_at }),
    ...(proposal.decided_by === undefined ? {} : { decided_by: operatorOf(proposal.decided_by) }),
    ...(proposal.version === undefined ? {} : { version: proposal.version }),
    ...(proposal.condition === undefined ? {} : { condition: proposal.condition }),
    ...(proposal.consented_at === undefined ? {} : { consented_at: proposal.consented_at }),
    ...(proposal.current === undefined ? {} : { current: describedOf(proposal.current) }),
    ...(proposal.exchanges === undefined ? {} : { exchanges: proposal.exchanges.map(exchangeOf) }),
    ...(proposal.duplicates === undefined ? {} : { duplicates: proposal.duplicates.map(groupRefOf) }),
    ...(proposal.as_described === undefined ? {} : { as_described: proposal.as_described }),
    ...(proposal.registration === undefined ? {} : { registration: registrationOf(proposal.registration) }),
  };
}
