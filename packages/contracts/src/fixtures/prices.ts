// Le Prix du Jour as the mock serves it (B10, B11, M08; the ux renders of B11 and M08): Wednesday
// 2 December 2026 at 9:10 in Ouagadougou, the rice's three shops, and Alimentation Wend's own list. Everything is synthetic (T60), and a pack has photographs in the example `photos` alone (FQ19).
import { exactImage } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { branches, zones } from "./world.ts";

const READ = "2026-12-02T09:10:00Z";
const CONFIRMED = "2026-12-02T08:40:00Z";
const UNTIL = "2026-12-03T08:40:00Z";

export const rizCard = {
  id: "var_riz_parfume_marque_du_marche_25kg",
  title: "Riz parfumé Marque du Marché · sac de 25 kg",
  brand: "Marque du Marché",
  grade: "parfumé",
  generic: false,
  pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
  attributes: [],
};
export const riz10Card = {
  ...rizCard,
  id: "var_riz_parfume_marque_du_marche_10kg",
  title: "Riz parfumé Marque du Marché · sac de 10 kg",
  pack: { count: 1, size: { value: 10, unit: "kg" }, container: "sac" },
};
export const huileCard = {
  id: "var_huile_vegetale_5l",
  title: "Huile végétale · 5 L",
  generic: true,
  pack: { count: 1, size: { value: 5, unit: "l" }, container: "bidon" },
  attributes: [],
};

export const briseCard = {
  id: "var_riz_brise_25kg",
  title: "Riz brisé · sac de 25 kg",
  grade: "brisé",
  generic: true,
  pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
  attributes: [],
};

/** The broken rice's photographs, its main one first (ADR-084). */
const brisePhotos = [
  exactImage("img_riz_brise_25kg", "Sac de riz brisé de 25 kg, vu de face"),
  exactImage("img_riz_brise_25kg_dos", "Sac de riz brisé de 25 kg, vu de dos"),
];

export const farineCard = {
  id: "var_farine_ble_50kg",
  title: "Farine de blé · sac de 50 kg",
  generic: true,
  pack: { count: 1, size: { value: 50, unit: "kg" }, container: "sac" },
  attributes: [],
};

export const alimentationWend = { public_id: "bq_3Wd8Pq1Hs6", name: "Alimentation Wend", zone: zones.pissy };
export const maisonAwa = { public_id: "bq_7Rk2Lm9Xa4", name: "Maison Awa", zone: zones.gounghin };
export const comptoirDuRiz = { public_id: "bq_6Cr2Zn5Lf8", name: "Comptoir du riz", zone: zones.pissy };

export const rizWend = {
  id: "prq_alimentation_wend_riz_25kg",
  version: 4,
  shop: alimentationWend,
  amount_xof: 14_000,
  confirmed_at: CONFIRMED,
  expires_at: UNTIL,
  reservable: true,
};
const rizAwa = {
  id: "prq_maison_awa_riz_25kg",
  version: 2,
  shop: maisonAwa,
  amount_xof: 14_500,
  confirmed_at: "2026-12-02T09:05:00Z",
  expires_at: "2026-12-03T09:05:00Z",
  reservable: false,
};
export const rizComptoir = {
  id: "prq_comptoir_du_riz_riz_25kg",
  version: 7,
  shop: comptoirDuRiz,
  amount_xof: 15_000,
  confirmed_at: "2026-12-02T08:55:00Z",
  expires_at: "2026-12-03T08:55:00Z",
  reservable: false,
};
/** A photo a shop took of its product (ADR-104), as buyers find it beside its price: its public copies alone. */
const shopPhoto = (key: string, width: number, height: number) => ({
  url: `https://media.example.invalid/public/product/${key}/1.jpg`,
  small_url: `https://media.example.invalid/public/product/${key}/2.jpg`,
  width,
  height,
});
/** Alimentation Wend's own words on its rice (ADR-092): a note, and fourteen seconds recorded. */
export const wendDetails = {
  id: "sdt_alimentation_wend_riz_25kg",
  note: "Riz de cette année, sac bien fermé. On peut le mettre sur ta moto.",
  voice: { seconds: 14 },
};
const huileWend = {
  id: "prq_alimentation_wend_huile_5l",
  version: 3,
  shop: alimentationWend,
  amount_xof: 5_500,
  confirmed_at: CONFIRMED,
  expires_at: UNTIL,
  reservable: false,
};
const huileAwa = {
  ...rizAwa,
  id: "prq_maison_awa_huile_5l",
  version: 6,
  amount_xof: 5_750,
};
const briseComptoir = {
  ...rizComptoir,
  id: "prq_comptoir_du_riz_brise_25kg",
  version: 1,
  amount_xof: 16_500,
};
const range = (lowest_xof: number, highest_xof: number) => ({ lowest_xof, highest_xof });
/** Maison Awa's own page (W03, B31): the same prices, under the same ids, as in the comparison (FQ51). */
const onItsPage = ({ id, amount_xof, confirmed_at, expires_at }: typeof rizAwa, variant: object) => ({
  id,
  variant,
  amount_xof,
  confirmed_at,
  expires_at,
});
/** Confirmed together, so by title. */
export const storefrontPrices = [onItsPage(huileAwa, huileCard), onItsPage(rizAwa, rizCard)];
export const storefrontPricesUntil = rizAwa.expires_at;
export const PRICES_READ = READ;

// Alimentation Wend's list on the morning of 2 December, before and after it confirms its two prices.
const before = "2026-12-02T08:39:00Z";
const yesterday = {
  availability: "in_stock",
  confirmed_at: "2026-12-01T08:30:00Z",
  expires_at: "2026-12-02T08:30:00Z",
};
const today = { availability: "in_stock", confirmed_at: CONFIRMED, expires_at: UNTIL };
const expired = { ...yesterday, current: false, not_current_reason: "expired" };
const huileLine = { variant: huileCard, version: 3, amount_xof: 5_500, ...today, current: true };
const rizLine = { variant: rizCard, version: 4, amount_xof: 14_000, ...today, current: true };
const riz10Line = { variant: riz10Card, version: 0, current: false, not_current_reason: "never_priced" };
const wend = branches.alimentationWendPissy;

/** A price for one, as Trouve-moi ça lists it (ADR-094). */
const listed = <Price extends { readonly amount_xof: number }>(variant: object, price: Price) => ({
  variant,
  price,
  total_xof: price.amount_xof,
});
/** The rice as a search's cards name it: a family, or one of its bags. */
const rizFamily = { id: "fam_riz_parfume", title: "Riz parfumé" };
const briseFamily = { id: "fam_riz_brise", title: "Riz brisé" };
const rizPublished = { status: "published", version: 1, category_id: "cat_riz", schema_version: 1 };
const rizFamilyEntry = (family: object) => ({
  ...family,
  kind: "family",
  ...rizPublished,
  attributes: [],
  required_attribute_keys: [],
});
const rizEntry = (card: object, family: object = rizFamily) => ({
  ...card,
  kind: "variant",
  ...rizPublished,
  family,
  conditions: ["new"],
});

export const PRICE_EXAMPLES: Record<string, Examples> = {
  searchListedProducts: {
    within: {
      summary: "« riz », 15 000 F CFA at most: three shops list one, a fourth price is above it",
      value: {
        items: [
          listed(rizCard, { ...rizWend, details: wendDetails }),
          listed(rizCard, rizAwa),
          listed(rizCard, rizComptoir),
        ],
        count: 3,
        above: { count: 1, lowest_total_xof: 16_500 },
        in_catalog: true,
        matches: [],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    only_above: {
      summary: "« riz », 12 000 F CFA at most: shops list it, all above that price",
      value: {
        items: [],
        count: 0,
        above: { count: 4, lowest_total_xof: 14_000 },
        in_catalog: true,
        matches: [
          rizFamilyEntry(rizFamily),
          rizEntry(rizCard),
          rizFamilyEntry(briseFamily),
          rizEntry(briseCard, briseFamily),
          rizEntry(riz10Card),
        ],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    several: {
      summary: "Two bags of the 25 kg rice, 29 000 F CFA at most: the total is for both",
      value: {
        items: [
          { ...listed(rizCard, { ...rizWend, details: wendDetails }), total_xof: 28_000 },
          { ...listed(rizCard, rizAwa), total_xof: 29_000 },
        ],
        count: 2,
        above: { count: 1, lowest_total_xof: 30_000 },
        in_catalog: true,
        matches: [],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    not_listed: {
      summary: "The 10 kg rice: the catalog has it, and no shop of these zones says its price now",
      value: { items: [], count: 0, in_catalog: true, matches: [rizEntry(riz10Card)], server_time: READ },
    },
    unknown: {
      summary: "Words the catalog finds nothing for",
      value: { items: [], count: 0, in_catalog: false, matches: [], server_time: READ },
    },
  },
  listDailyProducts: {
    all: {
      summary: "Gounghin and Pissy: three packs with a price, two without",
      value: {
        items: [
          { variant: huileCard, shops: 2, lowest: huileWend, counted_until: UNTIL },
          { variant: briseCard, shops: 1, lowest: briseComptoir, counted_until: briseComptoir.expires_at },
          { variant: rizCard, shops: 3, lowest: rizWend, counted_until: UNTIL },
          { variant: farineCard, shops: 0 },
          { variant: riz10Card, shops: 0 },
        ],
        words_served: true,
        voice_served: true,
        server_time: READ,
      },
    },
    last_instant: {
      summary: "At 08:40:00 the next day: the rice's first price to end isn't its lowest",
      value: {
        items: [
          { variant: huileCard, shops: 1, lowest: huileAwa, counted_until: huileAwa.expires_at },
          { variant: briseCard, shops: 1, lowest: briseComptoir, counted_until: briseComptoir.expires_at },
          { variant: rizCard, shops: 2, lowest: rizAwa, counted_until: rizComptoir.expires_at },
          { variant: farineCard, shops: 0 },
          { variant: riz10Card, shops: 0 },
        ],
        words_served: true,
        voice_served: true,
        server_time: UNTIL,
      },
    },
    without_price: {
      summary: "No shop of these zones confirmed a price in the last 24 hours",
      value: {
        items: [
          { variant: huileCard, shops: 0 },
          { variant: rizCard, shops: 0 },
        ],
        words_served: true,
        voice_served: false,
        server_time: READ,
      },
    },
    nothing: {
      summary: "No followed pack matches",
      value: { items: [], words_served: false, voice_served: false, server_time: READ },
    },
  },
  compareDailyPrices: {
    several: {
      summary: "The 25 kg rice in Gounghin and Pissy: three shops, 14 000 to 15 000 F CFA (B11)",
      value: {
        variant: rizCard,
        variant_version: 1,
        followed: true,
        shops: 3,
        range: range(14_000, 15_000),
        prices: [rizWend, rizAwa, rizComptoir],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    one: {
      summary: "The broken rice: one shop",
      value: {
        variant: briseCard,
        variant_version: 1,
        followed: true,
        shops: 1,
        range: range(16_500, 16_500),
        prices: [briseComptoir],
        counted_until: briseComptoir.expires_at,
        server_time: READ,
      },
    },
    photos: {
      summary: "The broken rice, with two photographs, the first its card's (ADR-084)",
      value: {
        variant: { ...briseCard, image: brisePhotos[0] },
        images: brisePhotos,
        variant_version: 1,
        followed: true,
        shops: 1,
        range: range(16_500, 16_500),
        prices: [briseComptoir],
        counted_until: briseComptoir.expires_at,
        server_time: READ,
      },
    },
    details: {
      summary: "Two of its shops say more of it: one in writing and in its voice, one in its voice alone (ADR-092)",
      value: {
        variant: rizCard,
        variant_version: 1,
        followed: true,
        shops: 3,
        range: range(14_000, 15_000),
        prices: [
          { ...rizWend, details: wendDetails },
          rizAwa,
          { ...rizComptoir, details: { id: "sdt_comptoir_du_riz_riz_25kg", voice: { seconds: 9 } } },
        ],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    own_photos: {
      summary: "Two shops show it themselves: one with two photos and its words, one with a photo alone (ADR-104)",
      value: {
        variant: rizCard,
        variant_version: 1,
        followed: true,
        shops: 3,
        range: range(14_000, 15_000),
        prices: [
          {
            ...rizWend,
            details: {
              ...wendDetails,
              photos: [shopPhoto("ppc_7Kq2Vx", 900, 1200), shopPhoto("ppc_m4Ztc9", 1200, 900)],
            },
          },
          rizAwa,
          {
            ...rizComptoir,
            details: {
              id: "sdt_comptoir_du_riz_riz_25kg_photo",
              photos: [shopPhoto("ppc_Rw81nB", 1200, 1200)],
            },
          },
        ],
        counted_until: rizWend.expires_at,
        server_time: READ,
      },
    },
    none: {
      summary: "The 10 kg rice: no current price in these zones",
      value: { variant: riz10Card, variant_version: 1, followed: true, shops: 0, prices: [], server_time: READ },
    },
    last_instant: {
      summary: "At 08:40:00 the next day Alimentation Wend's price no longer counts: two shops are left (A06)",
      value: {
        variant: rizCard,
        variant_version: 1,
        followed: true,
        shops: 2,
        range: range(14_500, 15_000),
        prices: [rizAwa, rizComptoir],
        counted_until: rizComptoir.expires_at,
        server_time: UNTIL,
      },
    },
    not_followed: {
      summary: "Le Prix du Jour no longer follows this pack",
      value: { variant: rizCard, variant_version: 1, followed: false, shops: 0, prices: [], server_time: READ },
    },
    merged: {
      summary: "A duplicate Studio merged into the 25 kg rice",
      value: {
        variant: { ...rizCard, id: "var_riz_parfume_25kg_doublon", title: "Riz parfumé Marque du Marché · 25 kg" },
        variant_version: 1,
        followed: false,
        merged_into: { id: rizCard.id, title: rizCard.title },
        shops: 0,
        prices: [],
        server_time: READ,
      },
    },
  },
  listBranchPrices: {
    to_confirm: {
      summary: "Alimentation Wend · Pissy, two prices to confirm this morning and a pack never priced (M08)",
      value: {
        branch: wend,
        items: [{ ...huileLine, version: 2, ...expired }, riz10Line, { ...rizLine, version: 3, ...expired }],
        server_time: before,
      },
    },
    reasons: {
      summary: "Each reason a price isn't seen",
      value: {
        branch: wend,
        items: [
          { ...huileLine, current: false, not_current_reason: "product_unavailable" },
          {
            ...riz10Line,
            version: 2,
            amount_xof: 6_000,
            ...today,
            availability: "unavailable",
            not_current_reason: "unavailable",
          },
          {
            ...rizLine,
            version: 5,
            current: false,
            not_current_reason: "withdrawn",
            withdrawal: { reason: "different_amount", withdrawn_at: "2026-12-02T09:00:00Z" },
          },
          {
            ...rizLine,
            variant: {
              ...rizCard,
              id: "var_riz_parfume_marque_du_marche_50kg",
              title: "Riz parfumé Marque du Marché · sac de 50 kg",
            },
            amount_xof: 27_000,
            current: false,
            not_current_reason: "no_free_unit",
          },
        ],
        server_time: READ,
      },
    },
    withdrawn_yesterday: {
      summary: "Withdrawn yesterday afternoon and expired since: the line still says why",
      value: {
        branch: wend,
        items: [
          {
            ...rizLine,
            ...expired,
            version: 5,
            withdrawal: { reason: "unavailable", withdrawn_at: "2026-12-01T16:10:00Z" },
          },
        ],
        server_time: before,
      },
    },
    not_open: {
      summary: "Le Prix du Jour is off there: no price reaches buyers",
      value: { branch: wend, hidden_reason: "prices_off", items: [riz10Line], server_time: before },
    },
    nothing: {
      summary: "No product of the branch is followed yet",
      value: { branch: wend, items: [], server_time: before },
    },
  },
  confirmBranchPrices: {
    confirmed: {
      summary: "The two prices confirmed at 08:40, the rice's at the same amount as yesterday",
      value: {
        branch: wend,
        results: [
          { outcome: "confirmed", variant_id: huileCard.id, price: huileLine },
          { outcome: "confirmed", variant_id: rizCard.id, price: rizLine },
        ],
        server_time: CONFIRMED,
      },
    },
    partly: {
      summary: "One confirmed; someone had just confirmed the other at another amount",
      value: {
        branch: wend,
        results: [
          { outcome: "confirmed", variant_id: huileCard.id, price: huileLine },
          {
            outcome: "refused",
            variant_id: rizCard.id,
            reason: "version_conflict",
            price: { ...rizLine, amount_xof: 14_250, confirmed_at: before, expires_at: "2026-12-03T08:39:00Z" },
          },
        ],
        server_time: CONFIRMED,
      },
    },
    not_followed: {
      summary: "A pack Studio stopped following since the list was read",
      value: {
        branch: wend,
        results: [{ outcome: "refused", variant_id: riz10Card.id, reason: "not_followed" }],
        server_time: CONFIRMED,
      },
    },
  },
};
