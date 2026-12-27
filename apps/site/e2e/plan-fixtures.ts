// The API's answers W01's smoke tests read, served by the test double e2e/fake-api.ts by the plan's id: the
// contract's own examples of `getCampaign`, which its tests check, and what they leave out, made from them.
// Any other id answers NOT_FOUND, as an unknown id and a draft do (T7). e2e/plan.spec.ts's first test checks
// each against the contract. SENTINEL sits in every field the page must never show.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };

import { error, SENTINEL, STORAGE, type Answer } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const EXAMPLES: Readonly<Record<string, { readonly value: Body }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

const example = (name: string): Body => {
  const found = EXAMPLES[name];
  if (found === undefined) throw new Error(`The contract has no example ${name} of getCampaign`);
  return found.value;
};
const object = (value: unknown) => value as Record<string, unknown>;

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
