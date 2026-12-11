// Mes produits (M07; cat §5, §11, §12.1; ADR-044, ADR-045; T64, T65): the published variants a
// branch says it sells, in a condition, each registration the branch's own. A registration is what
// lets a branch see demand for a product, through the one eligibility predicate (T65); a shop type,
// a category or a pending submission grants nothing. Registering needs no price or stock count:
// availability may stay unknown (cat §5.1), and stock is confirmed before any offer.
import Type from "typebox";

import { BranchRef, id, input, instant, page, serverTime, version } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogVariantSummary, ItemCondition } from "./catalog.ts";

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
  "A branch's registration of a published variant in one condition (cat §5.1): one per branch, variant and condition.",
  Type.Object({
    id: id("The registration's id."),
    branch: BranchRef,
    variant: CatalogVariantSummary,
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
  "A page of a branch's registrations, by the variant's title, then condition.",
  BranchProduct,
);

export const BranchProductSelection = named(
  "BranchProductSelection",
  "One product the branch says it sells: a published variant, never a family, in a condition the variant allows.",
  input({ variant_id: id(), condition: ItemCondition }),
);

export const BranchProductRegistration = named(
  "BranchProductRegistration",
  "Register products at the branch, explicitly (cat §5.2: no preselected product claims). One `Idempotency-Key` for the batch: a retry after a network failure returns the first answer and registers nothing twice (cat §12.1).",
  input({
    selections: Type.Array(BranchProductSelection, { minItems: 1, maxItems: 100 }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the summary of what the branch sells." }),
  }),
);

export const BranchProductRejection = named(
  "BranchProductRejection",
  "Why a row changed nothing: not_published (a draft, or no such variant the caller may see); archived; family (a family is never registered, FQ53); condition_not_allowed; version_conflict (the registration changed since it was read); removed (a removed registration is registered again, not resumed).",
  Type.Enum(["not_published", "archived", "family", "condition_not_allowed", "version_conflict", "removed"]),
);

export const BranchProductResult = named(
  "BranchProductResult",
  "One row's result. A rejected row is never active (cat §12.1).",
  Type.Object({
    outcome: Type.Enum(["registered", "changed", "unchanged", "rejected"]),
    variant_id: opt(id("The row's variant, as sent, for a registration.")),
    condition: opt(ItemCondition),
    registration_id: opt(id("The row's registration, as sent, for a change.")),
    registration: opt(BranchProduct),
    reason: opt(BranchProductRejection),
  }),
);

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

export const BranchProductChange = tagged("BranchProductChange", "One change to a registration.", "action", [
  BranchProductPause,
  BranchProductResume,
  BranchProductConfirm,
  BranchProductAvailability,
]);

export const BranchProductChanges = named(
  "BranchProductChanges",
  "Change registrations at the branch, explicitly (cat §5.2: bulk pause or re-confirm with explicit confirmation), each with its version.",
  input({
    changes: Type.Array(BranchProductChange, { minItems: 1, maxItems: 100 }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the changes." }),
  }),
);
