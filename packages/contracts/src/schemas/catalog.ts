// The shared catalog (spec §6, §9, §26; ux §08; M07, S02). A price is comparable only for an exact
// saleable variant: product, brand or grade, pack count and size. Guests can read it (T19).
import Type from "typebox";

import { BranchRef, displayText, id, input, instant, page, VariantRef, version } from "../common.ts";
import { named, opt } from "../registry.ts";

export const Category = named(
  "Category",
  "A category of the shared catalog.",
  Type.Object({ id: id(), name: Type.String(), parent_id: opt(id("The parent category, for a subcategory.")) }),
);

export const CategoryList = named(
  "CategoryList",
  "Every active category, parents before their children, then by name.",
  Type.Object({ items: Type.Array(Category) }),
);

export const PackSize = named(
  "PackSize",
  "The amount in one unit of the pack: 25 kg, 5 L.",
  Type.Object(
    {
      value: Type.Number({ exclusiveMinimum: 0, description: '25 in "25 kg".' }),
      unit: Type.Enum(["g", "kg", "ml", "l"]),
    },
    { additionalProperties: false },
  ),
);

export const Pack = named(
  "Pack",
  "What one saleable unit holds (spec §26: pack count and amount or unit).",
  Type.Object(
    {
      count: Type.Integer({ minimum: 1, description: "Items in the pack: 1 for a single sack or a single fan." }),
      size: opt(PackSize),
      container: opt(displayText(40, 'The pack\'s name, as shown: "sac", "bidon".')),
    },
    { additionalProperties: false },
  ),
);

export const Spec = named(
  "Spec",
  "One exact specification of a variant: its size, its power, its screen.",
  Type.Object(
    {
      key: Type.String({ pattern: "^[a-z][a-z0-9_]{0,39}$", description: 'Stable: "taille", "ecran_pouces".' }),
      label: displayText(40, 'As shown: "Taille".'),
      value: displayText(80, 'As shown: "M".'),
    },
    { additionalProperties: false },
  ),
);

export const VariantStatus = named(
  "VariantStatus",
  "active can be priced and stocked; merged points at the variant it became (its history kept, spec §19); archived can't take new activity.",
  Type.Enum(["active", "merged", "archived"]),
);

export const Variant = named(
  "Variant",
  "A saleable variant of the shared catalog (spec §26).",
  Type.Object({
    id: id(),
    label: Type.String({
      description:
        'The exact product and pack, as every price shows it ("Riz parfumé · Marque du Marché · sac de 25 kg").',
    }),
    product_id: id(),
    product_name: Type.String({ description: '"Riz parfumé".' }),
    category_id: id(),
    brand: opt(Type.String({ description: '"Marque du Marché"; absent for a commodity, which names its grade.' })),
    grade: opt(Type.String()),
    pack: Pack,
    specs: Type.Array(Spec),
    status: VariantStatus,
    merged_into: opt(VariantRef),
    version: version(),
  }),
);

export const VariantPage = page("VariantPage", "A page of variants, best match first, then by label.", Variant);

export const ProposedVariant = named(
  "ProposedVariant",
  "A missing product as a shop describes it (M07).",
  Type.Object(
    {
      category_id: id(),
      product_name: displayText(80, '"Riz parfumé".'),
      brand: opt(displayText(60, "The brand, when it has one.")),
      grade: opt(displayText(60, "The grade, for a commodity.")),
      pack: Pack,
      specs: Type.Array(Spec, { maxItems: 20 }),
    },
    { additionalProperties: false },
  ),
);

export const CatalogProposalCreate = named(
  "CatalogProposalCreate",
  "Propose a missing product for review, from a branch (M07; T20: every merchant command names its branch).",
  input({
    branch_id: id(),
    proposed: ProposedVariant,
    photo_upload_ids: opt(
      Type.Array(id(), { maxItems: 4, uniqueItems: true, description: "Uploads with purpose `catalog_photo`, ready." }),
    ),
    note: opt(displayText(500, "A note for the reviewer.")),
  }),
);

export const CatalogProposalStatus = named(
  "CatalogProposalStatus",
  "submitted waits for Studio; accepted made a new variant; matched pointed it at an existing one; rejected says why.",
  Type.Enum(["submitted", "accepted", "matched", "rejected"]),
);

export const CatalogProposal = named(
  "CatalogProposal",
  "A proposed product and Studio's decision, as the proposing merchant sees it (M07: track review).",
  Type.Object({
    id: id(),
    branch: BranchRef,
    proposed: ProposedVariant,
    status: CatalogProposalStatus,
    variant: opt(VariantRef),
    reason: opt(Type.String({ description: "Studio's reason, with rejected." })),
    created_at: instant("When it was proposed."),
    decided_at: opt(instant("When Studio decided.")),
  }),
);

export const CatalogProposalPage = page(
  "CatalogProposalPage",
  "A page of a merchant's proposals, newest first.",
  CatalogProposal,
);
