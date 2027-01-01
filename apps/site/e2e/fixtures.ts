// The API's answers W03's smoke tests read (docs/plans/stage-2-web.md, slice 5), served by the test
// double e2e/fake-api.ts by `public_id`: each storefront's `getPublicStorefront` answer and its
// `listStorefrontReviews` page. Any other id answers NOT_FOUND, as an unknown or an unpublished id
// does (T7, T16). e2e/storefront.spec.ts's first test checks every answer against its operation's
// schema in packages/contracts, or against the contract's Error body, so none can drift from it.
// The world is the contract's fixtures' (packages/contracts/src/fixtures/world.ts): Wednesday
// 2 December 2026, Ouagadougou, synthetic names (T60). SENTINEL sits in every field the page must
// never show; the spec fails if it reaches the HTML.
import { messageOf, statusOf, type ErrorCodeName } from "@monbro/contracts";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };

export const SENTINEL = "SENTINEL-W03-must-not-show";
/** A shop's price without its plan: in the answers until the contract drops it, and on no page (ADR-106). */
export const UNSAID_XOF = 99_000;
/** The Storage prefix the site's CSP allows (playwright.config.ts SUPABASE_URL). */
export const STORAGE = "https://abcdefghijklmnopqrstu.supabase.co/storage/v1/object/";
export const SERVER_TIME = "2026-12-02T10:00:00Z";

export interface Answer {
  readonly status: number;
  readonly body: unknown;
  /** How long the double waits before it answers. */
  readonly delayMs?: number;
}

export interface StorefrontFixture {
  readonly storefront: Answer;
  /** Absent: the page mustn't read the reviews (a closed branch). */
  readonly reviews?: Answer;
}

export const error = (code: ErrorCodeName, fields: Record<string, unknown> = {}): Answer => ({
  status: statusOf(code),
  body: { code, message: messageOf(code), request_id: "req_w03_fixture", ...fields },
});

const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const ouagadougou = { id: "loc_ouagadougou", name: "Ouagadougou" };
const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((day) => ({
  day,
  opens: "08:00",
  closes: "18:00",
}));

/** Two periods a day, and no hours on Saturday and Sunday (F20, F45). */
const AWA_HOURS = ["monday", "tuesday", "wednesday", "thursday", "friday"].flatMap((day) => [
  { day, opens: "08:30", closes: "12:00" },
  { day, opens: "15:00", closes: "19:00" },
]);

interface Products {
  readonly products: readonly unknown[];
  readonly product_count: number;
}

/** The photographs' own pixels, by name: taken wide, upright or square (`CatalogImage`'s `width` and `height`). One
 * that isn't here is a photograph whose shape the answer doesn't say. */
export const SHAPES = {
  ventilateur: { width: 1600, height: 1000 },
  face: { width: 1600, height: 1000 },
  dos: { width: 1200, height: 1600 },
  grille: { width: 1600, height: 1600 },
  riz: { width: 1200, height: 1600 },
} as const;

/** A square size of a product's approved photograph, at the Storage prefix. */
const size = (name: string, width: number) => ({
  width,
  url: `${STORAGE}public/catalog/${name}/${String(width)}.webp`,
});

/** One of the shop's products (the contract's StorefrontProduct), its ids planted, at a price confirmed then; or
 * without one. Its pack is given where the title's isn't 25 kg in a sack. */
function product(
  title: string,
  price: readonly [amountXof: number, confirmedAt: string] | null,
  {
    image,
    pack = { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
  }: { readonly image?: Record<string, unknown>; readonly pack?: Record<string, unknown> } = {},
) {
  return {
    variant: {
      id: SENTINEL,
      title,
      generic: true,
      brand: SENTINEL,
      pack,
      attributes: [],
      ...(image === undefined ? {} : { image }),
    },
    ...(price === null
      ? {}
      : {
          price: {
            id: SENTINEL,
            amount_xof: price[0],
            confirmed_at: price[1],
            expires_at: new Date(Date.parse(price[1]) + 24 * 3_600_000).toISOString().replace(".000Z", "Z"),
          },
        }),
    // Fields the contract's open answer could gain: never shown (T9, T10, T11).
    asked_by: SENTINEL,
    stock: SENTINEL,
  };
}

const RIZ = product("Riz parfumé Marque du Marché · sac de 25 kg", [14_500, "2026-12-02T08:40:00Z"]);
const HUILE = product("Huile végétale Marque du Marché · bidon de 5 L", [5_700, "2026-12-02T08:40:00Z"], {
  pack: { count: 1, size: { value: 5, unit: "l" }, container: "bidon" },
});
const allOf = (products: readonly unknown[], count = products.length): Products => ({ products, product_count: count });

/** One of the shop's plans, from the contract's own example of a storefront that has one. */
const [FAN] =
  openapi.paths["/v1/storefronts/{public_id}"].get.responses["200"].content["application/json"].examples.with_a_plan
    .value.campaigns;
const plan = (id: string, title: string, fields: Record<string, unknown> = {}, image: object | null = null) => ({
  ...FAN,
  id,
  product: {
    ...FAN?.product,
    variant: { ...FAN?.product.variant, id: SENTINEL, title, ...(image === null ? {} : { image }) },
  },
  shop: { ...FAN?.shop, name: SENTINEL },
  buyers: [{ name: SENTINEL, phone: SENTINEL }],
  starting_xof: UNSAID_XOF,
  ...fields,
});

function storefront(
  publicId: string,
  fields: Record<string, unknown> = {},
  products = allOf([]),
  /** Left out: an API that doesn't say them. */
  campaigns?: readonly unknown[],
): Answer {
  return {
    status: 200,
    body: {
      storefront: {
        public_id: publicId,
        business_name: "Boutique A",
        name: "Boutique A",
        locality: ouagadougou,
        zone: gounghin,
        address: "Avenue de la Liberté, secteur 4",
        landmark: "Face à la station-service",
        hours: WEEK,
        photos: [],
        category_ids: [SENTINEL],
        categories: [{ id: SENTINEL, name: "Alimentation" }],
        standing: "verified",
        // A field the contract's open answer could gain: never shown (T9).
        merchant_phone: SENTINEL,
        ...fields,
      },
      other_branches: [
        {
          public_id: "sf_boutique_a_pissy",
          name: SENTINEL,
          zone: { id: "zone_pissy", name: SENTINEL },
          standing: "verified",
        },
      ],
      // What the server still sends and the page no longer reads.
      prices: [{ ...HUILE.price, id: SENTINEL, variant: { ...HUILE.variant, title: SENTINEL } }],
      price_count: 1,
      ...products,
      ...(campaigns === undefined ? {} : { campaigns }),
      server_time: SERVER_TIME,
    },
  };
}

const RATINGS = { price_compliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 };

const review = (fields: Record<string, unknown> = {}) => ({
  id: SENTINEL,
  ...RATINGS,
  text: "Produit conforme, retrait bien organisé.",
  purchase_month: "2026-11",
  response: { text: "Merci pour votre retour.", responded_at: "2026-11-20T09:15:00Z" },
  // Fields the contract's open answer could gain: never shown (FQ44).
  buyer_name: SENTINEL,
  purchase_id: SENTINEL,
  reservation_id: SENTINEL,
  ...fields,
});

/** Two reviews of 24, older ones beyond the page, and each rating's average (F44). */
const TWO_OF_24: Answer = {
  status: 200,
  body: {
    summary: {
      reviews: 24,
      price_compliance: 4.6,
      accuracy: 5,
      availability: 4,
      service: 4.5,
      collection: 4,
    },
    items: [
      review(),
      review({
        price_compliance: 4,
        accuracy: 5,
        availability: 3,
        service: 4,
        collection: 5,
        text: undefined,
        response: undefined,
        purchase_month: "2026-10",
      }),
    ],
    next_cursor: "cursor_page_2",
  },
};

const NO_REVIEWS: Answer = { status: 200, body: { summary: { reviews: 0 }, items: [] } };

/** Where a shop's recording is heard, for ten minutes (`getShopRecording`). */
export const SOUND = `${STORAGE}sign/monbro-private/voice/upl_boutique_a?token=voice-token`;
export const RECORDINGS: Readonly<Record<string, Answer>> = {
  sdt_boutique_a: {
    status: 200,
    body: { url: SOUND, url_expires_at: "2026-12-02T10:10:00Z", seconds: 14, server_time: SERVER_TIME },
  },
  // Answers, but breaks the contract.
  sdt_boutique_cassee: { status: 200, body: { url: "https://elsewhere.example/voice" } },
};
const SAYS = {
  id: "sdt_boutique_a",
  note: "Ouverts depuis 2015.\nParking gratuit devant la boutique.",
  voice: { seconds: 14 },
};

export const FIXTURES: Readonly<Record<string, StorefrontFixture>> = {
  // What the shop says of itself, written and recorded; written alone; and recorded, then taken off or not answered.
  sf_presentee: { storefront: storefront("sf_presentee", { presentation: SAYS }), reviews: NO_REVIEWS },
  sf_ecrite: {
    storefront: storefront("sf_ecrite", { presentation: { id: "sdt_ecrite", note: SAYS.note } }),
    reviews: NO_REVIEWS,
  },
  sf_voix_retiree: {
    storefront: storefront("sf_voix_retiree", { presentation: { ...SAYS, id: "sdt_retiree" } }),
    reviews: NO_REVIEWS,
  },
  sf_voix_cassee: {
    storefront: storefront("sf_voix_cassee", { presentation: { ...SAYS, id: "sdt_boutique_cassee" } }),
    reviews: NO_REVIEWS,
  },
  // W03 / Fiche (F44): verified, its reviews' summary and the newest two.
  sf_boutique_a: {
    storefront: storefront("sf_boutique_a"),
    reviews: TWO_OF_24,
  },
  // W03 / Sections vides (F15): no address or landmark, no review yet.
  sf_vide: {
    storefront: storefront("sf_vide", { address: "", landmark: undefined, categories: [] }, allOf([]), []),
    reviews: NO_REVIEWS,
  },
  // W03 / Restreinte ou fermée (F13), restricted: "Boutique vérifiée" with FQ42's line.
  sf_restreinte: { storefront: storefront("sf_restreinte", { standing: "restricted" }), reviews: NO_REVIEWS },
  // W03 / Restreinte ou fermée (F13), closed: nothing offered, the reviews not read.
  // The price an API must not send of it is planted: the page shows none either way.
  sf_fermee: { storefront: storefront("sf_fermee", { standing: "closed", presentation: SAYS }, allOf([RIZ])) },
  // W03 / Photos (F45): three at the Storage prefix, a wide one, an upright one and a 4:3 one, and
  // one elsewhere that the page leaves out; the first two with their small copies; a business name of its own; two periods a day; no hours on Saturday and Sunday.
  sf_photos: {
    storefront: storefront("sf_photos", {
      business_name: "Awa Commerce",
      name: "Maison Awa",
      hours: AWA_HOURS,
      photos: [
        {
          url: `${STORAGE}public/branch-photos/front.webp`,
          small_url: `${STORAGE}public/branch-photos/front-small.webp`,
          width: 1200,
          height: 800,
        },
        { url: "https://elsewhere.example/storage/v1/object/inside.webp", width: 1200, height: 900 },
        {
          url: `${STORAGE}public/branch-photos/inside.webp`,
          small_url: `${STORAGE}public/branch-photos/inside-small.webp`,
          width: 900,
          height: 1200,
        },
        { url: `${STORAGE}public/branch-photos/shelves.webp`, width: 1200, height: 900 },
      ],
    }),
    reviews: TWO_OF_24,
  },
  // A shop with all of it: one photo, taller than it's wide, a plan, two prices and its reviews.
  sf_complete: {
    storefront: storefront(
      "sf_complete",
      { photos: [{ url: `${STORAGE}public/branch-photos/inside.webp`, width: 900, height: 1200 }] },
      allOf([RIZ, HUILE]),
      [plan("pl_ventilateur", "Ventilateur sur pied 16 pouces")],
    ),
    reviews: TWO_OF_24,
  },
  // W03's plans: one open with a deposit, one that opens later, one without a free place and paid in full, and
  // two more behind « Voir tous les bons plans ».
  sf_plans: {
    storefront: storefront("sf_plans", {}, allOf([]), [
      plan(
        "pl_ventilateur",
        "Ventilateur sur pied 16 pouces",
        {},
        {
          id: SENTINEL,
          kind: "exact",
          alt_text: "Ventilateur sur pied, vu de face",
          ...SHAPES.ventilateur,
          sizes: [size("ventilateur", 320), size("ventilateur", 640), size("ventilateur", 1200)],
        },
      ),
      plan("pl_riz", "Riz parfumé Marque du Marché · sac de 25 kg", {
        state: "scheduled",
        confirmed: 0,
        provisional_xof: 14_500,
        maximum_xof: 14_500,
        lowest_xof: 12_000,
        opens_at: "2026-12-03T08:00:00Z",
        closes_at: "2026-12-05T18:00:00Z",
      }),
      plan("pl_huile", "Huile végétale Marque du Marché · bidon de 5 L", {
        full_for_now: true,
        confirmed: 30,
        provisional_xof: 5_200,
        maximum_xof: 5_700,
        lowest_xof: 5_200,
        upfront: { kind: "full", amount_xof: 5_700, fees_xof: 0, total_xof: 5_700 },
        closes_at: "2026-12-06T18:00:00Z",
      }),
      plan("pl_marmite", "Marmite en aluminium 10 L", {
        // Paid in full, at its maximum.
        upfront: { kind: "full", amount_xof: 13_500, fees_xof: 0, total_xof: 13_500 },
        suspended: true,
        closes_at: "2026-12-07T18:00:00Z",
      }),
      plan("pl_bouilloire", "Bouilloire électrique 1,7 L", {
        provisional_xof: 6_000,
        maximum_xof: 7_000,
        lowest_xof: 5_000,
        upfront: { kind: "deposit", amount_xof: 1_000, fees_xof: 100, total_xof: 1_100 },
        closes_at: "2026-12-08T18:00:00Z",
      }),
    ]),
    reviews: NO_REVIEWS,
  },
  // A plan that breaks the contract: its section can't be read, never « Aucun Plan d’offre actif ».
  sf_plans_illisibles: {
    storefront: storefront("sf_plans_illisibles", {}, allOf([]), [
      plan("pl_ventilateur", "Ventilateur sur pied 16 pouces", { maximum_xof: undefined }),
    ]),
    reviews: NO_REVIEWS,
  },
  // W03 / Produits: two products at current prices, their packs without a photograph, and one whose price's 24
  // hours end at the very time of the read, which an API must not send (T2).
  sf_prix: {
    storefront: storefront(
      "sf_prix",
      {
        business_name: "Awa Commerce",
        name: "Maison Awa",
        hours: AWA_HOURS,
        categories: ["Alimentation", "Vêtements", SENTINEL].map((name) => ({ id: SENTINEL, name })),
      },
      allOf([RIZ, HUILE, product("Farine de blé · sac de 25 kg", [11_000, "2026-12-01T10:00:00Z"])]),
    ),
    reviews: TWO_OF_24,
  },
  // A name in one long word.
  sf_long_mot: { storefront: storefront("sf_long_mot", { name: "ÉtablissementsOuédraogoEtFrères" }, allOf([RIZ])) },
  // More products than the page shows at first: an exact and a representative photograph, one at an
  // address the page leaves out with a pack its title doesn't state, a price in its last second, and a product without one.
  sf_prix_nombreux: {
    storefront: storefront(
      "sf_prix_nombreux",
      {},
      allOf([
        product("Riz parfumé Marque du Marché · sac de 25 kg", [14_500, "2026-12-02T09:55:00Z"], {
          image: {
            id: SENTINEL,
            kind: "exact",
            alt_text: "Sac de riz parfumé de 25 kg, vu de face",
            ...SHAPES.riz,
            sizes: [size("riz", 160), size("riz", 320), size("riz", 640)],
          },
        }),
        product("Farine de blé · sac de 50 kg", [21_000, "2026-12-02T09:20:00Z"], {
          image: {
            id: SENTINEL,
            kind: "representative",
            alt_text: "Sac de farine de blé",
            sizes: [size("farine", 160)],
          },
          pack: { count: 1, size: { value: 50, unit: "kg" }, container: "sac" },
        }),
        HUILE,
        product("Savon de ménage au citron", [6_250, "2026-12-02T08:15:00Z"], {
          image: {
            id: SENTINEL,
            kind: "exact",
            alt_text: SENTINEL,
            sizes: [{ width: 160, url: "https://elsewhere.example/storage/v1/object/public/savon.webp" }],
          },
          pack: { count: 12, size: { value: 400, unit: "g" }, container: "carton" },
        }),
        product("Sucre en morceaux · sac de 25 kg", [19_000, "2026-12-01T10:00:01Z"]),
        product("Haricot · sac de 25 kg", null),
      ]),
    ),
    reviews: NO_REVIEWS,
  },
  // The hundred products the API sends of a hundred and four.
  sf_prix_cent: {
    storefront: storefront(
      "sf_prix_cent",
      {},
      allOf(
        Array.from({ length: 100 }, () => RIZ),
        104,
      ),
    ),
    reviews: NO_REVIEWS,
  },
  // A price that breaks the contract (no amount): the products can't be read, never said to be none.
  sf_prix_casses: {
    storefront: storefront(
      "sf_prix_casses",
      {},
      allOf([{ ...RIZ, price: { ...RIZ.price, amount_xof: undefined } }, HUILE]),
    ),
    reviews: NO_REVIEWS,
  },
  // The storefront read, its reviews refused (any answer but the page's reads as unavailable).
  sf_avis_indisponibles: {
    storefront: storefront("sf_avis_indisponibles"),
    reviews: error("RATE_LIMITED", { retry_after_seconds: 30 }),
  },
  // The API answering an error other than NOT_FOUND or INVALID_REQUEST.
  sf_indisponible: { storefront: error("RATE_LIMITED", { retry_after_seconds: 30 }) },
  // An answer that breaks the contract where the page needs it (the standing).
  sf_cassee: { storefront: storefront("sf_cassee", { standing: undefined }) },
  // NOT_FOUND from an API slow to answer, as `dev`'s waking from idle (src/api.ts TIMEOUT_MS).
  sf_lente: { storefront: { ...error("NOT_FOUND"), delayMs: 4000 } },
};

/** A storefront the API holds but hasn't published. The double answers it NOT_FOUND as any unknown
 * id, so the tests show only that the site treats NOT_FOUND alike; that the API answers NOT_FOUND
 * for an unpublished branch is the api lane's to prove (its privacy matrix, T7). */
export const UNPUBLISHED = "sf_non_publiee";
