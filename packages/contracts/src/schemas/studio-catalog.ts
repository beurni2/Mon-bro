// Studio's catalog (S02; cat §2, §3, §4; ADR-044, ADR-046; T64, T71): categories and their
// attribute schemas, shop types, families and variants in immutable versions, the checks before
// publishing, archiving, and the photo library. Every operation here is Studio admin's alone, until
// S14 grants a narrower permission (cat §13.1; docs/TECH-DESIGN.md section 9). A draft, a version in
// review, an alias, an operator and a rights record reach only these schemas, never a public one.
import Type from "typebox";

import {
  BranchRef,
  count,
  displayText,
  id,
  input,
  instant,
  MerchantRef,
  noteText,
  page,
  serverTime,
  VariantRef,
  version,
} from "../common.ts";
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
  CatalogProposalStatus,
  CatalogSuggestionDescription,
  CatalogSuggestionStatus,
  Category,
  ItemCondition,
  Pack,
  PackInput,
  SuggestionFeature,
} from "./catalog.ts";
import { DailyPackUse, StudioDailyPack } from "./prices.ts";
import { Operator, StudioSubmissionRef } from "./studio.ts";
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
  "One version of a category's attribute schema: a draft until published, then never changed (cat §3.1). `saved_by` and `published_by` are absent on a version made from Stage 1's specs when the catalog was carried over (ADR-044), which no operator saved.",
  Type.Object({
    number: versionNumber("The schema version's number."),
    state: Type.Enum(["draft", "published"]),
    attributes: Type.Array(CatalogAttribute),
    saved_at: instant("When it was last saved."),
    saved_by: opt(Operator),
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
    families: Type.Array(CatalogFamilyRef, {
      description:
        "Its families, by name, each with Studio's current title: its draft's, else its latest published one. A write names them by `family_ids`.",
    }),
    version: version(),
    updated_at: instant("When it last changed."),
  }),
);

export const StudioShopTypeList = named(
  "StudioShopTypeList",
  "Every shop type, by name.",
  Type.Object({ items: Type.Array(StudioShopType) }),
);

export const ShopTypeCreate = named(
  "ShopTypeCreate",
  "A new shop type.",
  input({ ...shopTypeFields, reason: opt(reason()) }),
);

export const ShopTypeChange = named(
  "ShopTypeChange",
  "Change a shop type: the fields given replace the old ones. A reason alone changes nothing: a change names its name, categories or families too.",
  Type.Object(
    {
      name: opt(shopTypeFields.name),
      category_ids: opt(shopTypeFields.category_ids),
      family_ids: opt(shopTypeFields.family_ids),
      reason: opt(reason()),
    },
    {
      additionalProperties: false,
      anyOf: [{ required: ["name"] }, { required: ["category_ids"] }, { required: ["family_ids"] }],
    },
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
  "An image a version names or shows, by id, with its classification.",
  Type.Object({ id: id(), kind: Type.Enum(["exact", "representative"]) }),
);

export const StudioCatalogVersion = named(
  "StudioCatalogVersion",
  "One immutable version of an entry's searchable content and image (cat §11; T64). A published version never changes; a draft changes only by being saved again. `saved_by` and `published_by` are absent on a version made from Stage 1's catalog when it was carried over (ADR-044), which no operator saved.",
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
    images: opt(
      Type.Array(StudioCatalogImageRef, {
        minItems: 1,
        maxItems: 5,
        description:
          "The images it shows now, one to five, in the order buyers see them (ADR-084): each one it names, or the replacement a revocation named in its place; one withdrawn with none is gone, though `image` still names it (T64). It's the list to edit and send back as `image_ids`. One whose derivatives aren't made yet is in it, and buyers see it once they are; the first they see is the main one. A draft that still names one withdrawn fails the check `image` until it's saved again, which keeps those it shows. Absent when it shows none.",
      }),
    ),
    placeholder: opt(
      Type.Boolean({
        description:
          "On `dev` only: the design system's labelled placeholder approved as representative, marked synthetic (FQ56).",
      }),
    ),
    schema_version: versionNumber("The category schema's version it follows."),
    ready_for_review: Type.Boolean(),
    saved_at: instant("When it was saved."),
    saved_by: opt(Operator),
    published_at: opt(instant("When it was published.")),
    published_by: opt(Operator),
  }),
);

export const StudioIndexStatus = named(
  "StudioIndexStatus",
  "Whether retrieval finds the entry's published version by meaning (ADR-048; cat §3.2, §11.2): current, indexed; pending, its job waits or runs; failed, its job failed, until retried; suspended, while inference is stopped. Exact and keyword search find it whatever this says (cat §3.3).",
  Type.Enum(["current", "pending", "failed", "suspended"]),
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
    registrations: count(
      "Branch registrations of it in state active (or, for a family, of its variants), an archived variant's too, which grant nothing and only a removal changes.",
    ),
    version: version(),
    created_at: instant("When it was created."),
    updated_at: instant("When it last changed."),
    archived_at: opt(instant("When it was archived.")),
    index_status: opt(StudioIndexStatus),
    daily_pack: opt(StudioDailyPack),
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
export const CatalogLibraryImage = named(
  "CatalogLibraryImage",
  "An approved image of the photo library: a representative one, or an exact one on its own variant only. Another answers INVALID_REQUEST naming `image`.",
  input({ source: Type.Literal("library"), image_id: id() }),
);
export const CatalogPlaceholderImage = named(
  "CatalogPlaceholderImage",
  "On `dev` only, instead of an image: the labelled placeholder, approved as representative and marked synthetic (FQ56). Outside `dev` it answers INVALID_REQUEST naming `image`.",
  input({ source: Type.Literal("placeholder") }),
);
export const CatalogImageChoice = tagged(
  "CatalogImageChoice",
  "The image a version shows, alone: one of the library's, or `dev`'s placeholder.",
  "source",
  [CatalogLibraryImage, CatalogPlaceholderImage],
);
const imageChoice = { image: opt(CatalogImageChoice) };

export const CatalogFamilyCreate = named(
  "CatalogFamilyCreate",
  "A new family, as a draft: a generic need that variants may satisfy (cat §2.1). Never registrable itself (FQ53).",
  input({
    category_id: id(),
    title: displayText(80, '"Smart TV 43 pouces".'),
    attributes: opt(
      Type.Array(AttributeValueInput, {
        maxItems: 40,
        description:
          'The values every variant of the family states ("43 pouces"), checked before each variant is published (CatalogCheckName `family`).',
      }),
    ),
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
  "A new variant, as a draft, in a family: exact, with a brand, and a model when the goods have one (without its brand it answers INVALID_REQUEST naming `brand`, a model or none), or generic, with neither (FQ53, FQ158). Without a model, it states every attribute its category requires, else INVALID_REQUEST names `attributes`; and the pack says its size if shops are to give it a price of the day, since it can't be added once published. Once published, a materially different model, pack or specification is another variant, never an edit (T64; CAT-07).",
  input({
    family_id: id(),
    title: displayText(120, '"Écranor 43EX1 · 43 pouces".'),
    brand: opt(displayText(60, "The brand.")),
    model: opt(displayText(60, "The model reference, when the goods have one (FQ158).")),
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

const materialRule =
  "Until the entry's first publication every field may change, a variant staying what `CatalogVariantCreate` says, else INVALID_REQUEST names `brand`, `model` or `attributes`. After it (T64; CAT-07; cat §8.2), the title's spelling, aliases, the images, a verified barcode, a newly stated attribute and a newly allowed condition may change; a stated attribute's value, the brand, the model (one left out can't be added), the grade, the pack, whether it's generic, an allowed condition and a family's required attributes may not, and answer MATERIAL_CHANGE naming the field: it's a new entry.";

export const CatalogVersionChange = named(
  "CatalogVersionChange",
  `Save the entry's next version as its draft, starting from its draft when it has one, else from its published version: the fields given replace those, and none is emptied. ${materialRule}`,
  input(
    {
      title: opt(displayText(120, "The title, corrected.")),
      brand: opt(displayText(60, "A variant's brand.")),
      model: opt(displayText(60, "A variant's model reference.")),
      grade: opt(displayText(60, "A variant's grade, for a commodity.")),
      generic: opt(Type.Boolean({ description: "A variant: generic (FQ53) or exact." })),
      pack: opt(PackInput),
      gtin: opt(gtin()),
      attributes: opt(
        Type.Array(AttributeValueInput, {
          maxItems: 40,
          description:
            "Every attribute the entry states: after publication, the stated ones unchanged, with any newly stated.",
        }),
      ),
      required_attribute_keys: opt(
        Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
          maxItems: 20,
          uniqueItems: true,
          description: "A family's: fixed once published.",
        }),
      ),
      conditions: opt(
        Type.Array(ItemCondition, {
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          description: "A variant's: after publication only added to, so no registration loses its condition.",
        }),
      ),
      aliases: opt(aliases()),
      ...imageChoice,
      image_ids: opt(
        Type.Array(id(), {
          minItems: 1,
          maxItems: 5,
          uniqueItems: true,
          description:
            "The entry's photographs, the whole list in the order buyers see them, the first the main one (ADR-084): one to five of the library's, each allowed as `CatalogLibraryImage` says. With `image`, or with one not allowed, INVALID_REQUEST naming `image_ids`. One left out isn't withdrawn: it stays approved, and may come back. With neither field, the version keeps what the one it starts from shows now (StudioCatalogVersion `images`), and INVALID_REQUEST naming `image` when it had photographs and none is left, or when one was withdrawn at that very moment: the entry read again says which.",
        }),
      ),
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

export const CatalogPublishDuplicate = named(
  "CatalogPublishDuplicate",
  "An entry the duplicates check lists, by id, kind and title, and whether the operator may name it as different.",
  Type.Object({
    id: id(),
    kind: CatalogEntryKind,
    title: Type.String(),
    nameable: opt(
      Type.Boolean({
        description:
          "true: a probable duplicate by exact attributes, which `not_duplicate_ids` may name as different. false: an entry whose name, label or identity the catalog already holds (FQ78), which nothing the operator names resolves; naming it answers INVALID_REQUEST `not_duplicate_ids` when it isn't also a probable one, and the publication fails `duplicates` either way. The API always sends it; it is optional only so that a client written before it still reads the answer.",
      }),
    ),
  }),
);

export const CatalogPublishPreview = named(
  "CatalogPublishPreview",
  "What publishing the draft would do (cat §3.2): each check, the probable duplicates by exact attributes, and the public card exactly as buyers and shops will read it, for the mobile preview. The exact lookup waits for no index job.",
  Type.Object({
    entry_id: id(),
    draft_number: versionNumber("The draft checked."),
    checks: Type.Array(CatalogCheck),
    publishable: Type.Boolean({ description: "Every check passed." }),
    duplicates: Type.Array(CatalogPublishDuplicate, {
      description:
        "Published entries with the same exact attributes (a family: a title or alias folded the same; a variant: no model on one side matches any), which publishing names as not duplicates, or Studio merges instead; then the entries whose name, label or identity the catalog already holds, archived or merged ones too (FQ78), which naming doesn't resolve (`nameable` false, as is a probable one the catalog also holds). `duplicates` may fail with none listed: a title with nothing to fold, an identity too long to keep, or a name held outside the catalog.",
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
        description:
          "The probable duplicates the operator checked and found different, each one the checks list as probable.",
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
  "What archiving would touch, counted now (cat §2.3). Counts only: never a request's details (T8). An archive stops new registrations and requests at once and is final (FQ78); every snapshot that names the entry stays as agreed (T72), and a reservation held is still collected. Applying it checks the counts again, but `units`, which sales move all day.",
  Type.Object({
    preview_id: previewId(),
    entry: StudioCatalogEntryRef,
    affected: Type.Object({
      variants: count("With a family: its published variants, which stay published but leave the family's browse."),
      registrations: count("Active registrations that stop granting demand."),
      open_requests: count(
        "Open requests that name it, or a variant merged into it. Each keeps its snapshot, and no shop answers it any more.",
      ),
      open_offers: count(
        "Open offers that sell it, and any other on a request that names it: nobody can reserve them any more. Not counted: an alternative offered on another request, which ends too if its shop answered that request only through this product.",
      ),
      reservations: opt(
        count(
          "Reservations of it held now, which stay at their terms: each is still handed over, while its shop has the unit, or cancelled. Always sent; optional until Studio reads it.",
        ),
      ),
      units: opt(
        count(
          "Units of it on hand at every branch. Those a reservation holds are still handed over; the others stay counted and can't move any more (FQ78). Always sent; optional until Studio reads it.",
        ),
      ),
      daily_pack: opt(DailyPackUse),
      campaigns: opt(
        count(
          "Plans d’offre not decided yet that sell it: each keeps its terms, its pieces and its buyers, and goes on to its close (T72). Always sent; optional until Studio reads it.",
        ),
      ),
      open_buying_plans: opt(
        count(
          "Open Plans d'achat for it: nobody new joins or answers them, and the offers already made go on (FQ183). Optional until Studio reads it.",
        ),
      ),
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

// The packs Le Prix du Jour follows (cat §9.3).

export const DailyPackFollow = named("DailyPackFollow", "Follow a pack, with the reason.", input({ reason: reason() }));

export const DailyPackStopPreviewRequest = named(
  "DailyPackStopPreviewRequest",
  "Preview following a pack no longer.",
  input({ variant_id: id() }),
);

export const DailyPackStopPreview = named(
  "DailyPackStopPreview",
  "What stops with it, counted now. Prices, price requests and alerts come and go all day: they're shown, and applying the preview compares the registrations alone. Its prices leave buyers' pages, its open price requests end and its alerts stop watching. Its registrations, and the reservations already made at a price, stay (T72).",
  Type.Object({
    preview_id: previewId(),
    entry: StudioCatalogEntryRef,
    affected: DailyPackUse,
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const DailyPackChange = named(
  "DailyPackChange",
  "A pack followed, or no longer: audited, with its reason (T57).",
  Type.Object({
    id: id(),
    entry: StudioCatalogEntryRef,
    followed: Type.Boolean(),
    reason: Type.String(),
    by: Operator,
    changed_at: instant("When it took effect."),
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
    exact_for: opt(StudioCatalogEntryRef),
    rights_basis: opt(RightsBasis),
    source: opt(Type.String({ description: "Where it comes from, as recorded at approval." })),
    alt_text: opt(Type.String()),
    sizes: opt(Type.Array(CatalogImageSize, { description: "With approved: its public derivatives." })),
    used_by: Type.Array(StudioCatalogEntryRef, {
      description:
        "The entries whose published version or draft shows it now, as the main one or after it: none once revoked. Many shops' registrations of one variant share its one image (CAT-05).",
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

export const CatalogImageExact = named(
  "CatalogImageExact",
  "Exact: it shows this variant itself, and may be shown on it alone (cat §4.1, §4.2: the product association). A family, an archived entry or an unknown id answers INVALID_REQUEST naming `shows`.",
  input({ kind: Type.Literal("exact"), variant_id: id() }),
);
export const CatalogImageRepresentative = named(
  "CatalogImageRepresentative",
  "Representative: it shows what the product looks like, labelled so wherever it appears (T71), on a family or a look-alike variant.",
  input({ kind: Type.Literal("representative") }),
);
export const CatalogImageSubject = tagged(
  "CatalogImageSubject",
  "What an approved image shows: exactly one variant, or a representative look.",
  "kind",
  [CatalogImageExact, CatalogImageRepresentative],
);

export const CatalogImageApprove = named(
  "CatalogImageApprove",
  "Approve the image, recording why Mon Bro may show it and what it shows (cat §4.1, §4.2): it must show the right product, uncropped, with no overlay, contact number or misleading brand.",
  input({
    outcome: Type.Literal("approve"),
    shows: CatalogImageSubject,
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
  "Revoke an approved image, for its rights or its accuracy (cat §4.3), naming what its entries show instead.",
  input({
    reason: reason(),
    replacement_image_id: opt(
      id(
        "An approved image allowed on every entry that showed this one (a representative one, or an exact one when they're its own variant alone); another answers INVALID_REQUEST naming it. It takes this one's place in each entry's list, or counts once when it was there already. Without it, this one leaves the list: the next is the main one, and the labelled placeholder stands when none is left (ADR-084).",
      ),
    ),
  }),
);

export const CatalogImageReplacement = named(
  "CatalogImageReplacement",
  "What one entry that showed the image shows now.",
  Type.Object({
    entry: StudioCatalogEntryRef,
    now_shows: Type.Enum(["image", "placeholder"], {
      description:
        "What the entry's card shows from the revocation's commit, read from its published version, or its draft before the first publication: its main image (the replacement named, another of its images, or the same one when the image withdrawn wasn't the main one), or the labelled placeholder when none it shows has its derivatives made (an approval's job makes them, then cards show it).",
    }),
    image_id: opt(id("With image: the one it shows now.")),
  }),
);

export const CatalogImageRevocation = named(
  "CatalogImageRevocation",
  "A revocation made (ADR-046): the API stopped naming the image's derivatives at once. The versions that name it don't change (T64): when the API reads them, it shows the replacement, the entry's other images or the placeholder instead, so every entry listed shows that from now on; Studio may then save a version with other images. Agreed snapshots keep their identity (T72). The worker then removes the public derivatives; a copy a cache or a chat app already fetched can't be recalled.",
  Type.Object({
    image: StudioCatalogImage,
    entries: Type.Array(CatalogImageReplacement),
    revoked_at: instant("When it took effect."),
    server_time: serverTime(),
  }),
);

// Studio's queue of submissions (S02 / Variantes manquantes, Proposition, Informations demandées;
// cat §6; FQ54, FQ55; slice 2d): shops' proposals and buyers' suggestions in one queue, labelled by
// source, a buyer never named (T13); duplicates grouped for Studio alone (cat §6.2). Decided with a
// version, since the submitter can answer or withdraw meanwhile.
const submissionFields = {
  id: id(),
  product_name: Type.String({
    description: "As the submitter named it, corrected if they answered with a correction.",
  }),
  category_id: opt(id()),
  duplicates: count("The other waiting submissions of its duplicate group (Studio's only)."),
  created_at: instant("When it was sent."),
};

export const StudioShopSubmission = named(
  "StudioShopSubmission",
  "A shop's proposal in the queue.",
  Type.Object({
    source: Type.Literal("shop"),
    ...submissionFields,
    merchant: MerchantRef,
    branch: BranchRef,
    condition: ItemCondition,
    consent: Type.Boolean({ description: "Whether the shop consented to its registration on approval (cat §6.2)." }),
    status: CatalogProposalStatus,
  }),
);

export const StudioBuyerSubmission = named(
  "StudioBuyerSubmission",
  "A buyer's suggestion in the queue, by its id alone: never the buyer's name, phone or account (T13; FQ55).",
  Type.Object({ source: Type.Literal("buyer"), ...submissionFields, status: CatalogSuggestionStatus }),
);

export const StudioCatalogSubmission = tagged(
  "StudioCatalogSubmission",
  "One submission in Studio's queue: a shop's (`getStudioCatalogProposal`) or a buyer's (`getStudioCatalogSuggestion`).",
  "source",
  [StudioShopSubmission, StudioBuyerSubmission],
);

export const StudioCatalogSubmissionPage = page(
  "StudioCatalogSubmissionPage",
  "A page of the queue, oldest first, then by id.",
  StudioCatalogSubmission,
);

const asDescribed = () =>
  Type.Boolean({
    description:
      "Whether the entry is the product the shop described (FQ79). With the shop's consent and every other term holding, true registers it at the branch; false leaves the shop to choose.",
  });

export const CatalogSubmissionApprove = named(
  "CatalogSubmissionApprove",
  "Approve it as a new entry: the published variant Studio made for it through the editor (S02 / Variante), its reference photos never that variant's image (T71). The server checks what it checks for a match (a published variant, not archived or merged); the outcome records Studio's word that the variant is new.",
  input({
    outcome: Type.Literal("approve"),
    entry_id: id("A published variant, not archived or merged."),
    as_described: asDescribed(),
    reason: opt(noteText(500, "Studio's own note, kept in the audit trail.")),
  }),
);

export const CatalogSubmissionMatch = named(
  "CatalogSubmissionMatch",
  "It is an existing published variant (cat §6.1: merged).",
  input({
    outcome: Type.Literal("match"),
    entry_id: id("A published variant, not archived or merged."),
    as_described: asDescribed(),
    reason: opt(noteText(500, "Studio's own note, kept in the audit trail.")),
  }),
);

export const CatalogInformationRequest = named(
  "CatalogInformationRequest",
  "Ask the submitter for what's missing (identity, specification or rights evidence, cat §6.1); it waits for their answer.",
  input({
    outcome: Type.Literal("request_information"),
    message: noteText(500, "What the submitter reads and answers."),
    reason: opt(noteText(500, "Studio's own note, which the submitter never reads.")),
  }),
);

export const CatalogSubmissionReject = named(
  "CatalogSubmissionReject",
  "Refuse it, saying why: the submitter reads the reason and may send it again corrected.",
  input({ outcome: Type.Literal("reject"), reason: noteText(500, "Why, as the submitter reads it.") }),
);

export const CatalogSubmissionDecision = tagged(
  "CatalogSubmissionDecision",
  "Studio's decision on a shop's proposal (S02 / Proposition).",
  "outcome",
  [CatalogSubmissionApprove, CatalogSubmissionMatch, CatalogInformationRequest, CatalogSubmissionReject],
);

export const StudioSuggestionExchange = named(
  "StudioSuggestionExchange",
  "Studio's request for information or the buyer's answer, as Studio reads it: with the operator and Studio's own note on a request, and the corrected description on an answer that corrected it.",
  Type.Object({
    kind: Type.Enum(["request", "answer"]),
    message: Type.String({ description: "What the buyer reads, or what they answered." }),
    reason: opt(Type.String({ description: "Studio's own note on a request, which the buyer never reads." })),
    by: opt(Operator),
    corrected: opt(CatalogSuggestionDescription),
    at: instant("When it was sent."),
  }),
);

export const StudioCatalogSuggestion = named(
  "StudioCatalogSuggestion",
  "A buyer's suggestion as Studio reviews it, by its id alone: never the buyer's name, phone or account (T13; FQ55); its text as the buyer wrote it, after the app's warning (T14; FQ80). `current` is the description after the buyer's latest correction.",
  Type.Object({
    id: id(),
    suggested: CatalogSuggestionDescription,
    current: opt(CatalogSuggestionDescription),
    feature: opt(SuggestionFeature),
    status: CatalogSuggestionStatus,
    exchanges: Type.Array(StudioSuggestionExchange, { description: "Oldest first." }),
    duplicates: Type.Array(StudioSubmissionRef, {
      description:
        "While it waits: its duplicate group's other waiting submissions, for Studio alone (cat §6.2): buyers' suggestions of its category (or, without one, of none) and shops' proposals of its category, whose current product names fold to the same words. A suggestion has no pack, so groups needn't be transitive: two proposals of one name with different brands both list it without listing each other.",
    }),
    entry: opt(StudioCatalogEntryRef),
    reason: opt(Type.String({ description: "With rejected: the reason the buyer reads." })),
    version: version("Send it back in `If-Match` to decide."),
    created_at: instant("When it was sent."),
    decided_at: opt(instant("When Studio resolved or rejected it.")),
    decided_by: opt(Operator),
  }),
);

export const CatalogSuggestionResolve = named(
  "CatalogSuggestionResolve",
  "Resolve it to a published family or variant, which the buyer checks before publishing their own request (cat §6.3). Nothing reaches any shop.",
  input({
    outcome: Type.Literal("resolve"),
    entry_id: id("A published family or variant, not archived; a merged variant resolves to the one it became."),
    reason: opt(noteText(500, "Studio's own note, kept in the audit trail.")),
  }),
);

export const CatalogSuggestionDecision = tagged(
  "CatalogSuggestionDecision",
  "Studio's decision on a buyer's suggestion.",
  "outcome",
  [CatalogSuggestionResolve, CatalogInformationRequest, CatalogSubmissionReject],
);
