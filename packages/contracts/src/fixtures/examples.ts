// The mock's named examples: each operation's answers in the specs' world (world.ts), picked with
// Prism's `Prefer: example=<name>` header (the first is the default), and one example for each error
// code. contract.test.ts checks every one against its schema and against the document's names, so
// an example can't drift from the contract. Adapted from Tadayo's
// packages/contracts/src/fixtures/examples.ts (beurni2/tadayo at 9e4fda0, ADR-018).
import { messageOf, type ErrorCodeName } from "../errors.ts";
import { AI_EXAMPLES } from "./ai.ts";
import { boutiqueAPublicId, CAMPAIGN_EXAMPLES, storefrontCampaigns } from "./campaigns.ts";
import { BRANCH_CAMPAIGN_EXAMPLES } from "./branch-campaigns.ts";
import { BUYING_PLAN_EXAMPLES } from "./buying-plans.ts";
import { STUDIO_CAMPAIGN_EXAMPLES } from "./studio-campaigns.ts";
import { CATALOG_V2_EXAMPLES } from "./catalog-v2.ts";
import { COUNTER_EXAMPLES } from "./counter.ts";
import { INTENT_EXAMPLES } from "./intents.ts";
import { PAYMENT_EXAMPLES } from "./payments.ts";
import { PRICE_INQUIRY_EXAMPLES, SAVED_EXAMPLES, STUDIO_PRICE_EXAMPLES } from "./price-inquiries.ts";
import { PRICE_EXAMPLES, PRICES_READ, storefrontPrices, storefrontPricesUntil } from "./prices.ts";
import { SHOP_MONEY_EXAMPLES } from "./shop-money.ts";
import { awaCategories, awaProducts, SHOP_EXAMPLES } from "./shops.ts";
import { STUDIO_CASE_EXAMPLES } from "./studio-cases.ts";
import { STUDIO_PAYMENT_EXAMPLES } from "./studio-payments.ts";
import { STUDIO_SETTLEMENT_EXAMPLES } from "./studio-settlements.ts";
import { SUBMISSION_EXAMPLES } from "./submissions.ts";
import { SUPPORT_EXAMPLES } from "./support.ts";
import {
  branches,
  categories,
  hours,
  localities,
  merchants,
  people,
  SERVER_TIME,
  variantRef,
  variants,
  zones,
} from "./world.ts";

export interface Example {
  summary: string;
  value: unknown;
}
export type Examples = Record<string, Example>;

const ouaga = localities.ouagadougou;
const awaOwnerCaps = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
];

const branchDetail = (
  b: (typeof branches)[keyof typeof branches],
  address: string,
  extra: Record<string, unknown> = {},
) => ({
  id: b.id,
  merchant_id: b.merchant_id,
  name: b.name,
  locality: ouaga,
  zone: b.zone,
  address,
  hours,
  photos: [],
  version: 2,
  ...extra,
});

const maisonAwaGounghin = branchDetail(branches.maisonAwaGounghin, "Adresse fictive, Gounghin", {
  landmark: "Repère fictif",
});
const boutiqueAwaPissy = branchDetail(branches.boutiqueAwaPissy, "Adresse fictive, Pissy");

const approved = {
  id: "ver_maison_awa",
  status: "approved",
  permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"],
  requested_items: [],
  submitted_at: "2026-11-18T09:12:00Z",
  decided_at: "2026-11-19T15:30:00Z",
  version: 3,
};

const maisonAwa = {
  id: merchants.maisonAwa.id,
  business_name: merchants.maisonAwa.business_name,
  business_phone_suffix: "03",
  category_ids: [categories.vetements.id, categories.alimentation.id],
  branches: [branches.maisonAwaGounghin, branches.boutiqueAwaPissy],
  verification: approved,
  campaign_eligibility: { status: "pending", missing: ["settlement_identity", "paid_feature"] },
  version: 4,
  created_at: "2026-11-17T08:00:00Z",
};

const ben = {
  id: people.ben.id,
  phone_suffix: people.ben.phone_suffix,
  display_name: people.ben.display_name,
  locality: ouaga,
  zones: [zones.gounghin, zones.pissy, zones.patteDoie],
  archived_zones: [],
  interest_category_ids: [categories.electronique.id],
  profile_complete: true,
  version: 3,
  created_at: "2026-11-20T10:00:00Z",
};

const session = (who: string) => ({
  access_token: `mock-access-token-${who}`,
  access_expires_at: "2026-12-02T08:55:00Z",
  refresh_token: `mock-refresh-token-${who}`,
  refresh_expires_at: who === "studio" ? "2026-12-02T20:40:00Z" : "2027-01-01T08:40:00Z",
  server_time: SERVER_TIME,
});

const ownerGrant = {
  id: "grt_maison_awa_owner",
  merchant_id: merchants.maisonAwa.id,
  role: "owner",
  capabilities: awaOwnerCaps,
  status: "active",
  member: { phone_suffix: people.awaOwner.phone_suffix },
  invited_at: "2026-11-17T08:00:00Z",
  accepted_at: "2026-11-17T08:00:00Z",
};

const cashierGrant = {
  id: "grt_boutique_awa_cashier",
  merchant_id: merchants.maisonAwa.id,
  branch: branches.boutiqueAwaPissy,
  role: "cashier",
  capabilities: ["confirm_pickups"],
  status: "active",
  member: { phone_suffix: people.awaCashier.phone_suffix },
  invited_at: "2026-11-21T10:00:00Z",
  accepted_at: "2026-11-21T11:20:00Z",
};

const invitedGrant = {
  id: "grt_maison_awa_sales_clerk",
  merchant_id: merchants.maisonAwa.id,
  branch: branches.maisonAwaGounghin,
  role: "sales_clerk",
  capabilities: ["answer_requests", "confirm_prices"],
  status: "invited",
  member: { phone_suffix: people.awaInvitee.phone_suffix },
  invited_at: SERVER_TIME,
};

const tvCounts = { on_hand: 50, free: 15, reserved: 5, pooled: 30 };

// A pack the catalog doesn't have yet: the specs' rice in a 5 kg sack.
const proposal = {
  id: "cpr_riz_5kg",
  branch: branches.alimentationWendPissy,
  proposed: {
    category_id: categories.alimentation.id,
    product_name: "Riz parfumé",
    brand: "Marque du Marché",
    pack: { count: 1, size: { value: 5, unit: "kg" }, container: "sac" },
    specs: [],
  },
  photos: [],
  status: "submitted",
  created_at: "2026-12-01T16:05:00Z",
};

const comptoirIssaPatteDoie = branchDetail(branches.comptoirIssaPatteDoie, "Adresse fictive, Patte d’Oie", {
  version: 1,
});

/** An address of Maison Awa's added after its file was approved, sent for its own check (FQ146). */
const pissyToCheck = {
  branch: { ...boutiqueAwaPissy, check_state: "submitted" },
  merchant: {
    id: merchants.maisonAwa.id,
    business_name: merchants.maisonAwa.business_name,
    business_phone_suffix: "03",
    verification_id: "ver_maison_awa",
    verification_status: "approved",
  },
  state: "submitted",
  documents: [],
  requested_items: [],
  history: [{ status: "submitted", at: SERVER_TIME, by: "merchant" }],
  version: 1,
  server_time: SERVER_TIME,
};
const askedAgain = {
  branch: branches.boutiqueAwaPissy,
  state: "needs_information",
  requested_items: ["branch_photo"],
  reason: "L’enseigne ne se lit pas sur la photo.",
  submitted_at: "2026-12-01T09:10:00Z",
  decided_at: SERVER_TIME,
  version: 2,
};

const pendingVerification = {
  id: "ver_comptoir_issa",
  status: "submitted",
  merchant: {
    id: merchants.comptoirIssa.id,
    business_name: merchants.comptoirIssa.business_name,
    business_phone_suffix: "07",
    category_ids: [categories.alimentation.id],
    created_at: "2026-11-30T09:00:00Z",
  },
  branches: [comptoirIssaPatteDoie],
  documents: [
    {
      id: "doc_comptoir_issa_1",
      kind: "identity_document",
      content_type: "application/pdf",
      byte_size: 482_113,
      uploaded_at: "2026-12-01T10:02:00Z",
    },
  ],
  permitted_activities: [],
  requested_items: [],
  campaign_eligibility: {
    status: "not_started",
    missing: ["settlement_identity", "operational_readiness", "paid_feature"],
  },
  history: [
    { status: "draft", at: "2026-11-30T09:00:00Z", by: "merchant" },
    { status: "submitted", at: "2026-12-01T10:05:00Z", by: "merchant" },
  ],
  version: 2,
};

const founderOperator = { user_id: people.founder.id };

// A branch's public storefront (W03; T9, T16): only these fields, never its own ids, a phone, its
// staff or documents. Photos as their public derivatives, without the shop's ids.
const storefrontOf = (
  b: ReturnType<typeof branchDetail>,
  fields: { public_id: string; business_name: string; category_ids: string[]; standing: string; landmark?: string },
) => ({
  public_id: fields.public_id,
  business_name: fields.business_name,
  name: b.name,
  locality: b.locality,
  zone: b.zone,
  address: b.address,
  ...(fields.landmark === undefined ? {} : { landmark: fields.landmark }),
  hours: b.hours,
  photos: [],
  category_ids: fields.category_ids,
  standing: fields.standing,
});
const maisonAwaStorefront = storefrontOf(maisonAwaGounghin, {
  public_id: "bq_7Rk2Lm9Xa4",
  business_name: merchants.maisonAwa.business_name,
  category_ids: maisonAwa.category_ids,
  standing: "verified",
  landmark: "Repère fictif",
});
const boutiqueAwaStorefront = storefrontOf(boutiqueAwaPissy, {
  public_id: "bq_5Tn4Vd2Ye8",
  business_name: merchants.maisonAwa.business_name,
  category_ids: maisonAwa.category_ids,
  standing: "closed",
});
const boutiqueAStorefront = storefrontOf(branchDetail(branches.boutiqueAGounghin, "Rue du marché"), {
  public_id: boutiqueAPublicId,
  business_name: merchants.boutiqueA.business_name,
  category_ids: ["cat_electromenager"],
  standing: "verified",
  landmark: "En face de la pharmacie",
});
const linkTo = (storefront: typeof maisonAwaStorefront) => ({
  public_id: storefront.public_id,
  name: storefront.name,
  zone: storefront.zone,
  standing: storefront.standing,
});

// Studio's list of shops (Boutiques), and one shop's page (studio §7.1, §7.3).
const awaInList = {
  id: maisonAwa.id,
  business_name: maisonAwa.business_name,
  branches: maisonAwa.branches,
  localities: [ouaga],
  verification: { id: approved.id, status: approved.status, submitted_at: approved.submitted_at },
  updated_at: "2026-12-01T17:20:00Z",
};
const issaInList = {
  id: merchants.comptoirIssa.id,
  business_name: merchants.comptoirIssa.business_name,
  branches: [branches.comptoirIssaPatteDoie],
  localities: [ouaga],
  verification: { id: pendingVerification.id, status: "submitted", submitted_at: "2026-12-01T10:05:00Z" },
  updated_at: "2026-12-01T10:05:00Z",
};
const teamLine = (grant: typeof cashierGrant | typeof invitedGrant) => ({
  grant_id: grant.id,
  role: grant.role,
  capabilities: grant.capabilities,
  status: grant.status,
  phone_suffix: grant.member.phone_suffix,
});

const studioProposal = {
  id: proposal.id,
  merchant: merchants.alimentationWend,
  branch: proposal.branch,
  proposed: proposal.proposed,
  photos: [],
  status: "submitted",
  possible_duplicates: [variantRef(variants.riz)],
  created_at: proposal.created_at,
};

const ouagaSwitch = (key: string, enabled: boolean) => ({
  key,
  scope: "locality",
  scope_id: ouaga.id,
  scope_name: ouaga.name,
  enabled,
  version: 1,
  changed_at: "2026-11-15T09:00:00Z",
});

const archivePissy = {
  id: "geo_archive_pissy",
  action: "archive_zone",
  target_id: zones.pissy.id,
  reason: "Démonstration du retrait d’une zone",
  by: founderOperator,
  geography_version: 2,
  effective_at: SERVER_TIME,
};

/** An AI workflow's switch at the platform, Mon Bro as a whole (ai §17; T69). */
const platformSwitch = (key: string, enabled: boolean, version = 1) => ({
  key,
  scope: "platform",
  scope_id: "platform",
  scope_name: "Mon Bro",
  enabled,
  version,
  changed_at: "2026-12-01T10:00:00Z",
});

const voiceOff = {
  id: "fsc_ai_voice_off",
  key: "ai_voice",
  scope: "platform",
  scope_id: "platform",
  scope_name: "Mon Bro",
  enabled: false,
  reason: "Essai du formulaire sans la voix",
  by: founderOperator,
  version: 2,
  effective_at: SERVER_TIME,
};

const buyingPlansOff = {
  id: "fsc_buying_plans_off",
  key: "buying_plans",
  scope: "locality",
  scope_id: ouaga.id,
  scope_name: ouaga.name,
  enabled: false,
  reason: "Pause pendant la mise à jour",
  by: founderOperator,
  version: 2,
  effective_at: SERVER_TIME,
};

/** What Maison Awa · Gounghin says of itself on its page (ADR-099), as buyers read it. */
const awaPresentation = {
  id: "sdt_maison_awa_page",
  note: "Du neuf, essayé devant vous au comptoir. On vous aide à choisir et à charger.",
  voice: { seconds: 18 },
};
/** The same for its staff, with the recording's id. */
const awaPresentationOwn = {
  ...awaPresentation,
  voice: { recording_id: "upl_maison_awa_voix_page", seconds: 18 },
  saved_at: "2026-12-02T08:20:00Z",
};

export const SUCCESS_EXAMPLES: Record<string, Examples> = {
  getHealth: { ok: { summary: "The API and its database answer", value: { status: "ok", server_time: SERVER_TIME } } },
  getWorkHealth: {
    ok: { summary: "Everything Mon Bro does by itself goes on", value: { status: "ok", server_time: SERVER_TIME } },
  },
  requestSignInCode: {
    sent: {
      summary: "A code is on its way to the number ending 01",
      value: {
        challenge_id: "chl_ben_1",
        phone_suffix: "01",
        expires_at: "2026-12-02T08:50:00Z",
        resend_available_at: "2026-12-02T08:41:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  verifySignInCode: {
    signed_in: { summary: "Ben is signed in", value: { step: "signed_in", session: session("ben") } },
    second_factor: {
      summary: "A Studio operator goes on to the second factor",
      value: {
        step: "second_factor",
        second_factor_token: "mock-second-factor-token",
        enrollment_required: false,
        expires_at: "2026-12-02T08:50:00Z",
        server_time: SERVER_TIME,
      },
    },
    second_factor_enrollment: {
      summary: "A Studio operator just granted the role enrols the second factor first",
      value: {
        step: "second_factor",
        second_factor_token: "mock-second-factor-token",
        enrollment_required: true,
        expires_at: "2026-12-02T08:50:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  enrollSecondFactor: {
    secret: {
      summary: "A synthetic TOTP secret",
      value: {
        otpauth_uri: "otpauth://totp/Mon%20Bro%20Studio?secret=JBSWY3DPEHPK3PXP&issuer=Mon%20Bro&digits=6&period=30",
        expires_at: "2026-12-02T08:50:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  verifySecondFactor: {
    signed_in: { summary: "Signed in to Studio", value: { step: "signed_in", session: session("studio") } },
  },
  refreshSession: { refreshed: { summary: "A new session", value: session("ben-2") } },
  getMe: {
    ben: { summary: "Ben, in Gounghin, Pissy and Patte d’Oie", value: ben },
    pissy_archived: {
      summary: "Ben after Studio archived Pissy: Mes zones offers a replacement (spec §2, A14)",
      value: { ...ben, zones: [zones.gounghin, zones.patteDoie], archived_zones: [zones.pissy], version: 3 },
    },
    new_account: {
      summary: "A new account, before its name and zones (B03)",
      value: {
        id: "usr_new",
        phone_suffix: "06",
        zones: [],
        archived_zones: [],
        interest_category_ids: [],
        profile_complete: false,
        version: 1,
        created_at: SERVER_TIME,
      },
    },
  },
  updateMe: { ben: { summary: "Ben's profile after the change", value: { ...ben, version: 4 } } },
  replaceMyZones: {
    debby: {
      summary: "Debby's zones: Gounghin and Pissy",
      value: {
        id: people.debby.id,
        phone_suffix: people.debby.phone_suffix,
        display_name: people.debby.display_name,
        locality: ouaga,
        zones: [zones.gounghin, zones.pissy],
        archived_zones: [],
        interest_category_ids: [],
        profile_complete: true,
        version: 5,
        created_at: "2026-11-22T18:30:00Z",
      },
    },
  },
  listLocalities: {
    pilot: {
      summary: "Ouagadougou is open; Bobo-Dioulasso isn't yet",
      value: {
        items: [
          { ...ouaga, country_code: "BF", time_zone: "Africa/Ouagadougou", active: true },
          { ...localities.bobo, country_code: "BF", time_zone: "Africa/Ouagadougou", active: false },
        ],
      },
    },
  },
  listZones: {
    ouagadougou: {
      summary: "Ouagadougou's four zones",
      value: {
        locality_id: ouaga.id,
        geography_version: 1,
        items: [zones.gounghin, zones.ouaga2000, zones.patteDoie, zones.pissy].map((z) => ({
          ...z,
          locality_id: ouaga.id,
        })),
      },
    },
  },
  getMyPro: {
    owner: {
      summary: "Maison Awa's owner, with two branches",
      value: {
        merchants: [merchants.maisonAwa],
        branches: [
          { branch: branches.maisonAwaGounghin, roles: ["owner"], capabilities: awaOwnerCaps },
          { branch: branches.boutiqueAwaPissy, roles: ["owner"], capabilities: awaOwnerCaps },
        ],
        invitations: [],
      },
    },
    second_address: {
      summary: "Maison Awa's owner, whose second address was refused, then added again",
      value: {
        merchants: [merchants.maisonAwa],
        branches: [
          {
            branch: { ...branches.boutiqueAwaPissy, id: "br_boutique_awa_pissy_refusee" },
            check_state: "rejected",
            roles: ["owner"],
            capabilities: awaOwnerCaps,
          },
          {
            branch: branches.boutiqueAwaPissy,
            check_state: "submitted",
            roles: ["owner"],
            capabilities: awaOwnerCaps,
          },
          { branch: branches.maisonAwaGounghin, roles: ["owner"], capabilities: awaOwnerCaps },
        ],
        invitations: [],
      },
    },
    cashier: {
      summary: "A cashier at Boutique Awa · Pissy",
      value: {
        merchants: [merchants.maisonAwa],
        branches: [{ branch: branches.boutiqueAwaPissy, roles: ["cashier"], capabilities: ["confirm_pickups"] }],
        invitations: [],
      },
    },
    invited: {
      summary: "Someone invited to Maison Awa · Gounghin, not yet in Espace Pro",
      value: {
        merchants: [],
        branches: [],
        invitations: [
          {
            grant_id: invitedGrant.id,
            merchant: merchants.maisonAwa,
            branch: branches.maisonAwaGounghin,
            role: "sales_clerk",
            capabilities: ["answer_requests", "confirm_prices"],
            invited_at: SERVER_TIME,
          },
        ],
      },
    },
    none: { summary: "Not in Espace Pro yet (M01)", value: { merchants: [], branches: [], invitations: [] } },
  },
  createMerchant: {
    draft: {
      summary: "A new merchant, saved as a draft",
      value: {
        id: merchants.boutiqueIssa.id,
        business_name: merchants.boutiqueIssa.business_name,
        business_phone_suffix: "08",
        category_ids: [categories.electronique.id],
        branches: [branches.boutiqueIssaOuaga2000],
        verification: {
          id: "ver_boutique_issa",
          status: "draft",
          permitted_activities: [],
          requested_items: [],
          version: 1,
        },
        campaign_eligibility: {
          status: "not_started",
          missing: ["settlement_identity", "operational_readiness", "paid_feature"],
        },
        version: 1,
        created_at: SERVER_TIME,
      },
    },
  },
  getMerchant: {
    maison_awa: { summary: "Maison Awa, approved, campaigns pending", value: maisonAwa },
    needs_information: {
      summary: "Maison Awa, asked for a branch document",
      value: {
        ...maisonAwa,
        verification: {
          ...approved,
          status: "needs_information",
          permitted_activities: [],
          requested_items: ["branch_document"],
          reason: "Le document de la boutique de Pissy est illisible.",
        },
      },
    },
    second_address: {
      summary: "Maison Awa, approved; Studio asked for another photo of an address added since",
      value: { ...maisonAwa, branch_checks: [askedAgain] },
    },
  },
  submitBranchCheck: {
    submitted: {
      summary: "A second address, sent for its own check",
      value: {
        branch: branches.boutiqueAwaPissy,
        state: "submitted",
        requested_items: [],
        submitted_at: SERVER_TIME,
        version: 1,
      },
    },
  },
  updateMerchant: { maison_awa: { summary: "Maison Awa after the change", value: { ...maisonAwa, version: 5 } } },
  submitVerification: {
    submitted: {
      summary: "Submitted for review",
      value: {
        id: "ver_boutique_issa",
        status: "submitted",
        permitted_activities: [],
        requested_items: [],
        submitted_at: SERVER_TIME,
        version: 2,
      },
    },
  },
  createBranch: { boutique_awa: { summary: "Boutique Awa · Pissy", value: { ...boutiqueAwaPissy, version: 1 } } },
  getBranch: {
    maison_awa: { summary: "Maison Awa · Gounghin", value: maisonAwaGounghin },
    to_check: {
      summary: "Boutique Awa · Pissy, added since: its own check isn't sent yet",
      value: { ...boutiqueAwaPissy, check_state: "to_send" },
    },
    presented: {
      summary: "Maison Awa · Gounghin with what it says of itself",
      value: { ...maisonAwaGounghin, presentation: awaPresentationOwn, version: 4 },
    },
    presentation_taken_off: {
      summary: "Mon Bro took off what it said of itself: no buyer reads or hears it, and it may say something else",
      value: {
        ...maisonAwaGounghin,
        presentation: { ...awaPresentationOwn, taken_off_at: "2026-12-02T08:35:00Z" },
        version: 5,
      },
    },
  },
  updateBranch: {
    maison_awa: { summary: "Maison Awa · Gounghin after the change", value: { ...maisonAwaGounghin, version: 3 } },
    presented: {
      summary: "Its words and its voice saved",
      value: { ...maisonAwaGounghin, presentation: awaPresentationOwn, version: 4 },
    },
  },
  getStorefrontPreview: {
    maison_awa: {
      summary: "Maison Awa · Gounghin as guests see it",
      value: {
        storefront: maisonAwaStorefront,
        published: true,
        server_time: SERVER_TIME,
      },
    },
    closed: {
      summary: "Boutique Awa · Pissy after Pissy was archived: published, and closed",
      value: {
        storefront: boutiqueAwaStorefront,
        published: true,
        server_time: SERVER_TIME,
      },
    },
    not_verified: {
      summary: "Comptoir Issa · Patte d’Oie, not published until its verification is approved",
      value: {
        storefront: storefrontOf(comptoirIssaPatteDoie, {
          public_id: "bq_3Hw8Pz1Qc6",
          business_name: merchants.comptoirIssa.business_name,
          category_ids: [categories.alimentation.id],
          standing: "verified",
        }),
        published: false,
        server_time: SERVER_TIME,
      },
    },
  },
  getPublicStorefront: {
    maison_awa: {
      summary: "Maison Awa · Gounghin, as its preview shows it, with its other branch",
      value: {
        storefront: maisonAwaStorefront,
        other_branches: [linkTo(boutiqueAwaStorefront)],
        prices: [],
        price_count: 0,
        server_time: SERVER_TIME,
      },
    },
    closed: {
      summary: "Boutique Awa · Pissy, closed: the link still explains it and offers nothing",
      value: {
        storefront: boutiqueAwaStorefront,
        other_branches: [linkTo(maisonAwaStorefront)],
        prices: [],
        price_count: 0,
        server_time: SERVER_TIME,
      },
    },
    with_prices: {
      summary: "Maison Awa · Gounghin with the two prices it confirmed this morning (Stage 3)",
      value: {
        storefront: maisonAwaStorefront,
        other_branches: [linkTo(boutiqueAwaStorefront)],
        prices: storefrontPrices,
        price_count: 2,
        counted_until: storefrontPricesUntil,
        server_time: "2026-12-02T09:10:00Z",
      },
    },
    with_a_plan: {
      summary: "Boutique A · Gounghin with its Plan d'offre for the fan (Stage 6)",
      value: {
        storefront: boutiqueAStorefront,
        other_branches: [],
        prices: [],
        price_count: 0,
        campaigns: storefrontCampaigns,
        server_time: "2026-12-03T10:00:00Z",
      },
    },
    with_products: {
      summary:
        "Maison Awa · Gounghin the same morning, with what it has: two products at a price of the day, one without",
      value: {
        storefront: { ...maisonAwaStorefront, categories: awaCategories },
        other_branches: [linkTo(boutiqueAwaStorefront)],
        prices: storefrontPrices,
        price_count: 2,
        counted_until: storefrontPricesUntil,
        products: awaProducts,
        product_count: 3,
        campaigns: [],
        server_time: "2026-12-02T09:10:00Z",
      },
    },
    presented: {
      summary: "The same page, with what the shop says of itself: a note, and 18 seconds to hear",
      value: {
        storefront: { ...maisonAwaStorefront, categories: awaCategories, presentation: awaPresentation },
        other_branches: [linkTo(boutiqueAwaStorefront)],
        prices: storefrontPrices,
        price_count: 2,
        counted_until: storefrontPricesUntil,
        products: awaProducts,
        product_count: 3,
        campaigns: [],
        server_time: "2026-12-02T09:10:00Z",
      },
    },
  },
  listStaffGrants: {
    maison_awa: { summary: "Maison Awa's staff", value: { items: [ownerGrant, cashierGrant, invitedGrant] } },
  },
  inviteStaff: { sales_clerk: { summary: "A sales clerk invited at Maison Awa · Gounghin", value: invitedGrant } },
  acceptStaffGrant: {
    accepted: {
      summary: "The invitation accepted",
      value: { ...invitedGrant, status: "active", accepted_at: SERVER_TIME },
    },
  },
  revokeStaffGrant: {
    revoked: {
      summary: "The cashier's grant revoked",
      value: { ...cashierGrant, capabilities: [], status: "revoked", revoked_at: SERVER_TIME },
    },
  },
  createUpload: {
    document: {
      summary: "Where to put a verification document",
      value: {
        upload_id: "upl_comptoir_issa_1",
        upload_url: "https://storage.example.invalid/upload/sign/pending/upl_comptoir_issa_1?token=mock",
        headers: [
          { name: "Content-Type", value: "application/pdf" },
          { name: "Cache-Control", value: "no-store" },
        ],
        expires_at: "2026-12-02T08:55:00Z",
        server_time: PRICES_READ,
      },
    },
    product_photo: {
      summary: "Where to put a photo a shop adds to a product it sells (ADR-104)",
      value: {
        upload_id: "upl_boutique_a_ecranor_1",
        upload_url: "https://storage.example.invalid/upload/sign/pending/upl_boutique_a_ecranor_1?token=mock",
        headers: [
          { name: "Content-Type", value: "image/jpeg" },
          { name: "Cache-Control", value: "no-store" },
        ],
        expires_at: "2026-12-02T08:55:00Z",
        server_time: PRICES_READ,
      },
    },
  },
  getUpload: {
    ready: {
      summary: "Checked and ready",
      value: {
        id: "upl_comptoir_issa_1",
        purpose: "verification_document",
        content_type: "application/pdf",
        status: "ready",
        created_at: "2026-12-02T08:40:00Z",
        ready_at: "2026-12-02T08:40:20Z",
      },
    },
    rejected: {
      summary: "Refused: not the type it said",
      value: {
        id: "upl_comptoir_issa_2",
        purpose: "branch_photo",
        content_type: "image/jpeg",
        status: "rejected",
        rejection: "type",
        created_at: "2026-12-02T08:40:00Z",
      },
    },
  },
  listCategories: {
    all: {
      summary: "The fixtures' categories",
      value: { items: Object.values(categories) },
    },
  },
  getVariant: {
    rice: { summary: "Riz parfumé · Marque du Marché · sac de 25 kg", value: variants.riz },
    oil: { summary: "Huile végétale · 5 L", value: variants.huile },
    fan: { summary: "Ventilateur sur pied", value: variants.ventilateur },
    television: { summary: "Smart TV 43 pouces", value: variants.tv },
    solar_kit: { summary: "Kit solaire", value: variants.kitSolaire },
    polo: { summary: "Polo en coton · taille M", value: variants.polo },
  },
  proposeVariant: {
    submitted: { summary: "A missing product proposed by Alimentation Wend · Pissy", value: proposal },
  },
  listCatalogProposals: {
    alimentation_wend: { summary: "Alimentation Wend's proposals", value: { items: [proposal] } },
  },
  listBranchStock: {
    televisions: {
      summary: "Spec §9's worked reconciliation at Wend Électronique · Pissy",
      value: {
        items: [
          {
            variant: variantRef(variants.tv),
            condition: "new",
            counts: tvCounts,
            version: 12,
            updated_at: "2026-12-02T07:58:00Z",
          },
        ],
      },
    },
    uncovered: {
      summary: "After sixteen televisions were found damaged: one reserved unit uncovered (spec §9)",
      value: {
        items: [
          {
            variant: variantRef(variants.tv),
            condition: "new",
            counts: { on_hand: 34, free: 0, reserved: 5, pooled: 30, uncovered: 1 },
            version: 13,
            updated_at: SERVER_TIME,
          },
        ],
      },
    },
    empty: { summary: "No stock recorded yet", value: { items: [] } },
  },
  recordStockMovement: {
    received: {
      summary: "Ten televisions received",
      value: {
        id: "mov_wend_tv_2",
        branch_id: branches.wendElectroniquePissy.id,
        variant: variantRef(variants.tv),
        condition: "new",
        reason: "received",
        on_hand_delta: 10,
        free_delta: 10,
        reserved_delta: 0,
        pooled_delta: 0,
        counts_after: { on_hand: 60, free: 25, reserved: 5, pooled: 30 },
        version_after: 13,
        recorded_by: { source: "branch", grant_id: "grt_wend_manager" },
        recorded_at: SERVER_TIME,
      },
    },
    discrepancy_past_free: {
      summary: "Sixteen televisions found damaged, one more than free stock: one reserved unit uncovered (spec §9)",
      value: {
        id: "mov_wend_tv_3",
        branch_id: branches.wendElectroniquePissy.id,
        variant: variantRef(variants.tv),
        condition: "new",
        reason: "discrepancy",
        on_hand_delta: -16,
        free_delta: -15,
        reserved_delta: 0,
        pooled_delta: 0,
        uncovered_delta: 1,
        counts_after: { on_hand: 34, free: 0, reserved: 5, pooled: 30, uncovered: 1 },
        version_after: 13,
        note: "Lot abîmé par l’eau",
        recorded_by: { source: "branch", grant_id: "grt_wend_manager" },
        recorded_at: SERVER_TIME,
      },
    },
  },
  listStockMovements: {
    televisions: {
      summary: "The televisions' last movement",
      value: {
        items: [
          {
            id: "mov_wend_tv_1",
            branch_id: branches.wendElectroniquePissy.id,
            variant: variantRef(variants.tv),
            condition: "new",
            reason: "count",
            on_hand_delta: -1,
            free_delta: -1,
            reserved_delta: 0,
            pooled_delta: 0,
            counts_after: tvCounts,
            version_after: 12,
            note: "Inventaire du mercredi",
            recorded_by: { source: "branch", grant_id: "grt_wend_manager" },
            recorded_at: "2026-12-02T07:58:00Z",
          },
        ],
      },
    },
    handover: {
      summary: "A reserved television handed over at the counter (spec §14; T25)",
      value: {
        items: [
          {
            id: "mov_wend_tv_4",
            branch_id: branches.wendElectroniquePissy.id,
            variant: variantRef(variants.tv),
            condition: "new",
            reason: "handover",
            on_hand_delta: -1,
            free_delta: 0,
            reserved_delta: -1,
            pooled_delta: 0,
            counts_after: { on_hand: 49, free: 15, reserved: 4, pooled: 30 },
            version_after: 13,
            recorded_by: { source: "branch", grant_id: "grt_wend_cashier" },
            recorded_at: SERVER_TIME,
          },
        ],
      },
    },
  },
  getStudioOverview: {
    empty: {
      summary: "An empty overview: no queue holds anything",
      value: {
        viewer_roles: ["admin"],
        localities: { active: 1, inactive: 1 },
        active_branches: 0,
        queues: [
          { queue: "catalog_proposals", open: 0 },
          { queue: "verifications", open: 0 },
          { queue: "branch_checks", open: 0 },
          { queue: "support_cases", open: 0 },
          { queue: "intent_reports", open: 0 },
          { queue: "review_reports", open: 0 },
          { queue: "message_reports", open: 0 },
        ],
        environment: "dev",
        server_time: SERVER_TIME,
      },
    },
    pilot: {
      summary: "With the fixtures' branches; each queue counts its own list example's items",
      value: {
        viewer_display_name: people.founder.display_name,
        viewer_roles: ["admin", "finance"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [
          { queue: "catalog_proposals", open: 2 },
          { queue: "verifications", open: 1 },
          { queue: "branch_checks", open: 1 },
          { queue: "support_cases", open: 1 },
          { queue: "intent_reports", open: 1 },
          { queue: "review_reports", open: 1 },
          { queue: "message_reports", open: 1 },
        ],
        price_drops: 2,
        environment: "dev",
        server_time: SERVER_TIME,
      },
    },
    buying_plans: {
      summary: "With one reported Plan d'achat to decide (Stage 7)",
      value: {
        viewer_display_name: people.founder.display_name,
        viewer_roles: ["admin"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [
          { queue: "catalog_proposals", open: 2 },
          { queue: "verifications", open: 1 },
          { queue: "branch_checks", open: 1 },
          { queue: "support_cases", open: 1 },
          { queue: "intent_reports", open: 1 },
          { queue: "review_reports", open: 1 },
          { queue: "message_reports", open: 1 },
        ],
        price_drops: 2,
        buying_plan_reports: 1,
        environment: "dev",
        server_time: SERVER_TIME,
      },
    },
    finance: {
      summary: "For finance: what waits for someone among the simulated partner's payments and refunds",
      value: {
        viewer_roles: ["finance"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [],
        environment: "dev",
        finance: {
          payments_to_check: 3,
          refunds_to_check: 2,
          payouts_to_send: 2,
          payouts_to_check: 0,
          differences_to_examine: 3,
          to_cover_xof: 1_700,
          simulated: true,
        },
        server_time: SERVER_TIME,
      },
    },
    support: {
      summary: "For support: no count of the missing products, whose list it can't read",
      value: {
        viewer_display_name: people.founder.display_name,
        viewer_roles: ["support"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [
          { queue: "verifications", open: 1 },
          { queue: "branch_checks", open: 1 },
          { queue: "support_cases", open: 1 },
          { queue: "intent_reports", open: 1 },
          { queue: "review_reports", open: 1 },
          { queue: "message_reports", open: 1 },
        ],
        environment: "dev",
        server_time: SERVER_TIME,
      },
    },
    ai_spending: {
      summary: "Stage 2A: the month's AI spending crossed 80 %, so S01 shows its line",
      value: {
        viewer_display_name: people.founder.display_name,
        viewer_roles: ["admin", "finance"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [
          { queue: "catalog_proposals", open: 2 },
          { queue: "verifications", open: 1 },
          { queue: "branch_checks", open: 1 },
          { queue: "support_cases", open: 1 },
          { queue: "intent_reports", open: 1 },
          { queue: "review_reports", open: 1 },
          { queue: "message_reports", open: 1 },
        ],
        environment: "dev",
        ai_spending: { month: "2026-12", threshold: 80, stopped: false },
        server_time: SERVER_TIME,
      },
    },
    late: {
      summary: "For an administrator: something Mon Bro does by itself is late",
      value: {
        viewer_display_name: people.founder.display_name,
        viewer_roles: ["admin"],
        localities: { active: 1, inactive: 1 },
        active_branches: 7,
        queues: [
          { queue: "catalog_proposals", open: 2 },
          { queue: "verifications", open: 1 },
          { queue: "branch_checks", open: 1 },
          { queue: "support_cases", open: 1 },
          { queue: "intent_reports", open: 1 },
          { queue: "review_reports", open: 1 },
          { queue: "message_reports", open: 1 },
        ],
        environment: "dev",
        late_since: "2026-12-02T06:10:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  getStudioServiceHealth: {
    late: {
      summary: "Two refunds and a photo wait",
      value: {
        late: [
          { work: "refunds", waiting: 2, since: "2026-12-02T06:10:00Z" },
          { work: "photos", waiting: 1, since: "2026-12-02T07:55:00Z" },
        ],
        server_time: SERVER_TIME,
      },
    },
    well: { summary: "All goes on", value: { late: [], server_time: SERVER_TIME } },
  },
  listStudioLocalities: {
    pilot: {
      summary: "Ouagadougou and its zones; Bobo-Dioulasso closed",
      value: {
        geography_version: 1,
        items: [
          {
            ...ouaga,
            active: true,
            zones: [
              { ...zones.gounghin, active: true, branch_count: 2 },
              { ...zones.ouaga2000, active: true, branch_count: 1 },
              { ...zones.patteDoie, active: true, branch_count: 1 },
              { ...zones.pissy, active: true, branch_count: 3 },
            ],
          },
          { ...localities.bobo, active: false, zones: [] },
        ],
      },
    },
  },
  previewGeographyChange: {
    archive_pissy: {
      summary: "Archiving Pissy would affect three branches",
      value: {
        preview_id: "gpv_archive_pissy",
        action: "archive_zone",
        target_id: zones.pissy.id,
        impact: { branches: 3, buyers: 2, open_requests: 0 },
        affected_branches: [branches.alimentationWendPissy, branches.boutiqueAwaPissy, branches.wendElectroniquePissy],
        geography_version: 1,
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
    archive_patte_doie: {
      summary: "Archiving Patte d'Oie would also take it out of one open Plan d'achat (Stage 7)",
      value: {
        preview_id: "gpv_archive_patte_doie",
        action: "archive_zone",
        target_id: zones.patteDoie.id,
        impact: { branches: 1, buyers: 1, open_requests: 0, open_buying_plans: 1 },
        affected_branches: [branches.comptoirIssaPatteDoie],
        geography_version: 1,
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  applyGeographyChange: {
    archived: {
      summary: "Pissy archived, as previewed",
      value: archivePissy,
    },
  },
  listGeographyChanges: {
    history: { summary: "The geography's history", value: { items: [archivePissy] } },
    empty: { summary: "No change yet", value: { items: [] } },
  },
  listStudioCatalogProposals: {
    waiting: { summary: "One proposal waiting", value: { items: [studioProposal] } },
    empty: { summary: "Aucun dossier à traiter", value: { items: [] } },
  },
  getStudioCatalogProposal: {
    waiting: { summary: "Alimentation Wend's rice in a 5 kg sack, waiting", value: studioProposal },
    rejected: {
      summary: "Rejected, with the reason the shop reads",
      value: {
        ...studioProposal,
        status: "rejected",
        reason: "Le format n’est pas précisé sur l’emballage. Ajouter une photo de l’étiquette.",
        decided_at: SERVER_TIME,
        decided_by: founderOperator,
      },
    },
  },
  decideCatalogProposal: {
    accepted: {
      summary: "Accepted as a new variant",
      value: {
        ...studioProposal,
        status: "accepted",
        variant: { id: "var_riz_parfume_marque_du_marche_5kg", label: "Riz parfumé · Marque du Marché · sac de 5 kg" },
        decided_at: SERVER_TIME,
        decided_by: founderOperator,
      },
    },
  },
  previewVariantMerge: {
    tv: {
      summary: "Merging a duplicate television",
      value: {
        preview_id: "vmp_tv_duplicate",
        source: { id: "var_smart_tv_43_doublon", label: "TV intelligente 43 pouces" },
        target: variantRef(variants.tv),
        affected: {
          branches: 1,
          stock_lines: 1,
          units: 2,
          registrations: 1,
          registrations_doubled: 0,
          registrations_ended: 0,
          open_requests: 1,
          open_offers: 1,
        },
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
    tv_wanted: {
      summary: "The same duplicate, for which one Plan d'achat is open (Stage 7)",
      value: {
        preview_id: "vmp_tv_duplicate_wanted",
        source: { id: "var_smart_tv_43_doublon", label: "TV intelligente 43 pouces" },
        target: variantRef(variants.tv),
        affected: {
          branches: 1,
          stock_lines: 1,
          units: 2,
          registrations: 1,
          registrations_doubled: 0,
          registrations_ended: 0,
          open_requests: 1,
          open_offers: 1,
          open_buying_plans: 1,
        },
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  mergeVariants: {
    merged: {
      summary: "The duplicate television merged",
      value: {
        id: "vmg_tv_duplicate",
        source: { id: "var_smart_tv_43_doublon", label: "TV intelligente 43 pouces" },
        target: variantRef(variants.tv),
        reason: "Même téléviseur, même emballage",
        by: founderOperator,
        movements: 2,
        merged_at: SERVER_TIME,
      },
    },
  },
  getStudioVerification: {
    comptoir_issa: { summary: "Comptoir Issa's application", value: pendingVerification },
    // The owner's name was written down, then corrected with a reason: neither is said here.
    read_by_support: {
      summary: "Approved, its owner's name corrected since, as support reads it",
      value: {
        ...pendingVerification,
        status: "approved",
        permitted_activities: ["answer_requests", "confirm_daily_prices"],
        verified_names: { shop: merchants.comptoirIssa.business_name },
        history: [
          ...pendingVerification.history,
          { status: "approved", at: "2026-12-01T15:20:00Z", by: "studio" },
          { status: "approved", at: SERVER_TIME, by: "studio", recorded: "owner_name" },
        ],
        version: 4,
      },
    },
  },
  listStudioBranchChecks: {
    waiting: {
      summary: "One address waits",
      value: {
        items: [
          {
            branch: branches.boutiqueAwaPissy,
            merchant: { id: merchants.maisonAwa.id, business_name: merchants.maisonAwa.business_name },
            state: "submitted",
            submitted_at: SERVER_TIME,
          },
        ],
        server_time: SERVER_TIME,
      },
    },
    empty: { summary: "None waits", value: { items: [], server_time: SERVER_TIME } },
  },
  getStudioBranchCheck: {
    submitted: { summary: "Boutique Awa · Pissy, sent for its own check", value: pissyToCheck },
    sent_again: {
      summary: "Sent again, with the document Studio asked for",
      value: {
        ...pissyToCheck,
        documents: [
          {
            id: "upl_boutique_awa_pissy_bail",
            kind: "branch_document",
            branch: branches.boutiqueAwaPissy,
            content_type: "application/pdf",
            byte_size: 214_000,
            uploaded_at: SERVER_TIME,
          },
        ],
        note: "Voici le bail de la boutique.",
        requested_items: ["branch_document"],
        history: [
          { status: "submitted", at: "2026-12-01T09:10:00Z", by: "merchant" },
          {
            status: "needs_information",
            at: "2026-12-01T15:20:00Z",
            by: "studio",
            reason: "Envoyez un document au nom de la boutique, à cette adresse.",
          },
          { status: "submitted", at: SERVER_TIME, by: "merchant" },
        ],
        version: 3,
      },
    },
  },
  decideBranchCheck: {
    approved: {
      summary: "The address approved",
      value: {
        ...pissyToCheck,
        branch: { ...boutiqueAwaPissy, check_state: "approved" },
        state: "approved",
        history: [...pissyToCheck.history, { status: "approved", at: SERVER_TIME, by: "studio" }],
        version: 2,
      },
    },
    needs_information: {
      summary: "Another photo asked for",
      value: {
        ...pissyToCheck,
        branch: { ...boutiqueAwaPissy, check_state: "needs_information" },
        state: "needs_information",
        requested_items: ["branch_photo"],
        history: [
          ...pissyToCheck.history,
          {
            status: "needs_information",
            at: SERVER_TIME,
            by: "studio",
            reason: "L’enseigne ne se lit pas sur la photo.",
          },
        ],
        version: 2,
      },
    },
  },
  createDocumentReadUrl: {
    url: {
      summary: "A five-minute URL",
      value: {
        url: "https://storage.example.invalid/object/sign/private/doc_comptoir_issa_1?token=mock",
        expires_at: "2026-12-02T08:45:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  decideVerification: {
    approved: {
      summary: "Comptoir Issa approved for requests and daily prices",
      value: {
        ...pendingVerification,
        status: "approved",
        permitted_activities: ["answer_requests", "confirm_daily_prices"],
        verified_names: { shop: merchants.comptoirIssa.business_name },
        history: [...pendingVerification.history, { status: "approved", at: SERVER_TIME, by: "studio" }],
        version: 3,
      },
    },
    with_owner_name: {
      summary: "Approved, with the owner's name from their identity document",
      value: {
        ...pendingVerification,
        status: "approved",
        permitted_activities: ["answer_requests", "confirm_daily_prices"],
        verified_names: { shop: merchants.comptoirIssa.business_name, owner: "Issa Sawadogo" },
        history: [...pendingVerification.history, { status: "approved", at: SERVER_TIME, by: "studio" }],
        version: 3,
      },
    },
  },
  recordVerifiedOwnerName: {
    corrected: {
      summary: "The owner's name corrected after the approval",
      value: {
        ...pendingVerification,
        status: "approved",
        permitted_activities: ["answer_requests", "confirm_daily_prices"],
        verified_names: { shop: merchants.comptoirIssa.business_name, owner: "Issa Sawadogo" },
        history: [
          ...pendingVerification.history,
          { status: "approved", at: "2026-12-01T15:20:00Z", by: "studio" },
          {
            status: "approved",
            at: SERVER_TIME,
            by: "studio",
            recorded: "owner_name",
            reason: "Une lettre manquait dans le nom de famille",
          },
        ],
        version: 4,
      },
    },
  },
  listFeatureSwitches: {
    pilot: {
      summary: "Ouagadougou's features; paid joins off",
      value: {
        items: [
          ouagaSwitch("requests", true),
          ouagaSwitch("daily_prices", true),
          ouagaSwitch("buying_plans", true),
          ouagaSwitch("offer_plans", true),
          ouagaSwitch("paid_joins", false),
          {
            key: "offer_plans",
            scope: "zone",
            scope_id: zones.pissy.id,
            scope_name: zones.pissy.name,
            enabled: false,
            version: 1,
            changed_at: "2026-11-28T17:00:00Z",
          },
        ],
      },
    },
    ai: {
      summary: "On `dev`, the AI workflows on at the platform, but the voice",
      value: {
        items: [
          ouagaSwitch("requests", true),
          platformSwitch("ai_request_guidance", true),
          platformSwitch("ai_merchant_guidance", true),
          { ...platformSwitch("ai_voice", false, 2), changed_at: SERVER_TIME },
          platformSwitch("ai_embeddings", true),
        ],
      },
    },
  },
  previewFeatureSwitch: {
    buying_plans_off: {
      summary: "Turning buying plans off in Ouagadougou",
      value: {
        preview_id: "fsp_buying_plans_off",
        key: "buying_plans",
        scope: "locality",
        scope_id: ouaga.id,
        scope_name: ouaga.name,
        enabled: false,
        impact: { branches: 7, buyers: 2, open_requests: 0 },
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
    ai_voice_off: {
      summary: "Turning the voice off for Mon Bro: nobody counted",
      value: {
        preview_id: "fsp_ai_voice_off",
        key: "ai_voice",
        scope: "platform",
        scope_id: "platform",
        scope_name: "Mon Bro",
        enabled: false,
        impact: { branches: 0, buyers: 0, open_requests: 0 },
        expires_at: "2026-12-02T09:10:00Z",
        server_time: SERVER_TIME,
      },
    },
  },
  applyFeatureSwitch: {
    switched: {
      summary: "Buying plans turned off in Ouagadougou",
      value: buyingPlansOff,
    },
    ai_voice_off: { summary: "The voice turned off for Mon Bro", value: voiceOff },
  },
  listFeatureSwitchChanges: {
    history: { summary: "The switches' history", value: { items: [buyingPlansOff] } },
    empty: { summary: "No change yet", value: { items: [] } },
  },
  listStudioShops: {
    awa: {
      summary: "Searching for “awa”",
      value: {
        items: [awaInList],
        server_time: SERVER_TIME,
      },
    },
    submitted: {
      summary: "Waiting for Studio (`status=submitted`), oldest first, with a next page",
      value: { items: [issaInList], next_cursor: "0.ver_comptoir_issa_submitted", server_time: SERVER_TIME },
    },
    empty: { summary: "No merchant by that name", value: { items: [], server_time: SERVER_TIME } },
  },
  getStudioShop: {
    maison_awa: {
      summary: "Maison Awa: two branches, one of them closed to buyers",
      value: {
        id: maisonAwa.id,
        business_name: maisonAwa.business_name,
        business_phone_suffix: maisonAwa.business_phone_suffix,
        category_ids: maisonAwa.category_ids,
        created_at: maisonAwa.created_at,
        updated_at: awaInList.updated_at,
        owner: { phone_suffix: ownerGrant.member.phone_suffix },
        verification: {
          ...awaInList.verification,
          permitted_activities: approved.permitted_activities,
          requested_items: approved.requested_items,
          campaign_eligibility: maisonAwa.campaign_eligibility,
        },
        branches: [
          {
            branch: boutiqueAwaPissy,
            published: true,
            public_id: boutiqueAwaStorefront.public_id,
            standing: boutiqueAwaStorefront.standing,
            products: { active: 0, paused: 3 },
            team: [teamLine(cashierGrant)],
          },
          {
            branch: maisonAwaGounghin,
            published: true,
            public_id: maisonAwaStorefront.public_id,
            standing: maisonAwaStorefront.standing,
            products: { active: 14, paused: 2 },
            team: [{ ...teamLine(invitedGrant), expires_at: "2027-01-31T18:00:00Z" }],
          },
        ],
        server_time: SERVER_TIME,
      },
    },
    comptoir_issa: {
      summary: "Comptoir Issa, waiting for Studio: no public page yet, no staff, no product",
      value: {
        ...pendingVerification.merchant,
        updated_at: issaInList.updated_at,
        owner: { phone_suffix: pendingVerification.merchant.business_phone_suffix },
        verification: {
          ...issaInList.verification,
          permitted_activities: [],
          requested_items: [],
          campaign_eligibility: pendingVerification.campaign_eligibility,
        },
        branches: [{ branch: comptoirIssaPatteDoie, published: false, products: { active: 0, paused: 0 }, team: [] }],
        server_time: SERVER_TIME,
      },
    },
  },
  listStudioStaff: {
    founder: {
      summary: "The founder, as admin and finance",
      value: {
        items: [
          {
            user_id: people.founder.id,
            display_name: people.founder.display_name,
            phone_suffix: people.founder.phone_suffix,
            roles: ["admin", "finance"],
            second_factor_enrolled: true,
            last_signed_in_at: SERVER_TIME,
          },
        ],
      },
    },
  },
  ...CATALOG_V2_EXAMPLES,
  ...SUBMISSION_EXAMPLES,
  ...INTENT_EXAMPLES,
  ...COUNTER_EXAMPLES,
  ...SUPPORT_EXAMPLES,
  ...AI_EXAMPLES,
  ...PRICE_EXAMPLES,
  ...PRICE_INQUIRY_EXAMPLES,
  ...SAVED_EXAMPLES,
  ...STUDIO_PRICE_EXAMPLES,
  ...PAYMENT_EXAMPLES,
  ...CAMPAIGN_EXAMPLES,
  ...BRANCH_CAMPAIGN_EXAMPLES,
  ...STUDIO_CAMPAIGN_EXAMPLES,
  ...STUDIO_PAYMENT_EXAMPLES,
  ...SHOP_MONEY_EXAMPLES,
  ...SHOP_EXAMPLES,
  ...STUDIO_CASE_EXAMPLES,
  ...STUDIO_SETTLEMENT_EXAMPLES,
  ...BUYING_PLAN_EXAMPLES,
};

const ERROR_EXTRAS: Partial<Record<ErrorCodeName, Record<string, unknown>>> = {
  VERSION_CONFLICT: { current_version: 4 },
  MEDIA_NOT_READY: { param: "photo_upload_ids" },
  CODE_INVALID: { attempts_left: 2 },
  TOTP_INVALID: { attempts_left: 4 },
  LOCALITY_NOT_ACTIVE: { param: "locality_id" },
  ZONE_NOT_ACTIVE: { param: "zone_ids" },
  VERIFICATION_INCOMPLETE: { missing: ["identity_document", "branch_photo"] },
  CATALOG_CHECKS_FAILED: { failed_checks: ["image"] },
  MATERIAL_CHANGE: { param: "attributes" },
  OFFER_STALE: { param: "intent_revision" },
  ZONE_NOT_ACCEPTED: { zone: zones.ouaga2000 },
  RATE_LIMITED: { retry_after_seconds: 30 },
};

/** The error body the mock answers for a code. */
export function errorExample(code: ErrorCodeName): Record<string, unknown> {
  return { code, message: messageOf(code), request_id: "req_mock_0001", ...ERROR_EXTRAS[code] };
}
