// W03's model (src/storefront.ts): what the public storefront shows, picked field by field from the
// API's answers (T9), and its words: the hours, the purchase's month, the ratings (FQ44).
import { ID_PATTERN, PublicStorefrontView } from "@monbro/contracts";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";

import { isPublicId } from "./answer.ts";
import { titleWords } from "./product.ts";
import {
  DAYS,
  averageWords,
  hoursLines,
  initialOf,
  monthWords,
  MOST_PRODUCTS,
  openWords,
  pickedReviews,
  pickedStorefront,
  ratingWords,
  type Period,
} from "./storefront.ts";

const N = String.fromCharCode(0xa0);
const STORAGE = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/";
const SENTINEL = "SENTINEL-W03-not-shown";

const WEEK = (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const).map((day) => ({
  day,
  opens: "08:00",
  closes: "18:00",
}));

function view(storefront: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) {
  return {
    storefront: {
      public_id: "sf_maison_awa",
      business_name: "Awa Commerce",
      name: "Maison Awa",
      locality: { id: "loc_ouaga", name: "Ouagadougou" },
      zone: { id: "zone_gounghin", name: "Gounghin" },
      address: "Avenue Kwamé N’Krumah",
      landmark: "Face à la pharmacie",
      hours: WEEK,
      photos: [{ url: `${STORAGE}sign/branch/front.jpg?token=x`, width: 1200, height: 900 }],
      category_ids: [SENTINEL],
      categories: [{ id: SENTINEL, name: "Alimentation" }],
      standing: "verified",
      ...storefront,
    },
    other_branches: [{ public_id: SENTINEL, name: SENTINEL, zone: { id: "z", name: SENTINEL }, standing: "verified" }],
    // None: the API always says so.
    products: [],
    product_count: 0,
    server_time: "2026-12-02T10:00:00Z",
    ...rest,
  };
}

const RATINGS = { price_compliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 };

function reviews(items: Record<string, unknown>[], rest: Record<string, unknown> = {}) {
  return {
    summary: {
      reviews: items.length,
      price_compliance: 4.6,
      accuracy: 5,
      availability: 4,
      service: 4.5,
      collection: 4,
    },
    items,
    ...rest,
  };
}

const review = (extra: Record<string, unknown> = {}) => ({
  id: SENTINEL,
  ...RATINGS,
  text: "Produit conforme, retrait bien organisé.",
  purchase_month: "2026-11",
  response: { text: "Merci pour votre retour.", responded_at: "2026-11-20T09:00:00Z" },
  ...extra,
});

describe("a public id", () => {
  it("follows the contract's id pattern, so nothing else is ever sent to the API", () => {
    expect(new RegExp(ID_PATTERN, "u").source).toBe(/^[A-Za-z0-9_-]{1,64}$/u.source);
    expect(isPublicId("sf_maison-awa1")).toBe(true);
    expect(isPublicId("a".repeat(64))).toBe(true);
    for (const id of ["", "a".repeat(65), "a/b", "a.b", "é", "a b", "..", "%2F"])
      expect(isPublicId(id), id).toBe(false);
  });
});

describe("pickedStorefront", () => {
  it("keeps only the fields W03 shows: no id, no category, no other branch", () => {
    const picked = pickedStorefront(view({ extra_field: SENTINEL }, { buyer_name: SENTINEL }), STORAGE);
    expect(picked).toEqual({
      name: "Maison Awa",
      kinds: ["Alimentation"],
      zone: "Gounghin",
      locality: "Ouagadougou",
      address: "Avenue Kwamé N’Krumah",
      landmark: "Face à la pharmacie",
      hours: WEEK,
      photos: [{ url: `${STORAGE}sign/branch/front.jpg?token=x`, smallUrl: null, width: 1200, height: 900 }],
      standing: "verified",
      presentation: null,
      products: { items: [], more: false },
      plans: "unsaid",
      serverTime: "2026-12-02T10:00:00Z",
    });
    expect(JSON.stringify(picked)).not.toContain(SENTINEL);
    expect(JSON.stringify(picked)).not.toContain("sf_maison_awa");
    // The merchant's own name isn't its shop's (ADR-101).
    expect(JSON.stringify(picked)).not.toContain("Awa Commerce");
  });

  it("refuses a server's time the calendar hasn't", () => {
    expect(pickedStorefront(view({}, { server_time: "2026-12-02T10:00:00.25Z" }), STORAGE)?.name).toBe("Maison Awa");
    for (const server_time of [
      "2026-12-01T24:00:00Z",
      "2026-11-31T10:00:00Z",
      "2026-12-02T10:00:00",
      "0001-01-01T00:00:00Z",
      undefined,
    ]) {
      expect(pickedStorefront(view({}, { server_time }), STORAGE), String(server_time)).toBeNull();
    }
  });

  it("says what the shop sells by the catalog's names, and nothing where it isn't said", () => {
    const kinds = (categories: unknown) => pickedStorefront(view({ categories }), STORAGE)?.kinds;
    expect(
      kinds([
        { id: "a", name: "Alimentation" },
        { id: "b", name: "Vêtements" },
      ]),
    ).toEqual(["Alimentation", "Vêtements"]);
    expect(kinds([{ id: "a", name: " " }, null, { id: "b", name: "Vêtements" }])).toEqual(["Vêtements"]);
    for (const unsaid of [undefined, [], {}, "Alimentation"]) expect(kinds(unsaid)).toEqual([]);
  });

  it("reads each standing, and refuses another", () => {
    for (const standing of ["verified", "restricted", "closed"]) {
      expect(pickedStorefront(view({ standing }), STORAGE)?.standing).toBe(standing);
    }
    expect(pickedStorefront(view({ standing: "suspended" }), STORAGE)).toBeNull();
  });

  it("refuses an answer without what the page needs", () => {
    expect(pickedStorefront(null, STORAGE)).toBeNull();
    expect(pickedStorefront([], STORAGE)).toBeNull();
    expect(pickedStorefront({ ...view(), storefront: undefined }, STORAGE)).toBeNull();
    expect(pickedStorefront(view({}, { server_time: "2 décembre" }), STORAGE)).toBeNull();
    expect(pickedStorefront(view({ name: " " }), STORAGE)).toBeNull();
    expect(pickedStorefront(view({ zone: { id: "z" } }), STORAGE)).toBeNull();
    expect(pickedStorefront(view({ locality: "Ouagadougou" }), STORAGE)).toBeNull();
    expect(pickedStorefront(view({ hours: null }), STORAGE)).toBeNull();
    expect(pickedStorefront(view({ photos: {} }), STORAGE)).toBeNull();
  });

  it("reads an empty address or landmark as not given", () => {
    const picked = pickedStorefront(view({ address: "", landmark: undefined }), STORAGE);
    expect([picked?.address, picked?.landmark]).toEqual([null, null]);
  });

  it("leaves the whole week unsaid when one period breaks the contract, so no open day reads closed", () => {
    const monday = { day: "monday", opens: "08:00", closes: "12:00" };
    expect(pickedStorefront(view({ hours: [monday] }), STORAGE)?.hours).toEqual([monday]);
    for (const broken of [
      { day: "lundi", opens: "08:00", closes: "12:00" },
      { day: "tuesday", opens: "8:00", closes: "12:00" },
      { day: "wednesday", opens: "12:00", closes: "12:00" },
      { day: "thursday", opens: "18:00", closes: "08:00" },
      { day: "friday", opens: "24:00", closes: "25:00" },
      "monday",
    ]) {
      expect(pickedStorefront(view({ hours: [monday, broken] }), STORAGE)?.hours, JSON.stringify(broken)).toEqual([]);
    }
  });

  it("reads what the shop says of itself: its words, its recording, or both, and nothing of a closed shop", () => {
    const said = (presentation: unknown, standing = "verified") =>
      pickedStorefront(view({ presentation, standing }), STORAGE)?.presentation;
    const both = { id: "sdt_1", note: " Ouverts depuis 2015.\nParking devant. ", voice: { seconds: 14 } };
    const voice = { id: "sdt_1", seconds: 14 };
    expect(said({ ...both, phone: SENTINEL })).toEqual({ note: "Ouverts depuis 2015.\nParking devant.", voice });
    expect(said({ id: "sdt_1", note: "Ouverts depuis 2015." })).toEqual({ note: "Ouverts depuis 2015.", voice: null });
    expect(said({ id: "sdt_1", voice: { seconds: 14 } })).toEqual({ note: null, voice });
    expect(said(both, "restricted")).not.toBeNull();
    expect(said(both, "closed")).toBeNull();
    // Nothing said, or nothing the page can show: no section.
    for (const none of [undefined, null, "Bonjour", {}, { id: "sdt_1" }, { id: "sdt_1", note: "  " }]) {
      expect(said(none), JSON.stringify(none)).toBeNull();
    }
    for (const broken of [{}, { seconds: 0 }, { seconds: 31 }, { seconds: 1.5 }, { seconds: "14" }, 14]) {
      expect(said({ ...both, voice: broken })?.voice, JSON.stringify(broken)).toBeNull();
    }
    expect(said({ ...both, id: "../x" })?.voice).toBeNull();
  });

  it("shows only photos at the Storage prefix the CSP allows, over HTTPS, with their size", () => {
    const photos = [
      { url: `${STORAGE}public/a.jpg`, width: 800, height: 600 },
      { url: "https://elsewhere.example/storage/v1/object/a.jpg", width: 800, height: 600 },
      { url: "https://abcdefghijklmnopqrst.supabase.co/auth/v1/a.jpg", width: 800, height: 600 },
      { url: `${STORAGE}public/b.jpg`, width: 0, height: 600 },
      { url: `${STORAGE}public/c.jpg`, width: 800.5, height: 600 },
      { url: `${STORAGE}public/d.jpg` },
      `${STORAGE}public/e.jpg`,
      // Under the prefix as written, outside it once the browser resolves the dots, as the CSP does.
      { url: `${STORAGE}../../auth/v1/x.jpg`, width: 800, height: 600 },
      { url: `${STORAGE}%2e%2e/%2E%2E/auth/v1/y.jpg`, width: 800, height: 600 },
      { url: `${STORAGE}public/./f.jpg`, width: 800, height: 600 },
    ];
    expect(pickedStorefront(view({ photos }), STORAGE)?.photos).toEqual([
      { url: `${STORAGE}public/a.jpg`, smallUrl: null, width: 800, height: 600 },
      { url: `${STORAGE}public/f.jpg`, smallUrl: null, width: 800, height: 600 },
    ]);
    expect(pickedStorefront(view({ photos }), null)?.photos).toEqual([]);
  });

  it("keeps a photo's small copy where it's at that prefix too, and the photo without it otherwise (T52)", () => {
    const photo = { url: `${STORAGE}public/a/1.jpg`, width: 1200, height: 900 };
    const small = `${STORAGE}public/a/2.jpg`;
    const read = (small_url: unknown, size = {}) =>
      pickedStorefront(view({ photos: [{ ...photo, ...size, small_url }] }), STORAGE)?.photos.map(
        (one) => one.smallUrl,
      );
    expect(read(small)).toEqual([small]);
    // 3:4 upright, 480 pixels wide at 640 high; a taller one's would be blurred across a phone.
    expect(read(small, { width: 900, height: 1200 })).toEqual([small]);
    expect(read(small, { width: 555, height: 1200 })).toEqual([null]);
    for (const refused of ["https://elsewhere.example/a.jpg", `${STORAGE}../../auth/v1/x.jpg`, "", 2, null]) {
      expect(read(refused), String(refused)).toEqual([null]);
    }
  });
});

/** One of the shop's products as the contract gives it, its price's fields then its variant's; its ids and an unread
 * field planted. */
const product = (price: Record<string, unknown> | null = {}, variant: Record<string, unknown> = {}) => ({
  variant: {
    id: SENTINEL,
    title: "Riz parfumé Marque du Marché · sac de 25 kg",
    brand: SENTINEL,
    generic: false,
    pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
    attributes: [],
    ...variant,
  },
  ...(price === null
    ? {}
    : {
        price: {
          id: SENTINEL,
          amount_xof: 14_500,
          confirmed_at: "2026-12-02T08:40:00Z",
          expires_at: "2026-12-03T08:40:00Z",
          ...price,
        },
      }),
  stock: SENTINEL,
});

const productsOf = (products: unknown, count: unknown = Array.isArray(products) ? products.length : 0) =>
  pickedStorefront(view({}, { products, product_count: count }), STORAGE)?.products;

describe("the shop's products", () => {
  const RIZ = {
    title: "Riz parfumé Marque du Marché · sac de 25 kg",
    pack: null,
    photo: null,
    price: { amountXof: 14_500, confirmedAt: "2026-12-02T08:40:00Z" },
  };

  it("keep the title, the pack, the photo and the price alone, in the API's order (T9, T10, T11)", () => {
    const second = product({ amount_xof: 5_700 }, { title: "Riz brisé · sac de 25 kg" });
    const picked = productsOf([product(), second, product(null)]);
    expect(picked).toEqual({
      items: [
        RIZ,
        { ...RIZ, title: "Riz brisé · sac de 25 kg", price: { ...RIZ.price, amountXof: 5_700 } },
        { ...RIZ, price: null },
      ],
      more: false,
    });
    expect(JSON.stringify(picked)).not.toContain(SENTINEL);
  });

  it("say the exact pack where the title doesn't (T4)", () => {
    const packOf = (title: string, pack: unknown) => productsOf([product({}, { title, pack })])?.items[0]?.pack;
    const bars = { count: 12, size: { value: 400, unit: "g" }, container: "carton" };
    expect(packOf("Savon citron", bars)).toBe(`carton de 12${N}×${N}400${N}g`);
    expect(packOf("Savon citron", { ...bars, container: undefined })).toBe(`12${N}×${N}400${N}g`);
    expect(packOf("Savon citron", { count: 12 })).toBe("12 unités");
    expect(packOf("Savon citron", { count: 1, container: "sachet" })).toBe("sachet");
    expect(packOf("Eau", { count: 1, size: { value: 1.5, unit: "l" } })).toBe(`1,5${N}L`);
    // Stated as a part of the title, whatever its spaces and capitals.
    expect(packOf("Savon citron · Carton de 12 × 400 g", bars)).toBeNull();
    expect(packOf("Huile · 5 L", { count: 1, size: { value: 5, unit: "l" }, container: "bidon" })).toBe(
      `bidon de 5${N}L`,
    );
    // Another pack, or a word, that holds this one's isn't it.
    const five = { count: 1, size: { value: 5, unit: "l" } };
    expect(packOf("Huile · 25 L", five)).toBe(`5${N}L`);
    expect(packOf("Huile · 1,5 L", five)).toBe(`5${N}L`);
    expect(packOf("Huile · 5 L", five)).toBeNull();
    expect(packOf("Savon citron · 12 × 400 g", { ...bars, count: 2, container: undefined })).toBe(`2${N}×${N}400${N}g`);
    expect(packOf("Savon citron · 12 × 400 g", { ...bars, count: 1, container: undefined })).toBe(`400${N}g`);
    expect(packOf("Bougies · 130 unités", { count: 30 })).toBe("30 unités");
    expect(packOf("Thé · sachet", { count: 1, container: "sac" })).toBe("sac");
    // A single item with nothing more to say.
    expect(packOf("Ventilateur sur pied", { count: 1 })).toBeNull();
    for (const broken of [
      undefined,
      { count: 0 },
      { count: 1, size: { value: 0, unit: "kg" } },
      { count: 1, size: { value: 5, unit: "toString" } },
      { count: 1, size: null },
    ]) {
      expect(productsOf([product({}, { pack: broken })]), JSON.stringify(broken)).toBeNull();
    }
  });

  it("have a price from its confirmation until 24 hours later, never at it, by the server's time (T2)", () => {
    const at = (confirmed_at: string) =>
      productsOf([product({ confirmed_at })])?.items.map(({ price }) => price !== null);
    expect(at("2026-12-01T10:00:00Z")).toEqual([false]);
    expect(at("2026-12-01T09:59:59.999Z")).toEqual([false]);
    expect(at("2026-12-01T10:00:00.001Z")).toEqual([true]);
    expect(at("2026-12-02T10:00:00Z")).toEqual([true]);
    // Whatever `expires_at` says.
    const old = product({ confirmed_at: "2026-12-01T10:00:00Z", expires_at: "2026-12-05T10:00:00Z" });
    expect(productsOf([product(), old])).toEqual({ items: [RIZ, { ...RIZ, price: null }], more: false });
  });

  it("say when the shop has more than the hundred the API sends", () => {
    const hundred = Array.from({ length: 100 }, () => product());
    expect(productsOf(hundred, 104)).toEqual({ items: hundred.map(() => RIZ), more: true });
    expect(productsOf(hundred)?.more).toBe(false);
    expect(productsOf([], 0)).toEqual({ items: [], more: false });
    expect(MOST_PRODUCTS).toBe((PublicStorefrontView.properties.products as { maxItems?: number }).maxItems);
  });

  it("can't be read, rather than being left out, when one breaks the contract", () => {
    for (const broken of [
      product({ amount_xof: undefined }),
      product({ amount_xof: 0 }),
      product({ amount_xof: 14_500.5 }),
      product({ amount_xof: "14500" }),
      product({ confirmed_at: undefined }),
      product({ confirmed_at: "2026-12-02" }),
      // Days and hours the calendar hasn't, two of which JavaScript reads as the next day's.
      product({ confirmed_at: "2026-12-42T08:40:00Z" }),
      product({ confirmed_at: "2026-11-31T12:00:00Z" }),
      product({ confirmed_at: "2026-12-01T24:00:00Z" }),
      // Confirmed after the server's time of the read.
      product({ confirmed_at: "2026-12-02T10:00:00.001Z" }),
      { ...product(null), price: null },
      { ...product(), variant: undefined },
      product({}, { title: " " }),
      product(null, { title: " " }),
      null,
    ]) {
      expect(productsOf([product(), broken]), JSON.stringify(broken)).toBeNull();
    }
    for (const [products, count] of [
      [undefined, undefined],
      [{}, 1],
      [undefined, 1],
      [[product()], undefined],
      [[product()], 0],
      [[product()], 2],
      [Array.from({ length: 101 }, () => product()), 101],
      [[product()], 1.5],
      [[], 3],
    ] as const) {
      const picked = pickedStorefront(view({}, { products, product_count: count }), STORAGE);
      expect(picked?.products, JSON.stringify([products, count])).toBeNull();
      // The rest of the page stands.
      expect(picked?.name).toBe("Maison Awa");
    }
  });

  it("take the approved photograph's copy for a card at the storage prefix, with its kind (T71)", () => {
    const image = {
      id: SENTINEL,
      kind: "representative",
      alt_text: "Sac de riz de 25 kg",
      sizes: [
        { width: 160, url: `${STORAGE}public/catalog/riz/160.webp?v=2` },
        { width: 320, url: `${STORAGE}public/catalog/riz/320.webp?v=2` },
        { width: 640, url: `${STORAGE}public/catalog/riz/640.webp` },
      ],
    };
    const photoOf = (over: Record<string, unknown>) =>
      productsOf([product({}, { image: { ...image, ...over } })])?.items[0]?.photo;
    expect(photoOf({})).toEqual({
      url: `${STORAGE}public/catalog/riz/320.webp?v=2`,
      side: 320,
      alt: "Sac de riz de 25 kg",
      kind: "representative",
      shape: 1,
      sharper: { url: `${STORAGE}public/catalog/riz/640.webp`, side: 640 },
    });
    // The sharper copy is held to the same address, and left out where it's no larger.
    expect(photoOf({ sizes: [{ width: 160, url: `${STORAGE}public/a/160.webp` }] })?.sharper).toBeNull();
    const elsewhere = { width: 640, url: "https://elsewhere.example/640.webp" };
    expect(photoOf({ sizes: [{ width: 320, url: `${STORAGE}public/a/320.webp` }, elsewhere] })).toMatchObject({
      side: 320,
      sharper: null,
    });
    // Its own shape, once the answer says it: both sides, or neither.
    expect(photoOf({ width: 1600, height: 1000 })?.shape).toBe(1.6);
    expect(photoOf({ width: 1200, height: 1600 })?.shape).toBe(0.75);
    for (const over of [
      { width: 1600 },
      { width: 1600, height: 0 },
      { width: 5000, height: 10 },
      { width: "1", height: 1 },
    ])
      expect(photoOf(over)?.shape, JSON.stringify(over)).toBe(1);
    expect(photoOf({ kind: "exact" })?.kind).toBe("exact");
    // Without a kind the page knows, or an address its CSP allows, « Pas de photo ».
    for (const over of [
      { kind: "generated" },
      { kind: undefined },
      { sizes: [] },
      { sizes: undefined },
      { sizes: [{ width: 160, url: "https://elsewhere.example/160.webp" }] },
      { sizes: [{ width: 160, url: `${STORAGE}../../auth/v1/160.webp` }] },
      // Not a public copy (T14, T71).
      { sizes: [{ width: 160, url: `${STORAGE}sign/private/160.webp?token=x` }] },
      { sizes: [{ width: 160, url: `${STORAGE}public/../sign/private/160.webp` }] },
      { sizes: [{ width: 0, url: `${STORAGE}public/catalog/riz/160.webp` }] },
    ]) {
      expect(photoOf(over), JSON.stringify(over)).toBeNull();
    }
    expect(photoOf({ alt_text: undefined })?.alt).toBe("");
  });
});

describe("pickedReviews", () => {
  it("keeps FQ44's fields alone: the ratings, the text, the month and the response", () => {
    const picked = pickedReviews(
      reviews([review({ buyer_name: SENTINEL, purchase_id: SENTINEL, reservation_id: SENTINEL })], {
        next_cursor: "c2",
      }),
    );
    expect(picked).toEqual({
      count: 1,
      averages: { price_compliance: 4.6, accuracy: 5, availability: 4, service: 4.5, collection: 4 },
      items: [
        {
          ratings: RATINGS,
          text: "Produit conforme, retrait bien organisé.",
          month: "2026-11",
          response: "Merci pour votre retour.",
        },
      ],
      more: true,
    });
    expect(JSON.stringify(picked)).not.toContain(SENTINEL);
    expect(JSON.stringify(picked)).not.toContain("2026-11-20");
  });

  it("reads a review without text or response, and no next page", () => {
    const picked = pickedReviews(reviews([review({ text: undefined, response: undefined })]));
    expect(picked?.items[0]).toMatchObject({ text: null, response: null });
    expect(picked?.more).toBe(false);
  });

  it("has no averages with no review", () => {
    expect(pickedReviews({ summary: { reviews: 0 }, items: [] })).toEqual({
      count: 0,
      averages: null,
      items: [],
      more: false,
    });
  });

  it("refuses a page with a review that breaks the contract, or that disagrees with its count", () => {
    for (const broken of [
      review({ accuracy: 6 }),
      review({ service: 4.5 }),
      review({ collection: undefined }),
      review({ purchase_month: "2026-11-20" }),
      review({ purchase_month: "2026-13" }),
    ]) {
      expect(pickedReviews(reviews([review(), broken])), JSON.stringify(broken)).toBeNull();
    }
    // 24 reviews counted and none given would read "Aucun avis pour le moment"; more given than counted.
    expect(pickedReviews(reviews([], { summary: { reviews: 24 } }))).toBeNull();
    expect(pickedReviews(reviews([review(), review()], { summary: { reviews: 1 } }))).toBeNull();
    expect(pickedReviews(reviews([review(), review()], { summary: { reviews: 24 } }))?.items).toHaveLength(2);
    expect(pickedReviews(null)).toBeNull();
    expect(pickedReviews({ summary: { reviews: -1 }, items: [] })).toBeNull();
    expect(pickedReviews({ summary: { reviews: 1 } })).toBeNull();
    expect(pickedReviews({ items: [] })).toBeNull();
    expect(pickedReviews(reviews([review()], { summary: { reviews: 1, accuracy: 7 } }))?.averages).toBeNull();
  });
});

describe("the words", () => {
  it("keeps a title's numbers with their units (ux §22)", () => {
    expect(titleWords("Riz parfumé · sac de 25 kg")).toBe(`Riz parfumé · sac de 25${N}kg`);
    expect(titleWords("Eau · carton de 12 × 1,5 L")).toBe(`Eau · carton de 12 × 1,5${N}L`);
    expect(titleWords("Écran 43 pouces · 2 HDMI")).toBe("Écran 43 pouces · 2 HDMI");
  });

  it("writes the week as F12 does: runs of days, then a closed day", () => {
    expect(hoursLines([...WEEK])).toEqual([`Lundi–samedi · 8${N}h–18${N}h`, "Dimanche · fermé"]);
  });

  it("writes two periods, minutes, and a run that starts later in the week", () => {
    const hours = [
      { day: "monday", opens: "14:00", closes: "18:30" },
      { day: "monday", opens: "08:30", closes: "12:00" },
      { day: "tuesday", opens: "08:30", closes: "12:00" },
      { day: "tuesday", opens: "14:00", closes: "18:30" },
      { day: "saturday", opens: "09:00", closes: "13:00" },
    ] as const;
    expect(hoursLines(hours)).toEqual([
      `Lundi–mardi · 08:30–12${N}h, 14${N}h–18:30`,
      "Mercredi–vendredi · fermé",
      `Samedi · 9${N}h–13${N}h`,
      "Dimanche · fermé",
    ]);
    expect(hoursLines([])).toEqual([]);
  });
});

describe("openWords", () => {
  // Wednesday 2 December 2026; Ouagadougou keeps UTC. WEEK is Monday to Saturday, 8 h to 18 h.
  const at = (time: string, hours: readonly Period[] = WEEK) => openWords(hours, `2026-12-${time}:00Z`);
  const twice = (["wednesday", "saturday"] as const).flatMap((day) => [
    { day, opens: "15:00", closes: "19:00" },
    { day, opens: "08:30", closes: "12:00" },
  ]);

  it("says until when a shop is open, up to its closing minute", () => {
    expect(at("02T08:00")).toBe(`Ouverte jusqu’à 18${N}h`);
    expect(at("02T17:59")).toBe(`Ouverte jusqu’à 18${N}h`);
    expect(at("02T09:00", twice)).toBe(`Ouverte jusqu’à 12${N}h`);
  });

  it("reads the day's last minute as midnight, and joins an evening that goes past it", () => {
    const night = [
      { day: "wednesday", opens: "18:00", closes: "23:59" },
      { day: "thursday", opens: "00:00", closes: "02:00" },
      { day: "sunday", opens: "18:00", closes: "23:59" },
      { day: "monday", opens: "00:00", closes: "02:00" },
    ] as const;
    expect(at("02T20:00", night)).toBe(`Ouverte jusqu’à 2${N}h`);
    expect(at("02T23:59", night)).toBe(`Ouverte jusqu’à 2${N}h`);
    expect(at("03T01:59", night)).toBe(`Ouverte jusqu’à 2${N}h`);
    expect(at("03T02:00", night)).toBe(`Fermée · ouvre dimanche à 18${N}h`);
    // From Sunday's evening into Monday, on each side of the week's end.
    expect(at("06T23:30", night)).toBe(`Ouverte jusqu’à 2${N}h`);
    expect(at("07T01:00", night)).toBe(`Ouverte jusqu’à 2${N}h`);
    const late = [{ day: "wednesday", opens: "18:00", closes: "23:59" }] as const;
    expect(at("02T23:59", late)).toBe("Ouverte jusqu’à minuit");
    expect(at("02T12:00", [...late, { day: "wednesday", opens: "08:00", closes: "18:00" }])).toBe(
      "Ouverte jusqu’à minuit",
    );
    expect(at("03T00:00", late)).toBe(`Fermée · ouvre mercredi à 18${N}h`);
  });

  it("says a shop that doesn't close within the day is open day and night", () => {
    const always = DAYS.map((day) => ({ day, opens: "00:00", closes: "23:59" }));
    for (const time of ["02T00:00", "02T23:59", "06T20:00", "07T00:00"]) {
      expect(at(time, always), time).toBe("Ouverte jour et nuit");
    }
    // Closed on Sundays alone.
    expect(at("05T10:00", always.slice(0, 6))).toBe("Ouverte jusqu’à minuit");
    expect(at("06T10:00", always.slice(0, 6))).toBe(`Fermée · ouvre lundi à 0${N}h`);
    expect(at("07T10:00", always.slice(0, 6))).toBe("Ouverte jour et nuit");
  });

  it("says when it opens next: later the same day by its hour, another day by its name (T48)", () => {
    expect(at("02T07:59")).toBe(`Fermée · ouvre à 8${N}h`);
    expect(at("02T12:00", twice)).toBe(`Fermée · ouvre à 15${N}h`);
    expect(at("02T18:00")).toBe(`Fermée · ouvre jeudi à 8${N}h`);
    // Over Sunday, and round to the same day a week later.
    expect(at("05T18:30")).toBe(`Fermée · ouvre lundi à 8${N}h`);
    expect(at("06T10:00")).toBe(`Fermée · ouvre lundi à 8${N}h`);
    expect(at("02T19:00", twice)).toBe("Fermée · ouvre samedi à 08:30");
    expect(at("02T19:00", twice.slice(0, 2))).toBe("Fermée · ouvre mercredi prochain à 08:30");
  });

  it("says nothing of a shop that gave no hours", () => {
    expect(at("02T10:00", [])).toBeNull();
  });
});

describe("initialOf", () => {
  it("is the name's first letter or number, in capitals", () => {
    expect(initialOf("élégance Faso")).toBe("É");
    expect(initialOf("« 2 Frères »")).toBe("2");
    expect(initialOf("!")).toBe("");
  });

  it("writes the purchase's month, never a day (FQ44)", () => {
    expect(monthWords("2026-11")).toBe("Novembre 2026");
    expect(monthWords("2027-01")).toBe("Janvier 2027");
    expect(monthWords("2027-08")).toBe("Août 2027");
  });

  it("writes a rating as given and an average to one decimal, with the decimal comma", () => {
    expect(ratingWords(4)).toBe(`4${N}/${N}5`);
    expect(averageWords(4.6)).toBe(`4,6${N}/${N}5`);
    // A whole average has no decimal (F44: "5 / 5").
    expect(averageWords(5)).toBe(`5${N}/${N}5`);
  });
});

describe("the shop's plans", () => {
  const [FAN] =
    openapi.paths["/v1/storefronts/{public_id}"].get.responses["200"].content["application/json"].examples.with_a_plan
      .value.campaigns;
  const plans = (...campaigns: unknown[]) => pickedStorefront(view({}, { campaigns }), STORAGE)?.plans;
  // Its highest, lowest and starting prices are said here: the amounts of the contract's examples may change.
  const fan = (fields: Record<string, unknown> = {}) => ({
    ...FAN,
    maximum_xof: 15_000,
    lowest_xof: 10_000,
    starting_xof: undefined,
    ...fields,
  });

  it("reads the contract's own example as it stands", () => {
    expect(plans(FAN)).toMatchObject([
      { publicId: FAN?.id, price: { xof: FAN?.provisional_xof, startingXof: FAN?.starting_xof } },
    ]);
  });

  it("keeps what its line says, and no other field", () => {
    expect(plans(fan({ buyers: [SENTINEL], being_paid: 2 }))).toEqual([
      {
        publicId: "pl_ventilateur_boutique_a",
        simulated: true,
        title: "Ventilateur sur pied 16 pouces",
        pack: null,
        photo: null,
        condition: "new",
        price: {
          xof: 13_500,
          from: 10,
          provisional: true,
          mostXof: 15_000,
          lowestXof: 10_000,
          startingXof: null,
          fees: false,
        },
        confirmed: 17,
        places: 30,
        closedToNew: null,
        opensAt: null,
        closesAt: "2026-12-04T18:00:00Z",
      },
    ]);
  });

  it("says no number of buyers for the maximum of a plan paid in full, which may be one no success brings (ADR-085)", () => {
    const full = { upfront: { kind: "full", amount_xof: 15_000, fees_xof: 0, total_xof: 15_000 } };
    expect(plans(fan({ ...full, confirmed: 3, provisional_xof: 15_000 }))).toMatchObject([
      { price: { xof: 15_000, from: null, provisional: false } },
    ]);
  });

  it("says the shop's price without the plan beside the plan's", () => {
    expect(plans(fan({ starting_xof: 16_000 }))).toMatchObject([{ price: { xof: 13_500, startingXof: 16_000 } }]);
  });

  it("gives no price of the moment before the opening", () => {
    const later = plans(fan({ state: "scheduled", opens_at: "2026-12-03T08:00:00Z" }));
    expect(later).toMatchObject([
      { price: { xof: 15_000, provisional: false, mostXof: null }, opensAt: "2026-12-03T08:00:00Z" },
    ]);
  });

  it("tells none from not said, and from not readable", () => {
    expect(plans()).toEqual([]);
    expect(pickedStorefront(view(), STORAGE)?.plans).toBe("unsaid");
    expect(pickedStorefront(view({}, { campaigns: null }), STORAGE)?.plans).toBeNull();
    for (const broken of [
      { maximum_xof: undefined },
      { starting_xof: 15_000 },
      { provisional_xof: undefined },
      // A price above its maximum.
      { provisional_xof: 15_001 },
      // A lowest price above the one of the moment, and more buyers than places.
      { lowest_xof: 13_501 },
      { confirmed: 31 },
      { minimum: undefined },
      { state: "successful" },
      { id: "../boutique" },
      { upfront: { kind: "deposit" } },
      // A whole price paid now that isn't the maximum, and a deposit that is.
      { upfront: { kind: "full", amount_xof: 13_500, fees_xof: 0, total_xof: 13_500 } },
      { upfront: { kind: "deposit", amount_xof: 15_000, fees_xof: 0, total_xof: 15_000 } },
      { product: { ...FAN?.product, condition: "ancien" } },
      { closes_at: "demain" },
      { simulated: undefined },
      { product: {} },
    ]) {
      expect(plans(fan(), fan({ id: "pl_2", ...broken })), JSON.stringify(broken)).toBeNull();
    }
  });

  it("leaves out a plan whose end has come at the time of the read", () => {
    expect(plans(fan({ closes_at: "2026-12-02T10:00:00Z" }))).toEqual([]);
    expect(plans(fan({ closes_at: "2026-12-02T10:00:01Z" }))).toHaveLength(1);
  });
});
