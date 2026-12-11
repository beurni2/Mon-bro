// The shared catalog (spec §6, §9, §26; ux §08; M07, S02). A price is comparable only for an exact
// saleable variant: product, brand or grade, pack count and size. Guests can read it (T19).
import Type from "typebox";

import {
  BranchRef,
  count,
  displayText,
  id,
  input,
  instant,
  noteText,
  page,
  serverTime,
  VariantRef,
  version,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { PublicPhoto } from "./pro.ts";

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

// Each value object comes twice: open in answers, which may gain fields, and closed in requests,
// which refuse fields they don't name.
const PACK_SIZE =
  "The amount in one unit of the pack: 25 kg, 5 L. The server compares packs in base units (g, ml), so 0.75 l and 750 ml are one pack.";
const packSizeFields = {
  value: Type.Number({ exclusiveMinimum: 0, description: '25 in "25 kg".' }),
  unit: Type.Enum(["g", "kg", "ml", "l"]),
};
export const PackSize = named("PackSize", PACK_SIZE, Type.Object(packSizeFields));
export const PackSizeInput = named("PackSizeInput", PACK_SIZE, input(packSizeFields));

const PACK = "What one saleable unit holds (spec §26: pack count and amount or unit).";
const packFields = {
  count: Type.Integer({ minimum: 1, description: "Items in the pack: 1 for a single sack or a single fan." }),
  container: opt(displayText(40, 'The pack\'s name, as shown: "sac", "bidon".')),
};
export const Pack = named("Pack", PACK, Type.Object({ ...packFields, size: opt(PackSize) }));
export const PackInput = named("PackInput", PACK, input({ ...packFields, size: opt(PackSizeInput) }));

const SPEC = "One exact specification of a variant: its size, its power, its screen.";
const specFields = {
  key: Type.String({ pattern: "^[a-z][a-z0-9_]{0,39}$", description: 'Stable: "taille", "ecran_pouces".' }),
  label: displayText(40, 'As shown: "Taille".'),
  value: displayText(80, 'As shown: "M".'),
};
export const Spec = named("Spec", SPEC, Type.Object(specFields));
export const SpecInput = named("SpecInput", SPEC, input(specFields));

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

const PROPOSED = "A missing product as a shop describes it (M07).";
const proposedFields = {
  category_id: id(),
  product_name: displayText(80, '"Riz parfumé".'),
  brand: opt(displayText(60, "The brand, when it has one.")),
  grade: opt(displayText(60, "The grade, for a commodity.")),
};
export const ProposedVariant = named(
  "ProposedVariant",
  PROPOSED,
  Type.Object({ ...proposedFields, pack: Pack, specs: Type.Array(Spec) }),
);
export const ProposedVariantInput = named(
  "ProposedVariantInput",
  PROPOSED,
  input({ ...proposedFields, pack: PackInput, specs: Type.Array(SpecInput, { maxItems: 20 }) }),
);

export const CatalogProposalCreate = named(
  "CatalogProposalCreate",
  "Propose a missing product for review, from a branch (M07; T20: every merchant command names its branch).",
  input({
    branch_id: id(),
    proposed: ProposedVariantInput,
    photo_upload_ids: opt(
      Type.Array(id(), {
        maxItems: 4,
        uniqueItems: true,
        description: "Ready uploads with purpose `catalog_photo`, issued for this branch's merchant.",
      }),
    ),
    note: opt(noteText(500, "A note for the reviewer.")),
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
    photos: Type.Array(PublicPhoto, {
      description: "The shop's photos of it; empty shows the missing-photo state (FQ19).",
    }),
    status: CatalogProposalStatus,
    variant: opt(VariantRef),
    reason: opt(
      Type.String({
        description: "Studio's reason, with rejected only: a note on an accept or a match stays in Studio.",
      }),
    ),
    created_at: instant("When it was proposed."),
    decided_at: opt(instant("When Studio decided.")),
  }),
);

export const CatalogProposalPage = page(
  "CatalogProposalPage",
  "A page of a merchant's proposals, newest first.",
  CatalogProposal,
);

// Catalog v2, Studio's catalog as everyone reads it (cat §2, §3, §4; ADR-044; T64, T71). Only
// published versions are read here: a draft, a version in review, an operator, a rights record or
// an alias never reaches these schemas (cat §13.1). An entry is a family (a generic need, "Smart TV
// 43 pouces") or a variant (an exact item, or a generic saleable entry stating every attribute its
// category requires: FQ53); its id names one or the other.

const ATTRIBUTE_KEY = "^[a-z][a-z0-9_]{0,39}$";

export const ItemCondition = named(
  "ItemCondition",
  "New or used (spec §4). A used unit is never offered or reserved as new.",
  Type.Enum(["new", "used"]),
);

export const AttributeType = named(
  "AttributeType",
  "What an attribute's value is: one of the schema's choices, a number in the attribute's unit, or yes or no.",
  Type.Enum(["choice", "number", "boolean"]),
);

export const AttributeComparison = named(
  "AttributeComparison",
  "How a request's value is compared with an entry's (cat §3.1; ai §5.2): equal; at least (a larger screen satisfies); at most.",
  Type.Enum(["equal", "at_least", "at_most"]),
);

const choiceFields = {
  value: Type.String({ pattern: ATTRIBUTE_KEY, description: 'Stable: "full_hd".' }),
  label: displayText(60, 'As shown: "Full HD".'),
};
export const AttributeChoice = named(
  "AttributeChoice",
  "One allowed value of a choice attribute.",
  Type.Object(choiceFields),
);
export const AttributeChoiceInput = named(
  "AttributeChoiceInput",
  "One allowed value of a choice attribute.",
  input(choiceFields),
);

const CATALOG_ATTRIBUTE =
  "One attribute of a category's schema (cat §3.1): its French label, its type, whether a variant of the category must state it, its comparison rule, and whether the catalog's cards show it.";
const catalogAttributeFields = {
  key: Type.String({ pattern: ATTRIBUTE_KEY, description: 'Stable within the category: "ecran_pouces", "wifi".' }),
  label: displayText(60, 'As shown: "Écran".'),
  type: AttributeType,
  required: Type.Boolean({
    description:
      "A variant of this category must state it to be published; a family may require it of every request for it (cat §2.2).",
  }),
  comparison: AttributeComparison,
  on_card: Type.Boolean({ description: "The catalog's cards show it: the attributes that tell variants apart." }),
  unit: opt(displayText(16, 'With a number: its unit as shown, "pouces", "kg", "L".')),
};
export const CatalogAttribute = named(
  "CatalogAttribute",
  CATALOG_ATTRIBUTE,
  Type.Object({ ...catalogAttributeFields, choices: opt(Type.Array(AttributeChoice)) }),
);
export const CatalogAttributeInput = named(
  "CatalogAttributeInput",
  CATALOG_ATTRIBUTE,
  input({ ...catalogAttributeFields, choices: opt(Type.Array(AttributeChoiceInput, { minItems: 2, maxItems: 50 })) }),
);

// An attribute's value, told apart by its type, so that a number stays a number and a client
// reads each without guessing.
const valueFields = (type: "choice" | "number" | "boolean") => ({
  type: Type.Literal(type),
  key: Type.String({ pattern: ATTRIBUTE_KEY }),
  label: Type.String({ description: 'The schema\'s label: "Écran".' }),
  display: Type.String({ description: 'As shown: "43 pouces", "Oui", "Full HD".' }),
  on_card: Type.Boolean({ description: "The catalog's cards show it." }),
});
export const ChoiceValue = named(
  "ChoiceValue",
  "A choice attribute's value.",
  Type.Object({
    ...valueFields("choice"),
    value: Type.String({ pattern: ATTRIBUTE_KEY, description: 'A choice\'s `value`: "full_hd".' }),
  }),
);
export const NumberValue = named(
  "NumberValue",
  "A number attribute's value, in the attribute's unit.",
  Type.Object({ ...valueFields("number"), value: Type.Number({ description: "43, in pouces." }) }),
);
export const BooleanValue = named(
  "BooleanValue",
  "A yes-or-no attribute's value.",
  Type.Object({ ...valueFields("boolean"), value: Type.Boolean() }),
);
export const AttributeValue = tagged(
  "AttributeValue",
  'An attribute an entry states, with its label and its value as shown ("Écran", "43 pouces"), both written in Studio. An attribute an entry doesn\'t list is unstated, and an unstated value never satisfies a request\'s requirement (cat §8.1).',
  "type",
  [ChoiceValue, NumberValue, BooleanValue],
);

const inputKey = { key: Type.String({ pattern: ATTRIBUTE_KEY }) };
export const ChoiceValueInput = named(
  "ChoiceValueInput",
  "A choice attribute's value: one of the schema's choices.",
  input({ type: Type.Literal("choice"), ...inputKey, value: Type.String({ pattern: ATTRIBUTE_KEY }) }),
);
export const NumberValueInput = named(
  "NumberValueInput",
  "A number attribute's value, in the attribute's unit.",
  input({ type: Type.Literal("number"), ...inputKey, value: Type.Number() }),
);
export const BooleanValueInput = named(
  "BooleanValueInput",
  "A yes-or-no attribute's value.",
  input({ type: Type.Literal("boolean"), ...inputKey, value: Type.Boolean() }),
);
export const AttributeValueInput = tagged(
  "AttributeValueInput",
  "An attribute an entry states. Its type must be the schema's: another answers INVALID_REQUEST naming `attributes`.",
  "type",
  [ChoiceValueInput, NumberValueInput, BooleanValueInput],
);

export const CategorySchema = named(
  "CategorySchema",
  "A category's published attribute schema, in its current version (cat §3.1): what a variant states and a request may require. A published version never changes.",
  Type.Object({
    category_id: id(),
    version: Type.Integer({ minimum: 1, description: "The schema's published version." }),
    attributes: Type.Array(CatalogAttribute, { description: "In the order forms show them." }),
  }),
);

export const CatalogImageSize = named(
  "CatalogImageSize",
  "One square public derivative of an approved image (cat §4.2; FQ56).",
  Type.Object({
    width: Type.Enum([160, 320, 640, 1200], { description: "Its side, in pixels." }),
    url: Type.String({
      format: "uri",
      pattern: "^https://",
      description:
        "The public derivative, at a path versioned per image version (ADR-046), on the environment's storage host: the only one Studio's content security policy and the site's `img-src` name.",
    }),
  }),
);

export const CatalogImage = named(
  "CatalogImage",
  "A Studio-approved photograph of a catalog entry (T71): exact for the entry itself, representative for a family or a look-alike, labelled so. It shows the product, never the item a shop is selling: an offer's own photographs come apart. An entry without one shows the design system's labelled placeholder (FQ19, FQ56).",
  Type.Object({
    id: id(),
    kind: Type.Enum(["exact", "representative"]),
    alt_text: Type.String({ description: "Its French alternative text, written in Studio." }),
    sizes: Type.Array(CatalogImageSize, { minItems: 1, description: "Smallest first." }),
  }),
);

export const CatalogFamilyRef = named(
  "CatalogFamilyRef",
  "A catalog family, by id and title.",
  Type.Object({ id: id(), title: Type.String({ description: '"Smart TV 43 pouces".' }) }),
);

export const CatalogEntryKind = named(
  "CatalogEntryKind",
  "A family describes a need a buyer may accept from several variants; a variant is what a branch registers and sells (cat §2.1).",
  Type.Enum(["family", "variant"]),
);

const catalogCardFields = {
  id: id("The family's or the variant's id."),
  title: Type.String({ description: 'As shown: "Écranor 43EX1 · 43 pouces".' }),
  brand: opt(Type.String({ description: "A variant's brand; absent for a generic entry or a family." })),
  model: opt(Type.String({ description: "A variant's model reference." })),
  generic: opt(
    Type.Boolean({
      description:
        "With a variant: true for a generic saleable entry, unbranded goods stating every attribute their category requires (FQ53).",
    }),
  ),
  attributes: Type.Array(AttributeValue, { description: "The attributes it states, in the schema's order." }),
  image: opt(CatalogImage),
};

export const CatalogVariantSummary = named(
  "CatalogVariantSummary",
  "A published variant as a card shows it.",
  Type.Object(catalogCardFields),
);

export const CatalogEntry = named(
  "CatalogEntry",
  "A published catalog entry in its current version, or an archived one, which takes no new registration or request (cat §2.3). A request, an offer or a plan names it with its `version` and keeps its own snapshot (T64, T72).",
  Type.Object({
    ...catalogCardFields,
    kind: CatalogEntryKind,
    status: Type.Enum(["published", "archived"]),
    version: Type.Integer({ minimum: 1, description: "Its published version, which a snapshot names (T64)." }),
    category_id: id(),
    schema_version: Type.Integer({ minimum: 1, description: "The category schema's version its attributes follow." }),
    family: opt(CatalogFamilyRef),
    pack: opt(Pack),
    conditions: opt(
      Type.Array(ItemCondition, {
        minItems: 1,
        description: "With a variant: the conditions a branch may register it in and a request may ask for.",
      }),
    ),
    required_attribute_keys: opt(
      Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
        description: "With a family: the attributes every request for it states (cat §2.1).",
      }),
    ),
    variants: opt(
      Type.Array(CatalogVariantSummary, {
        description: "With a family, read alone (`getCatalogEntry`): its published variants, by title.",
      }),
    ),
  }),
);

export const CatalogEntryPage = page(
  "CatalogEntryPage",
  "A page of published entries: exact identifiers first, then aliases, then words, then by title (cat §3.3).",
  CatalogEntry,
);

export const ShopType = named(
  "ShopType",
  "A kind of shop and the catalog it browses (cat §2.1): a filter for choosing products, never a grant to see demand (T65).",
  Type.Object({
    id: id(),
    name: Type.String({ description: '"Électronique et télévision".' }),
    category_ids: Type.Array(id()),
    family_ids: Type.Array(id()),
  }),
);

export const ShopTypeList = named(
  "ShopTypeList",
  "Every shop type, by name.",
  Type.Object({ items: Type.Array(ShopType) }),
);

export const CatalogCountsRequest = named(
  "CatalogCountsRequest",
  "Ask how many branches registered each entry, in the buyer's permanent zones or in the active zones a request names.",
  input({
    entry_ids: Type.Array(id(), { minItems: 1, maxItems: 20, uniqueItems: true }),
    zone_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: 10,
        uniqueItems: true,
        description: "Active zones the request names; without them, the buyer's own zones (Mes zones).",
      }),
    ),
  }),
);

export const CatalogCount = named(
  "CatalogCount",
  "One entry's count.",
  Type.Object({
    entry_id: id(),
    registrations: count(
      "Branches whose shop, branch, zone and switches allow demand and that registered the entry (or, for a family, one of its variants), active and not marked unavailable. A count of registrations, never of stock, prices, quotes or plans (ai §7.3; T73), naming no branch.",
    ),
  }),
);

export const CatalogCounts = named(
  "CatalogCounts",
  "Registration counts, for the buyer choosing what to ask for (B05). Zero is answered as zero: nothing would reach a shop.",
  Type.Object({ items: Type.Array(CatalogCount), server_time: serverTime() }),
);
