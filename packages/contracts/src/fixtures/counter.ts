// The counter's examples (Stage 2, slice 2, part 3): Ben reviews and reserves Boutique A's
// reconfirmed offer (version 2, 165 000 F CFA) at 10:30 on 2 December, collects it at 09:15 the next
// day, pays at the counter and reviews it at noon. The other outcomes (a cancellation, an expiry) are
// another reservation of his, `res_tv43_b`, so each id keeps one timeline. Boutique A reads the
// reservation and the purchase by reference only, never Ben's name, phone or budget (T8, T13; FQ48),
// and his review without its time (FQ44). The pickup code is synthetic, all zeros, and appears in
// `getPickupCode`'s example alone (T13, T60). The storefront's examples are with
// `getStorefrontPreview`'s in examples.ts, from the same projection (T9).
import { ecranorCard } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { branches, hours } from "./world.ts";

const REVIEWING = "2026-12-02T10:29:00Z";
const RESERVED = "2026-12-02T10:30:00Z";
const READ = "2026-12-02T10:31:00Z";
const DEADLINE = "2026-12-03T10:30:00Z";
const COUNTER = "2026-12-03T09:10:00Z";
const HANDED_OVER = "2026-12-03T09:15:00Z";
const REVIEWED = "2026-12-03T12:00:00Z";

const product = { variant: ecranorCard, catalog_version: 1, condition: "new", alternative: false };
const pickup = { address: "Adresse fictive, Gounghin", landmark: "Repère fictif", hours };
const fees = [{ label: "Installation", amount_xof: 5_000 }];
const reservationId = "res_tv43_a";
const purchaseId = "pur_tv43_a";
const reference = "K7QM-4TXD";

const reserved = {
  id: reservationId,
  reference,
  state: "reserved",
  branch: branches.boutiqueAGounghin,
  product,
  quantity: 1,
  total_xof: 165_000,
  amount_due_xof: 165_000,
  deadline: DEADLINE,
  on_hold: false,
  stock_exception: false,
  purchase_id: purchaseId,
  created_at: RESERVED,
};
const reservationAt = (now: string) => ({
  ...reserved,
  version: 1,
  intent_id: "int_tv43_a",
  offer_id: "off_tv43_boutique_a",
  offer_version: 2,
  unit_price_xof: 160_000,
  fees,
  pickup,
  branch_standing: "active",
  storefront_id: "bq_3Hd8Kw6Pz1",
  thread_id: "thr_tv43_boutique_a",
  server_time: now,
});
const reservationSummary = {
  id: reservationId,
  reference,
  state: "reserved",
  branch: branches.boutiqueAGounghin,
  title: ecranorCard.title,
  product,
  quantity: 1,
  amount_due_xof: 165_000,
  deadline: DEADLINE,
  on_hold: false,
  stock_exception: false,
};
// Another reservation of Ben's, for the outcomes that exclude collecting it.
const otherAt = (now: string) => ({
  ...reservationAt(now),
  id: "res_tv43_b",
  reference: "P3VN-8JRC",
  purchase_id: "pur_tv43_b",
  created_at: "2026-11-30T15:00:00Z",
  deadline: "2026-12-01T15:00:00Z",
});

const receipt = {
  product,
  quantity: 1,
  branch: branches.boutiqueAGounghin,
  warranty_months: 12,
  fees,
  total_xof: 165_000,
  paid_at_counter_xof: 165_000,
  paid_online_xof: 0,
  outstanding_xof: 0,
  counter_receipt_reference: "F-0412",
  handed_over_at: HANDED_OVER,
};
const purchaseTerms = (now: string) => ({
  id: purchaseId,
  reference,
  state: "ready",
  branch: branches.boutiqueAGounghin,
  product,
  quantity: 1,
  amount_due_xof: 165_000,
  on_hold: false,
  reservation_id: reservationId,
  deadline: DEADLINE,
  server_time: now,
});
const collected = (now: string) => ({
  ...purchaseTerms(now),
  state: "collected",
  amount_due_xof: 0,
  receipt,
});
const handedOver = { ...collected(HANDED_OVER), handed_over_by: "cashier" };

const ratings = { price_compliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 };
const publicReview = {
  id: "rev_tv43_a",
  ...ratings,
  text: "Téléviseur conforme, l’installation a pris dix minutes.",
  purchase_month: "2026-12",
};
const response = { text: "Merci pour votre achat et à bientôt.", responded_at: "2026-12-03T14:00:00Z" };
const myReview = { ...publicReview, hidden: false, created_at: REVIEWED };
const branchReview = { ...publicReview, branch: branches.boutiqueAGounghin, hidden: false, reported: false };

export const COUNTER_EXAMPLES: Record<string, Examples> = {
  previewReservation: {
    review: {
      summary: "Before reserving: 165 000 F CFA to pay at pickup, until 3 December at 10:29",
      value: {
        branch: branches.boutiqueAGounghin,
        product,
        quantity: 1,
        total_xof: 165_000,
        amount_due_xof: 165_000,
        deadline: "2026-12-03T10:29:00Z",
        pickup,
        server_time: REVIEWING,
      },
    },
  },
  createReservation: {
    reserved: {
      summary: "Ben reserves Boutique A's reconfirmed offer: 165 000 F CFA to pay at pickup",
      value: reservationAt(RESERVED),
    },
  },
  getReservation: {
    reserved: { summary: "Reserved until 3 December at 10:30, to pay at the counter", value: reservationAt(READ) },
    suspended: {
      summary: "Its branch suspended since: still collectable until the deadline (FQ46)",
      value: { ...reservationAt(READ), branch_standing: "suspended" },
    },
    stock_exception: {
      summary: "The branch's line has fewer units than it promised: still collectable at its terms",
      value: { ...reservationAt(READ), stock_exception: true },
    },
    expired: {
      summary: "Another reservation, read after its deadline: expired at this read, its unit free again",
      value: { ...otherAt("2026-12-01T15:20:00Z"), state: "expired" },
    },
  },
  listMyReservations: {
    due: { summary: "À retirer: one reservation", value: { items: [reservationSummary], server_time: READ } },
    history: {
      summary: "The history: one collected, one that expired at its deadline",
      value: {
        items: [
          { ...reservationSummary, state: "collected", amount_due_xof: 0, ended_at: HANDED_OVER },
          {
            ...reservationSummary,
            id: "res_tv43_b",
            reference: "P3VN-8JRC",
            state: "expired",
            deadline: "2026-12-01T15:00:00Z",
            ended_at: "2026-12-01T15:00:00Z",
          },
        ],
        server_time: "2026-12-03T09:16:00Z",
      },
    },
    none: { summary: "No reservation yet", value: { items: [], server_time: READ } },
  },
  cancelReservation: {
    cancelled: {
      summary: "Another reservation, cancelled by Ben: its unit is free again and the request active",
      value: { ...otherAt("2026-12-01T09:00:00Z"), state: "cancelled", version: 2 },
    },
  },
  getPickupCode: {
    shown: {
      summary: "The code, for Ben alone (synthetic)",
      value: { reservation_id: reservationId, code: "000000", expires_at: DEADLINE, server_time: COUNTER },
    },
  },
  reissuePickupCode: {
    reissued: {
      summary: "A new code: the old one no longer works; read it with getPickupCode",
      value: {
        reservation_id: reservationId,
        reissued_at: "2026-12-03T08:50:00Z",
        server_time: "2026-12-03T08:50:00Z",
      },
    },
  },
  listBranchReservations: {
    due: {
      summary: "Boutique A's reservations, by reference: no name, phone or code",
      value: { items: [reserved], server_time: COUNTER },
    },
  },
  listBranchPurchases: {
    ready: {
      summary: "Boutique A's board: one purchase ready",
      value: {
        items: [
          {
            id: purchaseId,
            reference,
            state: "ready",
            title: ecranorCard.title,
            product,
            quantity: 1,
            amount_due_xof: 165_000,
            on_hold: false,
            deadline: DEADLINE,
          },
        ],
        server_time: COUNTER,
      },
    },
    not_found: { summary: "A reference from another branch lists nothing", value: { items: [], server_time: COUNTER } },
  },
  getBranchPurchase: {
    ready: { summary: "To hand over: 165 000 F CFA to collect", value: purchaseTerms(COUNTER) },
    collected: { summary: "Already handed over, with its receipt", value: handedOver },
    on_hold: {
      summary: "A case holds it: nothing is handed over",
      value: { ...purchaseTerms(COUNTER), on_hold: true },
    },
  },
  redeemPurchase: {
    handed_over: { summary: "Handed over once: the receipt", value: handedOver },
  },
  getPurchase: {
    ready: {
      summary: "Ready to collect",
      value: { ...purchaseTerms(COUNTER), reviewable: false },
    },
    collected: {
      summary: "Collected, with its receipt, not yet reviewed",
      value: { ...collected("2026-12-03T09:16:00Z"), reviewable: true },
    },
    reviewed: {
      summary: "Reviewed, with Boutique A's response",
      value: { ...collected("2026-12-03T14:05:00Z"), review: { ...myReview, response }, reviewable: false },
    },
  },
  listMyPurchases: {
    mine: {
      summary: "Ben's purchases",
      value: {
        items: [
          {
            id: purchaseId,
            reference,
            state: "collected",
            branch: branches.boutiqueAGounghin,
            title: ecranorCard.title,
            total_xof: 165_000,
            handed_over_at: HANDED_OVER,
            on_hold: false,
            reviewable: true,
          },
        ],
        server_time: "2026-12-03T09:16:00Z",
      },
    },
  },
  getBranchDashboard: {
    owner: {
      summary: "Boutique A's owner: every count",
      value: {
        branch: branches.boutiqueAGounghin,
        pickups_due: 1,
        on_hold: 0,
        stock_exceptions: 0,
        unanswered_leads: 2,
        offers_to_reconfirm: 0,
        server_time: COUNTER,
      },
    },
    prices: {
      summary: "Boutique A's owner, with two prices whose 24 hours have passed and one asked for (Stage 3)",
      value: {
        branch: branches.boutiqueAGounghin,
        pickups_due: 1,
        on_hold: 0,
        stock_exceptions: 0,
        unanswered_leads: 2,
        offers_to_reconfirm: 0,
        prices_to_confirm: 2,
        price_inquiries: 1,
        server_time: COUNTER,
      },
    },
    cashier: {
      summary: "A cashier: the counter's counts only",
      value: { branch: branches.boutiqueAGounghin, pickups_due: 1, on_hold: 0, server_time: COUNTER },
    },
  },
  createReview: { reviewed: { summary: "Ben's review, without his name", value: myReview } },
  listBranchReviews: {
    all: {
      summary: "Boutique A's reviews: no author, no time but the month",
      value: { items: [branchReview], server_time: "2026-12-03T13:00:00Z" },
    },
  },
  respondToReview: { responded: { summary: "Boutique A's one response", value: { ...branchReview, response } } },
  reportReview: {
    reported: { summary: "Reported to Studio", value: { id: "rep_mock_2", received_at: "2026-12-03T14:10:00Z" } },
  },
  listStorefrontReviews: {
    one: {
      summary: "One verified purchase, with the branch's response",
      value: { summary: { reviews: 1, ...ratings }, items: [{ ...publicReview, response }] },
    },
    several: {
      summary: "Three reviews, averaged to one decimal; the first page of one, read with limit=1",
      value: {
        summary: { reviews: 3, price_compliance: 4.7, accuracy: 4.3, availability: 4, service: 5, collection: 4.3 },
        items: [{ ...publicReview, response }],
        next_cursor: "cur_mock_reviews_2",
      },
    },
    none: { summary: "No review yet", value: { summary: { reviews: 0 }, items: [] } },
  },
};
