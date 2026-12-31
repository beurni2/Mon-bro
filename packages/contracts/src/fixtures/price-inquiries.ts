// Demander le prix, alerts, favourites, savings and Studio's checks as the mock serves them (B12, B25 to
// B27, M09, S05): Thursday 3 December 2026 in Ouagadougou. Nobody has confirmed the 25 kg rice again;
// Debby asks for its price at 10 h, Ben at 10:12; Maison Awa answers Debby alone at 10:30, 13 800 F CFA;
// Alimentation Wend confirms 14 300 F CFA for everyone at 11 h; Debby reserves at the private answer at
// 11:15 and collects at 16 h. Everything is synthetic (T60), and no pack has a photograph (FQ19).
import type { Examples } from "./examples.ts";
import { alimentationWend, briseCard, comptoirDuRiz, farineCard, huileCard, maisonAwa, rizCard } from "./prices.ts";
import { awaFollowed, shopsFollowed } from "./shops.ts";
import { branches, hours, zones } from "./world.ts";

const day = (hour: string) => `2026-12-03T${hour}:00Z`;
const next = (hour: string) => `2026-12-04T${hour}:00Z`;

const chosen = [zones.gounghin, zones.pissy];

// The rice Debby asks for.
const asked = { variant: rizCard, asked_at: day("10:00"), expires_at: next("10:00") };
const waiting = {
  id: "inq_debby_riz_25kg",
  ...asked,
  state: "open",
  answered: false,
  zones: chosen,
  answers: [],
  shops: 0,
};
export const answerOfAwa = {
  id: "ans_maison_awa_riz_25kg",
  version: 1,
  shop: maisonAwa,
  amount_xof: 13_800,
  answered_at: day("10:30"),
  expires_at: next("10:30"),
  reservable: true,
};
const answerOfComptoir = {
  ...answerOfAwa,
  id: "ans_comptoir_du_riz_riz_25kg",
  shop: comptoirDuRiz,
  amount_xof: 14_100,
  answered_at: day("10:50"),
  expires_at: next("10:50"),
  reservable: false,
};
export const publishedByWend = {
  id: "prq_alimentation_wend_riz_25kg",
  version: 5,
  shop: alimentationWend,
  amount_xof: 14_300,
  confirmed_at: day("11:00"),
  expires_at: next("11:00"),
  reservable: true,
};
const answered = { ...waiting, answered: true, answers: [answerOfAwa] };

const summary = (from: { id: string; variant: object; state: string; asked_at: string; expires_at: string }) => ({
  id: from.id,
  variant: from.variant,
  state: from.state,
  asked_at: from.asked_at,
  expires_at: from.expires_at,
  zones: chosen,
  shops: 0,
});

// Maison Awa's side: its own line for the rice, yesterday's price past its 24 hours.
const lineOfAwa = {
  variant: rizCard,
  version: 2,
  availability: "in_stock",
  amount_xof: 14_500,
  confirmed_at: "2026-12-02T09:05:00Z",
  expires_at: "2026-12-03T09:05:00Z",
  current: false,
  not_current_reason: "expired",
};
const givenByAwa = {
  id: answerOfAwa.id,
  version: 1,
  state: "held",
  amount_xof: 13_800,
  answered_at: answerOfAwa.answered_at,
  expires_at: answerOfAwa.expires_at,
};
const debby = { inquiry_id: waiting.id, asked_at: asked.asked_at, expires_at: asked.expires_at };
const ben = { inquiry_id: "inq_ben_riz_25kg", asked_at: day("10:12"), expires_at: next("10:12") };

export const PRICE_INQUIRY_EXAMPLES: Record<string, Examples> = {
  countPriceInquiryShops: {
    four: {
      summary: "Four shops of Gounghin and Pissy would be asked",
      value: { shops: 4, server_time: day("10:00") },
    },
    none: {
      summary: "No shop of these zones sells it: asking would reach nobody",
      value: { shops: 0, server_time: day("10:00") },
    },
  },
  createPriceInquiry: {
    asked: {
      summary: "Debby asks for the 25 kg rice, until 4 December at 10 h (B12 / Envoyée)",
      value: { ...waiting, server_time: day("10:00") },
    },
    again: {
      summary: "Pressed again at 10:20: the same request, its time unchanged (A07)",
      value: { ...waiting, server_time: day("10:20") },
    },
  },
  listMyPriceInquiries: {
    several: {
      summary: "One answered, one waiting, one that nobody answered (B08 / Prix demandés)",
      value: {
        items: [
          { ...summary(answered), answered: true, answers: 1, answers_until: answerOfAwa.expires_at },
          {
            id: "inq_debby_brise_25kg",
            variant: briseCard,
            state: "open",
            asked_at: day("09:40"),
            expires_at: next("09:40"),
            answered: false,
            zones: chosen,
            shops: 0,
            answers: 0,
          },
          {
            id: "inq_debby_farine_50kg",
            variant: farineCard,
            state: "expired",
            asked_at: "2026-12-01T10:00:00Z",
            expires_at: "2026-12-02T10:00:00Z",
            answered: false,
            zones: chosen,
            shops: 0,
            answers: 0,
          },
        ],
        answers: 1,
        answers_until: answerOfAwa.expires_at,
        server_time: day("10:35"),
      },
    },
    published: {
      summary: "Ben's: no private answer, but a price a shop has confirmed for everyone since",
      value: {
        items: [
          {
            id: ben.inquiry_id,
            variant: rizCard,
            state: "open",
            asked_at: ben.asked_at,
            expires_at: ben.expires_at,
            answered: false,
            zones: chosen,
            shops: 1,
            counted_until: publishedByWend.expires_at,
            answers: 0,
          },
        ],
        answers: 0,
        server_time: day("11:05"),
      },
    },
    first_page: {
      summary: "One pack a page: the total counts the next page's answer too, the first to end",
      value: {
        items: [{ ...summary(answered), answered: true, answers: 2, answers_until: answerOfAwa.expires_at }],
        answers: 3,
        answers_until: next("10:05"),
        next_cursor: answered.id,
        server_time: day("10:55"),
      },
    },
    none: { summary: "No price asked for", value: { items: [], answers: 0, server_time: day("10:00") } },
  },
  getPriceInquiry: {
    answered: {
      summary: "Maison Awa's private answer: 13 800 F CFA, for Debby alone (B12 / Réponse privée)",
      value: { ...answered, server_time: day("10:35") },
    },
    waiting: { summary: "Waiting for the shops", value: { ...waiting, server_time: day("10:20") } },
    two_answers: {
      summary: "Two private answers, the cheapest first",
      value: { ...answered, answers: [answerOfAwa, answerOfComptoir], server_time: day("10:55") },
    },
    published: {
      summary: "Beside the private answer, a price Alimentation Wend confirmed for everyone at 11 h, kept apart",
      value: {
        ...answered,
        shops: 1,
        lowest: publishedByWend,
        counted_until: publishedByWend.expires_at,
        server_time: day("11:05"),
      },
    },
    unanswered: {
      summary: "Its 24 hours passed without an answer",
      value: { ...waiting, state: "expired", server_time: next("10:00") },
    },
    not_followed: {
      summary: "Le Prix du Jour no longer follows the pack: the answer given still holds for its time",
      value: {
        ...answered,
        state: "not_followed",
        answers: [{ ...answerOfAwa, reservable: false }],
        server_time: day("12:00"),
      },
    },
  },
  listBranchPriceInquiries: {
    two_clients: {
      summary: "Maison Awa · Gounghin: two buyers ask for the 25 kg rice, one row (M09; A07)",
      value: {
        branch: branches.maisonAwaGounghin,
        items: [{ variant: rizCard, waiting: 2, askers: [debby, ben], asker_count: 2, price: lineOfAwa }],
        server_time: day("10:25"),
      },
    },
    one_answered: {
      summary: "The first answered, the second still waiting",
      value: {
        branch: branches.maisonAwaGounghin,
        items: [
          {
            variant: rizCard,
            waiting: 1,
            askers: [ben, { ...debby, answer: givenByAwa }],
            asker_count: 2,
            price: lineOfAwa,
          },
        ],
        server_time: day("10:31"),
      },
    },
    taken_back: {
      summary: "The only answer taken back: its buyer waits again",
      value: {
        branch: branches.maisonAwaGounghin,
        items: [
          {
            variant: rizCard,
            waiting: 1,
            askers: [{ ...debby, answer: { ...givenByAwa, version: 2, state: "withdrawn" } }],
            asker_count: 1,
            price: lineOfAwa,
          },
        ],
        server_time: day("10:33"),
      },
    },
    none: {
      summary: "Nobody asks",
      value: { branch: branches.maisonAwaGounghin, items: [], server_time: day("09:00") },
    },
  },
  answerPriceInquiry: {
    answered: {
      summary: "13 800 F CFA for this buyer, until 4 December at 10:30 (M09 / Réponse envoyée)",
      value: { answer: givenByAwa, server_time: day("10:30") },
    },
    again: {
      summary: "Answered again at 13 500 F CFA, at a new version",
      value: {
        answer: { ...givenByAwa, version: 2, amount_xof: 13_500, answered_at: day("10:40"), expires_at: next("10:40") },
        server_time: day("10:40"),
      },
    },
  },
  withdrawPriceAnswer: {
    withdrawn: {
      summary: "Taken back: the buyer no longer reads it",
      value: { answer: { ...givenByAwa, version: 2, state: "withdrawn" }, server_time: day("10:33") },
    },
  },
};

// What Debby keeps (B25, B26, B27).

const rizAlert = {
  id: "alr_debby_riz_25kg",
  version: 1,
  variant: rizCard,
  target_xof: 13_500,
  zones: chosen,
  state: "active",
  expires_at: "2027-01-01T10:00:00Z",
};
const huileAlert = { ...rizAlert, id: "alr_debby_huile_5l", variant: huileCard, target_xof: 5_000 };
const atTarget = {
  ...publishedByWend,
  id: "prq_comptoir_du_riz_riz_25kg",
  version: 9,
  shop: comptoirDuRiz,
  amount_xof: 13_500,
  confirmed_at: next("09:00"),
  expires_at: "2026-12-05T09:00:00Z",
};
const CREATED = "2026-12-02T10:00:00Z";
const packKept = {
  type: "pack",
  id: "fav_debby_riz_25kg",
  saved_at: day("11:04"),
  variant: rizCard,
  followed: true,
  shops: 1,
  lowest: publishedByWend,
  counted_until: publishedByWend.expires_at,
};
const riceBought = {
  variant: rizCard,
  catalog_version: 1,
  condition: "new",
  alternative: false,
};

export const SAVED_EXAMPLES: Record<string, Examples> = {
  listMyPriceAlerts: {
    reached: {
      summary: "One reached this morning, one still watching (B25 / Prix cible atteint)",
      value: { items: [{ ...rizAlert, reached: atTarget }, huileAlert], limit: 10, server_time: next("09:30") },
    },
    states: {
      summary: "Paused, expired, and a pack no longer followed",
      value: {
        items: [
          { ...rizAlert, version: 2, state: "paused" },
          { ...huileAlert, state: "expired", expires_at: "2026-12-01T10:00:00Z" },
          { ...huileAlert, id: "alr_debby_brise_25kg", variant: briseCard, target_xof: 16_000, state: "not_followed" },
        ],
        limit: 10,
        server_time: day("10:00"),
      },
    },
    none: { summary: "No alert", value: { items: [], limit: 10, server_time: CREATED } },
  },
  createPriceAlert: {
    created: {
      summary: "13 500 F CFA for the 25 kg rice, for 30 days",
      value: { alert: rizAlert, server_time: CREATED },
    },
  },
  updatePriceAlert: {
    paused: {
      summary: "Paused",
      value: { alert: { ...rizAlert, version: 2, state: "paused" }, server_time: day("10:00") },
    },
    renewed: {
      summary: "Renewed for 30 days",
      value: {
        alert: { ...rizAlert, version: 3, expires_at: "2027-01-30T10:00:00Z" },
        server_time: "2026-12-31T10:00:00Z",
      },
    },
  },
  listMyFavourites: {
    several: {
      summary: "A pack with a price, a shop, and a pack without one (B26)",
      value: {
        items: [
          packKept,
          awaFollowed,
          {
            type: "pack",
            id: "fav_debby_farine_50kg",
            saved_at: "2026-12-02T09:40:00Z",
            variant: farineCard,
            followed: true,
            shops: 0,
          },
        ],
        server_time: day("11:05"),
      },
    },
    changed: {
      summary: "A pack no longer followed, and a shop closed for now",
      value: {
        items: [
          { type: "pack", id: packKept.id, saved_at: packKept.saved_at, variant: rizCard, followed: false, shops: 0 },
          { ...awaFollowed, standing: "closed" },
        ],
        server_time: day("11:05"),
      },
    },
    shops: {
      summary: "With `type=shop`: the shops followed, one of them closed for now (ADR-099)",
      value: { items: shopsFollowed, server_time: "2026-12-03T10:00:00Z" },
    },
    none: { summary: "Nothing kept", value: { items: [], server_time: CREATED } },
  },
  saveFavourite: {
    pack: { summary: "The 25 kg rice kept", value: { favourite: packKept, server_time: day("11:04") } },
    shop: { summary: "Maison Awa kept", value: { favourite: awaFollowed, server_time: awaFollowed.saved_at } },
  },
  getMySavings: {
    one_proved: {
      summary: "500 F CFA proved on the rice; the fan has no reference that day (B27)",
      value: {
        total_xof: 500,
        items: [
          {
            purchase_id: "pur_debby_riz_25kg",
            product: riceBought,
            quantity: 1,
            branch: branches.maisonAwaGounghin,
            paid_xof: 13_800,
            collected_at: day("16:00"),
            reference: {
              shop: alimentationWend,
              amount_xof: 14_300,
              total_xof: 14_300,
              confirmed_at: day("11:00"),
            },
            saved_xof: 500,
          },
          {
            purchase_id: "pur_debby_ventilateur",
            product: {
              variant: {
                id: "var_ventilateur_table",
                title: "Ventilateur de table",
                generic: true,
                pack: { count: 1 },
                attributes: [],
              },
              catalog_version: 1,
              condition: "new",
              alternative: false,
            },
            quantity: 1,
            branch: branches.wendElectroniquePissy,
            paid_xof: 22_000,
            collected_at: "2026-11-28T15:00:00Z",
          },
        ],
        server_time: next("09:30"),
      },
    },
    nothing_saved: {
      summary: "Bought dearer than another shop's price: listed, and nothing saved",
      value: {
        total_xof: 0,
        items: [
          {
            purchase_id: "pur_debby_riz_25kg",
            product: riceBought,
            quantity: 1,
            branch: branches.maisonAwaGounghin,
            paid_xof: 14_500,
            collected_at: day("16:00"),
            reference: {
              shop: alimentationWend,
              amount_xof: 14_300,
              total_xof: 14_300,
              confirmed_at: day("11:00"),
            },
            saved_xof: 0,
          },
        ],
        server_time: next("09:30"),
      },
    },
    corrected: {
      summary: "A part of what was paid for the rice given back since, its product returned: it saved nothing (A13)",
      value: {
        total_xof: 0,
        items: [
          {
            purchase_id: "pur_debby_riz_25kg",
            product: riceBought,
            quantity: 1,
            branch: branches.maisonAwaGounghin,
            paid_xof: 13_800,
            collected_at: day("16:00"),
            reference: {
              shop: alimentationWend,
              amount_xof: 14_300,
              total_xof: 14_300,
              confirmed_at: day("11:00"),
            },
            saved_xof: 0,
            refunded_xof: 1_000,
            corrected_at: next("08:15"),
          },
        ],
        server_time: next("09:30"),
      },
    },
    given_back: {
      summary: "All that was paid for the rice given back since: it stays in the list, and saved nothing (A13)",
      value: {
        total_xof: 0,
        items: [
          {
            purchase_id: "pur_debby_riz_25kg",
            product: riceBought,
            quantity: 1,
            branch: branches.maisonAwaGounghin,
            paid_xof: 13_800,
            collected_at: day("16:00"),
            reference: {
              shop: alimentationWend,
              amount_xof: 14_300,
              total_xof: 14_300,
              confirmed_at: day("11:00"),
            },
            saved_xof: 0,
            refunded_xof: 13_800,
            corrected_at: next("08:15"),
          },
        ],
        server_time: next("09:30"),
      },
    },
    none: {
      summary: "No purchase collected yet",
      value: { total_xof: 0, items: [], server_time: CREATED },
    },
  },
};

// Studio's checks (S05 / Prix du Jour).

const drawn = {
  id: "chk_wend_riz_25kg",
  variant: rizCard,
  shop: { branch_id: branches.alimentationWendPissy.id, name: alimentationWend.name, zone: alimentationWend.zone },
  amount_xof: 14_300,
  confirmed_at: day("11:00"),
  expires_at: next("11:00"),
};
const awa = {
  ...drawn,
  id: "chk_maison_awa_huile_5l",
  variant: huileCard,
  shop: { branch_id: branches.maisonAwaGounghin.id, name: maisonAwa.name, zone: maisonAwa.zone },
  amount_xof: 5_700,
  confirmed_at: day("09:20"),
  expires_at: next("09:20"),
};
const operator = { user_id: "usr_studio_admin", display_name: "Studio" };
const place = { address: "Adresse fictive, Pissy", landmark: "Repère fictif", hours };
const toCheck = { ...drawn, place, current: true };
const figure = { honoured: 17, different_amount: 3, unavailable: 2 };

/** Prices cut by more than half (S05 / Baisses de prix). */
const forgotten = {
  id: "prc_wend_riz_25kg",
  version: 9,
  variant: rizCard,
  shop: drawn.shop,
  before_xof: 14_300,
  amount_xof: 1_430,
  lowered_at: day("11:00"),
  expires_at: next("11:00"),
};
const clearance = {
  id: "prc_maison_awa_huile_5l",
  version: 4,
  variant: huileCard,
  shop: awa.shop,
  before_xof: 5_700,
  amount_xof: 2_500,
  lowered_at: day("09:20"),
  expires_at: next("09:20"),
};

export const STUDIO_PRICE_EXAMPLES: Record<string, Examples> = {
  listStudioPriceChecks: {
    to_check: {
      summary: "Two prices to check today, and the last 30 days: 17 honoured of 20, 2 products not there",
      value: { items: [awa, drawn], ...figure, server_time: day("12:00") },
    },
    checked: {
      summary: "The prices checked, the last first",
      value: {
        items: [
          { ...drawn, outcome: "honoured", recorded_at: day("15:10") },
          { ...awa, outcome: "different_amount", recorded_at: day("14:20") },
        ],
        honoured: 18,
        different_amount: 4,
        unavailable: 2,
        server_time: day("16:00"),
      },
    },
    none: {
      summary: "Nothing to check today",
      value: { items: [], honoured: 0, different_amount: 0, unavailable: 0, server_time: day("08:00") },
    },
  },
  getStudioPriceCheck: {
    to_check: { summary: "Where to go, and the price confirmed", value: { ...toCheck, server_time: day("12:00") } },
    moved: {
      summary: "The shop changed its price since: a visit made before can still be recorded",
      value: { ...toCheck, current: false, server_time: day("16:00") },
    },
  },
  recordStudioPriceCheck: {
    honoured: {
      summary: "The price asked at the counter was the one confirmed",
      value: {
        ...toCheck,
        result: { outcome: "honoured", price_withdrawn: false, by: operator, recorded_at: day("15:10") },
        server_time: day("15:10"),
      },
    },
    withdrawn: {
      summary: "Another amount was asked: the price left Le Prix du Jour",
      value: {
        ...toCheck,
        current: false,
        result: {
          outcome: "different_amount",
          note: "14 800 F demandés à la caisse, prix affiché en rayon à 14 800 F.",
          price_withdrawn: true,
          by: operator,
          recorded_at: day("15:10"),
        },
        server_time: day("15:10"),
      },
    },
    held: {
      summary: "Kept, and nothing to take down: the shop had changed its price since",
      value: {
        ...toCheck,
        current: false,
        result: { outcome: "different_amount", price_withdrawn: false, by: operator, recorded_at: day("16:00") },
        server_time: day("16:00"),
      },
    },
  },
  listStudioPriceDrops: {
    to_look_at: {
      summary: "Two prices cut by more than half: a zero forgotten, and a real clearance",
      value: { items: [forgotten, clearance], server_time: day("12:00") },
    },
    none: { summary: "Nothing to look at", value: { items: [], server_time: day("08:00") } },
  },
  showStudioPriceDrop: {
    shown: { summary: "The clearance, shown to the shop's followers", value: clearance },
  },
};
