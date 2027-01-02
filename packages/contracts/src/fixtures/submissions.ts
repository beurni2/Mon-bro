// Submissions v2's examples (Stage 2, slice 2d; cat §6; FQ54, FQ55): a shop's missing television and
// a buyer's, in cat §8.2's world with the catalog's synthetic brands. Maison Awa · Gounghin proposes the
// Télésahel 43TS before it is published, with its consent; Studio asks whether its Wi-Fi is built in,
// the shop answers, and Studio approves it as the variant it published, registering it at the branch.
// Ben suggests the same television from B05 / Aucun résultat. Nobody's real data (T60).
import { telesahelCard, telesahelEntry, televiseurs, value43, wifiYes } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { branches, merchants, people, SERVER_TIME } from "./world.ts";

const founder = { user_id: people.founder.id };
const proposed = {
  category_id: televiseurs.id,
  product_name: "Smart TV 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  specs: [],
  attributes: [value43],
};
const corrected = { ...proposed, attributes: [value43, wifiYes] };
const asked = "Le Wi-Fi est-il intégré au téléviseur ? Ajoutez une photo de l’étiquette si possible.";
const answered = "Oui, le Wi-Fi est intégré. Photo de l’étiquette ajoutée.";

const waiting = {
  id: "cpr_telesahel_43ts",
  branch: branches.maisonAwaGounghin,
  proposed,
  photos: [],
  status: "submitted",
  created_at: "2026-12-01T15:00:00Z",
  version: 1,
  condition: "new",
  consented_at: "2026-12-01T15:00:00Z",
  exchanges: [],
};
const request = { kind: "request", message: asked, at: "2026-12-01T17:00:00Z" };
const answer = { kind: "answer", message: answered, corrected, at: "2026-12-01T18:30:00Z" };
const needsInformation = { ...waiting, status: "needs_information", version: 2, exchanges: [request] };
const answeredAgain = { ...waiting, version: 3, exchanges: [request, answer], current: corrected };
const approved = {
  ...answeredAgain,
  status: "accepted",
  variant: { id: telesahelCard.id, label: telesahelCard.title },
  decided_at: SERVER_TIME,
  version: 4,
  registration: { outcome: "registered", branch_product_id: "bpr_maison_awa_telesahel_new" },
};
const withdrawn = { ...needsInformation, status: "withdrawn", version: 3 };
const rejected = {
  ...waiting,
  status: "rejected",
  reason: "Ce modèle existe déjà au catalogue sous un autre nom : enregistrez-le depuis Mes produits.",
  decided_at: SERVER_TIME,
  version: 2,
};

const studioWaiting = {
  id: waiting.id,
  merchant: merchants.maisonAwa,
  branch: waiting.branch,
  proposed,
  photos: [],
  status: "submitted",
  possible_duplicates: [],
  created_at: waiting.created_at,
  version: 3,
  condition: "new",
  consented_at: waiting.consented_at,
  current: corrected,
  exchanges: [
    { ...request, by: founder, reason: "Vérifier la fiche du fabricant." },
    { kind: "answer", message: answered, corrected, at: answer.at },
  ],
  duplicates: [{ id: "csg_telesahel_43ts", source: "buyer" }],
};
const studioApproved = {
  ...studioWaiting,
  status: "accepted",
  variant: { id: telesahelCard.id, label: telesahelCard.title },
  decided_at: SERVER_TIME,
  decided_by: founder,
  version: 4,
  duplicates: [],
  as_described: true,
  registration: approved.registration,
};
const studioNotRegistered = {
  ...studioApproved,
  status: "matched",
  as_described: false,
  registration: { outcome: "not_registered", reason: "not_as_described" },
};

const suggested = {
  category_id: televiseurs.id,
  product_name: "Télévision Télésahel 43 pouces",
  brand: "Télésahel",
  details: "Avec le Wi-Fi, vue chez un voisin.",
};
const suggestion = {
  id: "csg_telesahel_43ts",
  suggested,
  status: "submitted",
  exchanges: [],
  version: 1,
  created_at: "2026-12-01T19:00:00Z",
};
/** Suggested from Le Prix du Jour, where Ben looked for its price (FQ68). */
const suggestionPriced = {
  id: "csg_riz_etuve_5kg",
  suggested: { product_name: "Riz étuvé, sac de 5 kg" },
  feature: "daily_prices",
  status: "submitted",
  exchanges: [],
  version: 1,
  created_at: "2026-12-02T08:00:00Z",
};
/** Suggested while starting a Plan d'achat, which begins with the product (B32). */
const suggestionPlanned = {
  id: "csg_ventilateur_solaire",
  suggested: { product_name: "Ventilateur solaire sur pied" },
  feature: "buying_plans",
  status: "submitted",
  exchanges: [],
  version: 1,
  created_at: "2026-12-02T08:20:00Z",
};
const suggestionAsked = {
  ...suggestion,
  status: "needs_information",
  version: 2,
  exchanges: [
    { kind: "request", message: "Connais-tu la référence du modèle, écrite au dos ?", at: "2026-12-02T07:00:00Z" },
  ],
};
const suggestionAnswered = {
  ...suggestionAsked,
  status: "submitted",
  version: 3,
  exchanges: [...suggestionAsked.exchanges, { kind: "answer", message: "C’est le 43TS.", at: "2026-12-02T07:30:00Z" }],
};
const suggestionResolved = {
  ...suggestionAnswered,
  status: "resolved",
  version: 4,
  entry: telesahelEntry,
  decided_at: SERVER_TIME,
};
const studioSuggestion = {
  id: suggestion.id,
  suggested,
  status: "submitted",
  exchanges: [{ ...suggestionAnswered.exchanges[0], by: founder }, suggestionAnswered.exchanges[1]],
  duplicates: [{ id: waiting.id, source: "shop", branch: waiting.branch }],
  version: 3,
  created_at: suggestion.created_at,
};
const studioSuggestionResolved = {
  ...studioSuggestion,
  status: "resolved",
  duplicates: [],
  entry: { id: telesahelCard.id, kind: "variant", title: telesahelCard.title },
  version: 4,
  decided_at: SERVER_TIME,
  decided_by: founder,
};

export const SUBMISSION_EXAMPLES: Record<string, Examples> = {
  getCatalogProposal: {
    waiting: { summary: "Maison Awa's Télésahel 43TS, waiting for Studio, with its consent", value: waiting },
    needs_information: { summary: "Studio asks whether its Wi-Fi is built in", value: needsInformation },
    approved: { summary: "Approved and registered at Maison Awa · Gounghin", value: approved },
    rejected: { summary: "Rejected, with the reason the shop reads", value: rejected },
  },
  answerCatalogProposal: {
    answered: { summary: "The shop's answer, the product corrected: waiting for Studio again", value: answeredAgain },
  },
  withdrawCatalogProposal: {
    withdrawn: { summary: "Withdrawn by the shop", value: withdrawn },
  },
  suggestCatalogProduct: {
    submitted: { summary: "Ben suggests the Télésahel 43TS", value: suggestion },
    daily_prices: { summary: "Ben suggests a pack of rice from Le Prix du Jour", value: suggestionPriced },
    buying_plans: { summary: "Ben suggests a solar fan while starting a Plan d'achat", value: suggestionPlanned },
  },
  listMyCatalogSuggestions: {
    ben: { summary: "Ben's suggestions", value: { items: [suggestionAsked] } },
    empty: { summary: "No suggestion yet", value: { items: [] } },
  },
  getMyCatalogSuggestion: {
    needs_information: { summary: "Studio asks Ben for the model", value: suggestionAsked },
    resolved: { summary: "In the catalog: Ben checks it and publishes his request", value: suggestionResolved },
  },
  answerCatalogSuggestion: {
    answered: { summary: "Ben's answer: waiting for Studio again", value: suggestionAnswered },
  },
  listStudioCatalogSubmissions: {
    waiting: {
      summary: "A shop's proposal and a buyer's suggestion of the same television, grouped",
      value: {
        items: [
          {
            source: "shop",
            id: waiting.id,
            product_name: proposed.product_name,
            category_id: televiseurs.id,
            duplicates: 1,
            created_at: waiting.created_at,
            merchant: merchants.maisonAwa,
            branch: waiting.branch,
            condition: "new",
            consent: true,
            status: "submitted",
          },
          {
            source: "buyer",
            id: suggestion.id,
            product_name: suggested.product_name,
            category_id: televiseurs.id,
            duplicates: 1,
            created_at: suggestion.created_at,
            status: "submitted",
          },
        ],
      },
    },
    empty: { summary: "Aucun dossier à traiter", value: { items: [] } },
  },
  decideCatalogSubmission: {
    approved: { summary: "Approved as described: registered at the branch", value: studioApproved },
    not_registered: { summary: "Matched, not as described: the shop chooses", value: studioNotRegistered },
  },
  getStudioCatalogSuggestion: {
    waiting: {
      summary: "Ben's suggestion, by its id alone, grouped with Maison Awa's proposal",
      value: studioSuggestion,
    },
  },
  decideCatalogSuggestion: {
    resolved: { summary: "Resolved to the Télésahel 43TS", value: studioSuggestionResolved },
  },
};
