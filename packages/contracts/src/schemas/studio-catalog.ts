// Studio's catalog (S02; cat §2, §3, §4; ADR-044, ADR-046; T64, T71): categories and their
// attribute schemas, shop types, families and variants in immutable versions, the checks before
// publishing, archiving, and the photo library. Every operation here is Studio admin's alone, until
// S14 grants a narrower permission (cat §13.1; docs/TECH-DESIGN.md section 9). A draft, a version in
// review, an alias, an operator and a rights record reach only these schemas, never a public one.
import Type from "typebox";

import { count, displayText, id, input, instant, noteText, page, serverTime, VariantRef, version } from "../common.ts";
import { CatalogCheckName } from "../errors.ts";
import { named, opt, tagged } from "../registry.ts";
import {
  AttributeValue,
  AttributeValueInput,
  CatalogAttribute,
  CatalogAttributeInput,
  CatalogEntry,
  CatalogEntryKind,
  CatalogFamilyRef,
  CatalogImageSize,
  Category,
  ItemCondition,
  Pack,
  PackInput,
} from "./catalog.ts";
import { Operator } from "./studio.ts";
import { UploadTicket } from "./uploads.ts";

const ATTRIBUTE_KEY = "^[a-z][a-z0-9_]{0,39}$";
const reason = (description = "The operator's reason, kept in the audit trail (spec §19).") =>
  noteText(500, description);
const previewId = () =>
  id(
    "From the preview, by the operator who made it: the change applies exactly what was previewed. Another operator's preview answers NOT_FOUND.",
  );
const versionNumber = (description: string) => Type.Integer({ minimum: 1, description });

// Categories and their schemas.

export const CategorySchemaVersion = named(
  "CategorySchemaVersion",
  "One version of a category's attribute schema: a draft until published, then never changed (cat §3.1).",
  Type.Object({
    number: versionNumber("The schema version's number."),
    state: Type.Enum(["draft", "published"]),
    attributes: Type.Array(CatalogAttribute),
    saved_at: instant("When it was last saved."),
    saved_by: Operator,
    published_at: opt(instant("When it was published.")),
    published_by: opt(Operator),
  }),
);

export const StudioCategory = named(
  "StudioCategory",
  "A category as Studio manages it: its place in the hierarchy, its published schema and the draft of the next.",
  Type.Object({
    id: id(),
    name: Type.String(),
    parent_id: opt(id("The parent category, for a subcategory.")),
    depth: Type.Integer({ minimum: 1, maximum: 3, description: "1 for a top category; at most 3." }),
    schema: opt(CategorySchemaVersion),
    draft_schema: opt(CategorySchemaVersion),
    entries: count("Published and draft entries in it."),
    version: version(),
    updated_at: instant("When it last changed."),
  }),
);

export const StudioCategoryList = named(
  "StudioCategoryList",
  "Every category, parents before their children, then by name.",
  Type.Object({ items: Type.Array(StudioCategory) }),
);

export const StudioCategoryCreate = named(
  "StudioCategoryCreate",
  "A new category, under a parent at most two deep. Its schema starts empty, as a draft.",
  input({ name: displayText(60, '"Téléviseurs".'), parent_id: opt(id("The parent category.")) }),
);

export const CategorySchemaDraft = named(
  "CategorySchemaDraft",
  "The next version of a category's schema, saved as its draft. A key published before keeps its type and choices' values: a different meaning is a new key.",
  input({ attributes: Type.Array(CatalogAttributeInput, { maxItems: 40 }) }),
);

export const CategorySchemaPublication = named(
  "CategorySchemaPublication",
  "Publish the category's draft schema, as read.",
  input({ draft_number: versionNumber("The draft's number, as read."), reason: opt(reason()) }),
);

// Shop types.

const shopTypeFields = {
  name: displayText(60, '"Électronique et télévision".'),
  category_ids: Type.Array(id(), { maxItems: 30, uniqueItems: true }),
  family_ids: Type.Array(id(), { maxItems: 200, uniqueItems: true }),
};

export const StudioShopType = named(
  "StudioShopType",
  "A shop type as Studio manages it: navigation only, never eligibility (cat §2.1; T65).",
  Type.Object({
    id: id(),
    name: Type.String(),
    category_ids: Type.Array(id()),
    family_ids: Type.Array(id()),
    version: version(),
    updated_at: instant("When it last changed."),
  }),
);

export const StudioShopTypeList = named(
  "StudioShopTypeList",
  "Every shop type, by name.",
  Type.Object({ items: Type.Array(StudioShopType) }),
);

export const ShopTypeCreate = named("ShopTypeCreate", "A new shop type.", input(shopTypeFields));

export const ShopTypeChange = named(
  "ShopTypeChange",
  "Change a shop type: the fields given replace the old ones.",
  input(
    {
      name: opt(shopTypeFields.name),
      category_ids: opt(shopTypeFields.category_ids),
      family_ids: opt(shopTypeFields.family_ids),
    },
    { minProperties: 1 },
  ),
);

export const ShopTypePreview = named(
  "ShopTypePreview",
  "What a merchant choosing this shop type would browse in Mes produits (cat §3.1): its categories and how many published entries they hold. It registers nothing.",
  Type.Object({
    shop_type: StudioShopType,
    categories: Type.Array(Category),
    families: count("Published families it shows."),
    variants: count("Published variants it shows."),
    server_time: serverTime(),
  }),
);

// Entries and their versions.

export const CatalogState = named(
  "CatalogState",
  "An entry's lifecycle (cat §2.3): draft until first published; review, a draft marked ready; published, open to registrations and discovery; archived, no new activity, every reference kept (cat §11.1).",
  Type.Enum(["draft", "review", "published", "archived"]),
);

export const StudioCatalogImageRef = named(
  "StudioCatalogImageRef",
  "The image a version shows, by id, with its classification.",
  Type.Object({ id: id(), kind: Type.Enum(["exact", "representative"]) }),
);

export const StudioCatalogVersion = named(
  "StudioCatalogVersion",
  "One immutable version of an entry's searchable content and image (cat §11; T64). A published version never changes; a draft changes only by being saved again.",
  Type.Object({
    number: versionNumber("The version's number."),
    title: Type.String(),
    brand: opt(Type.String()),
    model: opt(Type.String()),
    grade: opt(Type.String()),
    gtin: opt(
      Type.String({ description: "A barcode, once verified: never enough alone to prove identity (cat §3.3)." }),
    ),
    pack: opt(Pack),
    generic: opt(Type.Boolean()),
    attributes: Type.Array(AttributeValue),
    required_attribute_keys: opt(Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }))),
    conditions: opt(Type.Array(ItemCondition)),
    aliases: Type.Array(Type.String(), { description: "Approved spellings and synonyms, Studio's only (T64)." }),
    image: opt(StudioCatalogImageRef),
    placeholder: opt(
      Type.Boolean({
        description:
          "On `dev` only: the design system's labelled placeholder approved as representative, marked synthetic (FQ56).",
      }),
    ),
    schema_version: versionNumber("The category schema's version it follows."),
    ready_for_review: Type.Boolean(),
    saved_at: instant("When it was saved."),
    saved_by: Operator,
    published_at: opt(instant("When it was published.")),
    published_by: opt(Operator),
  }),
);

export const StudioCatalogEntry = named(
  "StudioCatalogEntry",
  "A family or a variant as Studio manages it: its published version, the draft of the next, and its state.",
  Type.Object({
    id: id(),
    kind: CatalogEntryKind,
    state: CatalogState,
    category_id: id(),
    family: opt(CatalogFamilyRef),
    published: opt(StudioCatalogVersion),
    draft: opt(StudioCatalogVersion),
    merged_into: opt(VariantRef),
    equivalence_key: opt(
      Type.String({ description: "A variant's comparison identity for Le Prix du Jour; never changes once made." }),
    ),
    registrations: count("Active branch registrations of it (or, for a family, of its variants)."),
    version: version(),
    created_at: instant("When it was created."),
    updated_at: instant("When it last changed."),
    archived_at: opt(instant("When it was archived.")),
  }),
);

export const StudioCatalogPage = page("StudioCatalogPage", "A page of entries, by title, then id.", StudioCatalogEntry);

export const StudioCatalogEntryRef = named(
  "StudioCatalogEntryRef",
  "An entry, by id, kind and title.",
  Type.Object({ id: id(), kind: CatalogEntryKind, title: Type.String() }),
);

const aliases = () =>
  Type.Array(displayText(80, 'A spelling buyers use: "télé 43".'), { maxItems: 30, uniqueItems: true });
const imageChoice = {
  image_id: opt(id("An approved image of the photo library.")),
  use_placeholder: opt(
    Type.Literal(true, {
      description:
        "On `dev` only, instead of an image: the labelled placeholder, approved as representative and marked synthetic (FQ56). `prod` refuses it.",
    }),
  ),
};

export const CatalogFamilyCreate = named(
  "CatalogFamilyCreate",
  "A new family, as a draft: a generic need that variants may satisfy (cat §2.1). Never registrable itself (FQ53).",
  input({
    category_id: id(),
    title: displayText(80, '"Smart TV 43 pouces".'),
    required_attribute_keys: opt(
      Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
        maxItems: 20,
        uniqueItems: true,
        description: "Attributes of the category's schema that every request for the family states.",
      }),
    ),
    aliases: opt(aliases()),
    ...imageChoice,
  }),
);

const gtin = () => Type.String({ pattern: "^[0-9]{8,14}$", description: "A barcode, digits only." });

export const CatalogVariantCreate = named(
  "CatalogVariantCreate",
  "A new variant, as a draft, in a family: exact (a brand and a model), or generic, stating every attribute its category requires (FQ53). A materially different model, pack or specification is another variant, never an edit (T64; CAT-07).",
  input({
    family_id: id(),
    title: displayText(120, '"Écranor 43EX1 · 43 pouces".'),
    brand: opt(displayText(60, "The brand.")),
    model: opt(displayText(60, "The model reference.")),
    grade: opt(displayText(60, "The grade, for a commodity.")),
    gtin: opt(gtin()),
    generic: Type.Boolean({ description: "True for a generic saleable entry (FQ53)." }),
    pack: PackInput,
    attributes: Type.Array(AttributeValueInput, { maxItems: 40 }),
    conditions: Type.Array(ItemCondition, { minItems: 1, maxItems: 2, uniqueItems: true }),
    aliases: opt(aliases()),
    ...imageChoice,
  }),
);

export const CatalogVersionChange = named(
  "CatalogVersionChange",
  "Save the entry's next version as its draft: the fields given replace the current version's. Spelling, aliases, the image, a verified barcode and an attribute the entry left unstated may change; an attribute it stated, its pack, brand or model may not, and answer MATERIAL_CHANGE naming the field (T64; cat §8.2: a television's Wi-Fi, once verified).",
  input(
    {
      title: opt(displayText(120, "The title, corrected.")),
      gtin: opt(gtin()),
      attributes: opt(
        Type.Array(AttributeValueInput, {
          maxItems: 40,
          description: "Every attribute the entry states: the current ones unchanged, with any newly stated.",
        }),
      ),
      required_attribute_keys: opt(
        Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), { maxItems: 20, uniqueItems: true }),
      ),
      conditions: opt(Type.Array(ItemCondition, { minItems: 1, maxItems: 2, uniqueItems: true })),
      aliases: opt(aliases()),
      ...imageChoice,
      ready_for_review: opt(Type.Boolean({ description: "Mark the draft ready for review, or back to draft." })),
    },
    { minProperties: 1 },
  ),
);

export const CatalogCheck = named(
  "CatalogCheck",
  "One check's result.",
  Type.Object({ check: CatalogCheckName, passed: Type.Boolean() }),
);

export const CatalogPublishPreview = named(
  "CatalogPublishPreview",
  "What publishing the draft would do (cat §3.2): each check, the probable duplicates by exact attributes, and the public card exactly as buyers and shops will read it, for the mobile preview. The exact lookup waits for no index job.",
  Type.Object({
    entry_id: id(),
    draft_number: versionNumber("The draft checked."),
    checks: Type.Array(CatalogCheck),
    publishable: Type.Boolean({ description: "Every check passed." }),
    duplicates: Type.Array(StudioCatalogEntryRef, {
      description:
        "Published entries with the same exact attributes. Publishing names each as not a duplicate, or Studio merges instead.",
    }),
    card: CatalogEntry,
    server_time: serverTime(),
  }),
);

export const CatalogPublication = named(
  "CatalogPublication",
  "Publish the entry's draft, as previewed.",
  input({
    draft_number: versionNumber("The draft's number, as read."),
    not_duplicate_ids: opt(
      Type.Array(id(), {
        maxItems: 20,
        uniqueItems: true,
        description: "The probable duplicates the operator checked and found different.",
      }),
    ),
    reason: opt(reason()),
  }),
);

export const CatalogArchivePreviewRequest = named(
  "CatalogArchivePreviewRequest",
  "Preview archiving a published entry.",
  input({ entry_id: id() }),
);

export const CatalogArchivePreview = named(
  "CatalogArchivePreview",
  "What archiving would touch, counted now (cat §2.3). Counts only: never a request's details (T8). An archive stops new registrations and requests at once; every snapshot that names the entry stays as agreed (T72).",
  Type.Object({
    preview_id: previewId(),
    entry: StudioCatalogEntryRef,
    affected: Type.Object({
      variants: count("With a family: its published variants, which stay published but leave the family's browse."),
      registrations: count("Active registrations that stop granting demand."),
      open_requests: count("Open requests that name it, which keep their snapshot."),
      open_offers: count("Open offers that name it."),
    }),
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const CatalogArchive = named(
  "CatalogArchive",
  "An archive made: audited, with its reason.",
  Type.Object({
    id: id(),
    entry: StudioCatalogEntryRef,
    reason: Type.String(),
    by: Operator,
    archived_at: instant("When it took effect."),
  }),
);

// The photo library (ADR-046).

export const CatalogImageContentType = named(
  "CatalogImageContentType",
  "The file types a catalog photograph may arrive as (cat §4.2): the worker checks the actual type.",
  Type.Enum(["image/jpeg", "image/png", "image/webp"]),
);

export const CatalogImageUploadRequest = named(
  "CatalogImageUploadRequest",
  "Ask for a signed upload URL for a catalog photograph, Studio's own upload.",
  input({
    content_type: CatalogImageContentType,
    byte_size: Type.Integer({ minimum: 1, maximum: 10_000_000, description: "The file's exact size: at most 10 MB." }),
  }),
);

export const CatalogImageUpload = named(
  "CatalogImageUpload",
  "The new image's id, and where to put its file. The image waits in the library while the worker checks it.",
  Type.Object({ image_id: id(), upload: UploadTicket }),
);

export const CatalogImageState = named(
  "CatalogImageState",
  "uploading until the file arrives; checking while the worker verifies its type, dimensions and content and strips its metadata; to_review once checked; refused when the worker refused it; approved, its derivatives public; rejected by Studio; revoked after approval, its derivatives withdrawn (ADR-046).",
  Type.Enum(["uploading", "checking", "to_review", "refused", "approved", "rejected", "revoked"]),
);

export const RightsBasis = named(
  "RightsBasis",
  "Why Mon Bro may show the image (cat §4.1): the founder's own photograph, a licence, or the rights holder's permission. Scraped images are never allowed.",
  Type.Enum(["owned", "licensed", "permission"]),
);

export const StudioCatalogImage = named(
  "StudioCatalogImage",
  "An image of the photo library, with its record (ADR-046): checksum, rights basis and source, uploader, approver and time, exact or representative, French alt text and version.",
  Type.Object({
    id: id(),
    state: CatalogImageState,
    content_type: CatalogImageContentType,
    width: opt(Type.Integer({ minimum: 1, description: "Once checked." })),
    height: opt(Type.Integer({ minimum: 1, description: "Once checked." })),
    checksum: opt(Type.String({ pattern: "^[0-9a-f]{64}$", description: "SHA-256 of the checked original." })),
    refusal: opt(Type.Enum(["type", "size", "dimensions", "unreadable"], { description: "With refused: why." })),
    kind: opt(Type.Enum(["exact", "representative"])),
    rights_basis: opt(RightsBasis),
    source: opt(Type.String({ description: "Where it comes from, as recorded at approval." })),
    alt_text: opt(Type.String()),
    sizes: opt(Type.Array(CatalogImageSize, { description: "With approved: its public derivatives." })),
    used_by: Type.Array(StudioCatalogEntryRef, {
      description: "The entries whose published version or draft shows it (CAT-05: one entry, one image).",
    }),
    reason: opt(Type.String({ description: "With rejected or revoked: the operator's reason." })),
    uploaded_by: Operator,
    uploaded_at: instant("When the upload was asked for."),
    decided_by: opt(Operator),
    decided_at: opt(instant("When it was approved, rejected or revoked.")),
    version: version(),
  }),
);

export const StudioCatalogImagePage = page(
  "StudioCatalogImagePage",
  "A page of the photo library, newest first.",
  StudioCatalogImage,
);

export const ImageReadUrl = named(
  "ImageReadUrl",
  "A short-lived URL to look at one checked original, for this operator (T14). Anyone holding it could open it until it expires, so it's never logged, stored or shared.",
  Type.Object({
    url: Type.String({ format: "uri", pattern: "^https://", description: "Works until `expires_at`." }),
    expires_at: instant("When it stops working: minutes, not hours."),
    server_time: serverTime(),
  }),
);

export const CatalogImageApprove = named(
  "CatalogImageApprove",
  "Approve the image, recording why Mon Bro may show it and what it shows (cat §4.1, §4.2): it must show the right product, uncropped, with no overlay, contact number or misleading brand.",
  input({
    outcome: Type.Literal("approve"),
    kind: Type.Enum(["exact", "representative"]),
    rights_basis: RightsBasis,
    source: noteText(200, "Where it comes from: who took it, or the licence."),
    alt_text: displayText(160, '"Téléviseur Écranor 43EX1, vu de face".'),
    identity_checked: Type.Literal(true, { description: "The operator checked it shows the entry's identity." }),
    reason: opt(reason()),
  }),
);

export const CatalogImageReject = named(
  "CatalogImageReject",
  "Reject the image, saying why.",
  input({ outcome: Type.Literal("reject"), reason: reason() }),
);

export const CatalogImageDecision = tagged("CatalogImageDecision", "Studio's decision on a checked image.", "outcome", [
  CatalogImageApprove,
  CatalogImageReject,
]);

export const CatalogImageRevoke = named(
  "CatalogImageRevoke",
  "Revoke an approved image, for its rights or its accuracy (cat §4.3).",
  input({ reason: reason() }),
);

export const CatalogImageReplacement = named(
  "CatalogImageReplacement",
  "What one entry that showed the image shows now.",
  Type.Object({
    entry: StudioCatalogEntryRef,
    now_shows: Type.Enum(["image", "placeholder"], {
      description: "Another approved image of it, or the labelled placeholder.",
    }),
    image_id: opt(id("With image: the one it shows now.")),
  }),
);

export const CatalogImageRevocation = named(
  "CatalogImageRevocation",
  "A revocation made (ADR-046): the API stopped naming the image's derivatives at once, every entry that showed it moved to another approved image or the placeholder, and agreed snapshots keep their identity (T72). The worker then removes the public derivatives; a copy a cache or a chat app already fetched can't be recalled.",
  Type.Object({
    image: StudioCatalogImage,
    entries: Type.Array(CatalogImageReplacement),
    revoked_at: instant("When it took effect."),
    server_time: serverTime(),
  }),
);
