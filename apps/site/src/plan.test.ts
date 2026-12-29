// W01's model (src/plan.ts): what a Plan d'offre's public page shows, picked field by field from
// `getCampaign`'s answer (T9), and refused when it breaks the contract or contradicts itself (T28, T36).
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";

import { isRunning, pickedPlan, takesPeople, type Plan } from "./plan.ts";

const STORAGE = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/";
type Body = Record<string, unknown>;
const EXAMPLES: Readonly<Record<string, { readonly value: Body }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

/** The fan's prices, 17 of its 30 places paid, said here: the amounts of the contract's examples may change. */
const FAN: Body = {
  maximum_xof: 15_000,
  provisional_xof: 13_500,
  tiers: [
    { from: 1, to: 9, unit_xof: 15_000, current: false },
    { from: 10, to: 19, unit_xof: 13_500, current: true },
    { from: 20, to: 29, unit_xof: 12_000, current: false },
    { from: 30, to: 30, unit_xof: 10_000, current: false },
  ],
  next: { missing: 3, unit_xof: 12_000 },
  balance: { now_xof: 10_500, most_xof: 12_000 },
};
const answer = (name = "deposit", more: Body = {}): Body => ({
  ...EXAMPLES[name]?.value,
  ...(name === "deposit" ? FAN : {}),
  ...more,
});
const pick = (body: unknown) => pickedPlan(body, STORAGE);
function plan(name = "deposit", more: Body = {}): Plan {
  const picked = pick(answer(name, more));
  if (picked === null) throw new Error(`${name} was refused`);
  return picked;
}
const without = (key: string, name = "deposit"): Body =>
  Object.fromEntries(Object.entries(answer(name)).filter(([one]) => one !== key));

describe("pickedPlan", () => {
  it("keeps the fields the page shows, and no other", () => {
    expect(plan("deposit", { being_paid: 4, buyers: ["Debby"] })).toEqual({
      serverTime: "2026-12-03T10:00:00Z",
      simulated: true,
      title: "Ventilateur sur pied 16 pouces",
      pack: null,
      photo: null,
      condition: "new",
      warrantyMonths: 6,
      shop: { publicId: "bq_3Hd8Kw6Pz1", name: "Boutique A", zone: "Gounghin" },
      state: "open",
      closedToNew: null,
      confirmed: 17,
      places: 30,
      minimum: 10,
      steps: [
        { from: 1, to: 9, priceXof: 15_000, current: false },
        { from: 10, to: 19, priceXof: 13_500, current: true },
        { from: 20, to: 29, priceXof: 12_000, current: false },
        { from: 30, to: 30, priceXof: 10_000, current: false },
      ],
      priceXof: 13_500,
      next: { missing: 3, priceXof: 12_000 },
      payment: { kind: "deposit", nowXof: 3_000, feesXof: 0, totalXof: 3_000, leftAtMostXof: 12_000 },
      opensAt: "2026-12-01T09:05:00Z",
      closesAt: "2026-12-04T18:00:00Z",
      cancelBefore: "2026-12-04T18:00:00Z",
      priceExpectedAt: "2026-12-04T18:10:00Z",
      decidedAt: null,
      pickup: {
        address: "Rue du marché",
        landmark: "En face de la pharmacie",
        from: "2026-12-05T08:00:00Z",
        until: "2026-12-11T18:00:00Z",
      },
    });
  });

  it("reads every one of the contract's examples, each price where its state gives one", () => {
    const decided = { successful: "final_xof", unsuccessful: null, cancelled: null } as const;
    for (const [name, { value }] of Object.entries(EXAMPLES)) {
      const { state } = value as { state: Plan["state"] };
      const key = isRunning(state) ? "provisional_xof" : decided[state as keyof typeof decided];
      const { state: shown, priceXof, steps } = pick(value) ?? {};
      expect([shown, priceXof], name).toEqual([state, key === null ? null : value[key]]);
      expect(steps?.[0]?.priceXof, name).toBe(value["maximum_xof"]);
    }
    expect(Object.keys(EXAMPLES)).toEqual([
      ...["deposit", "full_payment", "leave_earlier", "first_buyers", "full_for_now", "lowest", "suspended"],
      ...["scheduled", "verifying", "successful", "unsuccessful", "cancelled"],
    ]);
  });

  it("refuses an answer that lacks what the page needs, or gives it another shape", () => {
    for (const key of [
      "state simulated product shop full_for_now suspended confirmed places minimum provisional_xof maximum_xof",
      "upfront opens_at closes_at warranty_months tiers balance cancel_before pickup result_expected_at server_time",
    ].flatMap((keys) => keys.split(" "))) {
      expect(pick(without(key)), key).toBeNull();
      expect(pick(answer("deposit", { [key]: "x" })), key).toBeNull();
    }
    for (const body of [null, [], "x", {}]) expect(pick(body)).toBeNull();
    expect(pick(without("final_xof", "successful"))).toBeNull();
    expect(pick(without("decided_at", "successful"))).toBeNull();
    expect(pick(answer("deposit", { server_time: "2026-11-31T10:00:00Z" }))).toBeNull();
    expect(pick(answer("deposit", { confirmed: 31 }))).toBeNull();
  });

  it("refuses prices that contradict each other or the plan's state: never a false price (T28, T36)", () => {
    const tiers = answer()["tiers"] as Body[];
    const step = (index: number, more: Body) => tiers.map((one, at) => (at === index ? { ...one, ...more } : one));
    const last = { ...tiers.at(-1), unit_xof: 9_000 };
    const empty = { ...last, to: Number(tiers.at(-1)?.["from"]) - 1, unit_xof: 9_500 };
    for (const [why, more] of [
      ["another maximum", { maximum_xof: 14_000 }],
      ["another price than the ladder's", { provisional_xof: 12_000 }],
      ["no current price", { tiers: step(1, { current: false }) }],
      ["two current prices", { tiers: step(2, { current: true }) }],
      ["a price that doesn't fall", { tiers: step(2, { unit_xof: 13_500 }), next: { missing: 3, unit_xof: 13_500 } }],
      ["a hole in the ladder", { tiers: step(2, { from: 21 }) }],
      ["a step for no number of buyers", { tiers: tiers.with(-1, last).toSpliced(-1, 0, empty) }],
      ["a ladder that starts later", { tiers: step(0, { from: 2 }) }],
      ["a ladder that ends before the last place", { places: 31 }],
      ["a single price that stops before the last place", { tiers: tiers.slice(0, 1) }],
      ["a final price before the close", { final_xof: 13_500 }],
      [
        "an amount that isn't whole",
        { upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: 0.5, total_xof: 3_000.5 } },
      ],
      ["fees below zero", { upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: -150, total_xof: 2_850 } }],
      ["another way to pay", { upfront: { kind: "later", amount_xof: 3_000, fees_xof: 0, total_xof: 3_000 } }],
      ["nothing missing for the next price", { next: { missing: 0, unit_xof: 12_000 } }],
      ["another next price than the ladder's", { next: { missing: 3, unit_xof: 9_000 } }],
      ["another count for the next price", { next: { missing: 1, unit_xof: 12_000 } }],
      ["buyers of another price", { confirmed: 3, next: undefined }],
      ["more buyers than the price says", { confirmed: 20, next: undefined }],
      ["a deposit and a rest that aren't the maximum", { balance: { now_xof: 0, most_xof: 2_000 } }],
      [
        "a deposit as high as the maximum",
        {
          upfront: { kind: "deposit", amount_xof: 15_000, fees_xof: 0, total_xof: 15_000 },
          balance: { now_xof: 0, most_xof: 0 },
        },
      ],
      [
        "fees left out of the total",
        { upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: 150, total_xof: 3_000 } },
      ],
      [
        "a whole price that isn't the maximum",
        {
          upfront: { kind: "full", amount_xof: 12_000, fees_xof: 0, total_xof: 12_000 },
          balance: { now_xof: 0, most_xof: 3_000 },
        },
      ],
    ] as const) {
      expect(pick(answer("deposit", more)), why).toBeNull();
    }
    expect(pick(answer("successful", { provisional_xof: 10_000 })), "provisional once decided").toBeNull();
    expect(pick(answer("unsuccessful", { final_xof: 11_000 })), "a final price for a failed plan").toBeNull();
    expect(pick(answer("cancelled", { final_xof: 15_000 })), "a final price for a cancelled plan").toBeNull();
    const { places } = answer("cancelled");
    expect(pick(answer("cancelled", { confirmed: Number(places) + 1 })), "more buyers than places").toBeNull();
  });

  it("reads a ladder that starts at the plan's minimum, its first price until that many have paid (T31)", () => {
    const { places, minimum } = plan();
    const ladder = (current: number) => [
      { from: minimum, to: 19, unit_xof: 13_500, current: current === 0 },
      { from: 20, to: places, unit_xof: 12_000, current: current === 1 },
    ];
    const paid = {
      maximum_xof: 13_500,
      provisional_xof: 13_500,
      balance: { now_xof: 0, most_xof: 10_500 },
      tiers: ladder(0),
    };
    for (const confirmed of [0, minimum - 1, minimum, 19]) {
      const next = { missing: 20 - confirmed, unit_xof: 12_000 };
      expect(plan("deposit", { ...paid, confirmed, next }), String(confirmed)).toMatchObject({
        steps: [{ from: minimum, current: true }, { from: 20 }],
        priceXof: 13_500,
        next: { missing: next.missing, priceXof: 12_000 },
        payment: { leftAtMostXof: 10_500 },
      });
    }
    // One price from the minimum to the last place: nothing lower to reach.
    const alone = [{ from: minimum, to: places, unit_xof: 13_500, current: true }];
    expect(plan("deposit", { ...paid, tiers: alone, confirmed: 0, next: undefined })).toMatchObject({
      steps: [{ from: minimum, to: places, priceXof: 13_500 }],
      next: null,
    });
    for (const [why, more] of [
      ["a lower price before its number is there", { tiers: ladder(1), confirmed: 3, provisional_xof: 12_000 }],
      [
        "one price that starts below the minimum",
        { tiers: [{ from: 1, to: places, unit_xof: 13_500, current: true }], confirmed: 3 },
      ],
      ["a start that isn't the minimum", { tiers: ladder(0), confirmed: 3, minimum: minimum + 1 }],
    ] as const) {
      expect(pick(answer("deposit", { ...paid, next: undefined, ...more })), why).toBeNull();
    }
  });

  it("refuses an outcome its count contradicts, and a state its hours contradict (T1, T36)", () => {
    expect(pick(answer("successful", { minimum: 31 })), "a success below the minimum").toBeNull();
    expect(pick(answer("successful", { confirmed: 12 })), "a final price of another count").toBeNull();
    expect(pick(answer("unsuccessful", { confirmed: 10 })), "a failure at the minimum").toBeNull();
    // From the last instant nobody joins (T1): an answer that still says « open » is refused, not shown.
    const last = "2026-12-04T18:00:00Z";
    expect(pick(answer("deposit", { server_time: "2026-12-04T17:59:59Z" }))).not.toBeNull();
    for (const server_time of [last, "2026-12-04T18:00:01Z", "2026-12-01T09:04:59Z"]) {
      expect(pick(answer("deposit", { server_time })), server_time).toBeNull();
    }
    const { opens_at, closes_at } = answer("scheduled");
    expect(pick(answer("scheduled", { server_time: opens_at })), "scheduled once open").toBeNull();
    expect(closes_at).toBeDefined();
    expect(pick(answer("verifying", { server_time: "2026-12-04T17:59:59Z" })), "a check before the end").toBeNull();
  });

  it("invites only while the plan takes people, and says a stop before a full plan", () => {
    const taking = Object.keys(EXAMPLES).filter((name) => takesPeople(plan(name)));
    expect(taking).toEqual(["deposit", "full_payment", "leave_earlier", "first_buyers"]);
    expect(plan("deposit", { full_for_now: true, suspended: true }).closedToNew).toBe("stopped");
    expect(
      ["scheduled", "open", "verifying", "successful", "unsuccessful", "cancelled"].filter((s) =>
        isRunning(s as Plan["state"]),
      ),
    ).toEqual(["scheduled", "open", "verifying"]);
  });

  it("shows a photograph from the public copies alone, and the pack a title doesn't state (T4, T71)", () => {
    const image = (url: string) => ({
      product: {
        catalog_version: 1,
        condition: "used",
        variant: {
          id: "v",
          title: "Riz parfumé",
          pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
          image: { id: "i", kind: "exact", alt_text: "Sac de riz", sizes: [{ width: 160, url }] },
        },
      },
    });
    const url = `${STORAGE}public/catalog/riz/160.webp`;
    expect(plan("deposit", image(url))).toMatchObject({
      pack: "sac de 25\u00a0kg",
      condition: "used",
      photo: { url, side: 160, alt: "Sac de riz", kind: "exact" },
    });
    expect(plan("deposit", image(`${STORAGE}sign/catalog/riz/160.webp`)).photo).toBeNull();
    expect(plan("deposit", image("https://elsewhere.example/riz.webp")).photo).toBeNull();
  });
});
