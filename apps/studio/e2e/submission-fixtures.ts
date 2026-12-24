// S02's submissions v2 (slice 4a; cat §6.1 to §6.3; FQ54, FQ55, FQ79): answers for Studio's smoke
// tests that the contract's examples don't give (e2e/fixtures.ts says how the test front serves
// them, and e2e/geography.spec.ts checks each against the contract). The story follows the
// contract's (packages/contracts src/fixtures/submissions.ts): Maison Awa · Gounghin proposes the
// Télésahel 43TS on 1 December with its consent; Ben, at Studio, asks at 17:00 whether its Wi-Fi is
// built in and the shop answers at 18:30, correcting it; a buyer suggests the same television from
// the app. The queue adds a used fan waiting for its shop's answer, without consent, and the other
// states. Slice 4b's decisions answer as decideCatalogSubmission would: approved and registered,
// matched and not, information requested, rejected, and the proposal read again after a conflict
// (answered again by the shop, withdrawn). Slice 4d's decisions on the buyer's suggestion answer as
// decideCatalogSuggestion would: resolved to the Télésahel 43TS, information requested, rejected,
// an entry or a message the API won't take, and the suggestion read again after a conflict (answered
// again by the buyer). A reference photo is a short-lived address under the smoke
// tests' storage origin, opened as
// a link and never loaded (FQ56; T60). The buyer is Debby of the contract's world: the answers plant
// Debby's name and number in a field the contract doesn't name (`PLANTED_BUYER`), which no page may
// show or send (T9, T13). Nobody's real data.
import type { WebFixture } from "./fixtures.ts";
import { STORAGE } from "./photo-fixtures.ts";

const SERVER_TIME = "2026-12-02T08:40:00Z";
/** A buyer's details in a field the contract doesn't name, as a later API might add: e2e/submissions.spec.ts
 * checks no page holds them. */
export const PLANTED_BUYER = { display_name: "Debby", phone: "+22600000002" };
const ben = { user_id: "usr_founder", display_name: "Ben" };
const maisonAwa = { id: "mer_maison_awa", business_name: "Maison Awa" };
const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const awaGounghin = { id: "br_maison_awa_gounghin", merchant_id: maisonAwa.id, name: "Maison Awa", zone: gounghin };
const wend = { id: "mer_wend_electronique", business_name: "Wend Électronique" };
const pissy = { id: "zone_pissy", name: "Pissy" };
const wendPissy = { id: "br_wend_electronique_pissy", merchant_id: wend.id, name: "Wend Électronique", zone: pissy };
const televiseurs = "cat_televiseurs";
const ventilateurs = "cat_electromenager";

const ecran43 = { type: "number", key: "ecran_pouces", label: "Écran", value: 43, display: "43 pouces", on_card: true };
const wifi = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true };
const proposed = {
  category_id: televiseurs,
  product_name: "Smart TV 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  specs: [],
  attributes: [ecran43],
};
const corrected = { ...proposed, attributes: [ecran43, wifi] };
const asked = "Le Wi-Fi est-il intégré au téléviseur ? Ajoutez une photo de l’étiquette si possible.";
const answered = "Oui, le Wi-Fi est intégré. Photo de l’étiquette ajoutée.";
const request = {
  kind: "request",
  message: asked,
  reason: "Vérifier la fiche du fabricant.",
  by: ben,
  at: "2026-12-01T17:00:00Z",
};
const answer = { kind: "answer", message: answered, corrected, at: "2026-12-01T18:30:00Z" };
const photo = {
  id: "pho_telesahel_etiquette",
  url: `${STORAGE}/storage/v1/object/sign/monbro-private/proposals/pho_telesahel_etiquette.jpg?token=web-read`,
  width: 1200,
  height: 900,
};
const telesahel = { id: "var_telesahel_43ts", label: "Télésahel 43TS · 43 pouces" };

/** The Télésahel 43TS as Studio reads it once the shop answered: waiting for Studio again. */
const waiting = {
  id: "cpr_telesahel_43ts",
  merchant: maisonAwa,
  branch: awaGounghin,
  proposed,
  note: "Modèle reçu cette semaine, carton neuf.",
  photos: [photo],
  status: "submitted",
  possible_duplicates: [],
  created_at: "2026-12-01T15:00:00Z",
  version: 3,
  condition: "new",
  consented_at: "2026-12-01T15:00:00Z",
  current: corrected,
  exchanges: [request, answer],
  duplicates: [{ id: "csg_telesahel_43ts", source: "buyer", buyer: PLANTED_BUYER }],
  buyer: PLANTED_BUYER,
};
/** A used fan, sent without consent, whose shop hasn't answered yet. */
const fan = {
  id: "cpr_ventilateur_16",
  merchant: wend,
  branch: wendPissy,
  proposed: {
    category_id: ventilateurs,
    product_name: "Ventilateur sur pied 16 pouces",
    brand: "Ventisahel",
    pack: { count: 1 },
    specs: [],
  },
  photos: [],
  status: "needs_information",
  possible_duplicates: [],
  created_at: "2026-12-01T09:30:00Z",
  version: 2,
  condition: "used",
  exchanges: [
    {
      kind: "request",
      message: "Quelle est la référence du modèle, écrite sous le socle ?",
      by: ben,
      at: "2026-12-01T11:00:00Z",
    },
  ],
  duplicates: [],
};

/** The Télésahel 43TS's row in the queue. */
const telesahelRow = {
  source: "shop",
  id: waiting.id,
  product_name: proposed.product_name,
  category_id: televiseurs,
  duplicates: 1,
  created_at: waiting.created_at,
  merchant: maisonAwa,
  branch: awaGounghin,
  condition: "new",
  consent: true,
  status: "submitted",
};

const proposal = {
  operation: "getStudioCatalogProposal",
  method: "GET",
  path: "/v1/studio/catalog-proposals/{proposal_id}",
  status: 200,
} as const;
const decision = {
  operation: "decideCatalogSubmission",
  method: "POST",
  path: "/v1/studio/catalog-proposals/{proposal_id}/reviews",
  status: 201,
} as const;
/** The Télésahel 43TS as a decision left it: no longer in a duplicate group, nor any close reference. */
const decided = (fields: Readonly<Record<string, unknown>>) => ({
  ...waiting,
  duplicates: [],
  possible_duplicates: [],
  decided_at: SERVER_TIME,
  decided_by: ben,
  version: 4,
  ...fields,
});
/** What Ben asks in slice 4b's request, and the note the shop never reads. */
export const ASKED_AGAIN = "Le modèle exact est-il 43TS ou 43TS-B ? Ajoutez une photo de la plaque au dos.";
export const ASKED_NOTE = "Deux modèles Télésahel de 43 pouces existent.";
export const REJECTED_REASON = "Ce modèle existe déjà au catalogue : enregistrez-le depuis Mes produits.";
/** The Télésahel 43TS waiting for its shop again, once Ben asked. */
const askedAgain = {
  ...waiting,
  status: "needs_information",
  duplicates: [],
  version: 4,
  exchanges: [
    ...waiting.exchanges,
    { kind: "request", message: ASKED_AGAIN, reason: ASKED_NOTE, by: ben, at: SERVER_TIME },
  ],
};
const suggestion = {
  operation: "getStudioCatalogSuggestion",
  method: "GET",
  path: "/v1/studio/catalog-suggestions/{suggestion_id}",
  status: 200,
} as const;

const suggested = {
  category_id: televiseurs,
  product_name: "Télévision Télésahel 43 pouces",
  brand: "Télésahel",
  details: "Avec le Wi-Fi, vue chez un voisin.",
};
const suggestionAsked = {
  id: "csg_telesahel_43ts",
  buyer: PLANTED_BUYER,
  suggested,
  status: "needs_information",
  exchanges: [
    {
      kind: "request",
      message: "Connais-tu la référence du modèle, écrite au dos ?",
      reason: "Deux modèles Télésahel de 43 pouces existent.",
      by: ben,
      at: "2026-12-02T07:00:00Z",
    },
  ],
  duplicates: [{ id: waiting.id, source: "shop", branch: awaGounghin }],
  version: 2,
  created_at: "2026-12-01T19:00:00Z",
};
const suggestionAnswered = {
  ...suggestionAsked,
  status: "submitted",
  version: 3,
  current: { ...suggested, details: "Avec le Wi-Fi. La référence au dos est 43TS." },
  exchanges: [
    ...suggestionAsked.exchanges,
    {
      kind: "answer",
      message: "C’est le 43TS.",
      corrected: { ...suggested, details: "Avec le Wi-Fi. La référence au dos est 43TS." },
      at: "2026-12-02T07:30:00Z",
    },
  ],
};

const suggestionDecision = {
  operation: "decideCatalogSuggestion",
  method: "POST",
  path: "/v1/studio/catalog-suggestions/{suggestion_id}/decisions",
  status: 201,
} as const;
/** What Ben asks the buyer in slice 4d's request, and the note the buyer never reads. */
export const SUGGESTION_ASKED = "Est-ce le 43TS ou le 43TS-B ? Regarde la plaque au dos de la télévision.";
export const SUGGESTION_NOTE = "Deux modèles Télésahel de 43 pouces existent.";
export const SUGGESTION_REJECTED = "Ce modèle n’est pas vendu au Burkina Faso : choisis une télévision du catalogue.";
/** The buyer's suggestion as a decision left it: no longer in a duplicate group. */
const suggestionDecided = (fields: Readonly<Record<string, unknown>>) => ({
  ...suggestionAnswered,
  duplicates: [],
  version: 4,
  decided_at: SERVER_TIME,
  decided_by: ben,
  ...fields,
});
const refusedDecision = (param: string, id: string) => ({
  ...suggestionDecision,
  status: 422,
  body: { code: "INVALID_REQUEST", message: "La demande est incomplète ou mal formée.", request_id: id, param },
});

export const SUBMISSION_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // F29's queue across the states and both sources, oldest first, with another page behind it.
  "web-submissions-queue": {
    operation: "listStudioCatalogSubmissions",
    method: "GET",
    path: "/v1/studio/catalog-submissions",
    status: 200,
    body: {
      items: [
        {
          source: "shop",
          id: fan.id,
          product_name: fan.proposed.product_name,
          category_id: ventilateurs,
          duplicates: 0,
          created_at: fan.created_at,
          merchant: wend,
          branch: wendPissy,
          condition: "used",
          consent: false,
          status: "needs_information",
        },
        telesahelRow,
        {
          source: "buyer",
          id: suggestionAsked.id,
          product_name: suggested.product_name,
          category_id: televiseurs,
          duplicates: 1,
          created_at: suggestionAsked.created_at,
          status: "submitted",
          buyer: PLANTED_BUYER,
        },
        {
          source: "buyer",
          id: "csg_lampe_solaire",
          product_name: "Lampe solaire rechargeable",
          duplicates: 0,
          created_at: "2026-12-01T20:00:00Z",
          status: "resolved",
        },
      ],
      next_cursor: "page-2",
    },
  },
  // A page past the first whose submissions were all decided since, then the first page.
  "web-submissions-page-emptied": {
    operation: "listStudioCatalogSubmissions",
    method: "GET",
    path: "/v1/studio/catalog-submissions",
    status: 200,
    body: { items: [] },
    inTurn: [{ items: [] }, { items: [telesahelRow] }],
  },
  // Studio's categories, with the televisions' (the contract's listCategories example predates them).
  "web-categories-tv": {
    operation: "listCategories",
    method: "GET",
    path: "/v1/categories",
    status: 200,
    body: {
      items: [
        { id: "cat_alimentation", name: "Alimentation" },
        { id: ventilateurs, name: "Électroménager" },
        { id: televiseurs, name: "Téléviseurs" },
      ],
    },
  },
  // F30: the Télésahel 43TS, corrected by the shop's answer, with its consent, a reference photo, the
  // exchanges and its group.
  "web-proposal-v2": { ...proposal, body: waiting },
  // The same with the barcode the shop gave, which the editor never takes as verified (slice 4c).
  "web-proposal-v2-barcode": { ...proposal, body: { ...waiting, current: { ...corrected, gtin: "6181234567890" } } },
  // Waiting for the shop's answer: used, sent without consent.
  "web-proposal-asked": { ...proposal, body: fan },
  // Withdrawn by the shop after Studio's question.
  "web-proposal-withdrawn": {
    ...proposal,
    body: { ...fan, status: "withdrawn", version: 3 },
  },
  // Approved as described: registered at Maison Awa · Gounghin (cat §6.2).
  "web-proposal-registered": {
    ...proposal,
    body: {
      ...waiting,
      status: "accepted",
      variant: telesahel,
      reason: "Identité et Wi-Fi vérifiés ; variante publiée.",
      decided_at: SERVER_TIME,
      decided_by: ben,
      version: 4,
      duplicates: [],
      as_described: true,
      registration: { outcome: "registered", branch_product_id: "bpr_maison_awa_telesahel_new" },
    },
  },
  // Matched, not as described: nothing registered, the shop chooses.
  "web-proposal-not-registered": {
    ...proposal,
    body: {
      ...waiting,
      status: "matched",
      variant: telesahel,
      decided_at: SERVER_TIME,
      decided_by: ben,
      version: 4,
      duplicates: [],
      as_described: false,
      registration: { outcome: "not_registered", reason: "not_as_described" },
    },
  },
  // Slice 4b: the Télésahel 43TS with the catalog's own variant as its close reference (F32).
  "web-proposal-v2-close": { ...proposal, body: { ...waiting, possible_duplicates: [telesahel] } },
  // Read again after a conflict: the shop answered a second question meanwhile, still waiting for
  // Studio at a new version.
  "web-proposal-v2-moved": {
    ...proposal,
    body: {
      ...waiting,
      version: 5,
      exchanges: [
        ...waiting.exchanges,
        {
          kind: "request",
          message: "L’écran mesure-t-il bien 43 pouces ?",
          by: ben,
          at: "2026-12-02T07:00:00Z",
        },
        { kind: "answer", message: "Oui, 43 pouces de diagonale.", at: "2026-12-02T08:20:00Z" },
      ],
    },
  },
  // Read again after a conflict: withdrawn by the shop meanwhile.
  "web-proposal-v2-withdrawn": { ...proposal, body: { ...waiting, status: "withdrawn", duplicates: [], version: 4 } },
  // Read again after a decision that leaves it with the shop, or refuses it.
  "web-proposal-v2-asked": { ...proposal, body: askedAgain },
  "web-proposal-v2-rejected": { ...proposal, body: decided({ status: "rejected", reason: REJECTED_REASON }) },
  // decideCatalogSubmission's answers (F31): approved as described and registered (cat §6.2).
  "web-decided-approved": {
    ...decision,
    body: decided({
      status: "accepted",
      variant: telesahel,
      reason: "Variante préparée depuis la proposition ; identité vérifiée.",
      as_described: true,
      registration: { outcome: "registered", branch_product_id: "bpr_maison_awa_telesahel_new" },
    }),
  },
  // Matched, not as described: nothing registered, the shop chooses.
  "web-decided-matched": {
    ...decision,
    body: decided({
      status: "matched",
      variant: telesahel,
      reason: "Même téléviseur ; la taille reste à vérifier.",
      as_described: false,
      registration: { outcome: "not_registered", reason: "not_as_described" },
    }),
  },
  // Information requested: waiting for the shop, with the message it reads and Studio's own note.
  "web-decided-asked": { ...decision, body: askedAgain },
  // Rejected, with the reason the shop reads.
  "web-decided-rejected": { ...decision, body: decided({ status: "rejected", reason: REJECTED_REASON }) },
  // A variant the API won't take (a family, a draft, an archived or merged variant): INVALID_REQUEST
  // naming `entry_id`, nothing written.
  "web-entry-refused": {
    ...decision,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_entry_refused",
      param: "entry_id",
    },
  },
  // A message the API won't take though Studio let it through: INVALID_REQUEST naming `message`.
  "web-message-refused": {
    ...decision,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_message_refused",
      param: "message",
    },
  },
  // The buyer's suggestion waiting for an answer, then answered with a correction.
  "web-suggestion-asked": { ...suggestion, body: suggestionAsked },
  "web-suggestion-answered": { ...suggestion, body: suggestionAnswered },
  // Suggested from Le Prix du Jour, where the buyer looked for its price (FQ68).
  "web-suggestion-daily": { ...suggestion, body: { ...suggestionAnswered, feature: "daily_prices" } },
  // Resolved to the Télésahel 43TS: the buyer checks it and publishes the request from the app.
  "web-suggestion-resolved": {
    ...suggestion,
    body: {
      ...suggestionAnswered,
      status: "resolved",
      duplicates: [],
      entry: { id: telesahel.id, kind: "variant", title: telesahel.label },
      version: 4,
      decided_at: SERVER_TIME,
      decided_by: ben,
    },
  },
  // Rejected, with the reason the buyer reads.
  "web-suggestion-rejected": {
    ...suggestion,
    body: {
      ...suggestionAsked,
      status: "rejected",
      duplicates: [],
      reason: SUGGESTION_REJECTED,
      version: 3,
      decided_at: SERVER_TIME,
      decided_by: ben,
    },
  },
  // Slice 4d: read again after a conflict: the buyer answered a second question meanwhile, still
  // waiting for Studio at a new version.
  "web-suggestion-moved": {
    ...suggestion,
    body: {
      ...suggestionAnswered,
      version: 5,
      exchanges: [
        ...suggestionAnswered.exchanges,
        { kind: "request", message: "La télévision a-t-elle le Wi-Fi ?", by: ben, at: "2026-12-02T08:00:00Z" },
        { kind: "answer", message: "Oui, avec le Wi-Fi.", at: "2026-12-02T08:20:00Z" },
      ],
    },
  },
  // decideCatalogSuggestion's answers (F31): resolved to the Télésahel 43TS, the buyer's details
  // planted beside it as everywhere in this story.
  "web-suggestion-decided-resolved": {
    ...suggestionDecision,
    body: suggestionDecided({
      status: "resolved",
      entry: { id: telesahel.id, kind: "variant", title: telesahel.label },
    }),
  },
  // Information requested: waiting for the buyer, with the message the buyer reads and Studio's note.
  "web-suggestion-decided-asked": {
    ...suggestionDecision,
    body: {
      ...suggestionAnswered,
      status: "needs_information",
      duplicates: [],
      version: 4,
      exchanges: [
        ...suggestionAnswered.exchanges,
        { kind: "request", message: SUGGESTION_ASKED, reason: SUGGESTION_NOTE, by: ben, at: SERVER_TIME },
      ],
    },
  },
  // Rejected, with the reason the buyer reads.
  "web-suggestion-decided-rejected": {
    ...suggestionDecision,
    body: suggestionDecided({ status: "rejected", reason: SUGGESTION_REJECTED }),
  },
  // An entry the API won't take (not published, archived, or no entry): INVALID_REQUEST naming
  // `entry_id`, nothing written.
  "web-suggestion-entry-refused": refusedDecision("entry_id", "req_web_suggestion_entry_refused"),
  // A message the API won't take though Studio let it through: INVALID_REQUEST naming `message`.
  "web-suggestion-message-refused": refusedDecision("message", "req_web_suggestion_message_refused"),
};
