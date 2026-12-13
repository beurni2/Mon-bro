// Mes produits (M07; cat §5, §11, §12.1; ADR-044, ADR-045; T64, T65): the published variants a
// branch says it sells, in a condition, each registration the branch's own. A registration is what
// lets a branch see demand for a product, through the one eligibility predicate (T65); a shop type,
// a category or a pending submission grants nothing. Registering needs no price or stock count:
// availability may stay unknown (cat §5.1), and stock is confirmed before any offer.
import Type from "typebox";

import { BranchRef, id, input, instant, page, serverTime, version } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogEntryStatus, CatalogVariantSummary, ItemCondition } from "./catalog.ts";

export const RegistrationState = named(
  "RegistrationState",
  "active grants demand for it; paused grants none until resumed; removed is kept for history and grants none (cat §5.3).",
  Type.Enum(["active", "paused", "removed"]),
);

export const Availability = named(
  "Availability",
  "What the branch says about its stock of it now: unknown still grants demand, since stock is confirmed before an offer; unavailable grants none (cat §8.1).",
  Type.Enum(["unknown", "available", "unavailable"]),
);

export const BranchProduct = named(
  "BranchProduct",
  "A branch's registration of a variant in one condition (cat §5.1): one per branch, variant and condition. Once Studio archives the variant (`variant_status`), it grants nothing and can only be removed; a merge moves it to the variant merged into (slice 2c).",
  Type.Object({
    id: id("The registration's id."),
    branch: BranchRef,
    variant: CatalogVariantSummary,
    variant_status: CatalogEntryStatus,
    condition: ItemCondition,
    state: RegistrationState,
    availability: Availability,
    confirmed_at: instant("When the branch last confirmed it sells it."),
    version: version(),
    registered_at: instant("When it was registered."),
    updated_at: instant("When it last changed."),
  }),
);

export const BranchProductPage = page(
  "BranchProductPage",
  "A page of a branch's registrations, by the variant's title, then condition, then id.",
  BranchProduct,
);

export const BranchProductSelection = named(
  "BranchProductSelection",
  "One product the branch says it sells: a published variant, never a family, in a condition the variant allows, with what it says of its stock now (M07 / Variante et état): unknown when left out (cat §5.1); unavailable registers it without granting demand until it's available or unknown again (cat §8.1). A row naming an active registration again changes nothing, its availability included: `updateBranchProducts`' `set_availability` changes it.",
  input({
    variant_id: id(),
    condition: ItemCondition,
    availability: opt(Availability),
  }),
);

export const BranchProductRegistration = named(
  "BranchProductRegistration",
  "Register products at the branch, explicitly (cat §5.2: no preselected product claims). One `Idempotency-Key` for the batch: a retry after a network failure returns the first answer and registers nothing twice (cat §12.1).",
  input({
    selections: Type.Array(BranchProductSelection, { minItems: 1, maxItems: 100, uniqueItems: true }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the summary of what the branch sells." }),
  }),
);

export const BranchProductRejection = named(
  "BranchProductRejection",
  "Why a row changed nothing: not_published (a draft, or no such variant the caller may see); archived (a registration of an archived variant can only be removed); family (a family is never registered, FQ53); condition_not_allowed; version_conflict (the registration changed since it was read); removed (a removed registration is registered again, not resumed or changed).",
  Type.Enum(["not_published", "archived", "family", "condition_not_allowed", "version_conflict", "removed"]),
);

const rowOf = {
  variant_id: opt(id("A registration's row: its variant, as sent.")),
  condition: opt(ItemCondition),
  registration_id: opt(id("A change's row: its registration, as sent.")),
};
export const BranchProductRegistered = named(
  "BranchProductRegistered",
  "The row registered the variant in that condition, active, with the availability sent.",
  Type.Object({
    outcome: Type.Literal("registered"),
    variant_id: id(),
    condition: ItemCondition,
    registration: BranchProduct,
  }),
);
export const BranchProductChanged = named(
  "BranchProductChanged",
  "The row changed the registration.",
  Type.Object({ outcome: Type.Literal("changed"), registration_id: id(), registration: BranchProduct }),
);
export const BranchProductUnchanged = named(
  "BranchProductUnchanged",
  "The row asked for what already held: an active or paused registration registered again (`updateBranchProducts` resumes or changes it), or a change to the state it has.",
  Type.Object({ outcome: Type.Literal("unchanged"), ...rowOf, registration: BranchProduct }),
);
export const BranchProductRejected = named(
  "BranchProductRejected",
  "The row changed nothing, for its reason; a rejected row is never active (cat §12.1).",
  Type.Object({ outcome: Type.Literal("rejected"), ...rowOf, reason: BranchProductRejection }),
);
export const BranchProductResult = tagged("BranchProductResult", "One row's result, in the order sent.", "outcome", [
  BranchProductRegistered,
  BranchProductChanged,
  BranchProductUnchanged,
  BranchProductRejected,
]);

export const BranchProductBatch = named(
  "BranchProductBatch",
  "A batch's results, in the order sent: it may partly succeed (cat §12.1).",
  Type.Object({
    id: id("The batch's id."),
    branch: BranchRef,
    results: Type.Array(BranchProductResult),
    server_time: serverTime(),
  }),
);

const changeTarget = {
  registration_id: id(),
  expected_version: version("The registration's version, as read."),
};
export const BranchProductPause = named(
  "BranchProductPause",
  "Pause it: it grants no new demand at once; reservations and receipts already made stay (cat §5.3).",
  input({ action: Type.Literal("pause"), ...changeTarget }),
);
export const BranchProductResume = named(
  "BranchProductResume",
  "Resume a paused registration.",
  input({ action: Type.Literal("resume"), ...changeTarget }),
);
export const BranchProductConfirm = named(
  "BranchProductConfirm",
  "Confirm the branch still sells it: its `confirmed_at` becomes now.",
  input({ action: Type.Literal("confirm"), ...changeTarget }),
);
export const BranchProductAvailability = named(
  "BranchProductAvailability",
  "Say whether it's in stock now.",
  input({ action: Type.Literal("set_availability"), ...changeTarget, availability: Availability }),
);

export const BranchProductRemove = named(
  "BranchProductRemove",
  "Remove it: it grants no demand at once and is kept, removed, for history; commitments already made stay (cat §5.3). Registering the variant again makes a new registration.",
  input({ action: Type.Literal("remove"), ...changeTarget }),
);

export const BranchProductChange = tagged("BranchProductChange", "One change to a registration.", "action", [
  BranchProductPause,
  BranchProductResume,
  BranchProductConfirm,
  BranchProductAvailability,
  BranchProductRemove,
]);

export const BranchProductChanges = named(
  "BranchProductChanges",
  "Change registrations at the branch, explicitly (cat §5.2: bulk pause, removal or re-confirm with explicit confirmation), each with its version; one registration twice answers INVALID_REQUEST naming `changes`. One `Idempotency-Key` for the batch: a retry after a lost answer returns the first answer.",
  input({
    changes: Type.Array(BranchProductChange, { minItems: 1, maxItems: 100, uniqueItems: true }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the changes." }),
  }),
);
