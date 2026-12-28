// Stage 2A's examples (api slice 1): Ben's guided request for a 43-inch Smart TV with Wi-Fi, Boutique A's
// Mes produits search and its guided offer on Ben's lead, his search in Le Prix du Jour for rice (Stage 3
// slice 11), the voice consent and a recording, and
// Studio's AI pages, in the specs' world (fixtures/world.ts) on 2 December. Every word, recording,
// count and cost is synthetic (FQ22, FQ59); the URLs point nowhere (T60). Ben's budget appears only in
// his own session's examples (T8), and no Studio example names a search's words, a transcript or a
// person (T68).
import {
  ecranorCard,
  ecranorEntry,
  familyTv43Entry,
  fullHd,
  regEcranorNew,
  telesahelCard,
  telesahelEntry,
  televiseurs,
  value43,
  wifiYes,
} from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { riz10Card, rizCard, rizWend } from "./prices.ts";
import { branches, categories, people, SERVER_TIME, zones } from "./world.ts";

const founder = { user_id: people.founder.id };
const CREATED = SERVER_TIME; // 08:40
const ANSWERED = "2026-12-02T08:41:00Z";
const tv = { ...televiseurs, parent_id: categories.electronique.id };

const step = (component: string, question: string, extra: object = {}) => ({
  component,
  question,
  skippable: false,
  ...extra,
});
const explicit = { source: "explicit", confirmation_required: false };
const inferred = { source: "inferred", confirmation_required: true };
// A budget, a price or a validity read from words waits for a tap whatever its source (T8, T67).
const read = { source: "explicit", confirmation_required: true };
const confirmed = { source: "confirmed", confirmation_required: false };
const dayAfter = (instant: string) => new Date(Date.parse(instant) + 86_400_000).toISOString().replace(".000Z", "Z");
/** A session's change at `instant`: its expiry moves to 24 hours later (FQ98). */
const at = (instant: string) => ({ expires_at: dayAfter(instant), server_time: instant });

// ── Ben's session ──
const sessionBase = {
  id: "aig_ben_tv43",
  mode: "individual_search",
  voice_available: true,
  created_at: CREATED,
  extra_zones: [],
};
const created = {
  ...sessionBase,
  version: 1,
  status: "created",
  step: step("describe", "describe_need"),
  terms: { requirements: [], unknown_keys: [] },
  candidates: [],
  messages_left: 30,
  ...at(CREATED),
};
const understoodTerms = {
  category: { category: tv, ...explicit },
  product: { entry: familyTv43Entry, ...inferred },
  requirements: [
    { value: value43, importance: "required", ...explicit },
    { value: wifiYes, importance: "required", ...explicit },
  ],
  unknown_keys: [],
  condition: { value: "new", ...inferred },
  quantity: { value: 1, source: "default", confirmation_required: false },
  max_total_xof: { value: 185_000, ...read },
};
const candidates = [
  { entry: ecranorEntry, registrations: 2 },
  { entry: telesahelEntry, registrations: 1 },
];
const understood = {
  ...sessionBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("confirm_values", "confirm_values"),
  terms: understoodTerms,
  candidates,
  messages_left: 29,
  ...at(ANSWERED),
};
const askResolution = {
  ...understood,
  version: 3,
  terms: {
    ...understoodTerms,
    product: { entry: familyTv43Entry, ...confirmed },
    condition: { value: "new", ...confirmed },
    max_total_xof: { value: 185_000, ...confirmed },
  },
  step: step("choose_value", "choose_attribute", {
    attribute_key: "resolution",
    option_values: ["hd", "full_hd", "uhd_4k"],
    skippable: true,
  }),
  ...at("2026-12-02T08:42:00Z"),
};
const ready = {
  ...askResolution,
  version: 4,
  status: "ready_for_review",
  terms: {
    ...askResolution.terms,
    requirements: [...askResolution.terms.requirements, { value: fullHd, importance: "preferred", ...explicit }],
  },
  step: step("review", "review_request"),
  candidates: [{ entry: ecranorEntry, registrations: 2 }],
  ...at("2026-12-02T08:43:00Z"),
};
const noMatch = {
  ...sessionBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("no_match", "no_match"),
  terms: { category: { category: tv, ...inferred }, requirements: [], unknown_keys: [] },
  candidates: [],
  messages_left: 29,
  ...at(ANSWERED),
};
const manual = {
  ...sessionBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("manual", "manual_form", { reason: "model_invalid" }),
  terms: { requirements: [], unknown_keys: [] },
  candidates: [],
  voice_available: false,
  messages_left: 29,
  ...at(ANSWERED),
};

// ── Boutique A's Mes produits search ──
const selectionBase = {
  id: "aig_boutique_a_select",
  mode: "merchant_product_selection",
  branch: branches.boutiqueAGounghin,
  voice_available: true,
  created_at: CREATED,
};
const selectionCreated = {
  ...selectionBase,
  version: 1,
  status: "created",
  step: step("describe", "describe_product"),
  filters: { attributes: [], unknown_keys: [] },
  candidates: [],
  messages_left: 30,
  ...at(CREATED),
};
const selectionFound = {
  ...selectionBase,
  version: 2,
  status: "ready_for_review",
  step: step("choose_product", "choose_product", { entry_ids: [ecranorCard.id, telesahelCard.id] }),
  filters: {
    category: { category: tv, ...inferred },
    attributes: [{ value: value43, ...explicit }],
    unknown_keys: [],
    condition: { value: "new", ...explicit },
  },
  candidates: [
    { entry: ecranorEntry, registered: true },
    { entry: telesahelEntry, registered: false },
  ],
  messages_left: 29,
  ...at(ANSWERED),
};
const selectionBranded = {
  ...selectionFound,
  version: 3,
  filters: { ...selectionFound.filters, brand: { value: "Écranor", ...explicit } },
  step: step("review", "review_selection"),
  candidates: [{ entry: ecranorEntry, registered: true }],
  ...at("2026-12-02T08:42:00Z"),
};

// ── Ben's search in Le Prix du Jour, on B10 at 9:10: the rices followed, two brands in three sacks each ──
const PRICES_AT = "2026-12-02T09:10:00Z";
const daily = (variant: object) => ({ variant, shops: 0 });
const riz5Card = {
  ...rizCard,
  id: "var_riz_parfume_marque_du_marche_5kg",
  title: "Riz parfumé Marque du Marché · sac de 5 kg",
  pack: { count: 1, size: { value: 5, unit: "kg" }, container: "sac" },
};
/** The same sacks under a second brand, as synthetic as the first (T60). */
const grenier = ({ pack }: typeof rizCard) => ({
  ...rizCard,
  id: `var_riz_parfume_marque_du_grenier_${String(pack.size.value)}kg`,
  title: `Riz parfumé Marque du Grenier · sac de ${String(pack.size.value)} kg`,
  brand: "Marque du Grenier",
  pack,
});
const riz25 = { variant: rizCard, shops: 1, lowest: rizWend, counted_until: rizWend.expires_at };
const priceBase = {
  id: "aig_ben_riz",
  mode: "daily_price_search",
  zones: [zones.gounghin, zones.pissy],
  voice_available: true,
  created_at: PRICES_AT,
};
const priceCreated = {
  ...priceBase,
  version: 1,
  status: "created",
  step: step("describe", "describe_product"),
  filters: { attributes: [], unknown_keys: [] },
  candidates: [],
  messages_left: 30,
  ...at(PRICES_AT),
};
const priceBrands = {
  ...priceBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("choose_value", "choose_brand", { names: ["Marque du Grenier", "Marque du Marché"], skippable: true }),
  filters: { name: { value: "riz", ...explicit }, attributes: [], unknown_keys: [] },
  candidates: [
    riz25,
    ...[riz10Card, rizCard, riz5Card].map((card) => daily(grenier(card))),
    ...[riz10Card, riz5Card].map((card) => daily(card)),
  ],
  messages_left: 29,
  ...at("2026-12-02T09:11:00Z"),
};
const priceFound = {
  ...priceBrands,
  version: 3,
  status: "ready_for_review",
  step: step("choose_product", "choose_product", { entry_ids: [rizCard.id, riz10Card.id, riz5Card.id] }),
  filters: { ...priceBrands.filters, brand: { value: "Marque du Marché", ...explicit } },
  candidates: [riz25, daily(riz10Card), daily(riz5Card)],
  ...at("2026-12-02T09:12:00Z"),
};
const kg = (value: number) => ({ value, unit: "kg" });
const priceSizes = {
  ...priceBrands,
  version: 3,
  step: step("choose_value", "choose_size", { sizes: [kg(5), kg(10), kg(25)], skippable: true }),
  ...at("2026-12-02T09:12:00Z"),
};
const priceSized = {
  ...priceSizes,
  version: 4,
  status: "ready_for_review",
  step: step("choose_product", "choose_product", { entry_ids: [rizCard.id, grenier(rizCard).id] }),
  filters: { ...priceSizes.filters, size: { value: kg(25), ...explicit } },
  candidates: [riz25, daily(grenier(rizCard))],
  ...at("2026-12-02T09:13:00Z"),
};
const priceNoMatch = {
  ...priceBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("no_match", "no_match"),
  filters: { name: { value: "sucre", ...explicit }, attributes: [], unknown_keys: [] },
  candidates: [],
  messages_left: 29,
  ...at("2026-12-02T09:11:00Z"),
};
/** Words read through Studio's vocabulary, or spoken: the name waits for a tap (T67, T70). */
const priceConfirm = {
  ...priceBase,
  version: 2,
  status: "awaiting_clarification",
  step: step("confirm_values", "confirm_values"),
  filters: {
    name: { value: "riz", source: "explicit", confirmation_required: true },
    size: { value: kg(25), source: "explicit", confirmation_required: true },
    attributes: [],
    unknown_keys: [],
  },
  candidates: [],
  messages_left: 29,
  ...at("2026-12-02T09:11:00Z"),
};
const priceManual = {
  ...priceNoMatch,
  step: step("manual", "manual_form", { reason: "model_invalid" }),
  filters: { attributes: [], unknown_keys: [] },
  voice_available: false,
};

// ── Boutique A's guided offer on Ben's lead ──
const OFFER_AT = "2026-12-02T09:05:00Z";
const offerBase = {
  id: "aig_boutique_a_offer",
  mode: "merchant_private_offer",
  branch: branches.boutiqueAGounghin,
  intent_id: "int_tv43_a",
  intent_revision: 1,
  voice_available: false,
  created_at: OFFER_AT,
};
const offerCreated = {
  ...offerBase,
  version: 1,
  status: "created",
  step: step("describe", "describe_offer"),
  draft: {},
  messages_left: 30,
  ...at(OFFER_AT),
};
const offerDrafted = {
  ...offerBase,
  version: 2,
  status: "ready_for_review",
  step: step("confirm_values", "confirm_values"),
  draft: {
    registration_id: { value: regEcranorNew.id, ...inferred },
    unit_price_xof: { value: 145_000, ...read },
    warranty_months: { value: 6, ...explicit },
    valid_until: { value: "2026-12-05T09:06:00Z", ...read },
  },
  messages_left: 29,
  ...at("2026-12-02T09:06:00Z"),
};
const offerConfirmed = {
  ...offerDrafted,
  version: 3,
  step: step("review", "review_offer"),
  draft: {
    registration_id: { value: regEcranorNew.id, ...confirmed },
    unit_price_xof: { value: 145_000, ...confirmed },
    warranty_months: { value: 6, ...explicit },
    valid_until: { value: "2026-12-05T09:06:00Z", ...confirmed },
  },
  ...at("2026-12-02T09:07:00Z"),
};
const offerExplain = {
  ...offerDrafted,
  version: 3,
  status: "awaiting_clarification",
  step: step("explain", "explain_requirement", { attribute_key: "wifi" }),
  messages_left: 28,
  ...at("2026-12-02T09:07:00Z"),
};

// ── Boutique A's plan for its fan, said in a sentence (./branch-campaigns.ts) ──
const PLAN_AT = "2026-12-01T08:55:00Z";
const planBase = {
  id: "aig_boutique_a_plan",
  mode: "merchant_offering_plan_creation",
  branch: branches.boutiqueAGounghin,
  voice_available: false,
  created_at: PLAN_AT,
};
const planCreated = {
  ...planBase,
  version: 1,
  status: "created",
  step: step("describe", "describe_terms"),
  heard: {},
  unsure: [],
  messages_left: 30,
  ...at(PLAN_AT),
};
const planHeard = {
  ...planBase,
  version: 2,
  status: "ready_for_review",
  step: step("confirm_values", "confirm_values"),
  heard: {
    places: 30,
    minimum: 10,
    warranty_months: 6,
    tiers: [
      { from: 1, unit_xof: 15_000 },
      { from: 10, unit_xof: 13_500 },
      { from: 20, unit_xof: 12_000 },
    ],
    upfront: "deposit",
    deposit_xof: 3_000,
    closes_on: "2026-12-04",
    closes_time: "18:00",
    pickup_from: "2026-12-05",
    pickup_until: "2026-12-11",
  },
  unsure: [],
  messages_left: 29,
  ...at("2026-12-01T08:56:00Z"),
};
const planAdded = {
  ...planHeard,
  version: 3,
  heard: { tiers: [{ from: 30, unit_xof: 10_000 }] },
  messages_left: 28,
  ...at("2026-12-01T08:57:00Z"),
};
const planUnsure = {
  ...planHeard,
  heard: { places: 30 },
  unsure: ["tiers", "closes_on"],
};
const planManual = {
  ...planHeard,
  status: "awaiting_clarification",
  step: step("manual", "manual_form"),
  heard: {},
};

// ── Voice ──
const consentNone = { state: "none", disclosure_version: 1, current: false, server_time: SERVER_TIME };
const consentGiven = {
  state: "given",
  disclosure_version: 1,
  given_version: 1,
  current: true,
  given_at: SERVER_TIME,
  server_time: SERVER_TIME,
};
const ticket = (recordingId: string) => ({
  recording_id: recordingId,
  upload_url: `https://storage.example.invalid/object/upload/sign/private/voice/${recordingId}?token=mock`,
  headers: [
    { name: "Content-Type", value: "audio/mp4" },
    { name: "Cache-Control", value: "no-store" },
  ],
  expires_at: "2026-12-02T08:50:00Z",
  server_time: SERVER_TIME,
});

// ── Studio ──
const granite = "@cf/ibm-granite/granite-4.0-h-micro";
const gemma = "@cf/google/embeddinggemma-2";
const whisper = "@cf/openai/whisper-large-v3-turbo";
const prompts = [
  "individual_search",
  "merchant_product_selection",
  "merchant_private_offer",
  "merchant_offering_plan_creation",
].map((mode) => ({
  mode,
  prompt_version: 1,
  response_version: 1,
  since: "2026-12-01T10:00:00Z",
}));
const thresholds = (crossed: Record<number, string>) =>
  [50, 80, 100].map((threshold) =>
    crossed[threshold] === undefined ? { threshold } : { threshold, crossed_at: crossed[threshold] },
  );
/** A period's figures (StudioAiUsage's `total`, `by_mode`, `by_model` and `rows`): zero but for `fields`. */
const usageFigures = (fields: object) => ({
  requests: 0,
  input_tokens: 0,
  output_tokens: 0,
  audio_seconds: 0,
  cache_hits: 0,
  errors: 0,
  policy_rejects: 0,
  cost_usd_micros: 0,
  ...fields,
});
const usageRow = (fields: object) => usageFigures({ provider: "cloudflare_workers_ai", ...fields });
const term = (fields: object) => ({
  version: 1,
  status: "active",
  saved_at: "2026-12-01T11:00:00Z",
  saved_by: founder,
  ...fields,
});
const frigo = term({
  kind: "category",
  id: "voc_frigo",
  phrase: "frigo",
  category: { id: "cat_refrigerateurs", name: "Réfrigérateurs", parent_id: categories.electromenager.id },
});
const ventilo = term({
  kind: "category",
  id: "voc_ventilo",
  phrase: "ventilo",
  category: { id: "cat_ventilateurs", name: "Ventilateurs", parent_id: categories.electromenager.id },
});
const portable = term({
  kind: "clarify",
  id: "voc_portable",
  phrase: "portable",
  categories: [
    { id: "cat_telephones", name: "Téléphones", parent_id: categories.electronique.id },
    { id: "cat_ordinateurs", name: "Ordinateurs", parent_id: categories.electronique.id },
  ],
});
const fullHdTerm = term({ kind: "attribute_value", id: "voc_full_hd", phrase: "full hd", category: tv, value: fullHd });
const job = <T extends object>(fields: T) => ({
  version: 1,
  entry: { id: ecranorCard.id, kind: "variant", title: ecranorCard.title },
  catalog_version: 1,
  attempts: 1,
  queued_at: "2026-12-01T16:00:00Z",
  ...fields,
});
const failedJob = job({
  id: "idx_telesahel_43ts_2",
  entry: { id: telesahelCard.id, kind: "variant", title: telesahelCard.title },
  catalog_version: 2,
  model: gemma,
  state: "failed",
  failure: "provider_unavailable",
  attempts: 3,
  queued_at: "2026-12-02T08:00:00Z",
  finished_at: "2026-12-02T08:03:00Z",
});

export const AI_EXAMPLES: Record<string, Examples> = {
  createIntentGuidance: { created: { summary: "Ben opens B05 and starts a session", value: created } },
  getIntentGuidance: {
    resumed: { summary: "Ben comes back to B05: his session's last answer, with no new call", value: askResolution },
    expired: {
      summary: "A session 24 hours after its last change",
      value: { ...understood, status: "expired", server_time: "2026-12-03T09:00:00Z" },
    },
  },
  sendIntentGuidanceMessage: {
    understood: {
      summary:
        "« télé 43 pouces wifi, 185 000 maximum »: the family inferred, the values said, the condition to confirm",
      value: understood,
    },
    no_match: { summary: "Nothing published matches: B05 / Aucun résultat", value: noMatch },
    manual: { summary: "The model's answer failed twice: the manual form", value: manual },
  },
  answerIntentGuidance: {
    confirmed: {
      summary: "Ben confirms the family and the condition; an optional question follows",
      value: askResolution,
    },
    ready: { summary: "Ben chose Full HD as a preference: ready for review", value: ready },
  },
  discardIntentGuidance: {
    discarded: {
      summary: "Ben clears his search",
      value: { ...understood, version: 3, status: "discarded", ...at("2026-12-02T08:45:00Z") },
    },
  },
  getVoiceConsent: {
    none: { summary: "Not asked yet: B05 / Consentement comes first", value: consentNone },
    given: { summary: "Given for the disclosure in force", value: consentGiven },
  },
  recordVoiceConsent: { given: { summary: "Ben consents", value: consentGiven } },
  withdrawVoiceConsent: {
    withdrawn: {
      summary: "Withdrawn from Moi's preferences",
      value: { ...consentGiven, state: "withdrawn", current: false, withdrawn_at: "2026-12-02T09:00:00Z" },
    },
  },
  createIntentGuidanceRecording: { ticket: { summary: "Where Ben's recording goes", value: ticket("rec_ben_1") } },
  transcribeIntentGuidanceRecording: {
    transcript: {
      summary: "The transcript, for Ben to read and keep",
      value: { recording_id: "rec_ben_1", text: "télé 43 pouces avec wifi", server_time: "2026-12-02T08:40:20Z" },
    },
  },
  createProductSelectionGuidance: {
    created: { summary: "Boutique A · Gounghin opens M07's search", value: selectionCreated },
  },
  getProductSelectionGuidance: { found: { summary: "The search as it stands", value: selectionFound } },
  sendProductSelectionGuidanceMessage: {
    found: { summary: "« télé 43 pouces neuve »: two televisions, one already registered", value: selectionFound },
  },
  answerProductSelectionGuidance: {
    branded: { summary: "The shop picks the brand Écranor", value: selectionBranded },
  },
  discardProductSelectionGuidance: {
    discarded: {
      summary: "M07 closes",
      value: { ...selectionBranded, version: 4, status: "discarded", ...at("2026-12-02T08:45:00Z") },
    },
  },
  createProductSelectionRecording: {
    ticket: { summary: "Where the shop's recording goes", value: ticket("rec_boutique_a_1") },
  },
  transcribeProductSelectionRecording: {
    transcript: {
      summary: "The transcript, for the shop to read and keep",
      value: { recording_id: "rec_boutique_a_1", text: "télé Écranor 43 pouces", server_time: "2026-12-02T08:40:20Z" },
    },
  },
  createDailyPriceGuidance: { created: { summary: "Ben opens B10's search", value: priceCreated } },
  getDailyPriceGuidance: {
    found: { summary: "Ben comes back to B10: the packs found, with their prices as they are now", value: priceFound },
  },
  sendDailyPriceGuidanceMessage: {
    brands: { summary: "« le prix du riz »: six packs of two brands, so the brand is asked", value: priceBrands },
    found: { summary: "« riz Marque du Marché »: three sacks, one with a price", value: priceFound },
    spoken: {
      summary: "« le riz en sac de vingt-cinq kilos », said aloud: each value to confirm",
      value: priceConfirm,
    },
    no_match: { summary: "Nothing Le Prix du Jour follows matches", value: priceNoMatch },
    manual: { summary: "The model's answer failed twice: the words' own search", value: priceManual },
  },
  answerDailyPriceGuidance: {
    found: { summary: "Ben picks the brand Marque du Marché", value: priceFound },
    sizes: { summary: "Ben doesn't know the brand: the size is asked", value: priceSizes },
    sized: { summary: "Ben picks 25 kg: the two brands' sacks, one with a price", value: priceSized },
  },
  discardDailyPriceGuidance: {
    discarded: {
      summary: "Ben clears B10's search",
      value: { ...priceFound, version: 4, status: "discarded", ...at("2026-12-02T09:15:00Z") },
    },
  },
  createDailyPriceGuidanceRecording: {
    ticket: { summary: "Where Ben's recording goes", value: ticket("rec_ben_riz_1") },
  },
  transcribeDailyPriceGuidanceRecording: {
    transcript: {
      summary: "The transcript, for Ben to read and keep",
      value: {
        recording_id: "rec_ben_riz_1",
        text: "le prix du riz en sac de vingt-cinq kilos",
        server_time: PRICES_AT,
      },
    },
  },
  createOfferGuidance: { created: { summary: "Boutique A opens M06 on Ben's lead", value: offerCreated } },
  getOfferGuidance: { drafted: { summary: "The values proposed, each to confirm", value: offerDrafted } },
  sendOfferGuidanceMessage: {
    drafted: {
      summary: "« 145 000 l'unité, garantie 6 mois, valable 3 jours »: the form's values, never the note or the fees",
      value: offerDrafted,
    },
    explain: { summary: "The shop asks what the Wi-Fi requirement means", value: offerExplain },
  },
  answerOfferGuidance: { confirmed: { summary: "Every value confirmed: ready to send", value: offerConfirmed } },
  discardOfferGuidance: {
    discarded: {
      summary: "M06 closes",
      value: { ...offerConfirmed, version: 4, status: "discarded", ...at("2026-12-02T09:08:00Z") },
    },
  },
  createCampaignGuidance: {
    created: { summary: "Boutique A chooses to say its plan's terms", value: planCreated },
  },
  getCampaignGuidance: { heard: { summary: "What its last message said", value: planHeard } },
  sendCampaignGuidanceMessage: {
    heard: {
      summary:
        "« 30 pièces, au moins 10 acheteurs, 15 000 au début, 13 500 à partir de 10, 12 000 à partir de 20, acompte 3 000, garantie 6 mois, ça finit vendredi à 18 h, retrait du 5 au 11 décembre »",
      value: planHeard,
    },
    added: { summary: "« Et 10 000 à partir de 30 »: one more price, beside those on the page", value: planAdded },
    unsure: {
      summary: "« 30 pièces, entre 12 000 et 15 000, ça finit la semaine prochaine »: the prices and the day are left",
      value: planUnsure,
    },
    manual: { summary: "Nothing about a plan's terms: the page's own fields", value: planManual },
  },
  discardCampaignGuidance: {
    discarded: {
      summary: "The plan is published, or M13 closes",
      value: { ...planAdded, version: 4, status: "discarded", ...at("2026-12-01T09:05:00Z") },
    },
  },
  getStudioAiModels: {
    live: {
      summary: "Workers AI's models on `dev`",
      value: {
        models: [
          { role: "language", provider: "cloudflare_workers_ai", model: granite, since: "2026-12-01T10:00:00Z" },
          { role: "embedding", provider: "cloudflare_workers_ai", model: gemma, since: "2026-12-01T10:00:00Z" },
          { role: "speech", provider: "cloudflare_workers_ai", model: whisper, since: "2026-12-01T10:00:00Z" },
        ],
        prompts,
        server_time: SERVER_TIME,
      },
    },
    fake: {
      summary: "The test adapter answers every role",
      value: {
        models: ["language", "embedding", "speech"].map((role) => ({
          role,
          provider: "fake",
          model: "fake",
          since: "2026-11-30T10:00:00Z",
        })),
        prompts,
        server_time: SERVER_TIME,
      },
    },
  },
  getStudioAiBudget: {
    under: {
      summary: "US$0.03 of US$25 spent, the usage example's total; no threshold crossed",
      value: {
        month: "2026-12",
        limit_usd_micros: 25_000_000,
        spent_usd_micros: 30_812,
        used_basis_points: 12,
        thresholds: thresholds({}),
        stopped: false,
        resumes_at: "2027-01-01T00:00:00Z",
        server_time: SERVER_TIME,
      },
    },
    past_80: {
      summary: "84 % spent: 50 and 80 % crossed",
      value: {
        month: "2026-12",
        limit_usd_micros: 25_000_000,
        spent_usd_micros: 21_000_000,
        used_basis_points: 8400,
        thresholds: thresholds({ 50: "2026-12-01T14:00:00Z", 80: "2026-12-02T07:30:00Z" }),
        stopped: false,
        resumes_at: "2027-01-01T00:00:00Z",
        server_time: SERVER_TIME,
      },
    },
    stopped: {
      summary: "The limit reached: inference stopped until 1 January, manual paths on",
      value: {
        month: "2026-12",
        limit_usd_micros: 25_000_000,
        spent_usd_micros: 25_001_200,
        used_basis_points: 10000,
        thresholds: thresholds({
          50: "2026-12-01T14:00:00Z",
          80: "2026-12-02T07:30:00Z",
          100: "2026-12-02T08:30:00Z",
        }),
        stopped: true,
        stopped_at: "2026-12-02T08:30:00Z",
        resumes_at: "2027-01-01T00:00:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  getStudioAiUsage: {
    this_month: {
      summary: "December so far, synthetic tries only, with the test adapter apart",
      value: {
        period: "this_month",
        from: "2026-12-01T00:00:00Z",
        to: SERVER_TIME,
        total: {
          ...usageFigures({
            requests: 1355,
            input_tokens: 252_100,
            output_tokens: 49_600,
            audio_seconds: 2460,
            cache_hits: 384,
            errors: 6,
            policy_rejects: 2,
            latency_median_ms: 900,
            latency_p95_ms: 2500,
            cost_usd_micros: 30_812,
          }),
          // 384 cache hits over Granite's 1 240 calls and those 384, rounded down.
          cache_share_basis_points: 2364,
        },
        by_mode: [
          usageFigures({
            mode: "individual_search",
            requests: 1322,
            input_tokens: 248_000,
            output_tokens: 49_600,
            audio_seconds: 2460,
            cache_hits: 384,
            errors: 6,
            policy_rejects: 2,
            latency_median_ms: 950,
            latency_p95_ms: 2600,
            cost_usd_micros: 30_805,
            cache_share_basis_points: 2364,
          }),
          usageFigures({
            requests: 33,
            input_tokens: 4_100,
            latency_median_ms: 120,
            latency_p95_ms: 300,
            cost_usd_micros: 7,
          }),
        ],
        by_model: [
          usageRow({
            role: "language",
            model: granite,
            requests: 1240,
            input_tokens: 248_000,
            output_tokens: 49_600,
            cache_hits: 384,
            errors: 6,
            policy_rejects: 2,
            latency_median_ms: 900,
            latency_p95_ms: 2400,
            cost_usd_micros: 9_772,
            cache_share_basis_points: 2364,
          }),
          usageRow({
            role: "embedding",
            model: gemma,
            requests: 33,
            input_tokens: 4_100,
            latency_median_ms: 120,
            latency_p95_ms: 300,
            cost_usd_micros: 7,
          }),
          usageRow({
            role: "speech",
            model: whisper,
            requests: 82,
            audio_seconds: 2460,
            latency_median_ms: 1800,
            latency_p95_ms: 4100,
            cost_usd_micros: 21_033,
          }),
        ],
        test_adapter: usageFigures({ requests: 40, latency_median_ms: 2, latency_p95_ms: 4 }),
        rows: [
          usageRow({
            mode: "individual_search",
            role: "language",
            model: granite,
            requests: 1240,
            input_tokens: 248_000,
            output_tokens: 49_600,
            cache_hits: 384,
            errors: 6,
            policy_rejects: 2,
            latency_median_ms: 900,
            latency_p95_ms: 2400,
            cost_usd_micros: 9_772,
          }),
          usageRow({
            mode: "individual_search",
            role: "speech",
            model: whisper,
            requests: 82,
            audio_seconds: 2460,
            latency_median_ms: 1800,
            latency_p95_ms: 4100,
            cost_usd_micros: 21_033,
          }),
          usageRow({
            mode: "merchant_product_selection",
            role: "language",
            provider: "fake",
            model: "fake",
            requests: 40,
            latency_median_ms: 2,
            latency_p95_ms: 4,
          }),
          usageRow({
            role: "embedding",
            model: gemma,
            requests: 33,
            input_tokens: 4_100,
            latency_median_ms: 120,
            latency_p95_ms: 300,
            cost_usd_micros: 7,
          }),
        ],
        server_time: SERVER_TIME,
      },
    },
    last_month: {
      summary: "November, up to, not including, December's first instant: the test adapter alone",
      value: {
        period: "last_month",
        from: "2026-11-01T00:00:00Z",
        to: "2026-12-01T00:00:00Z",
        total: usageFigures({}),
        by_mode: [],
        by_model: [],
        test_adapter: usageFigures({ requests: 12, latency_median_ms: 2, latency_p95_ms: 3 }),
        rows: [
          usageRow({
            mode: "individual_search",
            role: "language",
            provider: "fake",
            model: "fake",
            requests: 12,
            latency_median_ms: 2,
            latency_p95_ms: 3,
          }),
        ],
        server_time: SERVER_TIME,
      },
    },
    empty: {
      summary: "No AI use today",
      value: {
        period: "today",
        from: "2026-12-02T00:00:00Z",
        to: SERVER_TIME,
        total: usageFigures({}),
        by_mode: [],
        by_model: [],
        rows: [],
        server_time: SERVER_TIME,
      },
    },
  },
  listStudioUnmetSearches: {
    month: {
      summary: "This month's unmet searches, from three accounts or more each",
      value: {
        items: [
          {
            category: categories.electromenager,
            term: "ventilateur sur pied",
            searches: 7,
            last_searched_on: "2026-12-01",
          },
          {
            category: categories.electronique,
            term: "chargeur rapide",
            searches: 4,
            last_searched_on: "2026-12-01",
          },
        ],
        server_time: SERVER_TIME,
      },
    },
    empty: { summary: "None this month", value: { items: [], server_time: SERVER_TIME } },
  },
  getStudioCatalogMeasures: {
    this_month: {
      summary: "December so far",
      value: {
        period: "this_month",
        published_entries: 33,
        registered_entries: 21,
        selection_sessions: 40,
        selection_completed: 29,
        unmet_searches: 18,
        submissions_open: 2,
        oldest_submission_at: "2026-11-29T10:00:00Z",
        duplicates_merged: 1,
        irrelevant_reports: 1,
        eligibility_denials: 3,
        server_time: SERVER_TIME,
      },
    },
  },
  listStudioVocabulary: {
    all: { summary: "The vocabulary's active terms", value: { items: [frigo, fullHdTerm, portable, ventilo] } },
    empty: { summary: "No term yet", value: { items: [] } },
  },
  getStudioVocabularyTerm: {
    portable: {
      summary: "« portable », to clarify between phones and computers",
      value: {
        term: portable,
        changes: [
          {
            version: 1,
            action: "created",
            reason: "Ambigu en ville : téléphone ou ordinateur",
            by: founder,
            at: "2026-12-01T11:00:00Z",
          },
        ],
      },
    },
  },
  createStudioVocabularyTerm: { created: { summary: "« frigo » for refrigerators", value: frigo } },
  updateStudioVocabularyTerm: {
    changed: {
      summary: "« full hd » restated",
      value: { ...fullHdTerm, version: 2, saved_at: SERVER_TIME },
    },
  },
  retireStudioVocabularyTerm: {
    retired: {
      summary: "« ventilo » retired",
      value: { ...ventilo, version: 2, status: "retired", saved_at: SERVER_TIME },
    },
  },
  listStudioIndexingJobs: {
    health: {
      summary: "One job failed; nothing pending",
      value: {
        items: [
          failedJob,
          job({ id: "idx_ecranor_43ex1_1", model: gemma, state: "done", finished_at: "2026-12-01T16:00:20Z" }),
        ],
        pending: 0,
        running: 0,
        suspended: 0,
        failed: 1,
        stale: 0,
        latency_p95_ms: 21_000,
        server_time: SERVER_TIME,
      },
    },
    suspended: {
      summary: "Inference stopped: the jobs wait",
      value: {
        items: [
          job({
            id: "idx_telesahel_43ts_3",
            entry: { id: telesahelCard.id, kind: "variant", title: telesahelCard.title },
            catalog_version: 3,
            model: gemma,
            state: "suspended",
            attempts: 0,
            queued_at: "2026-12-02T08:35:00Z",
          }),
        ],
        pending: 0,
        running: 0,
        suspended: 1,
        failed: 0,
        stale: 0,
        server_time: SERVER_TIME,
      },
    },
  },
  getStudioIndexingJob: { failed: { summary: "A job the provider didn't answer", value: failedJob } },
  retryStudioIndexingJob: {
    pending: {
      summary: "Retried: pending again",
      value: job({
        id: failedJob.id,
        entry: failedJob.entry,
        catalog_version: 2,
        model: gemma,
        version: 2,
        state: "pending",
        attempts: 3,
        queued_at: failedJob.queued_at,
      }),
    },
  },
  getStudioReindex: {
    running: {
      summary: "A new embedding model: 18 of 24 versions indexed for it (F23)",
      value: {
        state: "running",
        model: gemma,
        done: 18,
        total: 24,
        started_at: "2026-12-02T08:00:00Z",
        server_time: SERVER_TIME,
      },
    },
    suspended: {
      summary: "Inference stopped mid-way: the progress is kept (F26)",
      value: {
        state: "suspended",
        model: gemma,
        done: 18,
        total: 24,
        started_at: "2026-12-02T08:00:00Z",
        server_time: SERVER_TIME,
      },
    },
    done: {
      summary: "Every version indexed for the new model, which retrieval reads from then on",
      value: {
        state: "done",
        model: gemma,
        done: 24,
        total: 24,
        started_at: "2026-12-02T08:00:00Z",
        finished_at: "2026-12-02T08:30:00Z",
        server_time: SERVER_TIME,
      },
    },
    none: {
      summary: "No reindex since the first indexing",
      value: { state: "none", model: gemma, done: 24, total: 24, server_time: SERVER_TIME },
    },
  },
};
