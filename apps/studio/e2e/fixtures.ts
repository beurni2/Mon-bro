// The mock's answers Studio's smoke tests need and the contract's examples don't give
// (docs/plans/stage-1-web.md section 5): Prism serves each operation's static examples only, so the
// test front (e2e/api-front.ts) serves these under `example=web-<name>` in the Prefer header. The
// front still sends the request to Prism first, with `code=<status>`, so Prism checks the request
// against the contract as for any other; only an answer with the fixture's status, and without
// Prism's `sl-violations` (a request it refused), is replaced.
// e2e/geography.spec.ts checks every fixture against its operation's answer schema in
// packages/contracts, or, for an error answer, against the operation's error codes and the
// contract's Error body, so a fixture can't drift from the contract.
// The world is the contract's fixtures' (packages/contracts/src/fixtures/world.ts): Wednesday
// 2 December 2026 at 08:40, Ouagadougou and its four zones, synthetic names (T60).

import { messageOf } from "@monbro/contracts";

import { AI_FIXTURES, PLANTED_AI } from "./ai-fixtures.ts";
import { BRANCH_CHECK_FIXTURES } from "./branch-check-fixtures.ts";
import { CASE_FIXTURES } from "./case-fixtures.ts";
import { CASE_MONEY_FIXTURES } from "./case-money-fixtures.ts";
import { CHECK_FIXTURES } from "./check-fixtures.ts";
import { DROP_FIXTURES } from "./drop-fixtures.ts";
import { INDEXING_FIXTURES } from "./indexing-fixtures.ts";
import { INTENT_FIXTURES } from "./intent-fixtures.ts";
import { PAYMENT_FIXTURES } from "./payment-fixtures.ts";
import { PHOTO_FIXTURES, PHOTO_ON_CARD } from "./photo-fixtures.ts";
import { BUYING_PLAN_FIXTURES } from "./buying-plan-fixtures.ts";
import { DETAILS_FIXTURES } from "./details-fixtures.ts";
import { MESSAGE_FIXTURES } from "./message-fixtures.ts";
import { PAYOUT_FIXTURES } from "./payout-fixtures.ts";
import { PIECES_FIXTURES } from "./pieces-fixtures.ts";
import { PLAN_FIXTURES } from "./plan-fixtures.ts";
import { PURCHASE_CASE_FIXTURES } from "./purchase-case-fixtures.ts";
import { REFUND_FIXTURES } from "./refund-fixtures.ts";
import { REVIEW_FIXTURES } from "./review-fixtures.ts";
import { SETTLEMENT_FIXTURES } from "./settlement-fixtures.ts";
import { SHOP_TYPE_FIXTURES } from "./shop-type-fixtures.ts";
import { SUBMISSION_FIXTURES } from "./submission-fixtures.ts";
import { SUPPORT_FIXTURES } from "./support-fixtures.ts";
import { VOCABULARY_FIXTURES } from "./vocabulary-fixtures.ts";

export interface WebFixture {
  readonly operation: string;
  readonly method: "GET" | "POST" | "PUT" | "PATCH";
  readonly path: string;
  readonly status: number;
  readonly body: unknown;
  /** Bodies by id, for an operation read twice on one page (getVariant for the duplicate and the
   * variant kept): the request's last path segment chooses one, and `body` answers any other. */
  readonly bodies?: Readonly<Record<string, unknown>>;
  /** Bodies answered in turn, one a request since the test's last reset, the last one repeated:
   * an entry read before a save, then read again after it. */
  readonly inTurn?: readonly unknown[];
  /** The same for each id apart: two entries a page reads by turns, each as its own saves leave it. */
  readonly inTurnById?: Readonly<Record<string, readonly unknown[]>>;
}

const SERVER_TIME = "2026-12-02T08:40:00Z";

const zone = (id: string, name: string, active: boolean, branch_count: number) => ({ id, name, active, branch_count });

const branch = (id: string, merchant_id: string, name: string, zoneId: string, zoneName: string) => ({
  id,
  merchant_id,
  name,
  zone: { id: zoneId, name: zoneName },
});

/** F26's Ouagadougou: four zones, six branches. */
const ouagaZones = (ouaga2000Active: boolean) => [
  zone("zone_gounghin", "Gounghin", true, 2),
  zone("zone_pissy", "Pissy", true, 2),
  zone("zone_patte_doie", "Patte d’Oie", true, 1),
  zone("zone_ouaga_2000", "Ouaga 2000", ouaga2000Active, 1),
];

const localities = (path: string) => ({ operation: "listStudioLocalities", method: "GET", path, status: 200 }) as const;
const preview = {
  operation: "previewGeographyChange",
  method: "POST",
  path: "/v1/studio/geography-previews",
  status: 200,
} as const;
const applied = {
  operation: "applyGeographyChange",
  method: "POST",
  path: "/v1/studio/geography-changes",
  status: 201,
} as const;
const overview = { operation: "getStudioOverview", method: "GET", path: "/v1/studio/overview", status: 200 } as const;

const ben = { user_id: "usr_founder", display_name: "Ben" };

const openOuagadougou = {
  id: "geo_open_ouagadougou",
  action: "activate_locality",
  target_id: "loc_ouagadougou",
  reason: "Ouverture du périmètre de démonstration.",
  by: ben,
  geography_version: 2,
  effective_at: "2026-12-02T09:05:00Z",
};

/** As the API answers it: only the queues whose list one of the roles may read (api PR #303). Support
 * reads every one but the missing products'; finance, none. */
const overviewBody = (
  roles: readonly string[],
  environment: "dev" | "prod" = "dev",
  queues: readonly { readonly queue: string; readonly open: number }[] = [
    { queue: "catalog_proposals", open: 0 },
    { queue: "verifications", open: 0 },
    { queue: "branch_checks", open: 0 },
    { queue: "support_cases", open: 0 },
    { queue: "intent_reports", open: 0 },
    { queue: "review_reports", open: 0 },
    { queue: "message_reports", open: 0 },
  ],
) => ({
  viewer_display_name: ben.display_name,
  viewer_roles: roles,
  localities: { active: 1, inactive: 1 },
  active_branches: 7,
  queues: queues.filter(
    ({ queue }) => roles.includes("admin") || (roles.includes("support") && queue !== "catalog_proposals"),
  ),
  environment,
  server_time: SERVER_TIME,
});

// The seven queues the contract counts (api PRs #180 and #453), given out of the page's order, each with cases.
const sevenQueues = [
  { queue: "message_reports", open: 2 },
  { queue: "support_cases", open: 3 },
  { queue: "verifications", open: 1 },
  { queue: "review_reports", open: 1 },
  { queue: "branch_checks", open: 5 },
  { queue: "intent_reports", open: 4 },
  { queue: "catalog_proposals", open: 2 },
];

// What waits among the simulated partner's payments (T44).
const financeCounts = {
  payments_to_check: 3,
  refunds_to_check: 2,
  payouts_to_send: 2,
  payouts_to_check: 1,
  differences_to_examine: 3,
  simulated: true,
};

// S03's verification (handoff 2's F38 to F44; handoff 1's F52 to F54): Maison Awa's dossier, sent
// again after a request for information, with two branches, two documents and a category the
// catalog no longer lists. Photos are links to public derivatives, never drawn (FQ19).
const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const ouagadougou = { id: "loc_ouagadougou", name: "Ouagadougou" };
const awaGounghin = branch("br_maison_awa_gounghin", "mer_maison_awa", "Maison Awa", "zone_gounghin", "Gounghin");
const week = [
  { day: "monday", opens: "08:00", closes: "19:00" },
  { day: "tuesday", opens: "08:00", closes: "19:00" },
  { day: "wednesday", opens: "08:00", closes: "19:00" },
  { day: "thursday", opens: "08:00", closes: "19:00" },
  { day: "friday", opens: "08:00", closes: "12:30" },
  { day: "friday", opens: "15:00", closes: "19:00" },
  { day: "saturday", opens: "08:00", closes: "19:00" },
];
const photo = (id: string) => ({
  id,
  url: `https://storage.example.invalid/object/public/photos/${id}.jpg`,
  width: 1200,
  height: 900,
});
const awaHistory = [
  { status: "submitted", at: "2026-12-01T10:00:00Z", by: "merchant" },
  {
    status: "needs_information",
    at: "2026-12-01T15:00:00Z",
    by: "studio",
    reason: "Veuillez remplacer la photo de façade illisible.",
  },
  { status: "submitted", at: "2026-12-02T08:05:00Z", by: "merchant" },
];
const awaDossier = {
  id: "ver_maison_awa",
  status: "submitted",
  merchant: {
    id: "mer_maison_awa",
    business_name: "Maison Awa",
    business_phone_suffix: "27",
    category_ids: ["cat_alimentation", "cat_vetements", "cat_retiree"],
    created_at: "2026-11-28T09:00:00Z",
  },
  branches: [
    {
      id: "br_boutique_awa_pissy",
      merchant_id: "mer_maison_awa",
      name: "Boutique Awa",
      locality: ouagadougou,
      zone: { id: "zone_pissy", name: "Pissy" },
      address: "Adresse fictive, Pissy",
      hours: [],
      photos: [],
      version: 1,
    },
    {
      id: "br_maison_awa_gounghin",
      merchant_id: "mer_maison_awa",
      name: "Maison Awa",
      locality: ouagadougou,
      zone: gounghin,
      address: "Adresse fictive, Gounghin",
      landmark: "Repère fictif",
      hours: week,
      photos: [photo("pho_awa_facade"), photo("pho_awa_rayons")],
      version: 2,
    },
  ],
  documents: [
    {
      id: "doc_awa_identite",
      kind: "identity_document",
      content_type: "application/pdf",
      byte_size: 482_113,
      uploaded_at: "2026-12-01T09:50:00Z",
    },
    {
      id: "doc_awa_gounghin",
      kind: "branch_document",
      branch: awaGounghin,
      content_type: "image/jpeg",
      byte_size: 1_480_000,
      uploaded_at: "2026-12-02T08:00:00Z",
    },
  ],
  note: "La façade a été repeinte : la nouvelle photo est jointe.",
  permitted_activities: [],
  requested_items: [],
  campaign_eligibility: {
    status: "pending",
    missing: ["settlement_identity", "operational_readiness", "paid_feature"],
  },
  history: awaHistory,
  version: 4,
};
const DECIDED_AT = "2026-12-02T09:05:00Z";
const awaDecided = (status: string, fields: Record<string, unknown>, reason?: string) => ({
  ...awaDossier,
  status,
  ...fields,
  history: [...awaHistory, { status, at: DECIDED_AT, by: "studio", ...(reason === undefined ? {} : { reason }) }],
  version: 5,
});
const awaAfter = {
  approved: awaDecided(
    "approved",
    {
      permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"],
      campaign_eligibility: { status: "pending", missing: ["settlement_identity", "paid_feature"] },
      verified_names: { shop: "Maison Awa", owner: "Awa Exemple" },
    },
    "Pièces et adresse conformes.",
  ),
  restricted: awaDecided(
    "restricted",
    {
      permitted_activities: ["answer_requests"],
      // Restricted, it publishes no plan, whatever it has.
      campaign_eligibility: { status: "suspended", missing: awaDossier.campaign_eligibility.missing },
      verified_names: { shop: "Maison Awa" },
    },
    "Stock à vérifier avant publication.",
  ),
  asked: awaDecided(
    "needs_information",
    { requested_items: ["branch_address", "branch_zone", "branch_photo"] },
    "Veuillez remplacer la photo de façade illisible et confirmer l’adresse de retrait.",
  ),
  rejected: awaDecided("rejected", {}, "L’adresse de retrait et la façade n’ont pas pu être vérifiées."),
};
// The owner's name, once the shop is let in: written down beside what was decided, then corrected. Each
// is a step of its own that decided nothing, and the dossier keeps its status.
const awaNamed = (names: readonly string[], version: number) => ({
  ...awaAfter.restricted,
  verified_names: { shop: "Maison Awa", owner: names.at(-1) },
  history: [
    ...awaAfter.restricted.history,
    ...names.map((_, index) => ({
      status: "restricted",
      at: `2026-12-02T09:0${String(6 + index * 2)}:00Z`,
      by: "studio",
      reason: index === 0 ? "Lu sur la carte d’identité." : "Une lettre manquait.",
      recorded: "owner_name",
    })),
  ],
  version,
});
const awaMoved = {
  ...awaDossier,
  note: "Nouvelle photo de la façade ajoutée ce matin.",
  history: [
    ...awaHistory,
    { status: "needs_information", at: DECIDED_AT, by: "studio", reason: "Veuillez ajouter une photo de la façade." },
    { status: "submitted", at: "2026-12-02T09:30:00Z", by: "merchant" },
  ],
  version: 6,
};
const dossier = {
  operation: "getStudioVerification",
  method: "GET",
  path: "/v1/studio/verifications/{verification_id}",
  status: 200,
} as const;
const decided = {
  operation: "decideVerification",
  method: "POST",
  path: "/v1/studio/verifications/{verification_id}/decisions",
  status: 201,
} as const;

const named = {
  operation: "recordVerifiedOwnerName",
  method: "POST",
  path: "/v1/studio/verifications/{verification_id}/owner-name",
  status: 201,
} as const;

// Boutiques (studio §7.1, §7.3): the list, and Maison Awa's own page, whose verification is the
// dossier above. Its team and products show once Studio has let it in.
const pissy = { id: "zone_pissy", name: "Pissy" };
const awaPissy = branch("br_boutique_awa_pissy", "mer_maison_awa", "Boutique Awa", "zone_pissy", "Pissy");
const listed = (
  id: string,
  business_name: string,
  branches: readonly ReturnType<typeof branch>[],
  status: string,
  submitted_at?: string,
) => ({
  id: `mer_${id}`,
  business_name,
  branches,
  localities: branches.length === 0 ? [] : [ouagadougou],
  verification: { id: `ver_${id}`, status, ...(submitted_at === undefined ? {} : { submitted_at }) },
  updated_at: submitted_at ?? "2026-12-01T08:00:00Z",
});
const menage = (n: number, place: { id: string; name: string }) =>
  branch(`br_faso_menage_${String(n)}`, "mer_faso_menage", `Faso Ménage ${String(n)}`, place.id, place.name);
const awaListed = listed("maison_awa", "Maison Awa", [awaPissy, awaGounghin], "submitted", "2026-12-02T08:05:00Z");
const shopPage = {
  operation: "listStudioShops",
  method: "GET",
  path: "/v1/studio/shops",
  status: 200,
} as const;
/** Maison Awa's page as it reads at an instant, its last change just before. */
const awaShop = (
  verification: Record<string, unknown>,
  branches: readonly Record<string, unknown>[],
  [changed, read]: readonly [string, string] = ["2026-12-02T08:30:00Z", SERVER_TIME],
) => ({
  ...awaDossier.merchant,
  updated_at: changed,
  owner: { phone_suffix: "14" },
  verification: {
    id: "ver_maison_awa",
    status: "submitted",
    submitted_at: "2026-12-02T08:05:00Z",
    permitted_activities: [],
    requested_items: [],
    campaign_eligibility: awaDossier.campaign_eligibility,
    ...verification,
  },
  branches,
  server_time: read,
});
const [awaPissyDetails, awaGounghinDetails] = awaDossier.branches;
/** An address added once Studio had let the shop in: it has its own check, and no page yet (FQ146). */
const awaAddedDetails = {
  ...awaPissyDetails,
  id: "br_awa_dassasgho",
  name: "Awa Dassasgho",
  zone: { id: "zone_dassasgho", name: "Dassasgho" },
  address: "Adresse fictive, Dassasgho",
  check_state: "submitted",
};
const awaCheckedDetails = {
  ...awaAddedDetails,
  id: "br_awa_pissy_marche",
  name: "Awa Marché",
  zone: { id: "zone_pissy", name: "Pissy" },
  address: "Adresse fictive, marché de Pissy",
  check_state: "approved",
};
const nothingYet = { published: false, products: { active: 0, paused: 0 }, team: [] };
const awaWaiting = [
  { branch: awaPissyDetails, ...nothingYet },
  { branch: awaGounghinDetails, ...nothingYet },
];
/** Both boutiques as a decision that lets the shop in publishes them, before anything is sold there. */
const awaOpened = (standing: string) => [
  { ...awaWaiting[0], published: true, public_id: "pub_boutique_awa", standing },
  { ...awaWaiting[1], published: true, public_id: "pub_maison_awa", standing },
];
/** Read just after Studio's answer. */
const ONCE_DECIDED = [DECIDED_AT, "2026-12-02T09:10:00Z"] as const;
const oneShop = {
  operation: "getStudioShop",
  method: "GET",
  path: "/v1/studio/shops/{merchant_id}",
  status: 200,
} as const;
const registered = (id: string, title: string, fields: Record<string, unknown> = {}) => ({
  id: `bpr_${id}`,
  branch: awaGounghin,
  variant: {
    id: `var_${id}`,
    title,
    attributes: [],
    generic: false,
    pack: { count: 1 },
  },
  variant_status: "published",
  condition: "new",
  state: "active",
  availability: "available",
  confirmed_at: "2026-12-02T07:30:00Z",
  version: 1,
  registered_at: "2026-11-29T09:00:00Z",
  updated_at: "2026-12-02T07:30:00Z",
  ...fields,
});
const branchProducts = {
  operation: "listStudioBranchProducts",
  method: "GET",
  path: "/v1/studio/branches/{branch_id}/products",
  status: 200,
} as const;

// S02's catalogue (handoff 2's F32 to F37 and F50; handoff 1's F51): a television Wend Électronique
// proposed that the catalog already has, and the merge of a duplicate television. Photos are links
// to public derivatives, never drawn (FQ19). The decisions' answers are e2e/submission-fixtures.ts's
// since slice 4b.
const wendElectronique = { id: "mer_wend_electronique", business_name: "Wend Électronique" };
const tvSpecs = [{ key: "ecran_pouces", label: "Écran", value: "43 pouces" }];
const catalogVariant = (
  ref: { id: string; label: string },
  product_name: string,
  category_id: string,
  fields: Record<string, unknown> = {},
) => ({
  ...ref,
  product_id: `prd_${ref.id.slice(4)}`,
  product_name,
  category_id,
  pack: { count: 1 },
  specs: [],
  status: "active",
  version: 1,
  ...fields,
});
const tvKept = catalogVariant({ id: "var_smart_tv_43", label: "Smart TV 43 pouces" }, "Smart TV", "cat_electronique", {
  specs: tvSpecs,
});
const tvDuplicate = catalogVariant(
  { id: "var_smart_tv_43_doublon", label: "TV intelligente 43 pouces" },
  "TV intelligente",
  "cat_electronique",
  { specs: tvSpecs },
);
const tvProposal = {
  id: "cpr_tv_43",
  merchant: wendElectronique,
  branch: branch("br_wend_electronique_pissy", wendElectronique.id, "Wend Électronique", "zone_pissy", "Pissy"),
  proposed: {
    category_id: "cat_electronique",
    product_name: "TV 43 pouces",
    pack: { count: 1, container: "carton" },
    specs: tvSpecs,
  },
  note: "Même modèle que la Smart TV, carton neuf.",
  photos: [photo("pho_tv_43_face"), photo("pho_tv_43_etiquette")],
  status: "submitted",
  possible_duplicates: [{ id: tvKept.id, label: tvKept.label }],
  created_at: "2026-12-02T07:50:00Z",
};
const proposal = {
  operation: "getStudioCatalogProposal",
  method: "GET",
  path: "/v1/studio/catalog-proposals/{proposal_id}",
  status: 200,
} as const;
// S14's switches (handoff 1's F55 and F56; handoff 2's F45 and F46): Ouagadougou's features, a
// switch at each narrower scope, previews and changes of Le Prix du Jour, the history, the team.
const fswitch = (
  key: string,
  scope: string,
  scope_id: string,
  scope_name: string,
  enabled: boolean,
  version = 1,
  changed_at = "2026-11-15T09:00:00Z",
  scope_zone?: { id: string; name: string },
) => ({
  key,
  scope,
  scope_id,
  scope_name,
  ...(scope_zone === undefined ? {} : { scope_zone }),
  enabled,
  version,
  changed_at,
});
const ouagaSwitches = (pricesOn: boolean, paidOn: boolean) => [
  fswitch("requests", "locality", "loc_ouagadougou", "Ouagadougou", true),
  fswitch("daily_prices", "locality", "loc_ouagadougou", "Ouagadougou", pricesOn, pricesOn ? 1 : 2),
  fswitch("buying_plans", "locality", "loc_ouagadougou", "Ouagadougou", true),
  fswitch("offer_plans", "locality", "loc_ouagadougou", "Ouagadougou", true),
  fswitch("paid_joins", "locality", "loc_ouagadougou", "Ouagadougou", paidOn, paidOn ? 2 : 1),
  fswitch("offer_plans", "zone", "zone_pissy", "Pissy", false, 1, "2026-11-28T17:00:00Z"),
  fswitch("requests", "merchant", "mer_alimentation_wend", "Alimentation Wend", false, 3, "2026-12-01T10:30:00Z"),
  fswitch("daily_prices", "branch", "br_maison_awa_gounghin", "Maison Awa", false, 1, "2026-12-01T16:15:00Z", {
    id: "zone_gounghin",
    name: "Gounghin",
  }),
];
const awaPissySwitch = (key: string) =>
  fswitch(key, "branch", "br_boutique_awa_pissy", "Boutique Awa", false, 1, "2026-12-01T16:15:00Z", {
    id: "zone_pissy",
    name: "Pissy",
  });
const awaFourOff = [
  ...ouagaSwitches(true, true),
  ...["buying_plans", "offer_plans", "paid_joins"].map((key) =>
    fswitch(key, "merchant", "mer_maison_awa", "Maison Awa", false),
  ),
  awaPissySwitch("daily_prices"),
];
const switches = {
  operation: "listFeatureSwitches",
  method: "GET",
  path: "/v1/studio/feature-switches",
  status: 200,
} as const;
const switchPreview = {
  operation: "previewFeatureSwitch",
  method: "POST",
  path: "/v1/studio/feature-switch-previews",
  status: 200,
} as const;
const pricesPreview = (expires_at: string, preview_id = "fsp_daily_prices_off") => ({
  preview_id,
  key: "daily_prices",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  impact: { branches: 6, buyers: 14, open_requests: 0 },
  expires_at,
  server_time: SERVER_TIME,
});
const pricesOff = {
  id: "fsc_daily_prices_off",
  key: "daily_prices",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  reason: "Vérification des publications de démonstration.",
  by: ben,
  version: 2,
  effective_at: "2026-12-02T09:05:00Z",
};
const switchChanges = {
  operation: "listFeatureSwitchChanges",
  method: "GET",
  path: "/v1/studio/feature-switch-changes",
  status: 200,
} as const;

// S02's catalog entries (Stage 2, slice 2a), in the contract's catalog-v2 world
// (packages/contracts/src/fixtures/catalog-v2.ts): Télésahel 43TS, published as version 1 with
// `dev`'s placeholder (FQ56), and a draft of version 2 stating its Wi-Fi once verified (cat §8.2);
// Télésahel 32TS, a draft never published; the family Smart TV 43 pouces and its two variants.
const ENTRIES = "/v1/studio/catalog-entries";
const tv43 = { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" };
const screen43 = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value: 43,
  display: "43 pouces",
  on_card: true,
};
const wifiYes = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true };
const founderOperator = { user_id: "usr_founder" };
const telesahelV1 = {
  number: 1,
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  generic: false,
  attributes: [screen43],
  conditions: ["new", "used"],
  aliases: [],
  placeholder: true,
  schema_version: 1,
  ready_for_review: false,
  saved_at: "2026-12-01T10:00:00Z",
  saved_by: founderOperator,
  published_at: "2026-12-01T10:10:00Z",
  published_by: founderOperator,
};
const telesahelV2 = {
  number: 2,
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  generic: false,
  attributes: [screen43, wifiYes],
  conditions: ["new", "used"],
  aliases: ["télé télésahel 43"],
  placeholder: true,
  schema_version: 1,
  ready_for_review: true,
  saved_at: "2026-12-02T08:35:00Z",
  saved_by: founderOperator,
};
/** The same version with no photo at all, `dev`'s placeholder included. */
const telesahelV2Bare = Object.fromEntries(Object.entries(telesahelV2).filter(([key]) => key !== "placeholder"));
const telesahel = {
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "published",
  category_id: "cat_televiseurs",
  family: tv43,
  published: telesahelV1,
  equivalence_key: "televiseurs|telesahel|43ts|1",
  registrations: 1,
  version: 2,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-01T10:30:00Z",
};
const telesahelDraft = { ...telesahel, draft: telesahelV2, version: 3, updated_at: "2026-12-02T08:35:00Z" };
/** Télésahel 43TS in Le Prix du Jour (Stage 3; cat §9.3): followed since 1 December, or not yet. */
const followedPack = { followed: true, followed_since: "2026-12-01T10:45:00Z", followed_by: "studio", gaps: [] };
const dailyUse = { registrations: 2, prices: 2, price_inquiries: 1, price_alerts: 3 };
/** Télésahel 43TS's version 2 published by Ben, and its draft given up instead. */
const telesahelPublished = {
  ...telesahel,
  published: { ...telesahelV2, published_at: SERVER_TIME, published_by: ben },
  version: 4,
  updated_at: SERVER_TIME,
};
const exact = (id: string) => ({ id, kind: "exact" });
const alike = (id: string) => ({ id, kind: "representative" });
/** The photos a version shows, in order, the first its main one (ADR-084). */
const showing = (...images: ReturnType<typeof exact>[]) => ({ image: images[0], images });
const pictured = (...ids: string[]) => ({ ...telesahelV2Bare, ...showing(...ids.map(exact)) });
/** The same with a photo; then with a second, on a draft that changes nothing else, then published (ADR-082). */
const telesahelWithPhoto = {
  ...telesahelPublished,
  published: { ...pictured("img_telesahel_43ts"), published_at: SERVER_TIME, published_by: ben },
};
const twoPhotos = ["img_telesahel_43ts", "img_web_new"];
const telesahelPhotoDraft = {
  ...telesahelWithPhoto,
  draft: { ...pictured(...twoPhotos), number: 3, ready_for_review: false, saved_at: SERVER_TIME },
  version: 5,
};
const telesahelPhotoChanged = {
  ...telesahelWithPhoto,
  published: { ...pictured(...twoPhotos), number: 3, published_at: SERVER_TIME, published_by: ben },
  version: 6,
};
/** It shows three, one of them of one like it; then the five one press left it (ADR-084). */
const telesahelThreePhotos = {
  ...telesahelPublished,
  published: {
    ...telesahelV2Bare,
    ...showing(exact("img_telesahel_43ts"), exact("img_telesahel_43ts_v2"), alike("img_smart_tv_43")),
    published_at: SERVER_TIME,
    published_by: ben,
  },
};
const fivePhotos = {
  ...telesahelV2Bare,
  ...showing(
    exact("img_telesahel_43ts_v2"),
    exact("img_telesahel_43ts"),
    alike("img_tv_43_a"),
    exact("img_web_new"),
    exact("img_web_second"),
  ),
  number: 3,
  ready_for_review: false,
  saved_at: SERVER_TIME,
};
const telesahelFiveDraft = { ...telesahelThreePhotos, draft: fivePhotos, version: 5 };
const telesahelFivePhotos = {
  ...telesahelThreePhotos,
  published: { ...fivePhotos, published_at: SERVER_TIME, published_by: ben },
  version: 6,
};
const telesahelDiscarded = { ...telesahel, version: 4, updated_at: SERVER_TIME };
const telesahelCard = {
  kind: "variant",
  id: "var_telesahel_43ts",
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  generic: false,
  pack: { count: 1 },
  attributes: [screen43, wifiYes],
  status: "published",
  version: 2,
  category_id: "cat_televiseurs",
  schema_version: 1,
  family: tv43,
  conditions: ["new", "used"],
};
const allPassed = [
  { check: "schema", passed: true },
  { check: "required_attributes", passed: true },
  { check: "image", passed: true },
  { check: "duplicates", passed: true },
  { check: "conditions", passed: true },
  { check: "family", passed: true },
];
const entry = {
  operation: "getStudioCatalogEntry",
  method: "GET",
  path: `${ENTRIES}/{entry_id}`,
  status: 200,
} as const;
const publishPreview = {
  operation: "previewCatalogPublish",
  method: "GET",
  path: `${ENTRIES}/{entry_id}/publish-preview`,
  status: 200,
} as const;
const publication = {
  operation: "publishCatalogEntry",
  method: "POST",
  path: `${ENTRIES}/{entry_id}/publications`,
  status: 201,
} as const;
const draftDiscard = {
  operation: "discardCatalogDraft",
  method: "POST",
  path: `${ENTRIES}/{entry_id}/draft-discards`,
  status: 201,
} as const;
// S02's editors (Stage 2, slice 2b).
const saveDraft = {
  operation: "saveCatalogVersion",
  method: "PUT",
  path: `${ENTRIES}/{entry_id}/draft`,
  status: 200,
} as const;
// A draft never published: Télésahel 32TS, in the family Smart TV 32 pouces.
const telesahel32 = {
  id: "var_telesahel_32ts",
  kind: "variant",
  state: "draft",
  category_id: "cat_televiseurs",
  family: { id: "prd_smart_tv_32", title: "Smart TV 32 pouces" },
  draft: {
    ...telesahelV2,
    number: 1,
    title: "Télésahel 32TS · 32 pouces",
    model: "32TS",
    attributes: [{ ...screen43, value: 32, display: "32 pouces" }],
    conditions: ["new"],
    aliases: [],
    placeholder: false,
    ready_for_review: false,
    saved_at: SERVER_TIME,
  },
  registrations: 0,
  version: 1,
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
};
/** The same without a reference, nor what one weighs or holds (FQ158). */
const telesahel32Unreferenced = {
  ...telesahel32,
  draft: {
    ...Object.fromEntries(Object.entries(telesahel32.draft).filter(([key]) => key !== "model")),
    title: "Télésahel · 32 pouces",
  },
};
const telesahel32Unbranded = {
  ...telesahel32,
  draft: {
    ...Object.fromEntries(Object.entries(telesahel32.draft).filter(([key]) => key !== "model" && key !== "brand")),
    title: "Téléviseur · 32 pouces",
    generic: true,
  },
};
const telesahel32Pictured = {
  ...telesahel32,
  draft: {
    ...Object.fromEntries(Object.entries(telesahel32.draft).filter(([key]) => key !== "placeholder")),
    ...showing(exact("img_web_new")),
  },
  version: 2,
};
const telesahel32Published = {
  ...telesahel32Pictured,
  state: "published",
  draft: undefined,
  published: { ...telesahel32Pictured.draft, published_at: SERVER_TIME, published_by: ben },
  version: 3,
};
// Télésahel 43TS's draft saved again with an alias added: version 4 of the entry.
const telesahelSaved = {
  ...telesahelDraft,
  draft: { ...telesahelV2, aliases: ["télé télésahel 43", "tv télésahel 43"], saved_at: SERVER_TIME },
  version: 4,
  updated_at: SERVER_TIME,
};
// The draft saved by someone else meanwhile: its title respelled (cat §8.2).
const telesahelMoved = {
  ...telesahelDraft,
  draft: { ...telesahelV2, title: "Télésahel 43TS · écran 43 pouces", saved_at: "2026-12-02T08:39:00Z" },
  version: 4,
  updated_at: "2026-12-02T08:39:00Z",
};
// F17's family, as the contract's example: Smart TV 43 pouces, version 2 published.
const familyTv43 = {
  id: "prd_smart_tv_43",
  kind: "family",
  state: "published",
  category_id: "cat_televiseurs",
  published: {
    number: 2,
    title: "Smart TV 43 pouces",
    attributes: [screen43],
    required_attribute_keys: ["ecran_pouces"],
    aliases: ["télé 43", "tv 43"],
    ...showing(alike("img_tv_43_representative")),
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-01T09:40:00Z",
    saved_by: founderOperator,
    published_at: "2026-12-01T09:45:00Z",
    published_by: founderOperator,
  },
  registrations: 3,
  version: 3,
  created_at: "2026-12-01T09:30:00Z",
  updated_at: "2026-12-01T09:45:00Z",
};
// The family Smart TV 32 pouces, a draft just created.
const familyTv32 = {
  id: "prd_smart_tv_32",
  kind: "family",
  state: "draft",
  category_id: "cat_televiseurs",
  draft: {
    number: 1,
    title: "Smart TV 32 pouces",
    attributes: [{ ...screen43, value: 32, display: "32 pouces" }],
    required_attribute_keys: ["ecran_pouces"],
    aliases: ["télé 32"],
    schema_version: 1,
    ready_for_review: false,
    saved_at: SERVER_TIME,
    saved_by: founderOperator,
  },
  registrations: 0,
  version: 1,
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
};
// The families a variant's page and save read by id, for the family values it states.
const families = { prd_smart_tv_43: familyTv43, prd_smart_tv_32: familyTv32 };
/** The televisions' families as Studio's catalog lists them (slice 4c), an archived one included. */
const tvFamilies = [
  familyTv43,
  familyTv32,
  {
    ...familyTv43,
    id: "prd_smart_tv_55",
    state: "archived",
    published: {
      ...familyTv43.published,
      title: "Smart TV 55 pouces",
      attributes: [{ ...screen43, value: 55, display: "55 pouces" }],
      aliases: [],
    },
    archived_at: "2026-12-01T12:00:00Z",
  },
];
/** The Télésahel 43TS as the editor creates it from the shop's proposal (slice 4c): a draft. */
const telesahelForProposal = {
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "draft",
  category_id: "cat_televiseurs",
  family: tv43,
  draft: {
    number: 1,
    title: "Télésahel 43TS · 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    pack: { count: 1 },
    generic: false,
    attributes: [screen43, wifiYes],
    conditions: ["new"],
    aliases: [],
    schema_version: 1,
    ready_for_review: false,
    saved_at: SERVER_TIME,
    saved_by: founderOperator,
  },
  registrations: 0,
  version: 1,
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
};
/** The same, added with its photo (ADR-083): saved with it, then published. */
const telesahelAdded = {
  ...telesahelForProposal,
  draft: { ...telesahelForProposal.draft, ...showing(exact("img_web_new")) },
  version: 2,
};
const telesahelAddedPublished = {
  ...telesahelAdded,
  state: "published",
  draft: undefined,
  published: { ...telesahelAdded.draft, published_at: SERVER_TIME, published_by: ben },
  version: 3,
};
/** Smart TV 32 pouces, created with its first product: the same file, a photo of one like it. */
const familyTv32Pictured = {
  ...familyTv32,
  draft: { ...familyTv32.draft, ...showing(alike("img_web_copy")) },
  version: 2,
};
const familyTv32Published = {
  ...familyTv32Pictured,
  state: "published",
  draft: undefined,
  published: { ...familyTv32Pictured.draft, published_at: SERVER_TIME, published_by: ben },
  version: 3,
};
/** The checks of a draft whose general product isn't published yet, and nothing else. */
const familyLeft = allPassed.map((c) => (c.check === "family" ? { ...c, passed: false } : c));
const catalogList = { operation: "listStudioCatalog", method: "GET", path: ENTRIES, status: 200 } as const;
// S02's publication against the API's duplicates (FQ78): a probable duplicate by exact attributes,
// which the operator may name as a different product; an entry whose label the catalog already holds
// (an archived variant), which naming doesn't resolve.
const probableTv = {
  id: "var_smart_tv_43_generique",
  kind: "variant",
  title: "Smart TV 43 pouces Wi-Fi",
  nameable: true,
};
const heldTv = { id: "var_telesahel_43t", kind: "variant", title: "Télésahel 43T · 43 pouces", nameable: false };
const duplicatesPreview = (...duplicates: readonly object[]) => ({
  entry_id: "var_telesahel_43ts",
  draft_number: 2,
  checks: allPassed.map((c) => (c.check === "duplicates" ? { ...c, passed: false } : c)),
  publishable: false,
  duplicates,
  card: telesahelCard,
  server_time: SERVER_TIME,
});
/** Télésahel 32TS checked before its first publication, nothing to correct (FQ158). */
const firstPreview = (card: object, title: string) => ({
  ...publishPreview,
  body: {
    ...duplicatesPreview(),
    entry_id: "var_telesahel_32ts",
    draft_number: 1,
    checks: allPassed,
    publishable: true,
    card: { ...card, id: "var_telesahel_32ts", title },
  },
});

// S02 / Archivage (F22, slice 2b′): the preview of archiving an entry, and the archive made.
const archivePreview = {
  operation: "previewCatalogArchive",
  method: "POST",
  path: "/v1/studio/catalog-archive-previews",
  status: 200,
} as const;
const archive = {
  operation: "archiveCatalogEntry",
  method: "POST",
  path: "/v1/studio/catalog-archives",
  status: 201,
} as const;
const telesahelRef = { id: "var_telesahel_43ts", kind: "variant", title: telesahelV1.title };
const telesahelArchivePreview = {
  preview_id: "prv_archive_telesahel_43ts_web",
  entry: telesahelRef,
  affected: {
    variants: 0,
    registrations: 2,
    open_requests: 1,
    open_offers: 1,
    reservations: 1,
    units: 4,
    campaigns: 1,
  },
  expires_at: "2026-12-02T08:50:00Z",
  server_time: SERVER_TIME,
};
const catalogError = (code: string, message: string, request_id: string, extra: object = {}) => ({
  code,
  message,
  request_id,
  ...extra,
});

// Le Prix du Jour's packs (Stage 3; cat §9.3).
const dailyFollow = {
  operation: "followDailyPack",
  method: "POST",
  path: `${ENTRIES}/{entry_id}/daily-follows`,
  status: 201,
} as const;
const dailyStop = {
  operation: "stopDailyPack",
  method: "POST",
  path: "/v1/studio/daily-pack-stops",
  status: 201,
} as const;
const dailyStopPreview = {
  operation: "previewDailyPackStop",
  method: "POST",
  path: "/v1/studio/daily-pack-stop-previews",
  status: 200,
} as const;
const telesahelStopPreview = {
  preview_id: "prv_daily_stop_telesahel_43ts",
  entry: telesahelRef,
  affected: dailyUse,
  expires_at: "2026-12-02T08:50:00Z",
  server_time: SERVER_TIME,
};

// S02 / Schémas de catégorie (F23): the tree F23 draws, and Téléviseurs' schema in two versions: the
// first published, the second a draft that compares the screen "at least", adds Smart TV and HDR and
// an 8K choice.
const category = (id: string, name: string, depth: number, parent?: string, fields: object = {}) => ({
  id,
  name,
  ...(parent === undefined ? {} : { parent_id: parent }),
  depth,
  entries: 0,
  version: 1,
  updated_at: "2026-11-30T10:00:00Z",
  ...fields,
});
const screen = {
  type: "number",
  key: "ecran_pouces",
  label: "Taille d’écran",
  required: true,
  on_card: true,
  comparison: "equal",
  unit: "pouces",
};
const wifiAttribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const resolutionChoices = [
  { value: "hd", label: "HD" },
  { value: "full_hd", label: "Full HD" },
  { value: "uhd_4k", label: "4K" },
];
const resolutionAttribute = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: false,
  comparison: "equal",
  choices: resolutionChoices,
};
const smartAttribute = {
  type: "boolean",
  key: "smart_tv",
  label: "Smart TV",
  required: false,
  on_card: true,
  comparison: "equal",
};
const hdrAttribute = {
  type: "boolean",
  key: "hdr",
  label: "HDR",
  required: false,
  on_card: false,
  comparison: "equal",
};
const schemaV1 = {
  number: 1,
  state: "published",
  attributes: [screen, wifiAttribute, resolutionAttribute],
  saved_at: "2026-12-01T09:00:00Z",
  saved_by: ben,
  published_at: "2026-12-01T09:05:00Z",
  published_by: ben,
};
const draftV2Attributes = [
  { ...screen, comparison: "at_least" },
  smartAttribute,
  wifiAttribute,
  { ...resolutionAttribute, choices: [...resolutionChoices, { value: "uhd_8k", label: "8K" }] },
  hdrAttribute,
];
const draftV2 = (attributes: readonly object[] = draftV2Attributes) => ({
  number: 2,
  state: "draft",
  attributes,
  saved_at: "2026-12-02T08:30:00Z",
  saved_by: ben,
});
const televiseursCategory = (fields: object = {}) =>
  category("cat_televiseurs", "Téléviseurs", 2, "cat_electronique", {
    schema: schemaV1,
    draft_schema: draftV2(),
    entries: 5,
    version: 4,
    updated_at: "2026-12-02T08:30:00Z",
    ...fields,
  });
const televiseursPublished = {
  ...category("cat_televiseurs", "Téléviseurs", 2, "cat_electronique"),
  schema: { ...draftV2(), state: "published", published_at: SERVER_TIME, published_by: ben },
  entries: 5,
  version: 5,
  updated_at: SERVER_TIME,
};
const dolbyAttribute = {
  type: "boolean",
  key: "dolby_vision",
  label: "Dolby Vision",
  required: false,
  on_card: false,
  comparison: "equal",
};
const televiseursSaved = televiseursCategory({
  draft_schema: { ...draftV2([...draftV2Attributes, dolbyAttribute]), saved_at: SERVER_TIME },
  version: 5,
  updated_at: SERVER_TIME,
});
const categories = {
  operation: "listStudioCategories",
  method: "GET",
  path: "/v1/studio/categories",
  status: 200,
} as const;
const studioCategory = {
  operation: "getStudioCategory",
  method: "GET",
  path: "/v1/studio/categories/{category_id}",
  status: 200,
} as const;
const schemaDraft = {
  operation: "saveCategorySchemaDraft",
  method: "PUT",
  path: "/v1/studio/categories/{category_id}/schema-draft",
  status: 200,
} as const;
const schemaPublication = {
  operation: "publishCategorySchema",
  method: "POST",
  path: "/v1/studio/categories/{category_id}/schema-publications",
  status: 201,
} as const;
const categoryCreation = {
  operation: "createStudioCategory",
  method: "POST",
  path: "/v1/studio/categories",
  status: 201,
} as const;
const invalidRequest = (request_id: string, param: string) => ({
  code: "INVALID_REQUEST",
  message: "La demande est incomplète ou mal formée.",
  request_id,
  param,
});
const categoryTree = [
  category("cat_alimentation", "Alimentation", 1, undefined, { entries: 2 }),
  category("cat_electronique", "Électronique", 1, undefined, { entries: 1 }),
  category("cat_vetements", "Vêtements", 1),
  category("cat_polos", "Polos", 2, "cat_vetements"),
  category("cat_riz", "Riz", 2, "cat_alimentation", { schema: { ...schemaV1, attributes: [] }, entries: 3 }),
  televiseursCategory(),
];
// Réfrigérateurs, just created under Électronique: its schema an empty draft.
const refrigerateurs = category("cat_refrigerateurs", "Réfrigérateurs", 2, "cat_electronique", {
  draft_schema: { number: 1, state: "draft", attributes: [], saved_at: SERVER_TIME, saved_by: ben },
  updated_at: SERVER_TIME,
});

export const WEB_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S01 / Localités et zones, as F27 opens it: Ouagadougou not yet open, its zones ready.
  "web-ouagadougou-closed": {
    ...localities("/v1/studio/localities"),
    body: {
      geography_version: 1,
      items: [{ id: "loc_ouagadougou", name: "Ouagadougou", active: false, zones: ouagaZones(true) }],
    },
  },
  // F26 as F28 and F48 start from: Ouagadougou open, Ouaga 2000 not.
  "web-ouaga2000-closed": {
    ...localities("/v1/studio/localities"),
    body: {
      geography_version: 1,
      items: [{ id: "loc_ouagadougou", name: "Ouagadougou", active: true, zones: ouagaZones(false) }],
    },
  },
  "web-no-locality": { ...localities("/v1/studio/localities"), body: { geography_version: 1, items: [] } },
  // F27: opening Ouagadougou, counted as F27 counts it.
  "web-open-ouagadougou": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouagadougou",
      action: "activate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 0, open_requests: 0 },
      affected_branches: [
        branch("br_boutique_a_gounghin", "mer_boutique_a", "Boutique A", "zone_gounghin", "Gounghin"),
        branch("br_maison_awa_gounghin", "mer_maison_awa", "Maison Awa", "zone_gounghin", "Gounghin"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // F28: closing Ouagadougou.
  "web-close-ouagadougou": {
    ...preview,
    body: {
      preview_id: "gpv_close_ouagadougou",
      action: "deactivate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 2, open_requests: 0 },
      affected_branches: [],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // F48: opening Ouaga 2000, where Boutique Issa waits.
  "web-open-ouaga2000": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouaga_2000",
      action: "activate_zone",
      target_id: "zone_ouaga_2000",
      impact: { branches: 1, buyers: 0, open_requests: 0 },
      affected_branches: [
        branch("br_boutique_issa_ouaga_2000", "mer_boutique_issa", "Boutique Issa", "zone_ouaga_2000", "Ouaga 2000"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // The same opening, and closing the whole city, with Plans d'achat open there (Stage 7).
  "web-open-ouaga2000-wanted": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouaga_2000_wanted",
      action: "activate_zone",
      target_id: "zone_ouaga_2000",
      impact: { branches: 1, buyers: 0, open_requests: 0, open_buying_plans: 3 },
      affected_branches: [
        branch("br_boutique_issa_ouaga_2000", "mer_boutique_issa", "Boutique Issa", "zone_ouaga_2000", "Ouaga 2000"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-close-ouagadougou-wanted": {
    ...preview,
    body: {
      preview_id: "gpv_close_ouagadougou_wanted",
      action: "deactivate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 2, open_requests: 0, open_buying_plans: 12 },
      affected_branches: [],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-open-ouagadougou-wanted": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouagadougou_wanted",
      action: "activate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 0, open_requests: 0, open_buying_plans: 12 },
      affected_branches: [],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Opening Ouaga 2000 once it's open: the API refuses a change that changes nothing as
  // INVALID_REQUEST naming `action` (services/api/src/studio-geography.ts previewGeographyChange).
  // An error answer, so e2e/geography.spec.ts checks it against the operation's error codes and
  // the contract's Error body, with the code's own status and message.
  "web-geography-in-place": {
    ...preview,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_geography_in_place",
      param: "action",
    },
  },
  // The same zone opened while its city is closed, and a zone closed that no Plan d'achat offers.
  "web-localities-closed-ouaga2000": {
    ...localities("/v1/studio/localities"),
    body: {
      geography_version: 1,
      items: [{ id: "loc_ouagadougou", name: "Ouagadougou", active: false, zones: ouagaZones(false) }],
    },
  },
  "web-close-pissy-unwanted": {
    ...preview,
    body: {
      preview_id: "gpv_close_pissy_unwanted",
      action: "archive_zone",
      target_id: "zone_pissy",
      impact: { branches: 0, buyers: 0, open_requests: 0, open_buying_plans: 0 },
      affected_branches: [],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Closing Pissy, with two seconds left, and more branches than it names: "Aperçu périmé" comes
  // from the page's own count (T1).
  "web-close-pissy-soon": {
    ...preview,
    body: {
      preview_id: "gpv_close_pissy_soon",
      action: "archive_zone",
      target_id: "zone_pissy",
      impact: { branches: 3, buyers: 2, open_requests: 0 },
      affected_branches: [
        branch("br_alimentation_wend_pissy", "mer_alimentation_wend", "Alimentation Wend", "zone_pissy", "Pissy"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T08:40:02Z",
      server_time: SERVER_TIME,
    },
  },
  // F30: Ouagadougou opened.
  "web-opened-ouagadougou": { ...applied, body: openOuagadougou },
  "web-opened-ouaga2000": {
    ...applied,
    body: {
      id: "geo_open_ouaga_2000",
      action: "activate_zone",
      target_id: "zone_ouaga_2000",
      reason: "Ouverture de la zone de démonstration.",
      by: ben,
      geography_version: 2,
      effective_at: SERVER_TIME,
    },
  },
  // F31, with an older page behind it.
  "web-history": {
    operation: "listGeographyChanges",
    method: "GET",
    path: "/v1/studio/geography-changes",
    status: 200,
    body: {
      items: [
        openOuagadougou,
        {
          id: "geo_archive_pissy",
          action: "archive_zone",
          target_id: "zone_pissy",
          reason: "Démonstration du retrait d’une zone",
          by: { user_id: "usr_operator" },
          geography_version: 1,
          effective_at: "2026-12-01T17:00:00Z",
        },
      ],
      next_cursor: "page-2",
    },
  },
  // Every shop, by name, one in each state, with another page behind it.
  "web-shops": {
    ...shopPage,
    body: {
      items: [
        listed(
          "boutique_issa",
          "Boutique Issa",
          [branch("br_boutique_issa", "mer_boutique_issa", "Boutique Issa", "zone_pissy", "Pissy")],
          "needs_information",
          "2026-11-30T16:00:00Z",
        ),
        listed(
          "faso_menage",
          "Faso Ménage",
          [menage(1, gounghin), menage(2, pissy), menage(3, pissy), menage(4, gounghin), menage(5, pissy)],
          "approved",
          "2026-11-20T09:00:00Z",
        ),
        awaListed,
        listed("sans_adresse", "Savonnerie Yam", [], "draft"),
        listed(
          "wend_electronique",
          "Wend Électronique",
          [branch("br_wend_dassasgho", "mer_wend_electronique", "Wend Dassasgho", "zone_dassasgho", "Dassasgho")],
          "restricted",
          "2026-11-22T11:15:00Z",
        ),
      ],
      next_cursor: "page-2",
      server_time: SERVER_TIME,
    },
  },
  // A cursor the API doesn't take: an old one, or the other order's.
  "web-shops-bad-cursor": { ...shopPage, status: 422, body: invalidRequest("req_web_shops_cursor", "cursor") },
  // One shop, and no more behind it.
  "web-shops-awa": { ...shopPage, body: { items: [awaListed], server_time: SERVER_TIME } },
  // Maison Awa's page while its dossier waits: no public page, nobody else and no product yet.
  "web-shop-awa": {
    ...oneShop,
    body: awaShop({}, awaWaiting),
  },
  // The same shop with one boutique, of another name, which already registers products and has invited
  // somebody: nothing waits for Studio's answer to do so.
  "web-shop-awa-one-branch": {
    ...oneShop,
    body: awaShop({}, [
      {
        ...awaWaiting[0],
        products: { active: 3, paused: 0 },
        team: [
          {
            grant_id: "grt_awa_vente",
            role: "sales_clerk",
            capabilities: ["answer_requests"],
            status: "invited",
            phone_suffix: "52",
          },
        ],
      },
    ]),
  },
  // The same page once Studio has answered: asked for more, refused, then let in, whole or in part;
  // and once the shop has sent its file again.
  "web-shop-awa-asked": {
    ...oneShop,
    body: awaShop(
      { status: "needs_information", requested_items: ["branch_photo", "branch_address"] },
      awaWaiting,
      ONCE_DECIDED,
    ),
  },
  "web-shop-awa-rejected": { ...oneShop, body: awaShop({ status: "rejected" }, awaWaiting, ONCE_DECIDED) },
  "web-shop-awa-let-in": {
    ...oneShop,
    body: awaShop(
      { status: "approved", permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"] },
      awaOpened("verified"),
      ONCE_DECIDED,
    ),
  },
  "web-shop-awa-restricted": {
    ...oneShop,
    body: awaShop(
      { status: "restricted", permitted_activities: ["answer_requests"] },
      awaOpened("restricted"),
      ONCE_DECIDED,
    ),
  },
  "web-shop-awa-restricted-plans": {
    ...oneShop,
    body: awaShop(
      { status: "restricted", permitted_activities: ["answer_requests", "offer_plans"] },
      awaOpened("restricted"),
      ONCE_DECIDED,
    ),
  },
  "web-shop-awa-again": {
    ...oneShop,
    body: awaShop({ submitted_at: "2026-12-02T09:30:00Z" }, awaWaiting, [
      "2026-12-02T09:30:00Z",
      "2026-12-02T09:35:00Z",
    ]),
  },
  // The same shop the next day: one branch guests can open, with a team and products; one closed to
  // buyers, with neither; one added since, which guests can't open before Studio has checked it (FQ146).
  "web-shop-awa-approved": {
    ...oneShop,
    body: awaShop(
      { status: "approved", permitted_activities: ["answer_requests", "confirm_daily_prices"] },
      [
        { ...nothingYet, branch: awaAddedDetails },
        {
          branch: awaPissyDetails,
          published: true,
          public_id: "pub_boutique_awa",
          standing: "closed",
          products: { active: 0, paused: 0 },
          team: [],
        },
        {
          branch: awaGounghinDetails,
          published: true,
          public_id: "pub_maison_awa",
          standing: "verified",
          products: { active: 14, paused: 2 },
          team: [
            {
              grant_id: "grt_awa_responsable",
              role: "manager",
              capabilities: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
              status: "active",
              phone_suffix: "31",
            },
            {
              grant_id: "grt_awa_caisse",
              role: "cashier",
              capabilities: ["confirm_pickups"],
              status: "invited",
              phone_suffix: "52",
              expires_at: "2027-01-31T18:00:00Z",
            },
          ],
        },
      ],
      ["2026-12-03T10:00:00Z", "2026-12-03T10:20:00Z"],
    ),
  },
  // The shop still waiting, with one address of its file and two added since, one of them approved already.
  "web-shop-awa-added": {
    ...oneShop,
    body: awaShop({}, [
      { ...nothingYet, branch: awaAddedDetails },
      { ...nothingYet, branch: awaCheckedDetails },
      { branch: awaPissyDetails, ...nothingYet },
    ]),
  },
  // What Maison Awa sells at Gounghin: one of each state, one archived in the catalog, another page.
  "web-branch-products": {
    ...branchProducts,
    body: {
      items: [
        registered("ecranor_43", "Écranor 43EX1 · 43 pouces"),
        registered("radio_retiree", "Radio Tamani R2", {
          state: "removed",
          variant_status: "archived",
          availability: "unknown",
          confirmed_at: "2026-11-29T09:00:00Z",
        }),
        registered("frigo_faso", "Réfrigérateur FroidFaso F120 · 120 litres", {
          state: "paused",
          availability: "unavailable",
          confirmed_at: "2026-11-30T10:00:00Z",
        }),
        registered("telesahel_32", "Télésahel 32TS2 · 32 pouces", { condition: "used", availability: "unknown" }),
      ],
      next_cursor: "page-2",
    },
  },
  "web-branch-products-bad-cursor": {
    ...branchProducts,
    status: 422,
    body: invalidRequest("req_web_products_cursor", "cursor"),
  },
  // F52: Maison Awa's dossier, waiting for a decision.
  "web-awa": { ...dossier, body: awaDossier },
  // The same dossier for a shop of one boutique, whose name isn't the shop's.
  "web-awa-one-branch": {
    ...dossier,
    body: {
      ...awaDossier,
      branches: awaDossier.branches.slice(0, 1),
      documents: awaDossier.documents.filter((one) => one.branch === undefined),
    },
  },
  // The same dossier with two addresses added since it was sent, one of them approved already.
  "web-awa-added": {
    ...dossier,
    body: {
      ...awaDossier,
      branches: [awaAddedDetails, awaCheckedDetails, ...awaDossier.branches.slice(0, 1)],
      documents: awaDossier.documents.filter((one) => one.branch === undefined),
    },
  },
  // The same dossier waiting for the shop, then decided: no decision to take.
  "web-awa-needs-information": {
    ...dossier,
    body: awaDecided(
      "needs_information",
      { requested_items: ["branch_photo", "branch_address", "branch_zone"] },
      "Veuillez confirmer l’adresse de retrait.",
    ),
  },
  "web-awa-approved": {
    ...dossier,
    body: awaDecided("approved", {
      // The API gives every address: the one added since has its own check, and this decision isn't its own.
      branches: [awaAddedDetails, ...awaDossier.branches],
      permitted_activities: ["answer_requests", "confirm_daily_prices"],
      campaign_eligibility: { status: "pending", missing: ["operational_readiness", "paid_feature"] },
      // Its name when Studio approved it: the shop changed it since.
      verified_names: { shop: "Chez Awa" },
    }),
  },
  // The same dossier rejected meanwhile: what a refusal whose answer was lost may have recorded.
  "web-awa-rejected": {
    ...dossier,
    body: awaDecided("rejected", {}, "Adresse introuvable."),
  },
  // The same dossier sent back to its shop and sent again since: it still waits, at another version.
  "web-awa-moved": { ...dossier, body: awaMoved },
  // F43: the decisions recorded, as decideVerification answers them, then as the dossier reads after.
  "web-awa-decided-approved": { ...decided, body: awaAfter.approved },
  // Approved for the three activities: nothing left to give before it publishes a plan; then switched off by Studio.
  "web-awa-plans-ready": {
    ...dossier,
    body: { ...awaAfter.approved, campaign_eligibility: { status: "eligible", missing: [] } },
  },
  "web-awa-plans-off": {
    ...dossier,
    body: { ...awaAfter.approved, campaign_eligibility: { status: "suspended", missing: ["paid_feature"] } },
  },
  "web-awa-decided-restricted": { ...decided, body: awaAfter.restricted },
  "web-awa-decided-asked": { ...decided, body: awaAfter.asked },
  "web-awa-decided-rejected": { ...decided, body: awaAfter.rejected },
  "web-awa-after-approved": { ...dossier, body: awaAfter.approved },
  "web-awa-after-restricted": { ...dossier, body: awaAfter.restricted },
  // Restricted, and still let sell in campaigns: its online sales' money waits (T42).
  "web-awa-after-restricted-plans": {
    ...dossier,
    body: { ...awaAfter.restricted, permitted_activities: ["answer_requests", "offer_plans"] },
  },
  "web-awa-after-asked": { ...dossier, body: awaAfter.asked },
  "web-awa-after-rejected": { ...dossier, body: awaAfter.rejected },
  // The owner's name as on the identity document (spec §18): written down, then corrected; and what
  // support, which is told nothing of it, reads of the same dossier.
  "web-awa-name-recorded": { ...named, body: awaNamed(["Awa Exmple"], 6) },
  "web-awa-name-refused": { ...named, status: 422, body: invalidRequest("req_web_awa_name", "owner_name") },
  "web-awa-named": { ...dossier, body: awaNamed(["Awa Exmple"], 6) },
  "web-awa-renamed": { ...dossier, body: awaNamed(["Awa Exmple", "Awa Exemple"], 7) },
  "web-awa-named-support": {
    ...dossier,
    body: {
      ...awaAfter.restricted,
      verified_names: { shop: "Maison Awa" },
      history: awaNamed(["Awa Exmple"], 6).history.map((step) =>
        "recorded" in step ? { status: step.status, at: step.at, by: step.by, recorded: step.recorded } : step,
      ),
      version: 6,
    },
  },
  // F41: a document's link that expires two seconds after the API's answer (T1).
  "web-link-soon": {
    operation: "createDocumentReadUrl",
    method: "POST",
    path: "/v1/studio/documents/{document_id}/read-urls",
    status: 200,
    body: {
      url: "https://storage.example.invalid/object/sign/private/doc_awa_identite?token=soon",
      // Seven seconds on the API's clock: the page drops a link five seconds early (document-read.tsx).
      expires_at: "2026-12-02T08:40:07Z",
      server_time: SERVER_TIME,
    },
  },
  // Studio's other roles (spec §32): support reads the geography; finance doesn't.
  // The operator the tests sign in unless they choose another (./helpers.ts, `mock`): the frames' Ben.
  "web-admin": { ...overview, body: overviewBody(["admin"]) },
  "web-support": { ...overview, body: overviewBody(["support"]) },
  "web-finance": { ...overview, body: overviewBody(["finance"]) },
  // S01 / Bureau with the seven queues, the reports of shops' own details (ADR-092) and the price drops held, read by
  // an admin; then by support, from an API that doesn't count those yet.
  "web-overview-queues": {
    ...overview,
    body: {
      ...overviewBody(["admin"], "dev", sevenQueues),
      details_reports: 1,
      buying_plan_reports: 1,
      price_drops: 2,
    },
  },
  "web-overview-queues-support": { ...overview, body: overviewBody(["support"], "dev", sevenQueues) },
  // The same with counts support may not read, which the API never sends: Studio shows none of them either.
  "web-overview-queues-support-planted": {
    ...overview,
    body: { ...overviewBody(["support"]), queues: sevenQueues, finance: { ...financeCounts, money_cases: 2 } },
  },
  // Finance's own counts (S09 to S12), read by finance alone, with the cases it reads (FQ71), then beside the seven
  // queues by an administrator, who has those cases in `support_cases`; none waiting; and support's, which the API
  // never sends.
  "web-overview-finance": {
    ...overview,
    body: { ...overviewBody(["finance"]), finance: { ...financeCounts, money_cases: 2 } },
  },
  "web-overview-queues-finance": {
    ...overview,
    body: { ...overviewBody(["admin", "finance"], "dev", sevenQueues), finance: financeCounts },
  },
  "web-overview-finance-none": {
    ...overview,
    body: {
      ...overviewBody(["finance"]),
      finance: {
        payments_to_check: 0,
        refunds_to_check: 0,
        payouts_to_send: 0,
        payouts_to_check: 0,
        differences_to_examine: 0,
        money_cases: 0,
        simulated: true,
      },
    },
  },
  "web-overview-finance-planted": {
    ...overview,
    body: { ...overviewBody(["support"], "dev", sevenQueues), finance: financeCounts },
  },
  // Two proposals waiting, and nothing in the other six.
  "web-overview-queues-some": {
    ...overview,
    body: overviewBody(
      ["admin"],
      "dev",
      sevenQueues.map((row) => (row.queue === "catalog_proposals" ? row : { ...row, open: 0 })),
    ),
  },
  // Stage 2A, S01's budget line (FQ98): inference stopped at 100 %, read by admin and finance; and
  // the 80 % line read by finance alone, who may read the budget too.
  "web-overview-ai-stopped": {
    ...overview,
    body: {
      ...overviewBody(["admin", "finance"]),
      ai_spending: { month: "2026-12", threshold: 100, stopped: true },
    },
  },
  "web-overview-ai-finance": {
    ...overview,
    body: { ...overviewBody(["finance"]), ai_spending: { month: "2026-12", threshold: 80, stopped: false } },
  },
  // The line sent to support, who may not read the budget: Studio shows it only to admin and finance
  // (FQ95). And the line with a provider's fields planted, which never reach the page (T9).
  "web-overview-ai-support": {
    ...overview,
    body: { ...overviewBody(["support"]), ai_spending: { month: "2026-12", threshold: 80, stopped: false } },
  },
  // Something late, sent to support, who may not read what (spec §33); and what's late with fields planted.
  "web-overview-late-support": {
    ...overview,
    body: { ...overviewBody(["support"]), late_since: "2026-12-02T06:10:00Z" },
  },
  "web-service-planted": {
    operation: "getStudioServiceHealth",
    method: "GET",
    path: "/v1/studio/service-health",
    status: 200,
    body: {
      late: [
        { work: "refunds", waiting: 3, since: "2026-12-01T22:00:00Z", last_error: "PLANTED", subject_id: "PLANTED" },
        { work: "payouts", waiting: 1, since: "2026-12-02T08:00:00Z", kind: "PLANTED" },
      ],
      server_time: "2026-12-02T08:40:00Z",
    },
  },
  "web-overview-ai-planted": {
    ...overview,
    body: {
      ...overviewBody(["admin"]),
      ai_spending: { month: "2026-12", threshold: 80, stopped: false, ...PLANTED_AI },
    },
  },
  // D2: on `prod`, the head shows no environment's badge.
  "web-prod": { ...overview, body: overviewBody(["admin"], "prod") },
  // F33: the television, with its note and two photos.
  "web-proposal-tv": { ...proposal, body: tvProposal },
  // F32: the two televisions, read by id, and found by the search among Studio's published variants.
  "web-tv-pair": {
    operation: "getVariant",
    method: "GET",
    path: "/v1/catalog/variants/{variant_id}",
    status: 200,
    body: tvKept,
    bodies: { [tvDuplicate.id]: tvDuplicate, [tvKept.id]: tvKept },
  },
  "web-tv-search": {
    operation: "listStudioCatalog",
    method: "GET",
    path: ENTRIES,
    status: 200,
    body: {
      items: [tvDuplicate, tvKept].map(({ id, label }) => ({
        ...telesahel,
        id,
        published: { ...telesahelV1, title: label },
        equivalence_key: `televiseurs|${id}`,
      })),
    },
  },
  "web-tv-search-more": {
    operation: "listStudioCatalog",
    method: "GET",
    path: ENTRIES,
    status: 200,
    body: { items: [telesahel], next_cursor: "page-2" },
  },
  // F51: a preview that expires three seconds after the API's answer (T1).
  "web-merge-soon": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 200,
    body: {
      preview_id: "vmp_tv_duplicate_soon",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      affected: { branches: 1, stock_lines: 1, units: 2 },
      expires_at: "2026-12-02T08:40:03Z",
      server_time: SERVER_TIME,
    },
  },
  // Two products that are no duplicates: another category, another brand and another pack.
  "web-merge-unlike-pair": {
    operation: "getVariant",
    method: "GET",
    path: "/v1/catalog/variants/{variant_id}",
    status: 200,
    body: tvKept,
    bodies: {
      [tvDuplicate.id]: {
        ...tvDuplicate,
        category_id: "cat_alimentation",
        brand: "Marque du Marché",
        pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
      },
      [tvKept.id]: { ...tvKept, brand: "Marque Écran" },
    },
  },
  // Two sizes of one product, the same in all else.
  "web-merge-two-sizes": {
    operation: "getVariant",
    method: "GET",
    path: "/v1/catalog/variants/{variant_id}",
    status: 200,
    body: tvKept,
    bodies: {
      [tvDuplicate.id]: {
        ...tvDuplicate,
        specs: [{ key: "ecran_pouces", label: "Écran", value: "55 pouces" }],
      },
      [tvKept.id]: tvKept,
    },
  },
  // A merge that removes three of five registrations: two at branches that have the product kept already, one
  // in a condition it isn't sold in.
  "web-merge-removes": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 200,
    body: {
      preview_id: "vmp_tv_duplicate_removes",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      affected: {
        branches: 4,
        stock_lines: 4,
        units: 9,
        registrations: 5,
        registrations_doubled: 2,
        registrations_ended: 1,
        open_requests: 2,
        open_offers: 3,
        open_buying_plans: 0,
      },
      expires_at: "2026-12-02T08:55:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-merge-removes-one": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 200,
    body: {
      preview_id: "vmp_tv_duplicate_removes_one",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      affected: {
        branches: 4,
        stock_lines: 4,
        units: 9,
        registrations: 5,
        registrations_doubled: 1,
        registrations_ended: 2,
        open_requests: 2,
        open_offers: 3,
      },
      expires_at: "2026-12-02T08:55:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-merge-unfit": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 422,
    body: catalogError("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_merge_unfit", {
      param: "source_variant_id",
    }),
  },
  // The duplicate followed in Le Prix du Jour (Stage 3): its prices end with the merge, and buyers'
  // requests and alerts read as the product kept. Then before the API counts any of them.
  "web-merge-followed": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 200,
    body: {
      preview_id: "vmp_tv_duplicate_followed",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      affected: { branches: 1, stock_lines: 1, units: 2, registrations: 1, daily_pack: dailyUse },
      expires_at: "2026-12-02T08:55:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-merge-followed-uncounted": {
    operation: "previewVariantMerge",
    method: "POST",
    path: "/v1/studio/variant-merge-previews",
    status: 200,
    body: {
      preview_id: "vmp_tv_duplicate_followed_uncounted",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      affected: { branches: 1, stock_lines: 1, units: 2, registrations: 1, daily_pack: { registrations: 1 } },
      expires_at: "2026-12-02T08:55:00Z",
      server_time: SERVER_TIME,
    },
  },
  // F36: the merge made, by a named operator.
  "web-merged": {
    operation: "mergeVariants",
    method: "POST",
    path: "/v1/studio/variant-merges",
    status: 201,
    body: {
      id: "vmg_tv_duplicate",
      source: { id: tvDuplicate.id, label: tvDuplicate.label },
      target: { id: tvKept.id, label: tvKept.label },
      reason: "Même téléviseur, même emballage.",
      by: ben,
      movements: 2,
      merged_at: "2026-12-02T08:41:00Z",
    },
  },
  // F56: every feature at Ouagadougou, and a switch at a zone, a merchant and a branch.
  "web-switches": { ...switches, body: { items: ouagaSwitches(true, false) } },
  // Le Prix du Jour switched off at Ouagadougou meanwhile.
  "web-switches-prices-off": { ...switches, body: { items: ouagaSwitches(false, false) } },
  // Four of the five features off for Boutique Awa (Pissy), at its merchant or there alone; then the fifth: suspended.
  "web-switches-awa-four-off": { ...switches, body: { items: awaFourOff } },
  "web-switches-awa-suspended": {
    ...switches,
    body: { items: [...awaFourOff, awaPissySwitch("requests")] },
  },
  // On `dev`, paid joins switched on at Ouagadougou, simulated only (T44).
  "web-switches-paid-on": { ...switches, body: { items: ouagaSwitches(true, true) } },
  // F45: turning Le Prix du Jour off at Ouagadougou, with 30 minutes to confirm.
  "web-prices-off": { ...switchPreview, body: pricesPreview("2026-12-02T09:10:00Z") },
  // Each of the two switches a running Plan d'offre needs, turned off at Ouagadougou.
  "web-offers-off": {
    ...switchPreview,
    body: { ...pricesPreview("2026-12-02T09:10:00Z", "fsp_offers_off"), key: "offer_plans" },
  },
  "web-paid-off": {
    ...switchPreview,
    body: { ...pricesPreview("2026-12-02T09:10:00Z", "fsp_paid_off"), key: "paid_joins" },
  },
  // Plans d'achat turned off (Stage 7), in the whole city then for Pissy's shops alone.
  "web-buying-plans-off": {
    ...switchPreview,
    body: {
      ...pricesPreview("2026-12-02T09:10:00Z", "fsp_buying_plans_off_web"),
      key: "buying_plans",
      impact: { branches: 6, buyers: 2, open_requests: 0, open_buying_plans: 12 },
    },
  },
  "web-pissy-buying-plans-off": {
    ...switchPreview,
    body: {
      ...pricesPreview("2026-12-02T09:10:00Z", "fsp_pissy_buying_plans_off"),
      key: "buying_plans",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      impact: { branches: 2, buyers: 5, open_requests: 0, open_buying_plans: 0 },
    },
  },
  "web-pissy-buying-plans-switched-off": {
    operation: "applyFeatureSwitch",
    method: "POST",
    path: "/v1/studio/feature-switch-changes",
    status: 201,
    body: {
      ...pricesOff,
      id: "fsc_pissy_buying_plans_off",
      key: "buying_plans",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      reason: "Essai à Pissy.",
    },
  },
  "web-buying-plans-on": {
    ...switchPreview,
    body: {
      ...pricesPreview("2026-12-02T09:10:00Z", "fsp_buying_plans_on"),
      key: "buying_plans",
      enabled: true,
      impact: { branches: 6, buyers: 2, open_requests: 0, open_buying_plans: 12 },
    },
  },
  // The history's way back: Le Prix du Jour turned on again at Ouagadougou.
  "web-prices-on": {
    ...switchPreview,
    body: { ...pricesPreview("2026-12-02T09:10:00Z", "fsp_daily_prices_on"), enabled: true },
  },
  // A preview that expires three seconds after the API's answer (T1).
  "web-prices-off-soon": {
    ...switchPreview,
    body: pricesPreview("2026-12-02T08:40:03Z", "fsp_daily_prices_off_soon"),
  },
  // A new switch: Le Prix du Jour turned off at Pissy, where no switch is set yet. (Turned on, it
  // would be what having none there already means: the API's INVALID_REQUEST naming `enabled`.)
  "web-pissy-prices-off": {
    ...switchPreview,
    body: {
      preview_id: "fsp_pissy_prices_off",
      key: "daily_prices",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      enabled: false,
      impact: { branches: 2, buyers: 5, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Plans d'offre turned on again at Pissy, where a switch closed it: a narrower scope only closes.
  "web-pissy-offers-on": {
    ...switchPreview,
    body: {
      preview_id: "fsp_pissy_offers_on",
      key: "offer_plans",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      enabled: true,
      impact: { branches: 2, buyers: 0, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Plans d'offre turned off at Pissy, where it's already off: Studio says so, with nothing to confirm.
  "web-pissy-offers-off": {
    ...switchPreview,
    body: {
      preview_id: "fsp_pissy_offers_off",
      key: "offer_plans",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      enabled: false,
      impact: { branches: 2, buyers: 0, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Dev before any switch is set: every feature stays closed (the api lane seeds none).
  "web-switches-none": { ...switches, body: { items: [] } },
  // On `dev`: the five AI workflows on for Mon Bro as a whole (ai §17; T69).
  "web-switches-ai-on": {
    ...switches,
    body: {
      items: [
        ...ouagaSwitches(true, false),
        ...["ai_request_guidance", "ai_price_guidance", "ai_merchant_guidance", "ai_voice", "ai_embeddings"].map(
          (key) => fswitch(key, "platform", "platform", "Mon Bro", true, 2, "2026-12-01T10:00:00Z"),
        ),
      ],
    },
  },
  // On `dev`, the AI workflows switched on with no market feature's switch set yet.
  "web-switches-ai-only": {
    ...switches,
    body: {
      items: ["ai_request_guidance", "ai_price_guidance", "ai_merchant_guidance", "ai_voice", "ai_embeddings"].map(
        (key) => fswitch(key, "platform", "platform", "Mon Bro", true, 2, "2026-12-01T10:00:00Z"),
      ),
    },
  },
  // Le Prix du Jour's guidance turned off, or on, for Mon Bro.
  "web-ai-price-off": {
    ...switchPreview,
    body: {
      preview_id: "fsp_ai_price_off",
      key: "ai_price_guidance",
      scope: "platform",
      scope_id: "platform",
      scope_name: "Mon Bro",
      enabled: false,
      impact: { branches: 0, buyers: 0, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  "web-ai-price-on": {
    ...switchPreview,
    body: {
      preview_id: "fsp_ai_price_on",
      key: "ai_price_guidance",
      scope: "platform",
      scope_id: "platform",
      scope_name: "Mon Bro",
      enabled: true,
      impact: { branches: 0, buyers: 0, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // The voice turned on again for Mon Bro: the API counts nobody at the platform.
  "web-ai-voice-on": {
    ...switchPreview,
    body: {
      preview_id: "fsp_ai_voice_on",
      key: "ai_voice",
      scope: "platform",
      scope_id: "platform",
      scope_name: "Mon Bro",
      enabled: true,
      impact: { branches: 0, buyers: 0, open_requests: 0 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // The history after the voice was turned off for Mon Bro, the catalog's index turned on before.
  "web-switch-history-ai": {
    ...switchChanges,
    body: {
      items: [
        {
          id: "fsc_ai_voice_off",
          key: "ai_voice",
          scope: "platform",
          scope_id: "platform",
          scope_name: "Mon Bro",
          enabled: false,
          reason: "Essai du formulaire sans la voix.",
          by: ben,
          version: 2,
          effective_at: "2026-12-02T09:05:00Z",
        },
        {
          id: "fsc_ai_embeddings_on",
          key: "ai_embeddings",
          scope: "platform",
          scope_id: "platform",
          scope_name: "Mon Bro",
          enabled: true,
          reason: "Indexation du catalogue de démonstration.",
          by: ben,
          version: 1,
          effective_at: "2026-12-01T10:00:00Z",
        },
      ],
    },
  },
  // Plans d'offre turned on again at Pissy.
  "web-pissy-offers-switched-on": {
    operation: "applyFeatureSwitch",
    method: "POST",
    path: "/v1/studio/feature-switch-changes",
    status: 201,
    body: {
      id: "fsc_pissy_offers_on",
      key: "offer_plans",
      scope: "zone",
      scope_id: "zone_pissy",
      scope_name: "Pissy",
      enabled: true,
      reason: "Reprise des plans à Pissy.",
      by: ben,
      version: 2,
      effective_at: "2026-12-02T09:05:00Z",
    },
  },
  "web-ai-voice-switched-on": {
    operation: "applyFeatureSwitch",
    method: "POST",
    path: "/v1/studio/feature-switch-changes",
    status: 201,
    body: {
      id: "fsc_ai_voice_on",
      key: "ai_voice",
      scope: "platform",
      scope_id: "platform",
      scope_name: "Mon Bro",
      enabled: true,
      reason: "Essai de la transcription avec des enregistrements synthétiques.",
      by: ben,
      version: 3,
      effective_at: "2026-12-02T09:05:00Z",
    },
  },
  // Trouve-moi ça turned off at Boutique Awa (Pissy), a branch found by its merchant's name.
  "web-awa-branch-off": {
    ...switchPreview,
    body: {
      preview_id: "fsp_awa_branch_requests_off",
      key: "requests",
      scope: "branch",
      scope_id: "br_boutique_awa_pissy",
      scope_name: "Boutique Awa",
      scope_zone: { id: "zone_pissy", name: "Pissy" },
      enabled: false,
      impact: { branches: 1, buyers: 0, open_requests: 2 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // The same, turned on again.
  "web-awa-branch-on": {
    ...switchPreview,
    body: {
      preview_id: "fsp_awa_branch_requests_on",
      key: "requests",
      scope: "branch",
      scope_id: "br_boutique_awa_pissy",
      scope_name: "Boutique Awa",
      scope_zone: { id: "zone_pissy", name: "Pissy" },
      enabled: true,
      impact: { branches: 1, buyers: 0, open_requests: 2 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // A merchant search with more behind its first page: the page says to narrow the name.
  "web-merchants-more": {
    ...shopPage,
    body: { items: [awaListed], next_cursor: "page-2", server_time: SERVER_TIME },
  },
  // A switch asked for that's what no switch there already means (a narrower scope turned on): the
  // API's INVALID_REQUEST naming `enabled`, nothing previewed.
  "web-switch-in-place": {
    ...switchPreview,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_switch_in_place",
      param: "enabled",
    },
  },
  // The change made, by a named operator.
  "web-prices-switched-off": {
    operation: "applyFeatureSwitch",
    method: "POST",
    path: "/v1/studio/feature-switch-changes",
    status: 201,
    body: pricesOff,
  },
  // F46: the switches' history, newest first, with another page behind it.
  "web-switch-history": {
    ...switchChanges,
    body: {
      items: [
        pricesOff,
        {
          id: "fsc_wend_requests_off",
          key: "requests",
          scope: "merchant",
          scope_id: "mer_alimentation_wend",
          scope_name: "Alimentation Wend",
          enabled: false,
          reason: "Dossier de vérification à compléter.",
          by: { user_id: "usr_operator" },
          version: 3,
          effective_at: "2026-12-01T10:30:00Z",
        },
        {
          id: "fsc_awa_prices_off",
          key: "daily_prices",
          scope: "branch",
          scope_id: "br_maison_awa_gounghin",
          scope_name: "Maison Awa",
          scope_zone: { id: "zone_gounghin", name: "Gounghin" },
          enabled: false,
          reason: "Prix à confirmer après travaux.",
          by: ben,
          version: 1,
          effective_at: "2026-12-01T16:15:00Z",
        },
      ],
      next_cursor: "page-2",
    },
  },
  // A history whose newest change is a narrower scope's first switch, on: having none already
  // meant that, so no switch can undo it.
  "web-switch-history-first": {
    ...switchChanges,
    body: {
      items: [
        {
          id: "fsc_pissy_prices_on",
          key: "daily_prices",
          scope: "zone",
          scope_id: "zone_pissy",
          scope_name: "Pissy",
          enabled: true,
          reason: "Ouverture explicite de la zone.",
          by: ben,
          version: 1,
          effective_at: "2026-12-02T08:30:00Z",
        },
      ],
    },
  },
  // F55: the team, masked: Ben, administrator, and Debby, support, not yet signed in.
  "web-team": {
    operation: "listStudioStaff",
    method: "GET",
    path: "/v1/studio/staff",
    status: 200,
    body: {
      items: [
        {
          user_id: "usr_founder",
          display_name: "Ben",
          phone_suffix: "01",
          roles: ["admin", "finance"],
          second_factor_enrolled: true,
          last_signed_in_at: "2026-12-02T08:12:00Z",
        },
        {
          user_id: "usr_debby",
          display_name: "Debby",
          phone_suffix: "47",
          roles: ["support"],
          second_factor_enrolled: false,
        },
      ],
    },
  },
  "web-team-empty": {
    operation: "listStudioStaff",
    method: "GET",
    path: "/v1/studio/staff",
    status: 200,
    body: { items: [] },
  },
  // S02 / Variante (F18): Télésahel 43TS, version 1 published, its draft of version 2 ready for review.
  "web-entry-telesahel": { ...entry, body: telesahelDraft, bodies: families },
  // As its page reads it again once its version 2 is published, or its draft given up.
  "web-entry-telesahel-published": { ...entry, body: telesahelPublished, bodies: families },
  // Published with its own exact photograph.
  "web-entry-telesahel-photo": { ...entry, body: telesahelWithPhoto, bodies: families },
  "web-entry-telesahel-discarded": { ...entry, body: telesahelDiscarded, bodies: families },
  // Le Prix du Jour (Stage 3): not followed yet, followed, and what its record lacks to be.
  "web-entry-telesahel-not-followed": {
    ...entry,
    body: { ...telesahel, daily_pack: { followed: false, gaps: [] } },
    bodies: families,
  },
  "web-entry-telesahel-followed": { ...entry, body: { ...telesahel, daily_pack: followedPack }, bodies: families },
  // Followed by a shop's first price, and stopped by Studio since (ADR-090).
  "web-entry-telesahel-followed-by-shop": {
    ...entry,
    body: { ...telesahel, daily_pack: { ...followedPack, followed_by: "shop" } },
    bodies: families,
  },
  "web-entry-telesahel-stopped": {
    ...entry,
    body: { ...telesahel, daily_pack: { followed: false, stopped_at: "2026-12-01T10:45:00Z", gaps: [] } },
    bodies: families,
  },
  "web-entry-telesahel-stopped-incomplete": {
    ...entry,
    body: {
      ...telesahel,
      daily_pack: { followed: false, stopped_at: "2026-12-01T10:45:00Z", gaps: [{ kind: "new_condition" }] },
    },
    bodies: families,
  },
  // Followed, with a draft that renames it: Le Prix du Jour compares the published version.
  "web-entry-telesahel-followed-renamed": {
    ...entry,
    // As an API without `followed_by` says it.
    body: { ...telesahelMoved, daily_pack: { ...followedPack, followed_by: undefined } },
    bodies: families,
  },
  // Archived, or never published: there is no version to compare.
  "web-entry-telesahel-archived-unfollowed": {
    ...entry,
    body: {
      ...telesahel,
      state: "archived",
      version: 3,
      updated_at: SERVER_TIME,
      archived_at: SERVER_TIME,
      daily_pack: { followed: false, gaps: [{ kind: "unpublished" }] },
    },
    bodies: families,
  },
  "web-entry-telesahel-incomplete": {
    ...entry,
    body: {
      ...telesahel,
      daily_pack: {
        followed: false,
        gaps: [
          { kind: "attribute", attribute_key: "ecran_pouces" },
          { kind: "attribute", attribute_key: "garantie" },
          { kind: "model_or_size" },
          { kind: "new_condition" },
        ],
      },
    },
    bodies: families,
  },
  "web-entry-telesahel-to-complete": {
    ...entry,
    body: { ...telesahel, daily_pack: { followed: false, gaps: [{ kind: "new_condition" }] } },
    bodies: families,
  },
  // Stage 2A, its published version's index status (slice 5; handoff 4's F27): to index, failed, suspended.
  "web-entry-telesahel-index-pending": {
    ...entry,
    body: { ...telesahelDraft, index_status: "pending" },
    bodies: families,
  },
  "web-entry-telesahel-index-failed": {
    ...entry,
    body: { ...telesahelDraft, index_status: "failed" },
    bodies: families,
  },
  "web-entry-telesahel-index-suspended": {
    ...entry,
    body: { ...telesahelDraft, index_status: "suspended" },
    bodies: families,
  },
  // Its draft naming its own exact photograph, withdrawn since (slice 3b; cat §4.3): a version keeps it, and shows none.
  "web-entry-telesahel-withdrawn-image": {
    ...entry,
    body: {
      ...telesahelDraft,
      draft: { ...telesahelV2Bare, image: exact("img_telesahel_43ts") },
    },
    bodies: families,
  },
  // Its photo changed (ADR-082): read before the draft is saved, then once it's published; or, on Télésahel 32TS,
  // never published, saved on its draft.
  "web-entry-telesahel-photo-changed": {
    ...entry,
    body: telesahelPhotoChanged,
    bodies: families,
    inTurn: [telesahelWithPhoto, telesahelPhotoChanged],
  },
  // A product that shows a photo another one shows too.
  "web-entry-telesahel-shared-photo": {
    ...entry,
    body: {
      ...telesahelPublished,
      published: {
        ...telesahelV2Bare,
        ...showing(alike("img_smart_tv_43")),
        published_at: SERVER_TIME,
        published_by: ben,
      },
    },
    bodies: families,
  },
  // Saved with the photo by a press whose answer was lost, then published by the next one.
  "web-entry-telesahel-photo-draft": {
    ...entry,
    body: telesahelPhotoChanged,
    bodies: families,
    inTurn: [telesahelPhotoDraft, telesahelPhotoChanged],
  },
  // The same, its publication never made: the photo buyers see, and the draft's.
  "web-entry-telesahel-photo-next": { ...entry, body: telesahelPhotoDraft, bodies: families },
  // Another photo put on it by someone else.
  "web-entry-telesahel-photo-other": {
    ...entry,
    body: {
      ...telesahelWithPhoto,
      published: { ...pictured("img_telesahel_43ts_v2"), published_at: SERVER_TIME, published_by: ben },
    },
    bodies: families,
  },
  // Its only photo withdrawn: the version still names it, and shows none.
  "web-entry-telesahel-photo-withdrawn": {
    ...entry,
    body: {
      ...telesahelWithPhoto,
      published: {
        ...telesahelV2Bare,
        image: exact("img_telesahel_43ts"),
        published_at: SERVER_TIME,
        published_by: ben,
      },
    },
    bodies: families,
  },
  // Both its photos' draft withdrawn: buyers keep the one they see.
  "web-entry-telesahel-photo-next-withdrawn": {
    ...entry,
    body: {
      ...telesahelPhotoDraft,
      draft: { ...telesahelPhotoDraft.draft, image: exact("img_web_new"), images: undefined },
    },
    bodies: families,
  },
  "web-entry-telesahel-three-photos": { ...entry, body: telesahelThreePhotos, bodies: families },
  "web-entry-telesahel-five-photos": {
    ...entry,
    body: telesahelFivePhotos,
    bodies: families,
    inTurn: [telesahelThreePhotos, telesahelFivePhotos],
  },
  "web-telesahel-five-photos-saved": { ...saveDraft, body: telesahelFiveDraft },
  "web-telesahel-five-photos-published": { ...publication, body: telesahelFivePhotos },
  "web-telesahel-photo-saved": { ...saveDraft, body: telesahelPhotoDraft },
  "web-telesahel-photo-published": { ...publication, body: telesahelPhotoChanged },
  "web-entry-telesahel-32-photo": {
    ...entry,
    body: telesahel32Pictured,
    bodies: families,
    inTurn: [telesahel32, telesahel32Pictured],
  },
  "web-telesahel-32-photo-saved": { ...saveDraft, body: telesahel32Pictured },
  // "Ajouter un produit" (ADR-083): Télésahel 43TS in Smart TV 43 pouces, as its photo is put on it, then published;
  // and Télésahel 32TS with its new general product, whose draft is saved first.
  "web-entry-added": {
    ...entry,
    body: telesahelAddedPublished,
    bodies: families,
    inTurn: [telesahelForProposal, telesahelAddedPublished],
  },
  "web-added-saved": { ...saveDraft, body: telesahelAdded },
  "web-entry-added-both": {
    ...entry,
    body: telesahel32Published,
    inTurnById: {
      prd_smart_tv_32: [familyTv32, familyTv32Pictured, familyTv32Pictured, familyTv32Published],
      var_telesahel_32ts: [telesahel32, telesahel32Pictured, telesahel32Published],
    },
  },
  // The same, in a general product still in draft, which is read first; changed since the page read it; and both left
  // in draft.
  "web-entry-added-to-draft": {
    ...entry,
    body: telesahel32Published,
    inTurnById: {
      prd_smart_tv_32: [familyTv32, familyTv32, familyTv32Pictured, familyTv32Pictured, familyTv32Published],
      var_telesahel_32ts: [telesahel32, telesahel32Pictured, telesahel32Published],
    },
  },
  "web-entry-family-changed": { ...entry, body: { ...familyTv32, version: 2 } },
  "web-entry-added-kept": {
    ...entry,
    body: telesahel32Pictured,
    inTurnById: {
      prd_smart_tv_32: [familyTv32, familyTv32, familyTv32Pictured],
      var_telesahel_32ts: [telesahel32, telesahel32Pictured],
    },
  },
  // Its checks before either is published: its general product's publication is all that's left; or the catalog has one
  // like it already.
  "web-preview-with-general": {
    ...publishPreview,
    body: { ...duplicatesPreview(), entry_id: "var_telesahel_32ts", draft_number: 1, checks: familyLeft },
  },
  "web-preview-with-general-known": {
    ...publishPreview,
    body: {
      ...duplicatesPreview(probableTv),
      entry_id: "var_telesahel_32ts",
      draft_number: 1,
      checks: familyLeft.map((c) => (c.check === "duplicates" ? { ...c, passed: false } : c)),
    },
  },
  "web-added-both-saved": {
    ...saveDraft,
    body: telesahel32Pictured,
    inTurn: [familyTv32Pictured, telesahel32Pictured],
  },
  // A draft never published: Télésahel 32TS, in the family Smart TV 32 pouces.
  "web-entry-telesahel-32": { ...entry, body: telesahel32, bodies: families },
  // The same without a reference, and its checks before its first publication (FQ158).
  "web-entry-unreferenced": { ...entry, body: telesahel32Unreferenced, bodies: families },
  "web-entry-unbranded": { ...entry, body: telesahel32Unbranded, bodies: families },
  "web-preview-unreferenced": firstPreview(
    Object.fromEntries(Object.entries(telesahelCard).filter(([key]) => key !== "model")),
    "Télésahel · 32 pouces",
  ),
  "web-preview-first": firstPreview(telesahelCard, "Télésahel 32TS · 32 pouces"),
  // Its draft given up: never published, it's archived (the contract's own answer, `never_published`).
  "web-entry-telesahel-32-archived": {
    ...entry,
    body: { ...telesahel32, state: "archived", version: 2, updated_at: SERVER_TIME, archived_at: SERVER_TIME },
    bodies: families,
  },
  // S02 / Famille (F17)'s variants: the family's, drafts included.
  "web-tv43-variants": {
    operation: "listStudioCatalog",
    method: "GET",
    path: ENTRIES,
    status: 200,
    body: {
      items: [
        telesahelDraft,
        {
          ...telesahel,
          id: "var_ecranor_43ex1",
          published: { ...telesahelV1, title: "Écranor 43EX1 · 43 pouces", brand: "Écranor", model: "43EX1" },
          equivalence_key: "televiseurs|ecranor|43ex1|1",
          registrations: 2,
        },
      ],
    },
  },
  // F20 with a probable duplicate by exact attributes to name as a different product; every other
  // check passed.
  "web-preview-duplicate-only": { ...publishPreview, body: duplicatesPreview(probableTv) },
  // F20 of a draft whose image is approved: the card carries its public derivatives (cat §3.2, §4.2).
  "web-preview-photo": {
    ...publishPreview,
    body: {
      ...duplicatesPreview(),
      checks: allPassed,
      publishable: true,
      card: {
        ...telesahelCard,
        image: PHOTO_ON_CARD,
        images: [
          PHOTO_ON_CARD,
          { ...PHOTO_ON_CARD, id: "img_side", alt_text: "Téléviseur Télésahel 43TS, vu de côté" },
        ],
      },
    },
  },
  // A similar product's photo, which the card says (T71).
  "web-preview-photo-similar": {
    ...publishPreview,
    body: {
      ...duplicatesPreview(),
      checks: allPassed,
      publishable: true,
      card: { ...telesahelCard, image: { ...PHOTO_ON_CARD, kind: "representative" as const } },
    },
  },
  // One of the draft's photos withdrawn since: the card shows the one left, and a save keeps it (ADR-084).
  "web-preview-photo-left": {
    ...publishPreview,
    body: {
      ...duplicatesPreview(),
      checks: allPassed.map((c) => (c.check === "image" ? { ...c, passed: false } : c)),
      card: { ...telesahelCard, image: PHOTO_ON_CARD, images: [PHOTO_ON_CARD] },
    },
  },
  // F19 with an entry the catalog already holds (FQ78) beside a probable duplicate: naming resolves
  // nothing, so the publication is unavailable.
  "web-preview-held": { ...publishPreview, body: duplicatesPreview(probableTv, heldTv) },
  // F19 with the duplicates failed and no entry listed: a cause the preview names no entry for.
  "web-preview-unlisted": { ...publishPreview, body: duplicatesPreview() },
  // The preview as first read, then read again after the publication's refusal: the probable
  // duplicate named was archived meanwhile, so the catalog holds its label now (FQ78).
  "web-preview-then-held": {
    ...publishPreview,
    body: duplicatesPreview(probableTv),
    inTurn: [duplicatesPreview(probableTv), duplicatesPreview({ ...probableTv, nameable: false })],
  },
  // The API refuses a named duplicate that isn't a probable one any more (INVALID_REQUEST naming
  // `not_duplicate_ids`, services/api/src/catalog-publish.ts publishCatalogEntry).
  "web-publish-stale-duplicate": {
    ...publication,
    status: 422,
    body: catalogError("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_publish_stale", {
      param: "not_duplicate_ids",
    }),
  },
  // The API refuses the duplicates though each listed one was named: something the preview lists no
  // entry for holds the name.
  "web-publish-duplicates-refused": {
    ...publication,
    status: 409,
    body: catalogError(
      "CATALOG_CHECKS_FAILED",
      "Publication impossible tant qu’une vérification n’est pas validée.",
      "req_web_publish_duplicates",
      { failed_checks: ["duplicates"] },
    ),
  },
  // F21: version 2 published by Ben.
  "web-telesahel-published": { ...publication, body: telesahelPublished },
  // The API's checks again at publication: the image's approval withdrawn meanwhile (cat §3.2).
  "web-publish-checks-failed": {
    ...publication,
    status: 409,
    body: catalogError(
      "CATALOG_CHECKS_FAILED",
      "Publication impossible tant qu’une vérification n’est pas validée.",
      "req_web_publish_checks",
      { failed_checks: ["image"] },
    ),
  },
  // The draft saved again since the page read it.
  "web-publish-changed": {
    ...publication,
    status: 409,
    body: catalogError(
      "VERSION_CONFLICT",
      "Ces informations ont été modifiées entre-temps. Recharger la page avant de réessayer.",
      "req_web_publish_changed",
      { current_version: 4 },
    ),
  },
  // The draft discarded, or already published, meanwhile.
  "web-publish-no-draft": {
    ...publication,
    status: 409,
    body: catalogError(
      "STATE_CONFLICT",
      "Cette action n’est plus possible dans l’état actuel.",
      "req_web_publish_no_draft",
    ),
  },
  // Télésahel 43TS's draft discarded: its published version 1 unchanged.
  "web-telesahel-discarded": { ...draftDiscard, body: telesahelDiscarded },
  // The catalog refused to a role that isn't an administrator's (cat §13.1).
  // The discard refused to this account (FORBIDDEN): the refused state, without signing out.
  "web-discard-forbidden": {
    ...draftDiscard,
    status: 403,
    body: catalogError("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_discard_forbidden"),
  },
  "web-catalog-forbidden": {
    operation: "listStudioCatalog",
    method: "GET",
    path: ENTRIES,
    status: 403,
    body: catalogError("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_catalog_forbidden"),
  },
  // S02's editors (slice 2b): the draft saved, and the entry read again after it.
  "web-telesahel-saved": { ...saveDraft, body: telesahelSaved },
  "web-entry-telesahel-saved": { ...entry, body: telesahelSaved, bodies: families },
  // Télésahel 43TS as the save reads it first, then as it reads it again once saved.
  "web-entry-telesahel-then-saved": {
    ...entry,
    body: telesahelDraft,
    bodies: families,
    inTurn: [telesahelDraft, telesahelSaved],
  },
  // The same after someone else's save: the moved draft, then the operator's own on top of it.
  "web-entry-moved-then-saved": {
    ...entry,
    body: telesahelMoved,
    bodies: families,
    inTurn: [
      telesahelMoved,
      { ...telesahelSaved, draft: { ...telesahelSaved.draft, title: telesahelMoved.draft.title }, version: 5 },
    ],
  },
  // The draft saved by someone else since the page read it.
  "web-entry-telesahel-moved": { ...entry, body: telesahelMoved, bodies: families },
  // The API's refusal of a materially different specification (CAT-07): a new entry, not an edit.
  "web-save-material": {
    ...saveDraft,
    status: 422,
    body: catalogError(
      "MATERIAL_CHANGE",
      "Ce changement en ferait un autre produit. Créer une nouvelle fiche au catalogue.",
      "req_web_save_material",
      { param: "attributes" },
    ),
  },
  // The API's refusal of an image the entry can't show (slice 3b): one withdrawn since the page read
  // it, say, or an exact image of another variant.
  "web-save-forbidden": {
    ...saveDraft,
    status: 403,
    body: catalogError("FORBIDDEN", messageOf("FORBIDDEN"), "req_web_save_forbidden"),
  },
  "web-save-image": {
    ...saveDraft,
    status: 422,
    body: catalogError("INVALID_REQUEST", messageOf("INVALID_REQUEST"), "req_web_save_image", { param: "image" }),
  },
  // The same, of the list of its photos: which one isn't said (ADR-084).
  "web-save-images": {
    ...saveDraft,
    status: 422,
    body: catalogError("INVALID_REQUEST", messageOf("INVALID_REQUEST"), "req_web_save_images", { param: "image_ids" }),
  },
  // The entries a creation reads, by id: the family a variant is created in, and the new drafts.
  "web-entries-by-id": {
    ...entry,
    body: familyTv43,
    bodies: {
      prd_smart_tv_43: familyTv43,
      prd_smart_tv_32: familyTv32,
      var_telesahel_32ts: telesahel32,
      // Slice 4c: a family of Électronique, outside the televisions the proposal names.
      prd_ecrans_divers: {
        ...familyTv43,
        id: "prd_ecrans_divers",
        category_id: "cat_electronique",
        published: {
          ...familyTv43.published,
          title: "Écrans divers",
          attributes: [],
          required_attribute_keys: [],
          aliases: [],
        },
      },
    },
  },
  // Slice 4c: the families of the televisions' category, as "Choisir le produit général"
  // reads them for the Télésahel 43TS proposal (e2e/submission-fixtures.ts): Smart TV 43 pouces,
  // published; Smart TV 32 pouces, a draft whose screen the proposal states otherwise; Smart TV 55
  // pouces, archived, which no variant joins.
  "web-tv-families": { ...catalogList, body: { items: tvFamilies } },
  // The same, with another page behind it.
  "web-tv-families-more": { ...catalogList, body: { items: tvFamilies, next_cursor: "page-2" } },
  // A published product with its next version in draft.
  "web-catalog-with-draft": { ...catalogList, body: { items: [telesahelDraft] } },
  // A category with no family yet.
  "web-no-families": { ...catalogList, body: { items: [] } },
  // The variant created from the proposal: a draft, version 1, its image still to choose.
  "web-variant-for-proposal": {
    operation: "createCatalogVariant",
    method: "POST",
    path: "/v1/studio/catalog-variants",
    status: 201,
    body: telesahelForProposal,
  },
  // The entries the editor reads around it: the new draft, and its family.
  "web-entries-for-proposal": {
    ...entry,
    body: familyTv43,
    bodies: {
      ...families,
      var_telesahel_43ts: telesahelForProposal,
      // A published variant of another category than the proposal's.
      var_ventilateur_16: { ...telesahelDraft, id: "var_ventilateur_16", category_id: "cat_electromenager" },
    },
  },
  "web-entry-missing": {
    ...entry,
    status: 404,
    body: catalogError("NOT_FOUND", "Cet élément est introuvable.", "req_web_entry_missing"),
  },
  // F22: archiving Télésahel 43TS would stop two registrations; one open request and one open offer
  // name it and keep their snapshot.
  "web-archive-telesahel": { ...archivePreview, body: telesahelArchivePreview },
  // Followed in Le Prix du Jour (Stage 3): its prices, the price requests and the alerts end too, and no plan sells it.
  "web-archive-telesahel-followed": {
    ...archivePreview,
    body: {
      ...telesahelArchivePreview,
      affected: { ...telesahelArchivePreview.affected, campaigns: 0, daily_pack: dailyUse },
    },
  },
  // Nobody sells it, asks for it or holds it.
  "web-archive-telesahel-unused": {
    ...archivePreview,
    body: {
      ...telesahelArchivePreview,
      affected: {
        variants: 0,
        registrations: 0,
        open_requests: 0,
        open_offers: 0,
        reservations: 0,
        units: 0,
        campaigns: 0,
        open_buying_plans: 0,
      },
    },
  },
  // Le Prix du Jour (Stage 3): Télésahel 43TS followed; stopping it previewed, with every count, with
  // the registrations alone (before the shops' prices exist), and three seconds from running out; stopped.
  "web-daily-followed": {
    ...dailyFollow,
    body: {
      id: "dpc_telesahel_follow",
      entry: telesahelRef,
      followed: true,
      reason: "Vendu dans plusieurs boutiques de Ouagadougou.",
      by: ben,
      changed_at: SERVER_TIME,
    },
  },
  "web-daily-stop": { ...dailyStopPreview, body: telesahelStopPreview },
  "web-daily-stop-registrations": {
    ...dailyStopPreview,
    body: { ...telesahelStopPreview, affected: { registrations: 2 } },
  },
  "web-daily-stop-soon": {
    ...dailyStopPreview,
    body: {
      ...telesahelStopPreview,
      preview_id: "prv_daily_stop_telesahel_soon",
      expires_at: "2026-12-02T08:40:03Z",
    },
  },
  "web-daily-stopped": {
    ...dailyStop,
    body: {
      id: "dpc_telesahel_stop",
      entry: telesahelRef,
      followed: false,
      reason: "Modèle remplacé par le fabricant.",
      by: ben,
      changed_at: SERVER_TIME,
    },
  },
  // The same preview, three seconds from running out on the API's clock (T1).
  "web-archive-telesahel-soon": {
    ...archivePreview,
    body: {
      ...telesahelArchivePreview,
      preview_id: "prv_archive_telesahel_43ts_soon",
      expires_at: "2026-12-02T08:40:03Z",
    },
  },
  // F22 for the family Smart TV 43 pouces: its two published variants stay published, out of its
  // browse.
  "web-archive-tv43": {
    ...archivePreview,
    body: {
      preview_id: "prv_archive_smart_tv_43_web",
      entry: { id: "prd_smart_tv_43", kind: "family", title: "Smart TV 43 pouces" },
      affected: { variants: 2, registrations: 0, open_requests: 2, open_offers: 1, reservations: 0, units: 0 },
      expires_at: "2026-12-02T08:50:00Z",
      server_time: SERVER_TIME,
    },
  },
  // A general product two Plans d'achat ask for.
  "web-archive-tv43-wanted": {
    ...archivePreview,
    body: {
      preview_id: "prv_archive_smart_tv_43_wanted",
      entry: { id: "prd_smart_tv_43", kind: "family", title: "Smart TV 43 pouces" },
      affected: {
        variants: 2,
        registrations: 0,
        open_requests: 0,
        open_offers: 0,
        reservations: 0,
        units: 0,
        open_buying_plans: 2,
      },
      expires_at: "2026-12-02T08:50:00Z",
      server_time: SERVER_TIME,
    },
  },
  // The archive made, by Ben.
  "web-telesahel-archived": {
    ...archive,
    body: {
      id: "car_telesahel_43ts_web",
      entry: telesahelRef,
      reason: "Modèle retiré de la vente par le fabricant.",
      by: ben,
      archived_at: "2026-12-02T08:41:00Z",
    },
  },
  "web-tv43-archived": {
    ...archive,
    body: {
      id: "car_smart_tv_43_web",
      entry: { id: "prd_smart_tv_43", kind: "family", title: "Smart TV 43 pouces" },
      reason: "Modèle retiré de la vente par le fabricant.",
      by: ben,
      archived_at: "2026-12-02T08:41:00Z",
    },
  },
  // The general product Smart TV 43 pouces once archived.
  "web-entry-tv43-archived": {
    ...entry,
    body: { ...familyTv43, state: "archived", version: 4, updated_at: SERVER_TIME, archived_at: SERVER_TIME },
  },
  // Télésahel 43TS once archived: its published version kept, nothing more to archive.
  "web-entry-telesahel-archived": {
    ...entry,
    body: {
      ...telesahel,
      state: "archived",
      version: 4,
      updated_at: "2026-12-02T08:41:00Z",
      archived_at: "2026-12-02T08:41:00Z",
    },
    bodies: families,
  },
  // F23's tree: Électronique and Téléviseurs (its schema published, a draft waiting), Vêtements and
  // Polos, Alimentation and Riz.
  "web-categories": {
    ...categories,
    body: { items: categoryTree },
  },
  // The tree once Réfrigérateurs is created under Électronique.
  "web-categories-refrigerateurs": {
    ...categories,
    body: { items: [...categoryTree, refrigerateurs] },
  },
  // No category yet.
  "web-categories-empty": { ...categories, body: { items: [] } },
  // Téléviseurs read with its draft, then, after its publication, with version 2 published.
  "web-category-televiseurs": {
    ...studioCategory,
    body: televiseursCategory(),
    inTurn: [televiseursCategory(), televiseursPublished],
  },
  // Téléviseurs with its draft, however often it's read.
  "web-category-televiseurs-draft": { ...studioCategory, body: televiseursCategory() },
  // Téléviseurs read by the editor and by its save, then, once the draft is saved, with Dolby Vision.
  "web-category-televiseurs-saved": {
    ...studioCategory,
    body: televiseursSaved,
    inTurn: [televiseursCategory(), televiseursCategory(), televiseursSaved],
  },
  // Téléviseurs saved by someone else since the editor read it: version 6, its draft without HDR.
  "web-category-televiseurs-moved": {
    ...studioCategory,
    body: televiseursCategory({ draft_schema: draftV2(draftV2Attributes.slice(0, 4)), version: 6 }),
    inTurn: [
      televiseursCategory(),
      televiseursCategory(),
      televiseursCategory({ draft_schema: draftV2(draftV2Attributes.slice(0, 4)), version: 6 }),
    ],
  },
  // Téléviseurs with no draft: version 1 published only.
  "web-category-televiseurs-v1": {
    ...studioCategory,
    body: {
      ...category("cat_televiseurs", "Téléviseurs", 2, "cat_electronique"),
      schema: schemaV1,
      entries: 5,
      version: 3,
    },
  },
  // Réfrigérateurs, just created.
  "web-category-refrigerateurs": { ...studioCategory, body: refrigerateurs },
  // The draft saved, with Dolby Vision added.
  "web-schema-saved": { ...schemaDraft, body: televiseursSaved },
  // The API refuses a key an older published version gave another meaning.
  "web-schema-refused": {
    ...schemaDraft,
    status: 422,
    body: invalidRequest("req_web_schema_refused", "attributes"),
  },
  // Version 2 published.
  "web-schema-published": { ...schemaPublication, body: televiseursPublished },
  // Réfrigérateurs created under Électroménager.
  "web-category-created": {
    ...categoryCreation,
    body: category("cat_refrigerateurs", "Réfrigérateurs", 2, "cat_electromenager", {
      draft_schema: { number: 1, state: "draft", attributes: [], saved_at: SERVER_TIME, saved_by: ben },
      updated_at: SERVER_TIME,
    }),
  },
  // A name the parent already holds.
  "web-category-name-taken": {
    ...categoryCreation,
    status: 422,
    body: invalidRequest("req_web_category_name_taken", "name"),
  },
  // S04's accounts (e2e/support-fixtures.ts).
  ...SUPPORT_FIXTURES,
  // S02's shop types (e2e/shop-type-fixtures.ts).
  ...SHOP_TYPE_FIXTURES,
  // S04's cases (e2e/case-fixtures.ts).
  ...CASE_FIXTURES,
  // S07's (e2e/case-money-fixtures.ts).
  ...CASE_MONEY_FIXTURES,
  ...PURCHASE_CASE_FIXTURES,
  ...REVIEW_FIXTURES,
  ...INTENT_FIXTURES,
  ...MESSAGE_FIXTURES,
  ...DETAILS_FIXTURES,
  ...BUYING_PLAN_FIXTURES,
  // S03's addresses checked by themselves (e2e/branch-check-fixtures.ts).
  ...BRANCH_CHECK_FIXTURES,
  // S05's price drops held from followers (e2e/drop-fixtures.ts).
  ...DROP_FIXTURES,
  // S05's checks of the day's prices (e2e/check-fixtures.ts).
  ...CHECK_FIXTURES,
  // S06's Plans d'offre (e2e/plan-fixtures.ts).
  ...PLAN_FIXTURES,
  ...PAYMENT_FIXTURES,
  ...PAYOUT_FIXTURES,
  ...REFUND_FIXTURES,
  ...SETTLEMENT_FIXTURES,
  ...PIECES_FIXTURES,
  // The products' photos (e2e/photo-fixtures.ts).
  ...PHOTO_FIXTURES,
  // S02's submissions v2 (e2e/submission-fixtures.ts).
  ...SUBMISSION_FIXTURES,
  // Stage 2A, S02's vocabulary (e2e/vocabulary-fixtures.ts).
  ...VOCABULARY_FIXTURES,
  // Stage 2A, S14's AI pages (e2e/ai-fixtures.ts).
  ...AI_FIXTURES,
  // Stage 2A, S02's index (e2e/indexing-fixtures.ts).
  ...INDEXING_FIXTURES,
};
