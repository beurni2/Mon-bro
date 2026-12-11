// Trouve-moi ça's examples (Stage 2, slice 2, part 2): Ben's request for a 43-inch Smart TV with
// Wi-Fi, in Gounghin and Pissy, answered by Boutique A in Gounghin. Boutique A never reads Ben's
// budget, name or phone (T8; FQ48), and no other shop reads its offer (T10). Every photo is
// synthetic and its URL points nowhere (T60).
import { ecranorCard, familyTv43, imageTv43, regEcranorNew, value43, wifiYes } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { branches, SERVER_TIME, zones } from "./world.ts";

const signed = (path: string) => `https://storage.example.invalid/object/sign/private/${path}?token=mock`;
const photo = (photoId: string, path: string) => ({
  id: photoId,
  url: signed(path),
  url_expires_at: "2026-12-02T09:40:00Z",
});

const product = {
  kind: "family",
  entry_id: familyTv43.id,
  version: 2,
  title: familyTv43.title,
  image: imageTv43,
  archived: false,
};
// A requirement shows its value as the catalog does, without the card's `on_card`.
const shown = (value: { type: string; key: string; label: string; display: string; value: unknown }) => ({
  type: value.type,
  key: value.key,
  label: value.label,
  display: value.display,
  value: value.value,
});
const requirements = [
  { ...shown(value43), importance: "required", source: "explicit", comparison: "equal" },
  { ...shown(wifiYes), importance: "required", source: "explicit" },
];
const requestPhoto = photo("upl_ben_tv_photo", "requests/upl_ben_tv_photo");

const intentId = "int_ben_tv_43";
const ben = {
  id: intentId,
  state: "active",
  revision: 1,
  product,
  requirements,
  condition: "new",
  quantity: 1,
  max_total_xof: 185_000,
  zones: [zones.gounghin, zones.pissy],
  description: "Pour le salon, avec la télécommande. Livraison pas nécessaire.",
  accepts_alternatives: false,
  warranty: "required",
  photos: [requestPhoto],
  eligible_branches: 3,
  offers_received: 1,
  version: 1,
  expires_at: "2026-12-09T08:40:00Z",
  created_at: SERVER_TIME,
  updated_at: SERVER_TIME,
  server_time: SERVER_TIME,
};

const ecranorProduct = { variant: ecranorCard, catalog_version: 1, condition: "new", alternative: false };
const offerId = "off_boutique_a_ben_tv";
const offerTerms = {
  id: offerId,
  version: 1,
  intent_id: intentId,
  intent_revision: 1,
  branch: branches.boutiqueAGounghin,
  product: ecranorProduct,
  quantity: 1,
  unit_price_xof: 165_000,
  fees: [{ label: "Installation", amount_xof: 5_000 }],
  total_xof: 170_000,
  valid_until: "2026-12-05T18:00:00Z",
  warranty_months: 12,
  note: "Carton neuf, télécommande et piles incluses.",
  photos: [photo("upl_boutique_a_tv_carton", "offers/upl_boutique_a_tv_carton")],
  thread_id: "thr_ben_boutique_a",
  server_time: SERVER_TIME,
};
const buyerOffer = {
  ...offerTerms,
  state: "active",
  storefront_id: "boutique-a-gounghin",
  received_at: "2026-12-02T09:10:00Z",
};
const branchOffer = { ...offerTerms, state: "sent", sent_at: "2026-12-02T09:10:00Z" };

const leadBase = {
  id: intentId,
  branch: branches.boutiqueAGounghin,
  state: "open",
  quantity: 1,
  condition: "new",
  zone: zones.gounghin,
  expires_at: ben.expires_at,
  received_at: SERVER_TIME,
};
const lead = {
  ...leadBase,
  revision: 1,
  product,
  requirements,
  description: ben.description,
  accepts_alternatives: false,
  warranty: "required",
  photos: [requestPhoto],
  matches: [
    {
      registration_id: regEcranorNew.id,
      variant: regEcranorNew.variant,
      condition: "new",
      alternative: false,
    },
  ],
  offers: [{ id: offerId, version: 1, state: "sent" }],
  thread_id: "thr_ben_boutique_a",
  server_time: SERVER_TIME,
};

const openedThread = {
  id: "thr_ben_boutique_a",
  intent_id: intentId,
  branch: branches.boutiqueAGounghin,
  state: "open",
  created_at: "2026-12-02T09:12:00Z",
};
const thread = { ...openedThread, last_message_at: "2026-12-02T09:25:00Z" };
const messages = [
  {
    id: "msg_ben_boutique_a_1",
    author: "branch",
    body: "Bonjour, le téléviseur est en boutique, vous pouvez passer le voir.",
    sent_at: "2026-12-02T09:12:00Z",
  },
  {
    id: "msg_ben_boutique_a_2",
    author: "buyer",
    body: "Merci, je passe demain matin.",
    sent_at: "2026-12-02T09:25:00Z",
  },
];

const report = { id: "rep_mock_1", received_at: SERVER_TIME };
const ticket = (uploadId: string) => ({
  upload_id: uploadId,
  upload_url: `https://storage.example.invalid/upload/sign/pending/${uploadId}?token=mock`,
  headers: [
    { name: "Content-Type", value: "image/jpeg" },
    { name: "Cache-Control", value: "no-store" },
  ],
  expires_at: "2026-12-02T08:50:00Z",
  server_time: SERVER_TIME,
});

export const INTENT_EXAMPLES: Record<string, Examples> = {
  previewIntent: {
    three: {
      summary: "Three branches in Gounghin and Pissy registered a matching television",
      value: { eligible_branches: 3, server_time: SERVER_TIME },
    },
    none: {
      summary: "None eligible: publishing would reach nobody",
      value: { eligible_branches: 0, server_time: SERVER_TIME },
    },
  },
  createIntent: { published: { summary: "Ben's request, published", value: ben } },
  getIntent: {
    active: { summary: "Ben's request, with its private budget", value: ben },
    archived_product: {
      summary: "Its product archived since: no branch becomes eligible; revise or close",
      value: { ...ben, product: { ...product, archived: true }, eligible_branches: 0 },
    },
  },
  listMyIntents: {
    mine: {
      summary: "Ben's requests",
      value: {
        items: [
          {
            id: intentId,
            state: "active",
            title: familyTv43.title,
            image: imageTv43,
            quantity: 1,
            offers_received: 1,
            expires_at: ben.expires_at,
            updated_at: SERVER_TIME,
          },
        ],
      },
    },
    empty: { summary: "No request yet", value: { items: [] } },
  },
  updateIntent: {
    material: {
      summary: "Wi-Fi now preferred: a new revision, Boutique A's offer to reconfirm",
      value: {
        intent: {
          ...ben,
          revision: 2,
          requirements: [requirements[0], { ...requirements[1], importance: "preferred" }],
          eligible_branches: 4,
          version: 2,
          updated_at: "2026-12-02T10:00:00Z",
        },
        material: true,
        reconfirm_offer_ids: [offerId],
        withdrawn_offer_ids: [],
        server_time: SERVER_TIME,
      },
    },
    budget: {
      summary: "A lower budget: no revision, no shop told",
      value: {
        intent: { ...ben, max_total_xof: 160_000, offers_received: 0, version: 2 },
        material: false,
        reconfirm_offer_ids: [],
        withdrawn_offer_ids: [],
        server_time: SERVER_TIME,
      },
    },
  },
  renewIntent: {
    renewed: {
      summary: "Seven more days from now",
      value: { ...ben, expires_at: "2026-12-09T08:40:00Z", version: 2, updated_at: SERVER_TIME },
    },
  },
  closeIntent: {
    closed: { summary: "Closed by Ben", value: { ...ben, state: "closed", version: 2, updated_at: SERVER_TIME } },
  },
  listLeads: {
    open: {
      summary: "Boutique A's Demandes",
      value: { items: [{ ...leadBase, title: familyTv43.title, image: imageTv43, answered: true }] },
    },
    empty: { summary: "No request for this branch now", value: { items: [] } },
  },
  getLead: { open: { summary: "Ben's request as Boutique A reads it: no budget, name or phone", value: lead } },
  reportIntent: { received: { summary: "Report received", value: report } },
  createOffer: { sent: { summary: "Boutique A's offer, sent", value: branchOffer } },
  reviseOffer: {
    reconfirmed: {
      summary: "Reconfirmed for revision 2",
      value: { ...branchOffer, version: 2, intent_revision: 2, sent_at: "2026-12-02T10:20:00Z" },
    },
  },
  withdrawOffer: {
    withdrawn: { summary: "Withdrawn by Boutique A", value: { ...branchOffer, version: 2, state: "withdrawn" } },
  },
  getBranchOffer: {
    sent: { summary: "Boutique A's offer, as its staff read it", value: branchOffer },
    to_reconfirm: {
      summary: "Waiting for reconfirmation after Ben's revision",
      value: { ...branchOffer, state: "to_reconfirm" },
    },
  },
  getOffer: { active: { summary: "Boutique A's offer, as Ben reads it", value: buyerOffer } },
  declineOffer: { declined: { summary: "Declined by Ben", value: { ...buyerOffer, state: "declined" } } },
  listIntentMatches: {
    received: { summary: "Ben's offers, in receipt order", value: { items: [buyerOffer], server_time: SERVER_TIME } },
    none: { summary: "No offer yet", value: { items: [], server_time: SERVER_TIME } },
  },
  listIntentThreads: { one: { summary: "Boutique A's thread", value: { items: [thread] } } },
  openLeadThread: { opened: { summary: "Boutique A's thread with Ben", value: openedThread } },
  listThreadMessages: {
    two: { summary: "Two messages", value: { thread, items: messages, server_time: SERVER_TIME } },
  },
  sendThreadMessage: { sent: { summary: "Ben's reply", value: messages[1] } },
  reportThreadMessage: { received: { summary: "Report received", value: report } },
  createMyUpload: { ticket: { summary: "A signed URL for Ben's photo", value: ticket("upl_ben_tv_photo") } },
  getMyUpload: {
    ready: {
      summary: "Ready to attach",
      value: {
        id: "upl_ben_tv_photo",
        purpose: "request_photo",
        content_type: "image/jpeg",
        status: "ready",
        created_at: "2026-12-02T08:30:00Z",
        ready_at: "2026-12-02T08:31:00Z",
      },
    },
  },
};
