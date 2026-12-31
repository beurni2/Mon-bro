// B31's words and its whitelists (slice 9; docs/plans/stage-2-app-storefront.md): what the page takes
// of the public answers (T9; FQ44), whether it's open by the server's clock (T1, T4), and the
// lines handoff 3's part 1 draws (F56 to F59).
import openapi from "@monbro/contracts/openapi.json";
import { BRANCH_TIME_ZONE } from "@monbro/domain/format";

import type { Period } from "../src/api/pro.ts";
import { isPublicStorefront, type StorefrontBody, type StorefrontReviewsBody } from "../src/api/shapes.ts";
import { reviewsOf, shopOf } from "../src/api/storefront.ts";
import { tb, tp } from "../src/copy/index.ts";
import { WEEK } from "../src/pro/words.ts";
import { newestLine, openLineOf, reviewViewOf, shopViewOf } from "../src/requests/shopWords.ts";

type Examples = Record<string, { value: unknown }>;
const answers = (path: string) =>
  (openapi.paths as unknown as Record<string, { get: { responses: Record<string, unknown> } }>)[path]?.get.responses[
    "200"
  ] as { content: { "application/json": { examples: Examples } } };
const example = (path: string, name: string) => {
  const found = answers(path).content["application/json"].examples[name];
  if (!found) throw new Error(`no example ${name}`);
  return found.value;
};
const PAGE = "/v1/storefronts/{public_id}";
const awa = example(PAGE, "maison_awa") as StorefrontBody;
const sells = example(PAGE, "with_products") as StorefrontBody;
const [theirPlan] = (example(PAGE, "with_a_plan") as StorefrontBody).campaigns ?? [];
if (!theirPlan) throw new Error("no plan in the example");
const plan = { ...theirPlan, shop: { ...theirPlan.shop, public_id: awa.storefront.public_id } };
const several = example(`${PAGE}/reviews`, "several") as StorefrontReviewsBody;

const at = (iso: string) => Date.parse(iso);
const NOW = at("2026-12-02T08:40:00Z");
const week = (days: Period["day"][], opens = "08:00", closes = "18:00"): Period[] =>
  days.map((day) => ({ day, opens, closes }));
const SIX = week(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]);

test("only the public projection's fields get past shopOf, and never a field the contract doesn't name (T9)", () => {
  const planted = {
    ...awa,
    owner_phone: "+226 00 00 00 27",
    storefront: {
      ...awa.storefront,
      legal_name: "SENTINEL",
      categories: [{ id: "cat_a", name: "Électronique", shops: "SENTINEL" }],
      phone_suffix: "27",
      photos: [
        {
          url: "https://photos.example/facade.webp",
          small_url: "https://photos.example/facade-640.webp",
          width: 1200,
          height: 900,
          id: "SENTINEL",
          taken_at: "SENTINEL",
        },
        // The server hasn't made its small copy yet; then one that isn't an address a page may load.
        { url: "https://photos.example/rayon.webp", width: 1200, height: 900 },
        { url: "https://photos.example/caisse.webp", small_url: "http://photos.example/c.webp", width: 9, height: 9 },
        { url: "file:///SENTINEL.jpg", width: 1200, height: 900 },
      ],
    },
    other_branches: awa.other_branches.map((one) => ({ ...one, address: "SENTINEL" })),
    products: (sells.products ?? []).map(({ variant, price }) => ({
      variant,
      ...(price ? { price: { ...price, private_answer: 9_000, phone: "27" } } : {}),
      stock: "SENTINEL",
      details: "SENTINEL",
    })),
    product_count: 3,
    campaigns: [{ ...plan, buyers: ["SENTINEL"], shop: { ...plan.shop, phone: "SENTINEL" }, floor_xof: 9_000 }],
  } as unknown as StorefrontBody;
  const shop = shopOf(planted);
  expect(Object.keys(shop).sort()).toEqual([
    "categories",
    "front",
    "others",
    "photos",
    "plans",
    "productCount",
    "products",
    "serverTime",
  ]);
  // Its public photos (`StorefrontPhoto`, B31): their addresses alone, the small copy for the page when there's one
  // (T52), and none this version can't draw.
  expect(shop.photos).toEqual([
    { small: "https://photos.example/facade-640.webp", large: "https://photos.example/facade.webp" },
    { small: "https://photos.example/rayon.webp", large: "https://photos.example/rayon.webp" },
    { small: "https://photos.example/caisse.webp", large: "https://photos.example/caisse.webp" },
  ]);
  expect(shop.categories).toEqual([{ id: "cat_a", name: "Électronique" }]);
  // Its products (ADR-100): the pack, and its price of the day with when it was confirmed and its end, or none.
  expect(shop.products).toHaveLength(3);
  for (const one of shop.products) expect(Object.keys(one).sort()).toEqual(["entry", "price"]);
  expect(shop.products[2]?.price).toBeNull();
  expect(Object.keys(shop.products[0]?.price ?? {}).sort()).toEqual(["amount", "confirmedAt", "expiresAt", "id"]);
  // Its Plans d'offre (Stage 6, slice 11): what B15's line reads of them.
  expect(shop.plans).toHaveLength(1);
  expect(shop.plans[0]?.shop).toEqual({
    publicId: plan.shop.public_id,
    name: plan.shop.name,
    zone: plan.shop.zone.name,
    zoneId: plan.shop.zone.id,
  });
  expect(Object.keys(shop.front).sort()).toEqual(
    [
      "address",
      "business_name",
      "category_ids",
      "hours",
      "landmark",
      "locality",
      "name",
      "public_id",
      "standing",
      "zone",
    ].sort(),
  );
  expect(shop.others.map((one) => Object.keys(one).sort())).toEqual([["name", "publicId", "standing", "zone"]]);
  expect(JSON.stringify(shop)).not.toMatch(/sentinel|226|phone|private/i);
  // Another shop's plan isn't its own, and one this version can't read doesn't take the page away.
  const others = [
    { ...plan, shop: { ...plan.shop, public_id: "bq_autre" } },
    { ...plan, id: "cmp_new", state: "postponed" },
  ];
  const page = { ...planted, campaigns: [plan, ...others] } as unknown as StorefrontBody;
  expect(isPublicStorefront(page)).toBe(true);
  expect(shopOf(page).plans.map(({ id }) => id)).toEqual([plan.id]);
  // « Simulation » is the plans' shown, not one's that has closed.
  const [simulated] = shop.plans;
  if (!simulated) throw new Error("no plan");
  const real = { ...simulated, id: "cmp_real", simulated: false, closesAt: "2027-01-01T18:00:00.000Z" };
  const after = Date.parse(simulated.closesAt) + 1_000;
  expect(shopViewOf({ ...shop, plans: [simulated, real] }, after)).toMatchObject({ simulated: false });
});

test("a review keeps its ratings, text, month and response: never its buyer, a day or a price (FQ44)", () => {
  const [first] = several.items;
  if (!first) throw new Error("no review");
  const planted = {
    ...several,
    items: [{ ...first, buyer: "Ben", purchase_id: "pur_sentinel", created_at: "2026-12-03T10:00:00Z", amount_xof: 1 }],
  } as unknown as StorefrontReviewsBody;
  const { items, more } = reviewsOf(planted);
  expect(more).toBe(true);
  expect(items).toHaveLength(1);
  expect(Object.keys(items[0] ?? {}).sort()).toEqual(["id", "month", "ratings", "response", "text"]);
  expect(JSON.stringify(items)).not.toMatch(/Ben|sentinel|2026-12-03|amount/);
  const [review] = items;
  if (!review) throw new Error("no review");
  expect(reviewViewOf(review)).toEqual({
    id: first.id,
    month: "Décembre 2026",
    rows: [
      { label: "Respect du prix", value: "5 / 5" },
      { label: "Conformité du produit", value: "5 / 5" },
      { label: "Disponibilité", value: "4 / 5" },
      { label: "Service", value: "5 / 5" },
      { label: "Retrait", value: "4 / 5" },
    ],
    text: first.text,
    response: "Merci pour votre achat et à bientôt.",
  });
});

test("open until when, or when it opens next, by the server's clock in branch time (F58; T1, T4)", () => {
  // The days are counted in UTC: the one zone branches are in, without daylight saving time.
  expect(BRANCH_TIME_ZONE).toBe("Africa/Ouagadougou");
  const says = (hours: Period[], iso: string) => openLineOf(hours, at(iso))?.replace(/\s/gu, " ");
  // Saturday 5 December 2026: from its first minute to its last.
  expect(says(SIX, "2026-12-05T07:59:59Z")).toBe("Fermée · ouvre à 8 h");
  expect(says(SIX, "2026-12-05T08:00:00Z")).toBe("Ouverte jusqu’à 18 h");
  expect(says(SIX, "2026-12-05T17:59:59Z")).toBe("Ouverte jusqu’à 18 h");
  expect(says(SIX, "2026-12-05T18:00:00Z")).toBe("Fermée · ouvre lundi à 8 h");
  expect(says(SIX, "2026-12-06T14:00:00Z")).toBe("Fermée · ouvre demain à 8 h");
  // Two periods in a day: closed between them; the next day it opens, whatever is between, over a year's end.
  const friday = [...week(["friday"], "15:00", "19:00"), ...week(["friday"], "08:30", "12:30")];
  expect(says(friday, "2026-12-11T13:00:00Z")).toBe("Fermée · ouvre à 15 h");
  expect(says(friday, "2026-12-11T19:00:00Z")).toBe("Fermée · ouvre vendredi prochain à 08:30");
  expect(says(friday, "2026-12-31T09:00:00Z")).toBe("Fermée · ouvre demain à 08:30");
  // Until midnight, which its last minute is before.
  expect(says(week(["friday"], "20:00", "23:59"), "2026-12-11T23:59:30Z")).toBe("Ouverte jusqu’à minuit");
  // A night's periods end on the day they start: 18 h to 2 h is two that touch, Sunday's going on into Monday's.
  const nights = WEEK.flatMap((day) => [...week([day], "18:00", "23:59"), ...week([day], "00:00", "02:00")]);
  expect(says(nights, "2026-12-11T22:00:00Z")).toBe("Ouverte jusqu’à 2 h");
  expect(says(nights, "2026-12-13T22:00:00Z")).toBe("Ouverte jusqu’à 2 h");
  expect(says(nights, "2026-12-14T01:59:00Z")).toBe("Ouverte jusqu’à 2 h");
  expect(says(nights, "2026-12-14T02:00:00Z")).toBe("Fermée · ouvre à 18 h");
  expect(says(week([...WEEK], "00:00", "23:59"), "2026-12-13T22:00:00Z")).toBe("Ouverte jour et nuit");
  // Open one day a week: the same day of the next one.
  expect(says(friday, "2026-12-11T19:30:00Z")).toBe("Fermée · ouvre vendredi prochain à 08:30");
  // No hours at all say nothing.
  expect(openLineOf([], NOW)).toBeNull();
});

test("the page's view: the place, the landmark or its absence, the week, and the other branches (F56, F57, F59)", () => {
  const view = shopViewOf(shopOf(awa), NOW);
  expect(view).toMatchObject({
    name: "Maison Awa",
    line: "Gounghin",
    address: "Adresse fictive, Gounghin",
    landmark: "Repère · Repère fictif",
    open: "Ouverte jusqu’à 19\u00A0h",
    others: [{ publicId: "bq_5Tn4Vd2Ye8", name: "Boutique Awa", zone: "Pissy", closed: true }],
  });
  expect(view.hours.at(-1)).toBe("Dimanche · fermé");
  const front = { ...awa.storefront };
  delete front.landmark;
  const bare = shopOf({ ...awa, storefront: { ...front, address: "", hours: [] } });
  expect(shopViewOf(bare, NOW)).toMatchObject({
    // Its zone stands under its name already; nothing is said of what the shop hasn't given.
    address: null,
    landmark: null,
    hours: [],
    open: null,
  });
  // A shop that welcomes no buyer for now never also says it opens on Monday.
  const closed = shopOf({ ...awa, storefront: { ...awa.storefront, standing: "closed", hours: SIX } });
  expect(shopViewOf(closed, at("2026-12-06T14:00:00Z")).open).toBeNull();
});

test("how many of the newest reviews are shown", () => {
  const reviews = reviewsOf(several);
  const [one] = reviews.items;
  if (!one) throw new Error("no review");
  expect(newestLine({ items: [one, one], more: true })).toBe("Les 2 avis les plus récents sont affichés.");
  expect(newestLine({ items: [one], more: true })).toBe("L’avis le plus récent est affiché.");
  expect(newestLine({ items: [one, one], more: false })).toBeNull();
});

test("what a shop's preview promises is what its page says: the same words for each standing (M20, B31; FQ42)", () => {
  for (const standing of ["verified", "restricted", "closed"] as const) {
    expect(tb(`shop.standing.${standing}.title`)).toBe(tp(`storefront.standing.${standing}.title`));
    expect(tb(`shop.standing.${standing}.line`)).toBe(tp(`storefront.standing.${standing}.line`));
  }
});
