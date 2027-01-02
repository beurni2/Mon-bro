// The shared catalog (spec §6, §9, §26; ux §08; M07, S02). A price is comparable only for an exact
// saleable variant: product, brand or grade, pack count and size. Guests can read it (T19).
import Type from "typebox";

import {
  BranchRef,
  count,
  cursor,
  displayText,
  id,
  input,
  instant,
  MOST_ZONES,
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

export const AttributeComparison = named(
  "AttributeComparison",
  "How a request's number is compared with an entry's (cat §3.1; ai §5.2): equal; at least (a larger screen satisfies); at most.",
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

// An attribute of a category's schema, told apart by its type: only a choice has choices, only a
// number a unit and an ordered comparison.
const attributeFields = (type: "choice" | "number" | "boolean") => ({
  type: Type.Literal(type),
  key: Type.String({ pattern: ATTRIBUTE_KEY, description: 'Stable within the category: "ecran_pouces", "wifi".' }),
  label: displayText(60, 'As shown: "Écran".'),
  required: Type.Boolean({
    description:
      "A variant of this category must state it to be published; a family may require it of every request for it (cat §2.2).",
  }),
  on_card: Type.Boolean({ description: "The catalog's cards show it: the attributes that tell variants apart." }),
});
const equalOnly = Type.Literal("equal", { description: "A request's value must be the entry's (cat §3.1)." });
const unit = () => opt(displayText(16, 'Its unit as shown: "pouces", "kg", "L".'));
export const ChoiceAttribute = named(
  "ChoiceAttribute",
  "A choice attribute: one of its listed values.",
  Type.Object({ ...attributeFields("choice"), comparison: equalOnly, choices: Type.Array(AttributeChoice) }),
);
export const NumberAttribute = named(
  "NumberAttribute",
  "A number attribute, in its unit.",
  Type.Object({ ...attributeFields("number"), comparison: AttributeComparison, unit: unit() }),
);
export const BooleanAttribute = named(
  "BooleanAttribute",
  "A yes-or-no attribute.",
  Type.Object({ ...attributeFields("boolean"), comparison: equalOnly }),
);
export const CatalogAttribute = tagged(
  "CatalogAttribute",
  "One attribute of a category's schema (cat §3.1): its French label, its type, whether a variant of the category must state it, its comparison rule, and whether the catalog's cards show it.",
  "type",
  [ChoiceAttribute, NumberAttribute, BooleanAttribute],
);
export const ChoiceAttributeInput = named(
  "ChoiceAttributeInput",
  "A choice attribute and its allowed values.",
  input({
    ...attributeFields("choice"),
    comparison: equalOnly,
    choices: Type.Array(AttributeChoiceInput, { minItems: 2, maxItems: 50 }),
  }),
);
export const NumberAttributeInput = named(
  "NumberAttributeInput",
  "A number attribute, in its unit.",
  input({ ...attributeFields("number"), comparison: AttributeComparison, unit: unit() }),
);
export const BooleanAttributeInput = named(
  "BooleanAttributeInput",
  "A yes-or-no attribute.",
  input({ ...attributeFields("boolean"), comparison: equalOnly }),
);
export const CatalogAttributeInput = tagged(
  "CatalogAttributeInput",
  "One attribute of a category's schema, as Studio writes it (cat §3.1). Two choices with one value answer INVALID_REQUEST naming `attributes`.",
  "type",
  [ChoiceAttributeInput, NumberAttributeInput, BooleanAttributeInput],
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
  "One square public derivative of an approved image, the whole picture on white (cat §4.2; FQ56).",
  Type.Object({
    width: Type.Enum([160, 320, 640, 1200], { description: "Its side, in pixels." }),
    url: Type.String({
      format: "uri",
      pattern: "^https://",
      description:
        "The public derivative, on the environment's storage host, the only one Studio's content security policy and the site's `img-src` name. Its path changes whenever the derivatives are made again (ADR-046's versioned URLs), never with a record's `version`.",
    }),
  }),
);

export const CatalogImage = named(
  "CatalogImage",
  "A Studio-approved photograph of a catalog entry (T71), which has one to five (ADR-084): exact for the entry itself, which bears no label, or representative for a family or a look-alike, labelled so (ADR-091). It shows the product, never the item a shop is selling: an offer's own photographs come apart. An entry without one shows the design system's labelled placeholder (FQ19, FQ56).",
  Type.Object({
    id: id(),
    kind: Type.Enum(["exact", "representative"]),
    alt_text: Type.String({ description: "Its French alternative text, written in Studio." }),
    width: opt(
      Type.Integer({
        minimum: 1,
        maximum: 4096,
        description:
          "The checked photograph's width, upright, in pixels, before its squares were made: with `height`, its shape. In each square of `sizes` the whole picture is centred on white, as large as fits inside a margin of a twentieth of the side, so a card can draw the picture without the white around it, to within a pixel or two. The two come together, or neither when they aren't known.",
      }),
    ),
    height: opt(
      Type.Integer({ minimum: 1, maximum: 4096, description: "Its height, upright, in pixels; see `width`." }),
    ),
    sizes: Type.Array(CatalogImageSize, { minItems: 1, description: "Smallest first." }),
  }),
);

export const CatalogFamilyRef = named(
  "CatalogFamilyRef",
  "A catalog family, by id and title.",
  Type.Object({ id: id(), title: Type.String({ description: '"Smart TV 43 pouces".' }) }),
);

export const CatalogVariantRef = named(
  "CatalogVariantRef",
  "With an archived variant Studio merged into another: the published variant it reads as now, which a new request names (cat §11.1).",
  Type.Object({ id: id(), title: Type.String({ description: '"Écranor 43EX1 · 43 pouces".' }) }),
);

export const CatalogEntryKind = named(
  "CatalogEntryKind",
  "A family describes a need a buyer may accept from several variants; a variant is what a branch registers and sells (cat §2.1).",
  Type.Enum(["family", "variant"]),
);

const cardFields = {
  id: id("The family's or the variant's id."),
  title: Type.String({ description: 'As shown: "Écranor 43EX1 · 43 pouces".' }),
  attributes: Type.Array(AttributeValue, { description: "The attributes it states, in the schema's order." }),
  image: opt(CatalogImage),
};
const variantCardFields = {
  ...cardFields,
  brand: opt(Type.String({ description: "The brand; absent for a generic entry." })),
  model: opt(
    Type.String({
      description: "The model reference; absent for a generic entry, and for branded goods that have none (FQ158).",
    }),
  ),
  grade: opt(Type.String({ description: 'A commodity\'s grade: "parfumé", "extra".' })),
  generic: Type.Boolean({
    description:
      "True for a generic saleable entry: unbranded goods stating every attribute their category requires (FQ53).",
  }),
  pack: Pack,
};

export const CatalogVariantSummary = named(
  "CatalogVariantSummary",
  "A variant as a card shows it: its identity, its pack and its distinguishing attributes.",
  Type.Object(variantCardFields),
);

export const CatalogEntryStatus = named(
  "CatalogEntryStatus",
  "published: open to registrations, requests and discovery; archived: takes no new registration or request, every reference kept (cat §2.3, §11.1).",
  Type.Enum(["published", "archived"]),
);

/** A product's photographs where it's read alone (ADR-084): `where` says which read, `main` where its main one is. */
export const productImages = (where: string, main: string) =>
  opt(
    Type.Array(CatalogImage, {
      minItems: 1,
      maxItems: 5,
      description: `${where} every photograph it shows, one to five, in Studio's order, the first the same as \`${main}\` (ADR-084). Absent when it shows none: the labelled placeholder.`,
    }),
  );

const entryFields = {
  images: productImages(
    "Read alone (`getCatalogEntry`) and in a publication's preview; every other card, in a list or not, has `image` alone:",
    "image",
  ),
  status: CatalogEntryStatus,
  version: Type.Integer({ minimum: 1, description: "Its published version, which a snapshot names (T64)." }),
  category_id: id(),
  schema_version: Type.Integer({ minimum: 1, description: "The category schema's version its attributes follow." }),
};

export const CatalogFamilyEntry = named(
  "CatalogFamilyEntry",
  "A published family: a need a buyer may accept from several variants (cat §2.1), never registered itself (FQ53).",
  Type.Object({
    kind: Type.Literal("family"),
    ...cardFields,
    ...entryFields,
    required_attribute_keys: Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
      description: "The attributes every request for it states (cat §2.1).",
    }),
    variants: opt(
      Type.Array(CatalogVariantSummary, {
        description: "Read alone (`getCatalogEntry`): its published variants, by title.",
      }),
    ),
  }),
);

export const CatalogVariantEntry = named(
  "CatalogVariantEntry",
  "A published variant: what a branch registers and sells (cat §2.1).",
  Type.Object({
    kind: Type.Literal("variant"),
    ...variantCardFields,
    ...entryFields,
    family: CatalogFamilyRef,
    conditions: Type.Array(ItemCondition, {
      minItems: 1,
      description: "The conditions a branch may register it in and a request may ask for.",
    }),
    merged_into: opt(CatalogVariantRef),
  }),
);

export const CatalogEntry = tagged(
  "CatalogEntry",
  "A published catalog entry in its current version, or an archived one (cat §2.3). A request, an offer or a plan names it with its `version` and keeps its own snapshot (T64, T72). Only published records reach it: a variant publishes only once its family has, and its family is named by that published family (CatalogCheckName `family`).",
  "kind",
  [CatalogFamilyEntry, CatalogVariantEntry],
);

export const CatalogEntryPage = named(
  "CatalogEntryPage",
  "A page of published entries: exact identifiers first, then every word's start, then the words' stems; within each, by title in French order, then id (cat §3.3, ADR-041).",
  Type.Object({
    items: Type.Array(CatalogEntry),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    total: count(
      'The published entries matching the query, counted at this read: a later page may count a few more or fewer if Studio publishes or archives in between. Paging stays by cursor (spec §28): "Page 2 sur 3" is the client\'s arithmetic from `limit` and `total`.',
    ),
  }),
);

export const CatalogBrand = named(
  "CatalogBrand",
  "A brand among the published variants matching a search's filters, with how many there are (M07 / Recherche's \"Marque\"). It names no shop, price or stock.",
  Type.Object({
    name: Type.String({
      description:
        'As most of its variants spell it: "Marque du Marché". Spellings that differ only by accents, case, punctuation or spacing ("Coca-Cola", "coca cola") are one brand, as `searchCatalog`\'s `brand` filter treats them; that filter takes this name.',
    }),
    entries: count(
      "The published variants of that brand matching the filters: what `searchCatalog` counts with this `brand`.",
    ),
  }),
);

export const CatalogBrandPage = page(
  "CatalogBrandPage",
  "The brands of the published variants matching the filters, by name, accents and case aside. A generic entry has none, so none is listed for it.",
  CatalogBrand,
);

export const ShopType = named(
  "ShopType",
  "A kind of shop and the catalog it browses (cat §2.1): a filter for choosing products, never a grant to see demand (T65).",
  Type.Object({
    id: id(),
    name: Type.String({ description: '"Électronique et télévision".' }),
    category_ids: Type.Array(id()),
    family_ids: Type.Array(id(), {
      description: "Its published families only: a draft family Studio added stays out.",
    }),
  }),
);

export const ShopTypeList = named(
  "ShopTypeList",
  "Every shop type, by name.",
  Type.Object({ items: Type.Array(ShopType) }),
);

export const CatalogCountsRequest = named(
  "CatalogCountsRequest",
  "Ask how many branches registered each entry, in the buyer's own zones (Mes zones) and any zones a request adds, counted together as a request's zones are (spec §28: extra zones).",
  input({
    entry_ids: Type.Array(id(), { minItems: 1, maxItems: 20, uniqueItems: true }),
    extra_zone_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: MOST_ZONES,
        uniqueItems: true,
        description: 'Active zones the request adds to Mes zones (B07: "Ajouter des zones à cette recherche").',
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
      "Branches whose shop, branch, zone and switches allow demand and that registered the entry (or, for a family, one of its variants), active and not marked unavailable. A count of registrations, never of stock, prices, quotes or plans (ai §7.3; T73), naming no branch. An id that names no published entry (unknown, a draft, archived) counts zero, the same whatever the reason (T7).",
    ),
  }),
);

export const CatalogCounts = named(
  "CatalogCounts",
  "Registration counts, for the buyer choosing what to ask for (B05). Zero is answered as zero: nothing would reach a shop.",
  Type.Object({ items: Type.Array(CatalogCount), server_time: serverTime() }),
);

// A shop's missing product (M07; cat §6; FQ54; slice 2d). Stage 1's proposal, kept (T59): its
// operations keep their paths and meanings, and slice 2d adds the condition, the reference, the
// category's attributes, the shop's consent, the exchanges with Studio, withdrawal and the
// registration the consent made. A draft stays on the phone (spec §4). A proposal grants nothing
// until a registration exists (T64, T65); its reference photos are private evidence, read through
// short-lived URLs, never an official image (T14, T71).
const PROPOSED = "A missing product as a shop describes it (M07).";
const proposedFields = {
  category_id: id(),
  product_name: displayText(80, '"Riz parfumé".'),
  brand: opt(displayText(60, "The brand, when it has one.")),
  grade: opt(displayText(60, "The grade, for a commodity.")),
  model: opt(displayText(60, "The model reference, when it has one (cat §6.1).")),
  gtin: opt(Type.String({ pattern: "^[0-9]{8,14}$", description: "The barcode, digits only, when it has one." })),
};
export const ProposedVariant = named(
  "ProposedVariant",
  PROPOSED,
  Type.Object({
    ...proposedFields,
    pack: Pack,
    specs: Type.Array(Spec),
    attributes: opt(
      Type.Array(AttributeValue, {
        description: "The category's attributes the shop stated, in its schema's order (slice 2d).",
      }),
    ),
  }),
);
export const ProposedVariantInput = named(
  "ProposedVariantInput",
  PROPOSED,
  input({
    ...proposedFields,
    pack: PackInput,
    specs: Type.Array(SpecInput, { maxItems: 20 }),
    attributes: opt(
      Type.Array(AttributeValueInput, {
        maxItems: 40,
        description:
          "The category's attributes the shop knows, each keyed by its latest published schema and checked as a draft's are; one the schema doesn't have, or a value it refuses, answers INVALID_REQUEST naming it.",
      }),
    ),
  }),
);

export const CatalogProposalCreate = named(
  "CatalogProposalCreate",
  "Propose a missing product for review, from a branch (M07; T20: every merchant command names its branch).",
  input({
    branch_id: id(),
    proposed: ProposedVariantInput,
    condition: opt(ItemCondition),
    register_if_approved: opt(
      Type.Literal(true, {
        description:
          'The shop\'s consent, "Enregistrer dans cette boutique si le produit est approuvé tel que décrit" (cat §6.2; FQ54): on approval, the product is registered at this branch in this condition, once, if everything still holds. Left out, nothing is registered on approval.',
      }),
    ),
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
  "submitted waits for Studio (cat §6.1's pending); needs_information waits for the shop's answer; accepted published it as a new variant (approved); matched pointed it at an existing one (merged); rejected says why; withdrawn the shop took it back. Accepted, matched, rejected and withdrawn are final: the product proposed again after one of them is a new proposal.",
  Type.Enum(["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"]),
);

export const CatalogProposalExchange = named(
  "CatalogProposalExchange",
  "Studio's request for information, or the shop's answer to it (cat §6.1). Never the operator or Studio's own note.",
  Type.Object({
    kind: Type.Enum(["request", "answer"]),
    message: Type.String({ description: "What Studio asked, as the shop reads it, or what the shop answered." }),
    corrected: opt(ProposedVariant),
    at: instant("When it was sent."),
  }),
);

export const CatalogProposalRegistered = named(
  "CatalogProposalRegistered",
  "The shop's consent registered the product at its branch, in the proposal's condition, in the decision's command (cat §6.2), or found it registered there already.",
  Type.Object({ outcome: Type.Literal("registered"), branch_product_id: id("The registration (Mes produits).") }),
);
export const CatalogProposalNotRegistered = named(
  "CatalogProposalNotRegistered",
  "Nothing was registered: the shop chooses in Mes produits (cat §6.2). The first term that failed: no consent given; Studio didn't find it the product described (FQ79); the variant doesn't allow the proposal's condition; or the consent's giver can no longer register at the branch.",
  Type.Object({
    outcome: Type.Literal("not_registered"),
    reason: Type.Enum(["no_consent", "not_as_described", "condition_not_allowed", "not_authorized"]),
  }),
);
export const CatalogProposalRegistration = tagged(
  "CatalogProposalRegistration",
  "What an approval or a match did at the branch, as the server found it after its locks: never assumed by a client.",
  "outcome",
  [CatalogProposalRegistered, CatalogProposalNotRegistered],
);

const SINCE_2D = "Always sent since slice 2d.";

export const CatalogProposal = named(
  "CatalogProposal",
  "A proposed product and Studio's decision, as the proposing merchant sees it (M07: track review). `proposed` stays as submitted; `current` is the product as the shop's latest answer corrected it, absent without a correction.",
  Type.Object({
    id: id(),
    branch: BranchRef,
    proposed: ProposedVariant,
    photos: Type.Array(PublicPhoto, {
      description:
        "The shop's reference photos, through short-lived URLs; empty shows the missing-photo state (FQ19). Private evidence, never an official image (T71).",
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
    version: opt(version(`Send it back in \`If-Match\` to answer or withdraw. ${SINCE_2D}`)),
    condition: opt(ItemCondition),
    consented_at: opt(instant("When the shop consented to its registration on approval; absent without consent.")),
    exchanges: opt(
      Type.Array(CatalogProposalExchange, {
        description: `Studio's requests and the shop's answers, oldest first. ${SINCE_2D}`,
      }),
    ),
    current: opt(ProposedVariant),
    registration: opt(CatalogProposalRegistration),
  }),
);

export const CatalogProposalPage = page(
  "CatalogProposalPage",
  "A page of a merchant's proposals, newest first.",
  CatalogProposal,
);

export const CatalogProposalAnswer = named(
  "CatalogProposalAnswer",
  "The shop's answer to Studio's request for information (cat §6.1): a message, and the product described again, corrected, when Studio asked for it. The original stays as submitted, and so do the category (another `category_id` answers INVALID_REQUEST naming `proposed.category_id`) and the condition: goods in another category or condition are another proposal.",
  input({
    branch_id: id(
      "The branch the proposal came from (T20: every merchant command names its branch); another answers NOT_FOUND, as a proposal that isn't there.",
    ),
    message: noteText(500, "The answer, as Studio reads it."),
    proposed: opt(ProposedVariantInput),
    photo_upload_ids: opt(
      Type.Array(id(), {
        maxItems: 4,
        uniqueItems: true,
        description:
          "More reference photos, within the proposal's four: ready `catalog_photo` uploads of this merchant.",
      }),
    ),
  }),
);

export const CatalogProposalWithdrawal = named(
  "CatalogProposalWithdrawal",
  "The shop takes back its proposal (cat §6.1), from the branch it came from.",
  input({
    branch_id: id(
      "The branch the proposal came from (T20: every merchant command names its branch); another answers NOT_FOUND, as a proposal that isn't there.",
    ),
  }),
);

// A buyer's product the catalog lacks (B06, B08; cat §6.3; FQ55; slice 2d's second part). Private to
// its buyer and Studio: no shop reads it, through any route, count or event, and it carries no
// budget, zone, phone or photo. Once Studio resolves it to a published entry, the buyer checks it and
// publishes their own request (T64): nothing is published for them.
const SUGGESTED = "A product as a buyer describes it (B06).";
const suggestedFields = {
  category_id: opt(id("The category, when the buyer knows it.")),
  product_name: displayText(80, '"Ventilateur sur pied".'),
  brand: opt(displayText(60, "The brand, when the buyer knows it.")),
  details: opt(
    noteText(
      500,
      "What else the buyer knows about it: sizes, compatible models, a reference. Never an email address or a messaging link (FQ80).",
    ),
  ),
};

const suggestedInput = {
  ...suggestedFields,
  attributes: opt(
    Type.Array(AttributeValueInput, {
      maxItems: 40,
      description: "With `category_id` only: the attributes the buyer knows, keyed by its latest published schema.",
    }),
  ),
};

export const SuggestionFeature = named(
  "SuggestionFeature",
  "The feature the buyer suggested it from, when it isn't Trouve-moi ça: daily_prices, from Le Prix du Jour, where they want its price compared (FQ68); buying_plans, while starting a Plan d'achat (B32). Absent for Trouve-moi ça, so each feature's page speaks of its own (T66).",
  Type.Enum(["daily_prices", "buying_plans"]),
);

export const CatalogSuggestionCreate = named(
  "CatalogSuggestionCreate",
  `${SUGGESTED} Text that holds an email address or a messaging link answers INVALID_REQUEST naming its field. A phone number is the buyer's to keep or remove after the app's warning (T14), kept as written, since sizes, compatibility lists and barcodes read as numbers (FQ80).`,
  input({ ...suggestedInput, feature: opt(SuggestionFeature) }),
);

export const CatalogSuggestionStatus = named(
  "CatalogSuggestionStatus",
  "submitted waits for Studio; needs_information waits for the buyer's answer; resolved names the published entry; rejected says why. Resolved and rejected are final.",
  Type.Enum(["submitted", "needs_information", "resolved", "rejected"]),
);

export const CatalogSuggestionDescription = named(
  "CatalogSuggestionDescription",
  SUGGESTED,
  Type.Object({
    category_id: opt(id()),
    product_name: Type.String(),
    brand: opt(Type.String()),
    details: opt(Type.String()),
    attributes: opt(Type.Array(AttributeValue, { description: "In its category's schema order." })),
  }),
);

export const CatalogSuggestionExchange = named(
  "CatalogSuggestionExchange",
  "Studio's request for information, or the buyer's answer to it, with the product described again when the answer corrected it. Never the operator or Studio's own note.",
  Type.Object({
    kind: Type.Enum(["request", "answer"]),
    message: Type.String({ description: "What Studio asked, as the buyer reads it, or what the buyer answered." }),
    corrected: opt(CatalogSuggestionDescription),
    at: instant("When it was sent."),
  }),
);

export const CatalogSuggestion = named(
  "CatalogSuggestion",
  "The buyer's suggestion, as its buyer reads it (B06, B08): `suggested` as sent, `current` after their latest correction.",
  Type.Object({
    id: id(),
    suggested: CatalogSuggestionDescription,
    current: opt(CatalogSuggestionDescription),
    feature: opt(SuggestionFeature),
    status: CatalogSuggestionStatus,
    exchanges: Type.Array(CatalogSuggestionExchange, { description: "Oldest first." }),
    entry: opt(CatalogEntry),
    reason: opt(Type.String({ description: "Studio's reason, with rejected only." })),
    version: version("Send it back in `If-Match` to answer."),
    created_at: instant("When it was sent."),
    decided_at: opt(instant("When Studio resolved or rejected it.")),
  }),
);

export const CatalogSuggestionPage = page(
  "CatalogSuggestionPage",
  "A page of the buyer's suggestions, newest first.",
  CatalogSuggestion,
);

export const CatalogSuggestionCorrection = named(
  "CatalogSuggestionCorrection",
  `${SUGGESTED} Described again, whole: the feature it was suggested from stays.`,
  input(suggestedInput),
);

export const CatalogSuggestionAnswer = named(
  "CatalogSuggestionAnswer",
  "The buyer's answer to Studio's request for information: a message, and the product described again when Studio asked for it. An email address or a messaging link answers INVALID_REQUEST, as in a suggestion (FQ80).",
  input({
    message: noteText(500, "The answer, as Studio reads it. Never an email address or a messaging link (FQ80)."),
    suggested: opt(CatalogSuggestionCorrection),
  }),
);
