// W03's model (src/storefront.ts): what the public storefront shows, picked field by field from the
// API's answers (T9), and its words: the hours, the purchase's month, the ratings (FQ44).
import { ID_PATTERN } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import {
  averageWords,
  hoursLines,
  isPublicId,
  monthWords,
  pickedReviews,
  pickedStorefront,
  ratingWords,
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
      standing: "verified",
      ...storefront,
    },
    other_branches: [{ public_id: SENTINEL, name: SENTINEL, zone: { id: "z", name: SENTINEL }, standing: "verified" }],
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
      businessName: "Awa Commerce",
      zone: "Gounghin",
      locality: "Ouagadougou",
      address: "Avenue Kwamé N’Krumah",
      landmark: "Face à la pharmacie",
      hours: WEEK,
      photos: [{ url: `${STORAGE}sign/branch/front.jpg?token=x`, width: 1200, height: 900 }],
      standing: "verified",
      serverTime: "2026-12-02T10:00:00Z",
    });
    expect(JSON.stringify(picked)).not.toContain(SENTINEL);
    expect(JSON.stringify(picked)).not.toContain("sf_maison_awa");
  });

  it("leaves the business name out where it is the branch's own", () => {
    expect(pickedStorefront(view({ business_name: "Maison Awa" }), STORAGE)?.businessName).toBeNull();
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
      { url: `${STORAGE}public/a.jpg`, width: 800, height: 600 },
      { url: `${STORAGE}public/f.jpg`, width: 800, height: 600 },
    ]);
    expect(pickedStorefront(view({ photos }), null)?.photos).toEqual([]);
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
  it("writes the week as F12 does: runs of days, then a closed day", () => {
    expect(hoursLines([...WEEK])).toEqual([
      { text: `Lundi–samedi · 8${N}h–18${N}h`, closed: false },
      { text: "Dimanche · fermé", closed: true },
    ]);
  });

  it("writes two periods, minutes, and a run that starts later in the week", () => {
    const hours = [
      { day: "monday", opens: "14:00", closes: "18:30" },
      { day: "monday", opens: "08:30", closes: "12:00" },
      { day: "tuesday", opens: "08:30", closes: "12:00" },
      { day: "tuesday", opens: "14:00", closes: "18:30" },
      { day: "saturday", opens: "09:00", closes: "13:00" },
    ] as const;
    expect(hoursLines(hours).map((line) => line.text)).toEqual([
      `Lundi–mardi · 08:30–12${N}h, 14${N}h–18:30`,
      "Mercredi–vendredi · fermé",
      `Samedi · 9${N}h–13${N}h`,
      "Dimanche · fermé",
    ]);
    expect(hoursLines([])).toEqual([]);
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
