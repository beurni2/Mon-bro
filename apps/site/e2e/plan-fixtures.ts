// The API's answers W01's smoke tests read, served by the test double e2e/fake-api.ts by the plan's id: the
// contract's own examples of `getCampaign`, which its tests check, and what they leave out, made from them.
// Any other id answers NOT_FOUND, as an unknown id and a draft do (T7). e2e/plan.spec.ts's first test checks
// each against the contract. SENTINEL sits in every field the page must never show.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };

import { error, SENTINEL, STORAGE, type Answer } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const EXAMPLES: Readonly<Record<string, { readonly value: Body }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

const object = (value: unknown) => value as Record<string, unknown>;

/** Each plan's prices, from how many buyers, said here: the amounts of the contract's examples may change. */
const PRICES: Readonly<Record<string, readonly (readonly [from: number, xof: number])[]>> = {
  var_ventilateur_sur_pied: [
    [1, 15_000],
    [10, 13_500],
    [20, 12_000],
    [30, 10_000],
  ],
  var_riz_parfume_marque_du_marche_25kg: [
    [1, 14_000],
    [30, 12_500],
    [75, 12_000],
  ],
  var_kit_solaire_100w: [
    [1, 85_000],
    [15, 75_000],
    [25, 70_000],
  ],
};

/** An example of the contract at its plan's own prices: the rest is the example's. */
function example(name: string): Body {
  const body = EXAMPLES[name]?.value;
  if (body === undefined) throw new Error(`The contract has no example ${name} of getCampaign`);
  const prices = PRICES[String(object(object(body["product"])["variant"])["id"])];
  const [first] = prices ?? [];
  if (prices === undefined || first === undefined) return body;
  const [confirmed, places] = [Number(body["confirmed"]), Number(body["places"])];
  const held = prices.findLastIndex(([from]) => from <= Math.max(confirmed, 1));
  const priced = "provisional_xof" in body || "final_xof" in body;
  const [maximum, now, next] = [first[1], prices[held]?.[1] ?? 0, prices[held + 1]];
  const upfront = object(body["upfront"]);
  const paid = upfront["kind"] === "full" ? maximum : Number(upfront["amount_xof"]);
  return {
    ...body,
    maximum_xof: maximum,
    ...("provisional_xof" in body ? { provisional_xof: now } : {}),
    ...("final_xof" in body ? { final_xof: now } : {}),
    upfront: { ...upfront, amount_xof: paid, total_xof: paid + Number(upfront["fees_xof"]) },
    ...("balance" in body ? { balance: { now_xof: Math.max(now - paid, 0), most_xof: maximum - paid } } : {}),
    ...("next" in body && next !== undefined ? { next: { missing: next[0] - confirmed, unit_xof: next[1] } } : {}),
    tiers: prices.map(([from, unit_xof], index) => ({
      from,
      to: (prices[index + 1]?.[0] ?? places + 1) - 1,
      unit_xof,
      current: priced && index === held,
    })),
  };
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
          sizes: [{ width: 160, url: `${STORAGE}public/catalog/riz/160.webp` }],
        },
      },
    },
  };
};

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
    maximum_xof: 1_310_000,
    provisional_xof: 1_285_000,
    upfront: { kind: "full", amount_xof: 1_310_000, fees_xof: 0, total_xof: 1_310_000 },
    tiers: [
      { from: 1, to: 29, unit_xof: 1_310_000, current: false },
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
    upfront: { kind: "full", amount_xof: 14_000, fees_xof: 150, total_xof: 14_150 },
  }),
  representative: planted(rice, photographed("representative")),
  // Real money, a used product without a warranty, one buyer from a lower price, and leaving no longer possible.
  real: planted(fan, {
    simulated: false,
    product: { ...object(fan["product"]), condition: "used" },
    warranty_months: 0,
    confirmed: 19,
    next: { missing: 1, unit_xof: 12_000 },
    cancel_before: "2026-12-03T09:00:00Z",
  }),
  // The fan with nobody yet: the maximum is the price of the moment (spec §11).
  nobody: planted(example("first_buyers"), {
    confirmed: 0,
    next: { missing: 10, unit_xof: 13_500 },
  }),
  // Prices that start at the minimum, below which a plan has none (T31), with nobody yet.
  from_minimum: planted(fan, {
    confirmed: 0,
    maximum_xof: 13_500,
    provisional_xof: 13_500,
    balance: { now_xof: 0, most_xof: 10_500 },
    next: { missing: 20, unit_xof: 12_000 },
    tiers: [
      { from: 10, to: 19, unit_xof: 13_500, current: true },
      { from: 20, to: 29, unit_xof: 12_000, current: false },
      { from: 30, to: 30, unit_xof: 10_000, current: false },
    ],
  }),
  // For the share image: the catalog's longest title and a shop's longest name, in a pack of its own, with
  // the largest amounts and dates it may meet; and a short name in capitals, used.
  long_names: longest(rice),
  long_opening: longest(rice, {
    state: "scheduled",
    opens_at: "2027-09-27T10:30:00Z",
    closes_at: "2027-09-30T18:00:00Z",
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
    provisional_xof: 15_000,
    tiers: (fan["tiers"] as Body[]).map((one, index) => ({ ...one, current: index === 0 })),
  }),
  unsuccessful_fees: planted(example("unsuccessful"), {
    upfront: { kind: "deposit", amount_xof: 2_000, fees_xof: 50, total_xof: 2_050 },
  }),
  unsuccessful_empty: planted(example("unsuccessful"), { confirmed: 0 }),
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
