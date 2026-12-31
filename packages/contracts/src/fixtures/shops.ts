// Mes boutiques as the mock serves it (ADR-099): the shops of Debby's zones, what the ones they follow did, and what
// Maison Awa reads of its audience, on Thursday 3 December 2026 at 10:00 in Ouagadougou, when nobody has a price for the
// 25 kg rice (./price-inquiries.ts). Everything is synthetic (T60).
import { newsPlans } from "./campaigns.ts";
import type { Examples } from "./examples.ts";
import {
  alimentationWend,
  briseCard,
  comptoirDuRiz,
  farineCard,
  huileCard,
  maisonAwa,
  storefrontPrices,
} from "./prices.ts";
import { categories, zones } from "./world.ts";

const READ = "2026-12-03T10:00:00Z";
const named = ({ id, name }: { id: string; name: string }) => ({ id, name });
const { alimentation, vetements } = categories;

const photo = (path: string) => ({
  url: `https://media.example.invalid/public/shops/${path}/1200.jpg`,
  small_url: `https://media.example.invalid/public/shops/${path}/640.jpg`,
  width: 1200,
  height: 900,
});
const awaCard = {
  ...maisonAwa,
  standing: "verified",
  categories: [named(alimentation), named(vetements)],
  photo: photo("maison-awa"),
};
const wendCard = { ...alimentationWend, standing: "verified", categories: [named(alimentation)] };
const boutiqueACard = {
  ...newsPlans.open.shop,
  standing: "verified",
  categories: [{ id: "cat_electromenager", name: "Électroménager" }],
};
const comptoirIssaCard = { ...newsPlans.over.shop, standing: "verified", categories: [named(alimentation)] };
const comptoirCard = { ...comptoirDuRiz, standing: "restricted", categories: [named(alimentation)] };

/** A price of this morning, from its confirmation to the same time the next day (T2). */
const priced = (id: string, amount_xof: number, time: string) => ({
  id,
  amount_xof,
  confirmed_at: `2026-12-03T${time}:00Z`,
  expires_at: `2026-12-04T${time}:00Z`,
});
const huileAwa = priced("prq_maison_awa_huile_5l", 5_500, "08:45");
const briseAwa = priced("prq_maison_awa_brise_25kg", 16_000, "08:44");
const farineWend = priced("prq_alimentation_wend_farine_50kg", 24_000, "08:30");

/**
 * What Maison Awa has on the morning of the 2nd, as its page lists it (./examples.ts): its two prices of the day, then
 * the flour, whose price it hasn't said.
 */
export const awaProducts = [
  ...storefrontPrices.map(({ variant, ...price }) => ({ variant, price })),
  { variant: farineCard },
];
export const awaCategories = awaCard.categories;

interface Card {
  readonly public_id: string;
  readonly name: string;
  readonly zone: object;
  readonly standing: string;
  readonly categories: readonly object[];
  readonly photo?: object;
}
/** A shop followed, by its line in the list. */
const followed = ({ public_id, name, zone, ...rest }: Card, saved: string) => ({
  type: "shop",
  id: `fav_debby_${public_id}`,
  saved_at: saved,
  shop: { public_id, name, zone },
  ...rest,
});
/** Maison Awa, the last shop Debby kept. */
export const awaFollowed = { ...followed(awaCard, "2026-12-02T09:50:00Z"), id: "fav_debby_maison_awa" };
/** The shops she follows, the last kept first: those of her news, and one that takes no buyers for now. */
export const shopsFollowed = [
  awaFollowed,
  followed(boutiqueACard, "2026-12-01T18:05:00Z"),
  followed(wendCard, "2026-12-01T17:20:00Z"),
  followed(comptoirCard, "2026-11-30T12:10:00Z"),
  followed(comptoirIssaCard, "2026-11-29T10:30:00Z"),
  followed(
    {
      public_id: "bq_5Tn4Vd2Ye8",
      name: "Boutique Awa",
      zone: zones.pissy,
      standing: "closed",
      categories: awaCard.categories,
    },
    "2026-11-28T08:15:00Z",
  ),
];

const drop = {
  type: "price_drop",
  id: "snw_awa_huile",
  shop: maisonAwa,
  at: huileAwa.confirmed_at,
  variant: huileCard,
  before_xof: 5_750,
  price: huileAwa,
};

export const SHOP_EXAMPLES: Record<string, Examples> = {
  listStorefronts: {
    four: {
      summary: "The shops of Gounghin and Pissy: three with something to see today, then the other",
      value: {
        items: [wendCard, boutiqueACard, awaCard, comptoirCard],
        server_time: READ,
      },
    },
    none: {
      summary: "No shop in these zones: the page offers other zones",
      value: { items: [], server_time: READ },
    },
  },
  listMyShopNews: {
    several: {
      summary: "A price lowered, flour back in stock, a new product without a price today, and a plan taking buyers",
      value: {
        items: [
          drop,
          {
            type: "back_in_stock",
            id: "snw_wend_farine",
            shop: alimentationWend,
            at: farineWend.confirmed_at,
            variant: farineCard,
            available: true,
            price: farineWend,
          },
          {
            type: "new_product",
            id: "snw_comptoir_brise",
            shop: comptoirDuRiz,
            at: "2026-12-02T11:00:00Z",
            variant: briseCard,
            available: true,
          },
          { type: "new_plan", id: "snw_boutique_a_ventilateur", ...newsPlans.open },
        ],
        counted_until: farineWend.expires_at,
        server_time: READ,
      },
    },
    over: {
      summary: "What is over says so: a product sold out since, and a plan that ended",
      value: {
        items: [
          {
            type: "new_product",
            id: "snw_comptoir_brise",
            shop: comptoirDuRiz,
            at: "2026-12-02T11:00:00Z",
            variant: briseCard,
            available: false,
          },
          { type: "new_plan", id: "snw_comptoir_issa_mixeur", ...newsPlans.over },
        ],
        server_time: READ,
      },
    },
    many: {
      summary: "Six prices lowered at once: three are listed, and the last says how many more",
      value: {
        items: [
          drop,
          {
            ...drop,
            id: "snw_awa_brise",
            at: briseAwa.confirmed_at,
            variant: briseCard,
            before_xof: 16_500,
            price: briseAwa,
          },
          {
            ...drop,
            id: "snw_awa_farine",
            at: "2026-12-03T08:43:00Z",
            variant: farineCard,
            before_xof: 25_000,
            price: priced("prq_maison_awa_farine_50kg", 23_500, "08:43"),
            more: 3,
          },
        ],
        counted_until: "2026-12-04T08:43:00Z",
        server_time: READ,
      },
    },
    none: { summary: "Nothing new, or no shop followed", value: { items: [], server_time: READ } },
  },
  getShopAudience: {
    maison_awa: {
      summary: "Maison Awa · Gounghin this month",
      value: {
        followers: 428,
        new_followers: 32,
        visits: 1_240,
        product_views: 610,
        since: "2026-12-01T00:00:00Z",
        server_time: READ,
      },
    },
    new_shop: {
      summary: "A shop nobody follows yet",
      value: {
        followers: 0,
        new_followers: 0,
        visits: 0,
        product_views: 0,
        since: "2026-12-01T00:00:00Z",
        server_time: READ,
      },
    },
  },
};
