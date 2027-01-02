// AI guidance, voice and Studio's AI operations (Stage 2A; ai §3 to §5, §11, §13, §15 to §17; cat §11.2,
// §13; ADR-047 to ADR-049, ADR-060; T8, T47, T54, T57, T66 to T70), and Le Prix du Jour's (Stage 3; ai §8.1).
// Five sessions, one per mode, each on its own paths, so no route answers one mode's session as another's
// (T66): Trouve-moi ça's buyer (`individual_search`), Le Prix du Jour's (`daily_price_search`), Mes produits'
// search (`merchant_product_selection`), a lead's private offer (`merchant_private_offer`) and a plan's terms
// (`merchant_offering_plan_creation`; Stage 6). A session proposes; the person decides, and publishing, registering or
// sending an offer stays its own operation under its own key (ai §4.3; T67). A session's answer names
// what to draw by keys and ids the app's own strings and components render, never a sentence the model
// wrote (T47, T67), and carries each value with where it came from: an inferred value waits for a tap
// (ai §5.1). Only the buyer's own session holds a budget (T8, T68). Studio reads models, versions,
// spending, usage and aggregates, never a search, a transcript, a prompt or a person (T68), and never a
// provider's account, token or endpoint (T57).
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  cursor,
  displayText,
  id,
  input,
  instant,
  MOST_ZONES,
  noteText,
  serverTime,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import {
  AttributeValue,
  AttributeValueInput,
  CatalogEntry,
  Category,
  ItemCondition,
  PackSize,
  PackSizeInput,
} from "./catalog.ts";
import { IntentCondition, IntentProductInput, RequirementImportance } from "./intents.ts";
import { PaymentKind } from "./payments.ts";
import { DailyProduct } from "./prices.ts";
import { StudioCatalogEntryRef } from "./studio-catalog.ts";
import { AiThreshold, Operator } from "./studio.ts";

const ATTRIBUTE_KEY = "^[a-z][a-z0-9_]{0,39}$";
const attributeKey = (description: string) => Type.String({ pattern: ATTRIBUTE_KEY, description });
const reason = (description = "The operator's reason, kept in the audit trail (spec §19; ai §16.2).") =>
  noteText(500, description);

// ─── What every session shares ───────────────────────────────────────────────────────────────────

export const AiMode = named(
  "AiMode",
  "The mode a session runs in, fixed by the route that created it and never sent by the app (ai §3; T66). A buyer's Trouve-moi ça request, a shop's Mes produits search, a shop's private offer on a lead, a buyer's search in Le Prix du Jour, and a shop's terms for a Plan d'offre.",
  Type.Enum([
    "individual_search",
    "merchant_product_selection",
    "merchant_private_offer",
    "daily_price_search",
    "merchant_offering_plan_creation",
  ]),
);

export const GuidanceStatus = named(
  "GuidanceStatus",
  "A session's state (ai §4.1). `understanding` and `retrieving_matches` hold only while a message is processed; `completed` once the request it prepared was published (`createIntent` with its `guidance_id`), a shop's sessions and Le Prix du Jour's ending only by discard or expiry, since registering, sending an offer, asking and reserving stay their own operations; `discarded` by its owner; `expired` 24 hours after its last change (FQ98); `failed` when its workflow was switched off or inference stopped while it was open, its terms kept readable for the manual form. A session in one of the last four takes no message or answer: STATE_CONFLICT, or SESSION_EXPIRED once expired.",
  Type.Enum([
    "created",
    "understanding",
    "awaiting_clarification",
    "ready_for_review",
    "retrieving_matches",
    "completed",
    "discarded",
    "expired",
    "failed",
  ]),
);

export const GuidanceValueSource = named(
  "GuidanceValueSource",
  "Where a value came from (ai §5.1): `explicit`, the person chose or typed it; `confirmed`, proposed and confirmed by a tap; `default`, the server's default the person kept; `inferred`, proposed from the person's words and waiting for a tap. An inferred value is never sent on to a publishing operation (T67).",
  Type.Enum(["explicit", "confirmed", "default", "inferred"]),
);

const sourceFields = {
  source: GuidanceValueSource,
  confirmation_required: Type.Boolean({
    description:
      "The app holds the next step until the person confirms, changes or removes it: every inferred value; a budget, a price, a quantity or a validity read from the person's words, typed or spoken, whatever its source (T8: a budget the model returns is a proposed value; T67); and a unit, a brand or a reference heard in a recording (T70). A tap's value never needs it.",
  }),
};

/** A value as the session holds it, with where it came from: an inline object, so its fields stay its owner's. */
const sourced = <T extends Parameters<typeof Type.Object>[0]>(fields: T, description: string) =>
  Type.Object({ ...fields, ...sourceFields }, { description });

export const GuidanceComponent = named(
  "GuidanceComponent",
  "The native component the app draws for the next step (ai §12.2; T67): describe (the words box), choose_category, choose_product (among `candidates`), choose_value (an attribute's choices or yes and no; in Le Prix du Jour's mode the step's `names` or `sizes` too), enter_value (a number in the schema's unit), confirm_values (each value marked `confirmation_required`), explain (a requirement from the catalog's approved words, in the private offer's mode), review (everything stated and confirmed), no_match (ai §13.1's NO_MATCHES: nothing published matches, with the mode's own way on) or manual (the form, after a model's answer failed twice or when nothing usable was understood).",
  Type.Enum([
    "describe",
    "choose_category",
    "choose_product",
    "choose_value",
    "enter_value",
    "confirm_values",
    "explain",
    "review",
    "no_match",
    "manual",
  ]),
);

export const GuidanceQuestion = named(
  "GuidanceQuestion",
  "The question or explanation to show, by its key: the app's string files hold its words, in tu for a buyer and vous for a shop, so the copy lint reads every word (T47, T67). Each mode answers only its own keys (ai §12.1's allowlist). The buyer's request: describe_need, choose_category, choose_product, choose_attribute, enter_attribute, choose_condition, enter_quantity, confirm_values, review_request, no_match and manual_form. Mes produits: describe_product, choose_category, choose_product, choose_attribute, enter_attribute, choose_condition, confirm_values, review_selection, no_match and manual_form (a brand is chosen with M07's own picker). The private offer: describe_offer, choose_registration, confirm_values, explain_requirement, review_offer and manual_form. Le Prix du Jour: describe_product, choose_category, choose_brand, choose_grade, choose_size, choose_attribute, enter_attribute, choose_product, confirm_values, no_match and manual_form. A plan's terms: describe_terms, confirm_values and manual_form. choose_brand and choose_grade are drawn with choose_value and the step's `names`, choose_size with choose_value and its `sizes`, choose_condition with choose_value and the condition's own values, enter_quantity with enter_value, none of them with an `attribute_key`.",
  Type.Enum([
    "describe_need",
    "choose_category",
    "choose_product",
    "choose_attribute",
    "enter_attribute",
    "choose_condition",
    "enter_quantity",
    "confirm_values",
    "review_request",
    "describe_product",
    "choose_brand",
    "choose_grade",
    "choose_size",
    "review_selection",
    "describe_offer",
    "choose_registration",
    "explain_requirement",
    "review_offer",
    "describe_terms",
    "no_match",
    "manual_form",
  ]),
);

export const GuidanceReason = named(
  "GuidanceReason",
  "Why the session asks (ai §5.2): a term that could mean two things (\"portable\"), values that contradict each other, a negation, a specification the schema doesn't know, speech that wasn't clear, a required attribute not stated yet, or a model's answer that failed validation twice (ai §12.2).",
  Type.Enum([
    "ambiguous_term",
    "conflicting_values",
    "negation",
    "unknown_specification",
    "unclear_speech",
    "required_missing",
    "model_invalid",
  ]),
);

export const GuidanceStep = named(
  "GuidanceStep",
  "What the app draws next, by component, question key and ids only, which the server validated against the mode, the category's published schema and the catalog (ai §4.2, §12.2; T67). The ids it offers are a subset of what the session's own fields and `candidates` carry, so the app draws them from the same answer.",
  Type.Object({
    component: GuidanceComponent,
    question: GuidanceQuestion,
    reason: opt(GuidanceReason),
    attribute_key: opt(
      attributeKey(
        "With choose_attribute, enter_attribute and explain_requirement: the schema's attribute. Absent for choose_condition and enter_quantity, whose fields are the session's own.",
      ),
    ),
    option_values: opt(
      Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
        minItems: 2,
        maxItems: 20,
        uniqueItems: true,
        description: "With choose_value on a choice attribute: the schema's choices offered, by `value`.",
      }),
    ),
    category_ids: opt(
      Type.Array(id(), { minItems: 2, maxItems: 5, uniqueItems: true, description: "With choose_category." }),
    ),
    entry_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: 20,
        uniqueItems: true,
        description: "With choose_product: entries of `candidates`, in their order.",
      }),
    ),
    registration_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: 10,
        uniqueItems: true,
        description:
          "With choose_registration, in the private offer's mode: this branch's registrations that match the lead (`Lead.matches`).",
      }),
    ),
    skippable: Type.Boolean({
      description: 'An optional preference: the app offers "Je ne sais pas", which never becomes a filter (ai §5.2).',
    }),
  }),
);

const sessionFields = {
  id: id(),
  version: version(
    "The session's version: a message or an answer sends it in `If-Match`, so an old answer never replaces a later choice (ai §13.1).",
  ),
  status: GuidanceStatus,
  step: GuidanceStep,
  voice_available: Type.Boolean({
    description:
      "Whether the microphone may be offered now: the session open with a message left, the voice workflow on, inference not stopped, and the mode taking voice (Mes produits, the buyer's request and Le Prix du Jour; not the private offer or a plan's terms). The app also needs the account's consent (VoiceConsent) and the phone's permission.",
  }),
  messages_left: Type.Integer({
    minimum: 0,
    maximum: 30,
    description:
      "Messages the session still takes (FQ98: 30 a session). At zero, a message answers STATE_CONFLICT with nothing sent, and the app offers the manual form or starts a new session; taps go on.",
  }),
  created_at: instant("When it was created."),
  expires_at: instant(
    "24 hours after its last change (FQ98): then SESSION_EXPIRED, and the app starts again from its draft.",
  ),
  server_time: serverTime(),
};

export const GuidanceMessageCreate = named(
  "GuidanceMessageCreate",
  "The person's words, typed or from a transcript they read and kept, sent on an explicit action, never on a keystroke (ai §4.2). The `Idempotency-Key` is the app's message id, the same for every retry of these words at this version; `If-Match` the session's version read (ai §13.1; T54).",
  input({
    text: noteText(
      500,
      "At most 500 characters (FQ98). Text that looks like contact details is never sent to a model (T68).",
    ),
    recording_id: opt(
      id(
        "The recording its transcript came from, so the server applies T70's confirmations; the session's own, once transcribed.",
      ),
    ),
  }),
);

// ─── Trouve-moi ça: the buyer's request (individual_search) ──────────────────────────────────────

export const GuidanceRequirement = named(
  "GuidanceRequirement",
  "One value of the product's attributes the session holds, as the category's published schema keys it, labels it and shows it, with how much it matters and where it came from. Sent on to `createIntent` as a RequirementInput only once it isn't inferred.",
  Type.Object({
    value: AttributeValue,
    importance: RequirementImportance,
    ...sourceFields,
  }),
);

export const IntentGuidanceTerms = named(
  "IntentGuidanceTerms",
  "What the session has understood so far (ai §5.1), each value with its source. Zones aren't here: they stay Mes zones and the zones the buyer added, never the model's (T17).",
  Type.Object({
    category: opt(sourced({ category: Category }, "The category, once one is chosen or understood.")),
    product: opt(
      sourced(
        { entry: CatalogEntry },
        "The published family or variant, at the version read, once one is chosen or understood (T64).",
      ),
    ),
    requirements: Type.Array(GuidanceRequirement, { maxItems: 40 }),
    unknown_keys: Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
      uniqueItems: true,
      description:
        'The attributes the buyer answered "Je ne sais pas" for: never a filter, never asked again (ai §5.2).',
    }),
    condition: opt(sourced({ value: IntentCondition }, "The condition the buyer accepts.")),
    quantity: opt(
      sourced({ value: Type.Integer({ minimum: 1, maximum: 1000 }) }, "How many: the server's default is 1."),
    ),
    max_total_xof: opt(
      sourced(
        { value: amountXof('"Budget total pour cette quantité", as the buyer said it.', 1) },
        "The buyer's own budget: in this session alone, which its buyer alone reads (T8, T68); it reaches no shop, log or Studio page, and it never filters `candidates`.",
      ),
    ),
  }),
);

export const GuidanceCandidate = named(
  "GuidanceCandidate",
  "A published entry the session's terms retrieved (ai §6.2), as `searchCatalog` answers it, with its approved image labelled (T71), and the registrations in the buyer's zones as `countCatalogRegistrations` counts them (ai §7.3; T73): proposed, never granting anything (T65).",
  Type.Object({ entry: CatalogEntry, registrations: count("As CatalogCount's `registrations`.") }),
);

export const IntentGuidance = named(
  "IntentGuidance",
  "A buyer's Trouve-moi ça session (ai §4, §7.1), for its buyer alone: anyone else gets NOT_FOUND (T7). One message answers the session as it stands, with the step to draw and the candidates, so a weak connection carries one request.",
  Type.Object({
    ...sessionFields,
    mode: Type.Literal("individual_search"),
    terms: IntentGuidanceTerms,
    candidates: Type.Array(GuidanceCandidate, { maxItems: 10, description: "Best first; empty before a search." }),
    extra_zones: Type.Array(ZoneRef, {
      description: "The zones the buyer added for this request, beside Mes zones, which the counts include.",
    }),
  }),
);

export const IntentGuidanceCreate = named(
  "IntentGuidanceCreate",
  "Start a session from B05 (ai §4.1), with the product the buyer already chose, if any, and the zones they added.",
  input({
    product: opt(IntentProductInput),
    extra_zone_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: MOST_ZONES,
        uniqueItems: true,
        description: "As IntentCreate's: an added zone that isn't active answers ZONE_NOT_ACTIVE.",
      }),
    ),
  }),
);

export const GuidanceCategoryAnswer = named(
  "GuidanceCategoryAnswer",
  "A category tapped.",
  input({ kind: Type.Literal("category"), category_id: id() }),
);
export const GuidanceProductAnswer = named(
  "GuidanceProductAnswer",
  "An entry tapped, at the version read: one that isn't published answers NOT_FOUND naming `entry_id`.",
  input({ kind: Type.Literal("product"), entry_id: id(), version: Type.Integer({ minimum: 1 }) }),
);
export const GuidanceRequirementAnswer = named(
  "GuidanceRequirementAnswer",
  "An attribute's value chosen, typed or confirmed: the same value as an inferred one confirms it; another replaces it as explicit. Its key and type must be the schema's: another answers INVALID_REQUEST naming `value`.",
  input({ kind: Type.Literal("requirement"), value: AttributeValueInput, importance: RequirementImportance }),
);
export const GuidanceUnknownAnswer = named(
  "GuidanceUnknownAnswer",
  '"Je ne sais pas" for an optional preference (ai §5.2).',
  input({ kind: Type.Literal("unknown"), key: attributeKey("The schema's attribute.") }),
);
export const GuidanceClearAnswer = named(
  "GuidanceClearAnswer",
  "A value removed (B05 / Corriger l'extraction): the session forgets it, and asks again only if it's required.",
  input({
    kind: Type.Literal("clear"),
    field: Type.Enum(["category", "product", "requirement", "condition", "quantity", "max_total_xof"]),
    key: opt(attributeKey("With `requirement`: the attribute; required then, refused otherwise.")),
  }),
);
export const GuidanceConditionAnswer = named(
  "GuidanceConditionAnswer",
  "The condition chosen or confirmed.",
  input({ kind: Type.Literal("condition"), condition: IntentCondition }),
);
export const GuidanceQuantityAnswer = named(
  "GuidanceQuantityAnswer",
  "The quantity chosen or confirmed.",
  input({ kind: Type.Literal("quantity"), quantity: Type.Integer({ minimum: 1, maximum: 1000 }) }),
);
export const GuidanceMaxTotalAnswer = named(
  "GuidanceMaxTotalAnswer",
  "The buyer's budget stated or confirmed, kept in their own session alone (T8).",
  input({ kind: Type.Literal("max_total_xof"), max_total_xof: amountXof("The total for the quantity.", 1) }),
);

export const IntentGuidanceAnswer = tagged(
  "IntentGuidanceAnswer",
  "A tap applied to the session's terms directly, with no model call (ai §4.2): `If-Match` the session's version, an `Idempotency-Key` per tap.",
  "kind",
  [
    GuidanceCategoryAnswer,
    GuidanceProductAnswer,
    GuidanceRequirementAnswer,
    GuidanceUnknownAnswer,
    GuidanceClearAnswer,
    GuidanceConditionAnswer,
    GuidanceQuantityAnswer,
    GuidanceMaxTotalAnswer,
  ],
);

// ─── Mes produits' search (merchant_product_selection) ───────────────────────────────────────────

export const ProductSelectionFilters = named(
  "ProductSelectionFilters",
  "What the session understood of the shop's words, as filters on the published catalog (cat §5.2). It ticks nothing and registers nothing: only `registerBranchProducts` does (T65, T67).",
  Type.Object({
    category: opt(sourced({ category: Category }, "The category.")),
    brand: opt(sourced({ value: Type.String() }, "A brand as the catalog spells it.")),
    attributes: Type.Array(
      Type.Object({ value: AttributeValue, ...sourceFields }, { description: "An attribute's value." }),
      { maxItems: 40 },
    ),
    unknown_keys: Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), { uniqueItems: true }),
    condition: opt(sourced({ value: ItemCondition }, "The condition the shop sells it in.")),
  }),
);

export const ProductSelectionCandidate = named(
  "ProductSelectionCandidate",
  "A published entry the filters retrieved, and whether the branch already registered it.",
  Type.Object({ entry: CatalogEntry, registered: Type.Boolean() }),
);

export const ProductSelectionGuidance = named(
  "ProductSelectionGuidance",
  "A shop's Mes produits search session (M07; ai §3, §19; cat §5.2), bound to one branch, for its staff holding a catalog task as `registerBranchProducts` is (the owner, a manager, a sales clerk; FQ41; T20), dropped on a branch switch: the app takes one whose `branch` isn't the active branch as no answer. Anyone else gets NOT_FOUND (T7).",
  Type.Object({
    ...sessionFields,
    mode: Type.Literal("merchant_product_selection"),
    branch: BranchRef,
    filters: ProductSelectionFilters,
    candidates: Type.Array(ProductSelectionCandidate, { maxItems: 20, description: "Best first." }),
  }),
);

export const ProductSelectionGuidanceCreate = named(
  "ProductSelectionGuidanceCreate",
  "Start a session from M07, optionally within a category.",
  input({ category_id: opt(id()) }),
);

export const SelectionBrandAnswer = named(
  "SelectionBrandAnswer",
  "A brand chosen.",
  input({ kind: Type.Literal("brand"), brand: Type.String({ minLength: 1, maxLength: 60 }) }),
);
export const SelectionAttributeAnswer = named(
  "SelectionAttributeAnswer",
  "An attribute's value chosen or confirmed.",
  input({ kind: Type.Literal("attribute"), value: AttributeValueInput }),
);
export const SelectionConditionAnswer = named(
  "SelectionConditionAnswer",
  "The condition chosen.",
  input({ kind: Type.Literal("condition"), condition: ItemCondition }),
);
export const SelectionClearAnswer = named(
  "SelectionClearAnswer",
  'A filter removed. On a skippable `choose_condition`, `condition` cleared is its "Je ne sais pas": no condition filter, and the session doesn\'t ask it again.',
  input({
    kind: Type.Literal("clear"),
    field: Type.Enum(["category", "brand", "attribute", "condition"]),
    key: opt(attributeKey("With `attribute`: the attribute; required then, refused otherwise.")),
  }),
);
export const SelectionCategoryAnswer = named(
  "SelectionCategoryAnswer",
  "A category tapped.",
  input({ kind: Type.Literal("category"), category_id: id() }),
);
export const SelectionUnknownAnswer = named(
  "SelectionUnknownAnswer",
  '"Je ne sais pas".',
  input({ kind: Type.Literal("unknown"), key: attributeKey("The schema's attribute.") }),
);

export const ProductSelectionAnswer = tagged(
  "ProductSelectionAnswer",
  "A tap applied to the filters directly, with no model call (ai §4.2).",
  "kind",
  [
    SelectionCategoryAnswer,
    SelectionBrandAnswer,
    SelectionAttributeAnswer,
    SelectionUnknownAnswer,
    SelectionConditionAnswer,
    SelectionClearAnswer,
  ],
);

// ─── Le Prix du Jour's search, for the buyer (daily_price_search) ────────────────────────────────

export const DailyPriceFilters = named(
  "DailyPriceFilters",
  "What the session understood of the buyer's words, as filters on the packs Le Prix du Jour follows (ai §8.1). Never a condition, a quantity or an amount: every pack there is new, and a price only ever comes from a shop (T67).",
  Type.Object({
    name: opt(
      sourced(
        { value: Type.String({ minLength: 1, maxLength: 100 }) },
        "The product's name (\"riz\", \"huile végétale\"), in the buyer's words or the catalog's: it finds the packs `listDailyProducts`' `q` finds. Kept no longer than the session: once it has ended, no answer carries it.",
      ),
    ),
    category: opt(sourced({ category: Category }, "The category.")),
    brand: opt(sourced({ value: Type.String() }, "A brand as the catalog spells it.")),
    grade: opt(sourced({ value: Type.String() }, 'A commodity\'s grade as the catalog spells it: "parfumé".')),
    size: opt(
      sourced(
        { value: PackSize },
        "The amount in one unit of the pack: 25 kg finds every pack of 25 kg, whatever its container.",
      ),
    ),
    attributes: Type.Array(
      Type.Object({ value: AttributeValue, ...sourceFields }, { description: "An attribute's value." }),
      { maxItems: 40 },
    ),
    unknown_keys: Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), { uniqueItems: true }),
  }),
);

export const DailyPriceStep = named(
  "DailyPriceStep",
  "What the app draws next in Le Prix du Jour's search, as GuidanceStep in the other modes: by component, question key, ids and the catalog's own words, from the packs followed alone (ai §4.2, §12.2; T67).",
  Type.Object({
    component: GuidanceComponent,
    question: GuidanceQuestion,
    reason: opt(GuidanceReason),
    attribute_key: opt(attributeKey("With choose_attribute and enter_attribute: the schema's attribute.")),
    option_values: opt(
      Type.Array(Type.String({ pattern: ATTRIBUTE_KEY }), {
        minItems: 2,
        maxItems: 20,
        uniqueItems: true,
        description: "With choose_attribute on a choice attribute: the schema's choices offered, by `value`.",
      }),
    ),
    names: opt(
      Type.Array(Type.String({ minLength: 1, maxLength: 60 }), {
        minItems: 2,
        maxItems: 20,
        uniqueItems: true,
        description:
          "With choose_brand or choose_grade: the brands or the grades of the packs found, as the catalog spells them, in French order; or the one chosen and the one the words say instead.",
      }),
    ),
    sizes: opt(
      Type.Array(PackSize, {
        minItems: 2,
        maxItems: 20,
        uniqueItems: true,
        description:
          "With choose_size: the sizes of the packs found, the smallest first; or the one chosen and the one the words say instead.",
      }),
    ),
    category_ids: opt(
      Type.Array(id(), { minItems: 2, maxItems: 5, uniqueItems: true, description: "With choose_category." }),
    ),
    entry_ids: opt(
      Type.Array(id(), {
        minItems: 1,
        maxItems: 20,
        uniqueItems: true,
        description: "With choose_product: the packs of `candidates`, by `variant.id`, in their order.",
      }),
    ),
    skippable: Type.Boolean({
      description: 'The app offers "Je ne sais pas", which never becomes a filter (ai §5.2).',
    }),
  }),
);

export const DailyPriceGuidance = named(
  "DailyPriceGuidance",
  "A buyer's search in Le Prix du Jour (B10; ai §3, §8.1), for its buyer alone: anyone else gets NOT_FOUND (T7). It names packs and nothing more: the buyer opens one's comparison themselves (`compareDailyPrices`), and asking, watching and reserving stay their own operations (T66, T67).",
  Type.Object({
    ...sessionFields,
    step: DailyPriceStep,
    mode: Type.Literal("daily_price_search"),
    filters: DailyPriceFilters,
    zones: Type.Array(ZoneRef, {
      minItems: 1,
      maxItems: MOST_ZONES,
      description: "The zones the session was started with, whose prices `candidates` carry.",
    }),
    candidates: Type.Array(DailyProduct, {
      maxItems: 20,
      description:
        "The followed packs the filters retrieved, each as `listDailyProducts` answers it, in its order, with its lowest price as it is when this is read (T2): from the shops alone, never from a model (T67). A value that waits for a tap filters nothing yet: at `confirm_values` these are the packs the other values find, and none when every value waits. Empty before a search.",
    }),
  }),
);

export const DailyPriceGuidanceCreate = named(
  "DailyPriceGuidanceCreate",
  "Start a session from B10, with the zones the page compares: when the buyer sends a sentence or presses the microphone, not when the page opens. Another choice of zones is another session.",
  input({
    zone_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: MOST_ZONES,
      uniqueItems: true,
      description: "As `listDailyProducts`' `zone_id`: one that isn't active answers ZONE_NOT_ACTIVE.",
    }),
  }),
);

export const DailyPriceConfirmAnswer = named(
  "DailyPriceConfirmAnswer",
  "Every value that waits for a tap confirmed at once, as the page shows them together; one that's wrong is removed with `clear` first. With none waiting, it changes no filter.",
  input({ kind: Type.Literal("confirm") }),
);

export const DailyPriceNameAnswer = named(
  "DailyPriceNameAnswer",
  "The product's name confirmed or written, read as `listDailyProducts`' `q`, by no model.",
  input({
    kind: Type.Literal("name"),
    name: displayText(
      100,
      "The filter's own to confirm it, or another. One that looks like contact details answers INVALID_REQUEST (T68).",
    ),
  }),
);

export const DailyPriceGradeAnswer = named(
  "DailyPriceGradeAnswer",
  "A grade picked, as the catalog spells it.",
  input({ kind: Type.Literal("grade"), grade: Type.String({ minLength: 1, maxLength: 60 }) }),
);

export const DailyPriceSizeAnswer = named(
  "DailyPriceSizeAnswer",
  "A size picked. Sizes are compared in base units, so 0.75 l and 750 ml are one.",
  input({ kind: Type.Literal("size"), size: PackSizeInput }),
);

export const DailyPriceClearAnswer = named(
  "DailyPriceClearAnswer",
  'A filter removed. On a skippable `choose_brand`, `choose_grade` or `choose_size`, that field cleared is its "Je ne sais pas": no such filter, and the session doesn\'t ask it again.',
  input({
    kind: Type.Literal("clear"),
    field: Type.Enum(["name", "category", "brand", "grade", "size", "attribute"]),
    key: opt(attributeKey("With `attribute`: the attribute; required then, refused otherwise.")),
  }),
);

export const DailyPriceAnswer = tagged(
  "DailyPriceAnswer",
  "A tap applied to the filters directly, with no model call (ai §4.2). A pack isn't one: the buyer opens its comparison.",
  "kind",
  [
    DailyPriceConfirmAnswer,
    DailyPriceNameAnswer,
    SelectionCategoryAnswer,
    SelectionBrandAnswer,
    DailyPriceGradeAnswer,
    DailyPriceSizeAnswer,
    SelectionAttributeAnswer,
    SelectionUnknownAnswer,
    DailyPriceClearAnswer,
  ],
);

// ─── A lead's private offer (merchant_private_offer) ─────────────────────────────────────────────

export const OfferGuidanceDraft = named(
  "OfferGuidanceDraft",
  "The structured values the session proposes for M06's form, from the shop's own words (ai §7.2): the registration among the lead's matches, the unit price, the warranty and the validity. Never the note, the fees or their labels, which the buyer reads and the shop types, and never a value the shop didn't state (T67, \"computed, never inferred\"). Nothing here is an offer: `createOffer` sends one, under its own key.",
  Type.Object({
    registration_id: opt(sourced({ value: id() }, "One of the lead's `matches`.")),
    unit_price_xof: opt(
      sourced({ value: amountXof("The price of one unit, as the shop said it.", 1) }, "The unit price."),
    ),
    warranty_months: opt(sourced({ value: Type.Integer({ minimum: 0, maximum: 60 }) }, "The warranty, in months.")),
    valid_until: opt(
      sourced(
        { value: instant("When the offer would lapse: at most the request's expiry.") },
        "The validity, from the shop's words (\"valable 3 jours\") by the server's clock (T1).",
      ),
    ),
  }),
);

export const OfferGuidance = named(
  "OfferGuidance",
  "A shop's session on one lead (M06; ai §7.2), bound to the branch and the lead, for its staff holding `answer_requests` while the eligibility predicate admits the branch (T20, T65). The session holds the lead as `getLead` shows it: never the budget or the buyer (T8, T68), and never another shop's offer (T10). It answers as `createOffer` does: a lead the branch can't read, NOT_FOUND (T7); one that ended, STATE_CONFLICT; a revision the request has left, OFFER_STALE.",
  Type.Object({
    ...sessionFields,
    mode: Type.Literal("merchant_private_offer"),
    branch: BranchRef,
    intent_id: id("The lead's request, as `getLead` names it."),
    intent_revision: Type.Integer({ minimum: 1, description: "The request's revision the session answers (T26)." }),
    draft: OfferGuidanceDraft,
  }),
);

export const OfferGuidanceAnswer = named(
  "OfferGuidanceAnswer",
  "Values chosen, typed or confirmed on M06's form, applied directly with no model call; a field sent with the value proposed confirms it. At least one.",
  input(
    {
      registration_id: opt(id()),
      unit_price_xof: opt(amountXof("The price of one unit.", 1)),
      warranty_months: opt(Type.Integer({ minimum: 0, maximum: 60 })),
      valid_until: opt(instant("At most the request's expiry.")),
    },
    { minProperties: 1 },
  ),
);

// ─── A Plan d'offre's terms (merchant_offering_plan_creation; Stage 6) ───────────────────────────

const branchDay = (description: string) =>
  Type.String({ pattern: "^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$", description });

export const CampaignTermsHeard = named(
  "CampaignTermsHeard",
  "What the shop's last message says of its plan, for M13's fields (ai §10.1): each number, price and day read by the server in the shop's own words, never a value the model gave. A field the words don't speak of is absent, and one said beyond what a plan may be is given as it was said: `previewBranchCampaign` says so under its field, as if it had been typed. Never the product, the condition, the opening or the end of cancellations.",
  Type.Object({
    places: opt(Type.Integer({ minimum: 0, maximum: 100_000, description: "« Pièces pour ce plan »." })),
    minimum: opt(
      Type.Integer({
        minimum: 0,
        maximum: 100_000,
        description: "« Il faut au moins 5 acheteurs »: heard, though a new plan needs none (ADR-095).",
      }),
    ),
    warranty_months: opt(Type.Integer({ minimum: 0, maximum: 1_000, description: "0 for no warranty." })),
    tiers: opt(
      Type.Array(
        Type.Object({
          from: Type.Integer({
            minimum: 0,
            maximum: 100_000,
            description:
              "From how many pieces: a shop that says « 10 acheteurs » or « 10 pièces » says the same threshold.",
          }),
          unit_xof: amountXof("What everyone then pays."),
        }),
        {
          minItems: 1,
          maxItems: 10,
          description:
            "The prices said, from the fewest pieces to the most, each number once. When there are two or more and the first is from 1, they are all the plan's prices; otherwise each joins those on the page, in place of the price already there for that number.",
        },
      ),
    ),
    upfront: opt(PaymentKind),
    deposit_xof: opt(amountXof("With `upfront` at `deposit`: how much.")),
    closes_on: opt(branchDay("The plan's last day, at the branch.")),
    closes_time: opt(
      Type.String({
        pattern: "^(?:[01][0-9]|2[0-3]):[0-5][0-9]$",
        description: "The hour it ends, at the branch: « 18:00 ».",
      }),
    ),
    pickup_from: opt(branchDay("The first day to collect.")),
    pickup_until: opt(branchDay("The last day to collect.")),
  }),
);

export const CampaignTermsHeardField = named(
  "CampaignTermsHeardField",
  "A field of `CampaignTermsHeard`.",
  Type.Enum([
    "places",
    "minimum",
    "warranty_months",
    "tiers",
    "upfront",
    "deposit_xof",
    "closes_on",
    "closes_time",
    "pickup_from",
    "pickup_until",
  ]),
);

export const CampaignGuidance = named(
  "CampaignGuidance",
  "A shop's session on one plan's terms (M13; ai §10.1), bound to the branch, for its maker while they hold `publish_offers` there (T20). The plan's draft stays on the phone: the session never learns what the shop changed on the page, so the app writes there the fields the last message gave and leaves every other as it is, but for a deposit already there when `upfront` is « full », which it clears. Nothing here checks, publishes or keeps a plan (T67).",
  Type.Object({
    ...sessionFields,
    mode: Type.Literal("merchant_offering_plan_creation"),
    branch: BranchRef,
    heard: CampaignTermsHeard,
    unsure: Type.Array(CampaignTermsHeardField, {
      maxItems: 10,
      uniqueItems: true,
      description:
        "The fields the last message speaks of without saying one value (« 20 ou 30 pièces », « la semaine prochaine »): the page keeps what it had and asks the shop to write them. Never one of `heard`.",
    }),
  }),
);

// ─── Voice (ai §11; ADR-049, ADR-060; T70; FQ96, FQ97) ───────────────────────────────────────────

export const VoiceConsent = named(
  "VoiceConsent",
  "The account's consent to cloud transcription (ai §11.1; FQ96), for both modes. `current` is true only when it was given for the disclosure in force: a new disclosure asks again before a recording.",
  Type.Object({
    state: Type.Enum(["none", "given", "withdrawn"]),
    disclosure_version: Type.Integer({
      minimum: 1,
      description:
        "The disclosure in force. The app shows its words from its own strings, by this version: an app without that version's words offers no microphone.",
    }),
    given_version: opt(Type.Integer({ minimum: 1, description: "The disclosure it was given for." })),
    current: Type.Boolean(),
    given_at: opt(instant("When it was given.")),
    withdrawn_at: opt(instant("When it was withdrawn.")),
    server_time: serverTime(),
  }),
);

export const VoiceConsentCreate = named(
  "VoiceConsentCreate",
  "Give consent for the disclosure shown: the version of the words the app displayed, never one echoed from `VoiceConsent`. Another version than the one in force answers STATE_CONFLICT, and the app reads it again.",
  input({ disclosure_version: Type.Integer({ minimum: 1 }) }),
);

export const VoiceRecordingCreate = named(
  "VoiceRecordingCreate",
  "Ask for a recording's signed upload URL (ai §11.1), with the account's consent current: otherwise VOICE_CONSENT_REQUIRED. One recording of at most 30 seconds (FQ60): longer answers AUDIO_TOO_LONG before anything is issued.",
  input({
    content_type: Type.Literal("audio/mp4", { description: "AAC in MPEG-4, as Expo's recorder writes it (ADR-049)." }),
    byte_size: Type.Integer({ minimum: 1, maximum: 1_000_000, description: "The file's exact size: at most 1 MB." }),
    duration_ms: Type.Integer({
      minimum: 1,
      maximum: 600_000,
      description:
        "Its length in milliseconds, as the recorder measured it: past 30 000, AUDIO_TOO_LONG, so the app tells the person rather than a malformed request.",
    }),
  }),
);

export const VoiceRecordingTicket = named(
  "VoiceRecordingTicket",
  "Where to put the recording: one `PUT` of the exact bytes to `upload_url`, with exactly the `headers` listed, before `expires_at`, as an upload's (UploadTicket; T15). It's private to its account, never logged or shared, and deleted as its transcription ends, or within the day if it's never transcribed (ADR-060).",
  Type.Object({
    recording_id: id(),
    upload_url: Type.String({
      format: "uri",
      pattern: "^https://",
      description: "A signed URL for this one pending object.",
    }),
    headers: Type.Array(Type.Object({ name: Type.String(), value: Type.String() }), {
      description:
        "The headers the `PUT` sends, each exactly: the declared `Content-Type`, and `Cache-Control: no-store`.",
    }),
    expires_at: instant("When the URL stops working."),
    server_time: serverTime(),
  }),
);

export const VoiceTranscript = named(
  "VoiceTranscript",
  "The recording's transcript, for its owner alone (T70), in the same answer as the transcription: the recording is deleted as it ends (ADR-060). The app shows it editable; it goes nowhere until the person sends it as a message.",
  Type.Object({
    recording_id: id(),
    text: noteText(
      500,
      "As the speech provider heard it, trimmed by the server, so it can be sent back unedited as a message's `text`.",
    ),
    server_time: serverTime(),
  }),
);

// ─── Studio: models, spending, usage, unmet searches, measures ───────────────────────────────────

export const AiRole = named(
  "AiRole",
  "What a model does (ai §2.2): interpret words (`language`), embed catalog versions and searches (`embedding`), or transcribe a recording (`speech`). One active model per role.",
  Type.Enum(["language", "embedding", "speech"]),
);

export const AiProvider = named(
  "AiProvider",
  "Who answers: `fake`, the test adapter, deterministic and free; `cloudflare_workers_ai` (FQ59, on `dev` with synthetic data only).",
  Type.Enum(["fake", "cloudflare_workers_ai"]),
);

export const StudioAiModels = named(
  "StudioAiModels",
  "The active model per role and the prompt and response versions per mode (ai §12.1, §17; FQ59: Studio shows the model in use). Read only: a change of model is a PR the founder approves, evaluated first (ADR-047). Never an account id, a token or an endpoint (T57).",
  Type.Object({
    models: Type.Array(
      Type.Object({
        role: AiRole,
        provider: AiProvider,
        model: Type.String({
          description: 'The provider\'s model name: "@cf/ibm-granite/granite-4.0-h-micro", or "fake".',
        }),
        since: instant("When it became active."),
      }),
    ),
    prompts: Type.Array(
      Type.Object({
        mode: AiMode,
        prompt_version: Type.Integer({ minimum: 1 }),
        response_version: Type.Integer({ minimum: 1, description: "The response schema's version (ai §12.2)." }),
        since: instant("When it became active."),
      }),
    ),
    server_time: serverTime(),
  }),
);

const usdMicros = (description: string) =>
  Type.Integer({
    minimum: 0,
    description: `${description} In whole micro-dollars (US$ 0.000001), never a float (FQ95).`,
  });

export const StudioAiSpending = named(
  "StudioAiSpending",
  "The month's AI spending against its limit (ai §15.3; FQ63: US$25 a month across `dev` and the pilot), in US dollars, never converted to F CFA (FQ95). The limit is a server setting a PR changes. At 100 %, every model call stops until the month ends, a state of the month rather than a switch: the manual paths, catalog keyword search and every transaction stay (T69), and indexing jobs wait. The alerts reach the founder in Studio alone (FQ98).",
  Type.Object({
    month: Type.String({ pattern: "^[0-9]{4}-(?:0[1-9]|1[0-2])$", description: 'In UTC: "2026-12".' }),
    limit_usd_micros: usdMicros("The month's limit."),
    spent_usd_micros: usdMicros("Spent so far this month, as the API counts the provider's prices."),
    used_basis_points: Type.Integer({
      minimum: 0,
      description: "Spent over the limit, in hundredths of a percent: 4 700 is 47 %.",
    }),
    thresholds: Type.Array(
      Type.Object({ threshold: AiThreshold, crossed_at: opt(instant("When it was crossed this month.")) }),
      { minItems: 3, maxItems: 3 },
    ),
    stopped: Type.Boolean({ description: "Inference stopped for the rest of the month." }),
    stopped_at: opt(instant("With `stopped`: when.")),
    resumes_at: instant(
      "The next month's start, in Africa/Ouagadougou's time, which is UTC: inference resumes where its switch is still on (FQ98).",
    ),
    server_time: serverTime(),
  }),
);

export const AiUsagePeriod = named(
  "AiUsagePeriod",
  "The periods usage is counted over, in UTC, Africa/Ouagadougou's time: today, from its 00:00; the last 7 days, today and the six days before it, from 00:00 six days ago; this month, from its first instant; each up to now; and last month, whole.",
  Type.Enum(["today", "last_7_days", "this_month", "last_month"]),
);

/** A period's figures, as a row, a mode, a model and the whole period count them (migration 0037's `app.ai_usage`). */
const usageFigures = {
  requests: count("Calls to the model, whatever their outcome; a cache answer isn't one (`cache_hits` counts those)."),
  input_tokens: count("A language or embedding model's input, in the provider's tokens: a count, never a credential."),
  output_tokens: count("A language model's output, in the provider's tokens: a count, never a credential."),
  audio_seconds: count("Speech transcribed."),
  cache_hits: count(
    "Answers served from a cache, with no call (ai §15.1): a language model's validated answer, or the vector of words a guidance session embedded already, for that session alone; a transcription is never cached.",
  ),
  errors: count("Calls that failed or timed out."),
  policy_rejects: count("Calls whose answer validation refused (ai §16.2): their de-identified records are Stage 8's."),
  latency_median_ms: opt(
    count(
      "The calls' median, cache answers left out: a latency one of them took (the nearest rank, `percentile_disc`), worked out from the calls themselves. Absent when these figures count no call.",
    ),
  ),
  latency_p95_ms: opt(
    count("The calls' 95th percentile, cache answers left out, the same way. Absent when these figures count no call."),
  ),
  cost_usd_micros: usdMicros("The period's cost."),
};

const modelName = () =>
  Type.String({
    minLength: 1,
    maxLength: 120,
    pattern: "^[\\x21-\\x7E]{1,120}$",
    description:
      'The provider\'s model name, printable ASCII without a space: "@cf/ibm-granite/granite-4.0-h-micro", or "fake".',
  });

const cacheShare = () =>
  opt(
    Type.Integer({
      minimum: 0,
      maximum: 10_000,
      description:
        "The validated cache's share of the answers it could give: a language model's cache hits over its calls and those hits together, in hundredths of a percent, rounded down (2 364 is 23,64 %); an embedding's cache hits count in `cache_hits` alone. Absent where a language model had neither a call nor a cache hit to count (Studio shows it as not applying): the catalog's indexing, an embedding or speech model, a mode whose language calls all went to the test adapter.",
    }),
  );

export const StudioAiUsage = named(
  "StudioAiUsage",
  "AI usage over a period, by mode, role and model (ai §17; cat §13.3), as counts and aggregates only: never a search, a transcript, a prompt, a budget or a person (T68). A row or a mode with no `mode` is the catalog's indexing (ADR-048). The API counts, sums and divides, so Studio adds nothing up: `total`, `by_mode` and `by_model` count the live providers' calls and cache answers (every provider but `fake`), `test_adapter` the test adapter's apart, each median and 95th percentile worked out from the calls themselves, never from the rows'.",
  Type.Object({
    period: AiUsagePeriod,
    from: instant("The period's start, included."),
    to: instant(
      "The period's end, excluded: a period runs from `from` up to, not including, `to`. For an open period (today, the last 7 days, this month), now, the answer's `server_time`; for last month, this month's first instant, so November's runs to 2026-12-01T00:00:00Z.",
    ),
    total: Type.Object(
      { ...usageFigures, cache_share_basis_points: cacheShare() },
      { description: "The whole period, every mode, role and model, the test adapter's left out." },
    ),
    by_mode: Type.Array(Type.Object({ mode: opt(AiMode), ...usageFigures, cache_share_basis_points: cacheShare() }), {
      description:
        "One item per mode with at least one call or cache answer on a live provider, the test adapter's left out: in AiMode's order, then the catalog's indexing (no `mode`).",
    }),
    by_model: Type.Array(
      Type.Object({
        role: AiRole,
        provider: AiProvider,
        model: modelName(),
        ...usageFigures,
        cache_share_basis_points: cacheShare(),
      }),
      {
        description:
          "One item per live model with at least one call or cache answer, every mode together, the test adapter left out: by role in AiRole's order, then provider and model in code-point order.",
      },
    ),
    test_adapter: opt(
      Type.Object(usageFigures, {
        description:
          "The test adapter's use, every mode and role together, kept out of `total`, `by_mode` and `by_model`; it costs nothing. Absent when it wasn't used in the period.",
      }),
    ),
    rows: Type.Array(
      Type.Object({
        mode: opt(AiMode),
        role: AiRole,
        provider: AiProvider,
        model: modelName(),
        ...usageFigures,
      }),
      {
        description:
          "One per mode, role, provider and model used, the test adapter's included: by mode as `by_mode` orders modes, then by role, provider and model as `by_model` orders models.",
      },
    ),
    server_time: serverTime(),
  }),
);

export const StudioUnmetSearch = named(
  "StudioUnmetSearch",
  "A search that found nothing published, as FQ94 lets Studio see it: by category and the normalized product term, with digits and amounts taken out and none that held a contact detail, a number in words or a place, counted over the month, and listed only once at least three accounts searched it, never which ones, and never the search's text, zone or time of day (T68). Studio's admin and support read it. Nothing is created from it: the founder decides in the catalog's editor.",
  Type.Object({
    category: opt(Category),
    term: Type.String({ minLength: 1, maxLength: 80, description: '"ventilateur sur pied".' }),
    searches: count("Searches this month, an account's counted once a day."),
    last_searched_on: Type.String({
      pattern: "^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$",
      description:
        'The date of the last search, in Africa/Ouagadougou\'s time, which is UTC: "2026-12-01", never its time of day (FQ94).',
    }),
  }),
);

export const StudioUnmetSearchPage = named(
  "StudioUnmetSearchPage",
  "Unmet searches, by count, then the latest, then term.",
  Type.Object({
    items: Type.Array(StudioUnmetSearch),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const StudioCatalogMeasures = named(
  "StudioCatalogMeasures",
  "cat §13.3's catalog measures over a period, as counts: never a request, a search's words or a person.",
  Type.Object({
    period: AiUsagePeriod,
    published_entries: count("Published families and variants."),
    registered_entries: count("Published variants at least one active branch registered (catalog coverage)."),
    selection_sessions: count("Mes produits sessions started."),
    selection_completed: count(
      "Those that ended in a registration (selection completion): a product of the session's last list, registered at its branch before the session expired or was let go, by anyone there and by any way of registering it. So it's the most it can be, never an exact count.",
    ),
    unmet_searches: count(
      "Signed-in accounts' searches, typed or said to the guidance, that found nothing published, an account's of a term counted once a day (FQ94).",
    ),
    submissions_open: count(
      "Missing-product submissions waiting for Studio: the shops' proposals and the buyers' suggestions.",
    ),
    oldest_submission_at: opt(instant("The oldest of those.")),
    duplicates_merged: count("Variants merged into another."),
    irrelevant_reports: count(
      "Shops' reports of a request as not for them (reportIntent's `not_relevant`), once per shop and request (FQ102).",
    ),
    eligibility_denials: count(
      "Attempts on an open request that the eligibility predicate refused (T65), a shop's on a request counted once a day.",
    ),
    server_time: serverTime(),
  }),
);

// ─── Studio: the vocabulary (ai §17; ADR-041) ────────────────────────────────────────────────────

export const VocabularyStatus = named(
  "VocabularyStatus",
  "active: the interpreter reads it; retired: kept with its history, read by nothing.",
  Type.Enum(["active", "retired"]),
);

const termFields = {
  id: id(),
  version: version(),
  phrase: Type.String({ description: 'The local word or phrase, as buyers and shops say it: "ventilo".' }),
  status: VocabularyStatus,
  saved_at: instant("When it was last saved: created, changed or retired."),
  saved_by: Operator,
};

export const VocabularyCategoryTerm = named(
  "VocabularyCategoryTerm",
  'A word for a category ("frigo" for Réfrigérateurs).',
  Type.Object({ kind: Type.Literal("category"), ...termFields, category: Category }),
);
export const VocabularyValueTerm = named(
  "VocabularyValueTerm",
  'A word for an attribute\'s value in a category ("double puce": Double SIM, Oui).',
  Type.Object({ kind: Type.Literal("attribute_value"), ...termFields, category: Category, value: AttributeValue }),
);
export const VocabularyClarifyTerm = named(
  "VocabularyClarifyTerm",
  'A phrase that must be clarified between categories ("portable": Téléphones or Ordinateurs), which the session asks with choose_category (ai §5.2).',
  Type.Object({
    kind: Type.Literal("clarify"),
    ...termFields,
    categories: Type.Array(Category, { minItems: 2, maxItems: 5 }),
  }),
);

export const StudioVocabularyTerm = tagged(
  "StudioVocabularyTerm",
  "A term of Studio's vocabulary (ai §17): data the interpreter reads, never an instruction (T68), and never a product's alias, which is the catalog entry's own and makes a new catalog version (ADR-041). It makes no catalog version and enters no search index.",
  "kind",
  [VocabularyCategoryTerm, VocabularyValueTerm, VocabularyClarifyTerm],
);

export const StudioVocabularyPage = named(
  "StudioVocabularyPage",
  "Terms by phrase in French order, then id.",
  Type.Object({
    items: Type.Array(StudioVocabularyTerm),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
  }),
);

export const StudioVocabularyChange = named(
  "StudioVocabularyChange",
  "One change of a term, for the audit trail (ai §16.2).",
  Type.Object({
    version: Type.Integer({ minimum: 1, description: "The term's version after it." }),
    action: Type.Enum(["created", "changed", "retired"]),
    reason: Type.String(),
    by: Operator,
    at: instant("When."),
  }),
);

export const StudioVocabularyTermDetail = named(
  "StudioVocabularyTermDetail",
  "A term with its history, newest first.",
  Type.Object({ term: StudioVocabularyTerm, changes: Type.Array(StudioVocabularyChange) }),
);

const phrase = () =>
  Type.String({
    minLength: 1,
    maxLength: 60,
    pattern: "^\\S(?:.*\\S)?$",
    description:
      "One line, no space at either end; compared without accents, case or punctuation, so a phrase another active term holds answers INVALID_REQUEST naming `phrase`.",
  });

export const VocabularyCategoryInput = named(
  "VocabularyCategoryInput",
  "A word for a category: an active category, or NOT_FOUND naming `category_id`.",
  input({ kind: Type.Literal("category"), phrase: phrase(), category_id: id(), reason: reason() }),
);
export const VocabularyValueInput = named(
  "VocabularyValueInput",
  "A word for one of the category's published schema's values: another answers INVALID_REQUEST naming `value`.",
  input({
    kind: Type.Literal("attribute_value"),
    phrase: phrase(),
    category_id: id(),
    value: AttributeValueInput,
    reason: reason(),
  }),
);
export const VocabularyClarifyInput = named(
  "VocabularyClarifyInput",
  "A phrase to clarify between two to five active categories.",
  input({
    kind: Type.Literal("clarify"),
    phrase: phrase(),
    category_ids: Type.Array(id(), { minItems: 2, maxItems: 5, uniqueItems: true }),
    reason: reason(),
  }),
);

export const StudioVocabularyTermInput = tagged(
  "StudioVocabularyTermInput",
  "A term as Studio adds it, or restates it whole to change it (`If-Match` the version read).",
  "kind",
  [VocabularyCategoryInput, VocabularyValueInput, VocabularyClarifyInput],
);

export const StudioVocabularyRetirement = named(
  "StudioVocabularyRetirement",
  "Retire a term, with the reason.",
  input({ reason: reason() }),
);

// ─── Studio: the index (ai §17; cat §11.2, §13.2; ADR-048) ───────────────────────────────────────

export const IndexingJobState = named(
  "IndexingJobState",
  "pending, waiting its turn; running; suspended while inference is stopped, by the spending limit or `ai_embeddings`'s switch, kept until it resumes; failed, with its reason, after three tries, until retried; stale, its catalog version superseded, its entry archived or merged, or its model no longer the one indexing (a reindex began), before it was indexed, so it's never retried and retrieval never reads it; done, its vector made, or one of the same text and model found with no call.",
  Type.Enum(["pending", "running", "suspended", "failed", "stale", "done"]),
);

export const IndexingFailure = named(
  "IndexingFailure",
  "Why a job failed, in Studio's own words, never the provider's text (T13, T57): the provider was unreachable, refused the call, answered an invalid vector, or took too long, each after its retries.",
  Type.Enum(["provider_unavailable", "provider_refused", "invalid_output", "timed_out"]),
);

export const StudioIndexingJob = named(
  "StudioIndexingJob",
  "One catalog version's embedding job for one model (ADR-048): one embedding per searchable version and model (cat §13.2). `model`, the embedding model the job is for, whose vector a done job made: the model retrieval reads, or while a reindex runs the reindex's, which alone indexes a version published meanwhile.",
  Type.Object({
    id: id(),
    version: version(),
    entry: StudioCatalogEntryRef,
    catalog_version: Type.Integer({ minimum: 1 }),
    model: modelName(),
    state: IndexingJobState,
    failure: opt(IndexingFailure),
    attempts: count("Calls made."),
    queued_at: instant("When the job was queued: its version's publication, or a reindex's start."),
    finished_at: opt(instant("When it was done, failed or went stale.")),
  }),
);

export const StudioIndexingRetry = named(
  "StudioIndexingRetry",
  "Relancer's reason, kept in the job's history (S02 / Indexation, F25's « Motif »).",
  input({ reason: reason("Why the job is retried, kept in its history (spec §19).") }),
);

export const StudioReindex = named(
  "StudioReindex",
  "The catalog's reindex (ai §17): when the embedding model changes, each entry's current published version is indexed again for it, and retrieval by meaning keeps reading the old model's vectors until the new one has them all (a version published meanwhile is indexed for the new model alone, so it's found by meaning once the reindex is done, and by exact and keyword search at once). `model` is the model indexed for; `done` of `total` versions have its vector (F23's « 18 / 24 »), counted alike whether the reindex runs or is suspended, which keeps its progress (F26). A failed job keeps it running, `done` below `total`, until it's retried and done.",
  Type.Object({
    state: Type.Enum(["none", "running", "suspended", "done"], {
      description:
        "none, no reindex since the first indexing, `model` the one retrieval reads and `done` below `total` while the first indexing runs; running; suspended while inference is stopped, by the spending limit or `ai_embeddings`'s switch, its progress kept; done, every version indexed for `model`, which retrieval reads from then on.",
    }),
    model: opt(modelName()),
    done: count("Versions indexed for the model."),
    total: count("Versions to index for the model."),
    started_at: opt(instant("When the model changed.")),
    finished_at: opt(instant("When its last version was indexed.")),
    server_time: serverTime(),
  }),
);

export const StudioIndexingJobPage = named(
  "StudioIndexingJobPage",
  "Jobs, newest first, with the index's health beside them.",
  Type.Object({
    items: Type.Array(StudioIndexingJob),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    pending: count("Jobs pending: waiting their turn, not yet running."),
    running: count("Jobs running: a call made, its answer not yet written."),
    suspended: count("Jobs suspended."),
    failed: count("Jobs failed."),
    stale: count("Jobs gone stale, never retried."),
    oldest_pending_at: opt(instant("When the oldest pending job was queued.")),
    latency_p95_ms: opt(
      count(
        "From queued to done, 95th percentile over the jobs publications queued and finished in the last 7 days, a reindex's left out (ai §17.1's target: 60 s).",
      ),
    ),
    server_time: serverTime(),
  }),
);
