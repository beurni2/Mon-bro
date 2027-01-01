// The API's answers W01's smoke tests read, served by the test double e2e/fake-api.ts by the plan's id: the
// contract's own examples of `getCampaign`, which its tests check, and what they leave out, made from them.
// Any other id answers NOT_FOUND, as an unknown id and a draft do (T7). e2e/plan.spec.ts's first test checks
// each against the contract. SENTINEL sits in every field the page must never show.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };

import { error, SENTINEL, SHAPES, STORAGE, UNSAID_XOF, type Answer } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const EXAMPLES: Readonly<Record<string, { readonly value: Body }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

const object = (value: unknown) => value as Record<string, unknown>;

function example(name: string): Body {
  const body = EXAMPLES[name]?.value;
  if (body === undefined) throw new Error(`The contract has no example ${name} of getCampaign`);
  return body;
}

/** What nobody may read on the page: the ids, and what a later contract could add (T9, T10). */
function planted(body: Body, more: Body = {}): Answer {
  const product = object(body["product"]);
  const shop = object(body["shop"]);
  return {
    status: 200,
    body: {
      ...body,
      id: SENTINEL,
      product: { ...product, variant: { ...object(product["variant"]), id: SENTINEL } },
      shop: { ...shop, zone: { ...object(shop["zone"]), id: SENTINEL } },
      being_paid: SENTINEL,
      buyers: [{ name: SENTINEL, phone: SENTINEL }],
      // A shop's price without the plan, which no page says any more (ADR-106).
      starting_xof: UNSAID_XOF,
      ...more,
    },
  };
}

const fan = example("deposit");
const rice = example("full_payment");
const nobody = object(example("scheduled"));

/** The rice's variant, with its approved photograph and a pack its title doesn't state. */
const photographed = (kind: "exact" | "representative") => {
  const product = object(rice["product"]);
  return {
    product: {
      ...product,
      variant: {
        ...object(product["variant"]),
        id: SENTINEL,
        title: "Riz parfumé Marque du Marché",
        pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
        image: {
          id: SENTINEL,
          kind,
          alt_text: "Sac de riz parfumé de 25 kg, vu de face",
          ...SHAPES.riz,
          sizes: [{ width: 160, url: `${STORAGE}public/catalog/riz/160.webp` }],
        },
      },
    },
  };
};

/** The fan at its second price. */
const comeDown: Body = {
  confirmed: 22,
  provisional_xof: 12_000,
  tiers: (fan["tiers"] as Body[]).map((one, index) => ({ ...one, current: index === 1 })),
  next: { missing: 8, unit_xof: 10_000 },
};

/** The fan with one price for all; its deposit with the partner's fees. */
const onePrice: Body = {
  lowest_xof: 13_500,
  tiers: [{ from: 10, to: 30, unit_xof: 13_500, current: true }],
  next: undefined,
};
const withFees = { kind: "deposit", amount_xof: 3_000, fees_xof: 150, total_xof: 3_150 };

/** The rice's own terms before ADR-085: a price from one buyer, which everyone pays now. */
const keptTerms = (held: number): Body => ({
  maximum_xof: 14_000,
  upfront: { kind: "full", amount_xof: 14_000, fees_xof: 0, total_xof: 14_000 },
  tiers: [{ from: 1, to: 29, unit_xof: 14_000 }, ...(rice["tiers"] as Body[])].map((tier, index) => ({
    ...tier,
    current: index === held,
  })),
});

/** One of a product's photographs, in the sizes the server makes. */
const photo = (name: string, kind: "exact" | "representative" = "exact") => ({
  id: SENTINEL,
  kind,
  alt_text: `Ventilateur sur pied, ${name}`,
  ...SHAPES[name as keyof typeof SHAPES],
  sizes: [160, 320, 640, 1200].map((width) => ({
    width,
    url: `${STORAGE}public/catalog/${name}/${String(width)}.webp`,
  })),
});

const longest = (body: Body, more: Body = {}): Answer =>
  planted(body, {
    product: {
      ...object(body["product"]),
      condition: "used",
      variant: {
        ...object(object(body["product"])["variant"]),
        id: SENTINEL,
        title:
          "Réfrigérateur-congélateur deux portes Samsung RT38 de 380 litres, classe énergétique A+, froid ventilé, couleur argent X",
        pack: { count: 12, size: { value: 1.5, unit: "l" }, container: "carton" },
      },
    },
    shop: {
      public_id: "bq_3Wd8Pq1Hs6",
      name: "Électroménager Sainte-Thérèse d’Ouagadougou, de Koudougou et de leurs environs X",
      zone: { id: SENTINEL, name: "Zone commerciale de Ouaga 2000" },
    },
    maximum_xof: 1_285_000,
    lowest_xof: 1_190_000,
    provisional_xof: 1_285_000,
    upfront: { kind: "full", amount_xof: 1_285_000, fees_xof: 0, total_xof: 1_285_000 },
    tiers: [
      { from: 30, to: 74, unit_xof: 1_285_000, current: true },
      { from: 75, to: 75, unit_xof: 1_190_000, current: false },
    ],
    next: { missing: 13, unit_xof: 1_190_000 },
    ...more,
  });

export const PLANS: Readonly<Record<string, Answer>> = {
  ...Object.fromEntries(Object.keys(EXAMPLES).map((name) => [name, planted(example(name))])),
  // Paid in full, with the buyer's fees and the product's photograph.
  fees: planted(rice, {
    ...photographed("exact"),
    upfront: { kind: "full", amount_xof: 12_500, fees_xof: 150, total_xof: 12_650 },
  }),
  // The same at its last price.
  fees_lowest: planted(rice, {
    confirmed: 75,
    provisional_xof: 12_000,
    tiers: (rice["tiers"] as Body[]).map((tier, index, all) => ({ ...tier, current: index === all.length - 1 })),
    next: undefined,
    full_for_now: true,
    upfront: { kind: "full", amount_xof: 12_500, fees_xof: 150, total_xof: 12_650 },
  }),
  representative: planted(rice, photographed("representative")),
  // Real money, a used product without a warranty, one piece from a lower price, and leaving no longer possible.
  real: planted(fan, {
    simulated: false,
    product: { ...object(fan["product"]), condition: "used" },
    warranty_months: 0,
    confirmed: 19,
    next: { missing: 1, unit_xof: 12_000 },
    cancel_before: "2026-12-03T09:00:00Z",
  }),
  // The fan with nobody yet, and with one piece missing for its minimum (spec §11).
  nobody: planted(example("first_buyers"), { confirmed: 0, next: { missing: 20, unit_xof: 12_000 } }),
  one_missing: planted(example("first_buyers"), { confirmed: 9, next: { missing: 11, unit_xof: 12_000 } }),
  // One piece is enough.
  one_piece: planted(example("first_buyers"), {
    minimum: 1,
    confirmed: 0,
    tiers: (fan["tiers"] as Body[]).map((tier, index) => (index === 0 ? { ...tier, from: 1 } : tier)),
    next: { missing: 20, unit_xof: 12_000 },
  }),
  // One price from the minimum to the last place (T31).
  one_price: planted(fan, onePrice),
  one_price_fees: planted(fan, { ...onePrice, upfront: withFees }),
  one_price_few: planted(example("first_buyers"), { ...onePrice, upfront: withFees }),
  // Paid in full, and published before the highest price was the one at the minimum: it keeps its terms (ADR-085).
  kept_terms: planted(rice, keptTerms(1)),
  kept_terms_few: planted(rice, {
    ...keptTerms(0),
    confirmed: 12,
    provisional_xof: 14_000,
    next: { missing: 18, unit_xof: 12_500 },
  }),
  // The same, whose minimum is its last price.
  kept_terms_last: planted(rice, {
    ...keptTerms(0),
    minimum: 75,
    tiers: [
      { from: 1, to: 74, unit_xof: 14_000, current: true },
      { from: 75, to: 75, unit_xof: 12_000, current: false },
    ],
    confirmed: 40,
    provisional_xof: 14_000,
    next: { missing: 35, unit_xof: 12_000 },
  }),
  // A price that has come down and can still fall: once nobody can leave, with fees, in a plan stopped since.
  price_held: planted(fan, { ...comeDown, cancel_before: "2026-12-03T09:00:00Z" }),
  price_fees: planted(fan, {
    ...comeDown,
    upfront: withFees,
  }),
  price_stopped: planted(fan, { ...comeDown, suspended: true }),
  // The same, open: the first price struck out over it.
  dropped: planted(fan, comeDown),
  // Its shop has moved, and the plan ended well (FQ176).
  moved_ended: planted(example("successful"), { pickup: example("new_address")["pickup"] }),
  // One day to collect.
  one_day: planted(fan, { pickup: { ...object(fan["pickup"]), until: "2026-12-05T18:00:00Z" } }),
  until_midnight: planted(fan, { pickup: { ...object(fan["pickup"]), until: "2026-12-12T00:00:00Z" } }),
  // Several photographs of the product (ADR-084), the last one of a product like it; and as many of one kind.
  photos: planted(fan, { images: [photo("face"), photo("dos"), photo("carton", "representative")] }),
  five_photos: planted(fan, { images: ["face", "dos", "grille", "pied", "carton"].map((name) => photo(name)) }),
  // One photograph: taken wide, upright or square, or its shape unsaid.
  photo_wide: planted(fan, { images: [photo("face")] }),
  photo_upright: planted(fan, { images: [photo("dos")] }),
  photo_square: planted(fan, { images: [photo("grille")] }),
  photo_unsaid: planted(fan, { images: [photo("pied")] }),
  // For the share image: the catalog's longest title and a shop's longest name, in a pack of its own, with
  // the largest amounts and dates it may meet; and a short name in capitals, used.
  long_names: longest(rice),
  long_word: planted(rice, {
    shop: { ...object(rice["shop"]), name: "ÉtablissementsOuédraogoEtFrères" },
  }),
  long_dropped: longest(rice, {
    provisional_xof: 1_240_000,
    upfront: { kind: "full", amount_xof: 1_285_000, fees_xof: 150, total_xof: 1_285_150 },
    tiers: [
      { from: 30, to: 49, unit_xof: 1_285_000, current: false },
      { from: 50, to: 74, unit_xof: 1_240_000, current: true },
      { from: 75, to: 75, unit_xof: 1_190_000, current: false },
    ],
  }),
  long_opening: longest(rice, {
    state: "scheduled",
    opens_at: "2027-09-27T10:30:00Z",
    closes_at: "2027-09-30T18:00:00Z",
    upfront: { kind: "full", amount_xof: 1_285_000, fees_xof: 150, total_xof: 1_285_150 },
  }),
  capitals: planted(fan, {
    product: {
      ...object(fan["product"]),
      condition: "used",
      variant: {
        ...object(object(fan["product"])["variant"]),
        id: SENTINEL,
        title: "TÉLÉVISEUR SAMSUNG SMART 43 POUCES",
      },
    },
    shop: { ...object(fan["shop"]), name: "Wẽnd Kũuni", zone: { id: SENTINEL, name: "Bẽoog-neere" } },
  }),
  unwritable: planted(fan, { shop: { ...object(fan["shop"]), name: "متجر" } }),
  // The check of the last payments lasts longer than expected (spec §33).
  verifying_late: planted(example("verifying"), { server_time: "2026-12-04T18:25:00Z" }),
  // Cancelled before anybody paid: no money to speak of.
  cancelled_empty: planted(example("cancelled"), { confirmed: 0 }),
  // Stopped before its opening, and one that leaves no way back once paid.
  scheduled_stopped: planted(nobody, { suspended: true, cancel_before: String(nobody["opens_at"]) }),
  // Stopped, and too late to leave.
  stopped_late: planted(example("suspended"), { cancel_before: "2026-12-03T09:00:00Z" }),
  // The check of a plan its minimum would end, and what it becomes; one that nobody paid.
  verifying_short: planted(example("verifying"), {
    confirmed: 7,
    provisional_xof: 13_500,
    tiers: (fan["tiers"] as Body[]).map((one, index) => ({ ...one, current: index === 0 })),
  }),
  unsuccessful_fees: planted(example("unsuccessful"), {
    upfront: { kind: "deposit", amount_xof: 2_000, fees_xof: 50, total_xof: 2_050 },
  }),
  unsuccessful_empty: planted(example("unsuccessful"), { confirmed: 0 }),
  // Up to three pieces each and no minimum (ADR-095): with the partner's fees, paid in full, and over before anybody
  // reserved.
  several_fees: planted(example("several_each"), { upfront: withFees }),
  several_full: planted(example("several_each"), {
    upfront: { kind: "full", amount_xof: 13_500, fees_xof: 0, total_xof: 13_500 },
    balance: { now_xof: 0, most_xof: 0 },
  }),
  several_nobody: planted(example("unsuccessful"), {
    confirmed: 0,
    minimum: 1,
    max_each: 3,
    tiers: (example("unsuccessful")["tiers"] as Body[]).map((tier, at) => (at === 0 ? { ...tier, from: 1 } : tier)),
  }),
  // Closed just before midnight: the price is expected the next day.
  midnight: planted(nobody, {
    state: "open",
    opens_at: String(fan["opens_at"]),
    server_time: String(fan["server_time"]),
    closes_at: "2026-12-08T23:55:00Z",
    result_expected_at: "2026-12-09T00:05:00Z",
  }),
  // Answers that break the contract, or contradict themselves: never half a page, never a false price.
  no_maximum: planted(fan, { maximum_xof: 14_000 }),
  wrong_price: planted(fan, { provisional_xof: 12_000 }),
  // An API that refuses, and one slow to say NOT_FOUND.
  refused: error("RATE_LIMITED", { retry_after_seconds: 30 }),
  slow_missing: { ...error("NOT_FOUND"), delayMs: 4000 },
};
