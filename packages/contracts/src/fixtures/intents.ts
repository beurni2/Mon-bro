// Trouve-moi ça's examples (Stage 2, slice 2, part 2): Ben's request for a 43-inch Smart TV with
// Wi-Fi, in Gounghin and Pissy, answered by Boutique A in Gounghin. Boutique A never reads Ben's
// budget, name or phone (T8; FQ48), and no other shop reads its offer (T10): the ids a shop reads
// carry no name. Every photo is synthetic and its URL points nowhere (T60). One timeline, on
// 2 December: published at 08:40, the offer at 09:10, the thread from 09:12, read back at 09:30;
// the edit at 10:00 and the reconfirmation at 10:20.
import { ecranorCard, familyTv43, imageTv43, regEcranorNew, televiseurs, value43, wifiYes } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { branches, SERVER_TIME, zones } from "./world.ts";

const signed = (path: string) => `https://storage.example.invalid/object/sign/private/${path}?token=mock`;
// A signed URL lasts an hour from the answer's own time (T14).
const hourAfter = (instant: string) => new Date(Date.parse(instant) + 3_600_000).toISOString().replace(".000Z", "Z");
const photo = (photoId: string, path: string, now: string) => ({
  id: photoId,
  url: signed(path),
  small_url: signed(`small/${path}`),
  url_expires_at: hourAfter(now),
});

const PUBLISHED = SERVER_TIME; // 08:40
const OFFERED = "2026-12-02T09:10:00Z";
const NOW = "2026-12-02T09:30:00Z";
const EDITED = "2026-12-02T10:00:00Z";
const RECONFIRMED = "2026-12-02T10:20:00Z";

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
const requestPhotoId = "upl_tv43_reference";
const requestPhoto = (now: string) => photo(requestPhotoId, `requests/${requestPhotoId}`, now);

const intentId = "int_tv43_a";
/** The request's short reference (FQ48): Ben and Boutique A read the same one. */
const intentReference = "RCH7-K4TX";
const threadId = "thr_tv43_boutique_a";
const intentAt = (now: string) => ({
  id: intentId,
  reference: intentReference,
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
  photos: [requestPhoto(now)],
  eligible_branches: 3,
  offers_received: 0,
  version: 1,
  expires_at: "2026-12-09T08:40:00Z",
  created_at: PUBLISHED,
  updated_at: PUBLISHED,
  server_time: now,
});
const published = intentAt(PUBLISHED);
const ben = { ...intentAt(NOW), offers_received: 1 };

const ecranorProduct = { variant: ecranorCard, catalog_version: 1, condition: "new", alternative: false };
const offerId = "off_tv43_boutique_a";
const offerPhotoId = "upl_boutique_a_tv_carton";
const offerTerms = (now: string) => ({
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
  thread_id: threadId,
  server_time: now,
});
const buyerOffer = {
  ...offerTerms(NOW),
  photos: [photo(offerPhotoId, `offers/${offerPhotoId}`, NOW)],
  state: "active",
  storefront_id: "bq_3Hd8Kw6Pz1",
  received_at: OFFERED,
};
// Version 1's terms, as "Comparer les changements" shows them beside version 2.
const previousTerms = {
  version: 1,
  product: ecranorProduct,
  quantity: 1,
  unit_price_xof: 165_000,
  fees: [{ label: "Installation", amount_xof: 5_000 }],
  total_xof: 170_000,
  valid_until: "2026-12-05T18:00:00Z",
  warranty_months: 12,
  note: "Carton neuf, télécommande et piles incluses.",
};

const branchOfferAt = (now: string) => ({
  ...offerTerms(now),
  photo_ids: [offerPhotoId],
  state: "sent",
  sent_at: OFFERED,
});
const branchOffer = branchOfferAt(NOW);
const reconfirmed = {
  ...branchOfferAt(RECONFIRMED),
  version: 2,
  intent_revision: 2,
  unit_price_xof: 160_000,
  total_xof: 165_000,
  sent_at: RECONFIRMED,
  previous: previousTerms,
};

const match = {
  registration_id: regEcranorNew.id,
  variant: regEcranorNew.variant,
  condition: "new",
  alternative: false,
};
const leadBase = {
  id: intentId,
  reference: intentReference,
  branch: branches.boutiqueAGounghin,
  state: "open",
  quantity: 1,
  condition: "new",
  zone: zones.gounghin,
  expires_at: published.expires_at,
  received_at: PUBLISHED,
};
const lead = {
  ...leadBase,
  revision: 1,
  product,
  requirements,
  description: published.description,
  accepts_alternatives: false,
  warranty: "required",
  photos: [requestPhoto(NOW)],
  matches: [match],
  offers: [{ id: offerId, version: 1, state: "sent" }],
  thread_id: threadId,
  server_time: NOW,
};
const leadSummary = {
  ...leadBase,
  title: familyTv43.title,
  image: imageTv43,
  requirements,
  matches: [match],
  offer_state: "sent",
};

// Nobody in Ben's zones has the television: he sends it to the shops that sell televisions (ADR-094). Boutique A does,
// though not this one, and Ben takes no other: it answers once it has added it to its products.
const toCategory = { ...published, category: televiseurs, eligible_branches: 2 };
const categoryLead = {
  ...lead,
  category: televiseurs,
  wants_cheaper: false,
  matches: [],
  offers: [],
  thread_id: undefined,
};
// A product the catalog doesn't know, in Ben's own words.
const wantedId = "int_support_tele";
const wantedTerms = {
  id: wantedId,
  reference: "SPT4-N7WQ",
  product: { kind: "wanted", title: "Support mural pour télé 43 pouces", archived: false },
  category: televiseurs,
  requirements: [],
};
const wanted = {
  ...published,
  ...wantedTerms,
  max_total_xof: 12_000,
  description: "Orientable si possible.",
  photos: [],
  eligible_branches: 2,
};
const wantedLead = {
  ...lead,
  ...wantedTerms,
  wants_cheaper: false,
  description: wanted.description,
  photos: [],
  offers: [],
  thread_id: undefined,
};
const without = (value: Readonly<Record<string, unknown>>) =>
  Object.fromEntries(Object.entries(value).filter(([, held]) => held !== undefined));

const openedThread = {
  id: threadId,
  intent_id: intentId,
  branch: branches.boutiqueAGounghin,
  state: "open",
  created_at: "2026-12-02T09:12:00Z",
};
const thread = { ...openedThread, last_message_at: "2026-12-02T09:25:00Z" };
const messages = [
  {
    id: "msg_tv43_boutique_a_2",
    author: "buyer",
    body: "Merci, je passe demain matin.",
    hidden: false,
    sent_at: "2026-12-02T09:25:00Z",
  },
  {
    id: "msg_tv43_boutique_a_1",
    author: "branch",
    body: "Bonjour, le téléviseur est en boutique, vous pouvez passer le voir.",
    hidden: false,
    sent_at: "2026-12-02T09:12:00Z",
  },
];

const report = { id: "rep_mock_1", received_at: NOW };
const ticket = (uploadId: string) => ({
  upload_id: uploadId,
  upload_url: `https://storage.example.invalid/upload/sign/pending/${uploadId}?token=mock`,
  headers: [
    { name: "Content-Type", value: "image/jpeg" },
    { name: "Cache-Control", value: "no-store" },
  ],
  expires_at: "2026-12-02T08:40:00Z",
  server_time: "2026-12-02T08:30:00Z",
});

/** What's new on Ben's request (B08 / Nouvelle offre): Boutique A's offer, revised, and a message. */
const intentNews = {
  offers: { count: 1, revised: 1, branch: branches.boutiqueAGounghin },
  messages: { count: 1, branch: branches.boutiqueAGounghin, thread_id: threadId },
};

export const INTENT_EXAMPLES: Record<string, Examples> = {
  previewIntent: {
    three: {
      summary: "Three branches in Gounghin and Pissy registered a matching television",
      value: { eligible_branches: 3, server_time: PUBLISHED },
    },
    none: {
      summary: "None eligible: publishing would reach nobody",
      value: { eligible_branches: 0, server_time: PUBLISHED },
    },
    category: {
      summary: "No shop of the zones has it; two sell televisions, whom Ben may ask",
      value: { eligible_branches: 0, category: { ...televiseurs, eligible_branches: 2 }, server_time: PUBLISHED },
    },
  },
  createIntent: {
    published: { summary: "Ben's request, published", value: published },
    to_category: { summary: "No shop has it: sent to the shops that sell televisions", value: toCategory },
    in_words: { summary: "A product the catalog doesn't know, in Ben's own words", value: wanted },
  },
  getIntent: {
    active: { summary: "Ben's request, with its private budget", value: ben },
    archived_product: {
      summary: "Its product archived since: no branch becomes eligible; revise or close",
      value: { ...ben, product: { ...product, archived: true }, eligible_branches: 0 },
    },
    in_words: { summary: "A product in his own words, read back", value: { ...wanted, server_time: NOW } },
  },
  listMyIntents: {
    mine: {
      summary: "Ben's requests",
      value: {
        items: [
          {
            id: intentId,
            reference: intentReference,
            state: "active",
            title: familyTv43.title,
            image: imageTv43,
            quantity: 1,
            offers_received: 1,
            expires_at: ben.expires_at,
            updated_at: PUBLISHED,
          },
        ],
        server_time: NOW,
      },
    },
    news: {
      summary: "Boutique A's offer, revised since Ben last had it, and its message",
      value: {
        items: [
          {
            id: intentId,
            reference: intentReference,
            state: "active",
            title: familyTv43.title,
            image: imageTv43,
            quantity: 1,
            offers_received: 1,
            news: intentNews,
            expires_at: ben.expires_at,
            updated_at: PUBLISHED,
          },
        ],
        server_time: NOW,
      },
    },
    empty: { summary: "No request yet", value: { items: [], server_time: NOW } },
  },
  markIntentSeen: {
    messages_left: {
      summary: "Boutique A's offer marked; its message is still new",
      value: { news: { messages: intentNews.messages }, server_time: NOW },
    },
    nothing_left: { summary: "Nothing new any more", value: { server_time: NOW } },
  },
  updateIntent: {
    material: {
      summary: "Wi-Fi now preferred: a new revision, Boutique A's offer to reconfirm",
      value: {
        intent: {
          ...intentAt(EDITED),
          revision: 2,
          requirements: [requirements[0], { ...requirements[1], importance: "preferred" }],
          eligible_branches: 4,
          offers_received: 1,
          version: 2,
          updated_at: EDITED,
        },
        material: true,
        reconfirm_offer_ids: [offerId],
        withdrawn_offer_ids: [],
        server_time: EDITED,
      },
    },
    budget: {
      summary: "A lower budget: no revision, no shop told; Boutique A's offer now above it, left out",
      value: {
        intent: { ...intentAt(EDITED), max_total_xof: 160_000, version: 2, updated_at: EDITED },
        material: false,
        reconfirm_offer_ids: [],
        withdrawn_offer_ids: [],
        server_time: EDITED,
      },
    },
  },
  renewIntent: {
    renewed: {
      summary: "Seven more days from the renewal, on 8 December at 10:00",
      value: {
        ...intentAt("2026-12-08T10:00:00Z"),
        offers_received: 1,
        expires_at: "2026-12-15T10:00:00Z",
        version: 2,
        updated_at: "2026-12-08T10:00:00Z",
      },
    },
  },
  closeIntent: {
    closed: {
      summary: "Closed by Ben: no branch is eligible for a closed request",
      value: {
        ...intentAt("2026-12-03T12:00:00Z"),
        state: "closed",
        eligible_branches: 0,
        offers_received: 1,
        version: 2,
        updated_at: "2026-12-03T12:00:00Z",
      },
    },
  },
  listLeads: {
    open: { summary: "Boutique A's Demandes", value: { items: [leadSummary], server_time: NOW } },
    empty: { summary: "No request for this branch now", value: { items: [], server_time: NOW } },
  },
  getLead: {
    open: { summary: "Ben's request as Boutique A reads it: no budget, name or phone", value: lead },
    cheaper: {
      summary: "Shops listed this television, all above what Ben would pay: said so, never the amount",
      value: { ...lead, wants_cheaper: true },
    },
    to_category: {
      summary: "Boutique A sells televisions, not this one: it answers once it has added it",
      value: without(categoryLead),
    },
    in_words: {
      summary: "Ben's own words, sent to the shops that sell televisions",
      value: without(wantedLead),
    },
  },
  reportIntent: { received: { summary: "Report received", value: report } },
  createOffer: { sent: { summary: "Boutique A's offer, sent", value: branchOfferAt(OFFERED) } },
  reviseOffer: {
    reconfirmed: { summary: "Reconfirmed for revision 2, at a lower price", value: reconfirmed },
  },
  withdrawOffer: {
    withdrawn: { summary: "Withdrawn by Boutique A: still version 1", value: { ...branchOffer, state: "withdrawn" } },
  },
  getBranchOffer: {
    sent: { summary: "Boutique A's offer, as its staff read it: its photos by id, no URL", value: branchOffer },
    to_reconfirm: {
      summary: "Waiting for reconfirmation after Ben's revision",
      value: { ...branchOfferAt(EDITED), state: "to_reconfirm" },
    },
    reserved: {
      summary: "Version 2 accepted by Ben, who reserved it: the version before beside, for Révision acceptée",
      value: {
        ...reconfirmed,
        state: "reserved",
        // createReservation's example (./counter.ts).
        accepted_at: "2026-12-02T10:30:00Z",
        server_time: "2026-12-02T10:31:00Z",
      },
    },
  },
  listBranchOffers: {
    sent: {
      summary: "Boutique A's offers",
      value: {
        items: [
          {
            id: offerId,
            version: 1,
            intent_id: intentId,
            intent_revision: 1,
            branch: branches.boutiqueAGounghin,
            product: ecranorProduct,
            quantity: 1,
            total_xof: 170_000,
            valid_until: branchOffer.valid_until,
            state: "sent",
            sent_at: OFFERED,
          },
        ],
        server_time: NOW,
      },
    },
    empty: { summary: "No offer yet", value: { items: [], server_time: NOW } },
  },
  getOffer: {
    active: { summary: "Boutique A's offer, as Ben reads it", value: buyerOffer },
    with_details: {
      summary: "With what the shop says of the product, as it was when the offer was sent (ADR-092)",
      value: {
        ...buyerOffer,
        details: {
          id: "sdt_boutique_a_ecranor_43ex1",
          note: "Télécommande et support mural compris. Essai possible au comptoir.",
          voice: { seconds: 14 },
        },
      },
    },
    revised: {
      summary: "Revised by Boutique A: the earlier terms beside, for Comparer les changements",
      value: {
        ...buyerOffer,
        ...offerTerms(RECONFIRMED),
        photos: [photo(offerPhotoId, `offers/${offerPhotoId}`, RECONFIRMED)],
        version: 2,
        intent_revision: 2,
        unit_price_xof: 160_000,
        total_xof: 165_000,
        revised_at: RECONFIRMED,
        previous: previousTerms,
      },
    },
  },
  declineOffer: { declined: { summary: "Declined by Ben", value: { ...buyerOffer, state: "declined" } } },
  listIntentMatches: {
    received: { summary: "Ben's offers, in receipt order", value: { items: [buyerOffer], server_time: NOW } },
    none: { summary: "No offer yet", value: { items: [], server_time: NOW } },
  },
  listIntentThreads: { one: { summary: "Boutique A's thread", value: { items: [thread] } } },
  openLeadThread: { opened: { summary: "Boutique A's thread with Ben", value: openedThread } },
  openOfferThread: { opened: { summary: "Ben asks Boutique A about its offer", value: openedThread } },
  listThreadMessages: {
    two: { summary: "Two messages, the newest first", value: { thread, items: messages, server_time: NOW } },
    hidden: {
      summary: "Later, the branch's message hidden by Studio after a report: it stays, with no body",
      value: {
        thread,
        items: [messages[0], { ...messages[1], body: "", hidden: true }],
        server_time: "2026-12-02T11:00:00Z",
      },
    },
  },
  sendThreadMessage: { sent: { summary: "Ben's reply", value: messages[0] } },
  reportThreadMessage: { received: { summary: "Report received", value: report } },
  createMyUpload: { ticket: { summary: "A signed URL for Ben's photo", value: ticket(requestPhotoId) } },
  getMyUpload: {
    ready: {
      summary: "Ready to attach",
      value: {
        id: requestPhotoId,
        purpose: "request_photo",
        content_type: "image/jpeg",
        status: "ready",
        created_at: "2026-12-02T08:30:00Z",
        ready_at: "2026-12-02T08:31:00Z",
      },
    },
  },
};
