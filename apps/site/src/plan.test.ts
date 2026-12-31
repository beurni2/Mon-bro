// W01's model (src/plan.ts): what a Plan d'offre's public page shows, picked field by field from
// `getCampaign`'s answer (T9), and refused when it breaks the contract or contradicts itself (T28, T36).
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";

import { endedKey, isRunning, pickedPlan, planPrice, priceSaid, takesPeople, type Plan } from "./plan.ts";

const STORAGE = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/";
type Body = Record<string, unknown>;
const EXAMPLES: Readonly<Record<string, { readonly value: Body }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

/** Without a starting price, whatever the example says: the tests that want one give it (ADR-087). */
const answer = (name = "deposit", more: Body = {}): Body => ({
  ...EXAMPLES[name]?.value,
  starting_xof: undefined,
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
      photos: [],
      condition: "new",
      warrantyMonths: 6,
      shop: { publicId: "bq_3Hd8Kw6Pz1", name: "Boutique A", zone: "Gounghin" },
      state: "open",
      closedToNew: null,
      confirmed: 17,
      places: 30,
      minimum: 10,
      maxEach: null,
      steps: [
        { from: 10, to: 19, priceXof: 13_500, current: true },
        { from: 20, to: 29, priceXof: 12_000, current: false },
        { from: 30, to: 30, priceXof: 10_000, current: false },
      ],
      maximumXof: 13_500,
      lowestXof: 10_000,
      startingXof: null,
      priceXof: 13_500,
      next: { missing: 3, priceXof: 12_000 },
      payment: { kind: "deposit", nowXof: 3_000, feesXof: 0, totalXof: 3_000, leftAtMostXof: 10_500 },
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
      ...[
        "deposit",
        "several_each",
        "full_payment",
        "leave_earlier",
        "first_buyers",
        "full_for_now",
        "lowest",
        "suspended",
      ],
      ...["scheduled", "verifying", "successful", "unsuccessful", "cancelled"],
    ]);
  });

  it("says how many pieces one buyer may take only where it's more than one (ADR-095)", () => {
    expect(plan("several_each")).toMatchObject({
      confirmed: 5,
      minimum: 1,
      maxEach: 3,
      steps: [{ from: 1, to: 19 }, { from: 20 }, { from: 30 }],
      next: { missing: 15, priceXof: 12_000 },
      payment: { nowXof: 3_000, leftAtMostXof: 10_500 },
    });
    // No minimum: the first piece brings the price, which is then said without a number (FQ160).
    expect(planPrice(plan("several_each"))).toMatchObject({ xof: 13_500, from: null, provisional: true });
    expect(plan("deposit", { max_each: 1 }).maxEach).toBeNull();
    // An API that says nothing of it sells one each.
    expect(plan("deposit", { max_each: undefined }).maxEach).toBeNull();
    for (const max_each of [0, -1, 1.5, "3", 31])
      expect(pick(answer("several_each", { max_each })), String(max_each)).toBeNull();
    expect(plan("several_each", { max_each: 30 }).maxEach).toBe(30);
  });

  it("says that a plan missed its minimum only where it had one (ADR-095)", () => {
    expect(endedKey(plan("unsuccessful"))).toBe("plan.failed");
    // Every price of it from the first piece, and nobody took one.
    const [first, ...rest] = answer("unsuccessful")["tiers"] as Body[];
    const tiers = [{ ...first, from: 1 }, ...rest];
    const nobody = plan("unsuccessful", { minimum: 1, max_each: 3, confirmed: 0, tiers });
    expect([endedKey(nobody), nobody.maxEach]).toEqual(["plan.ended", 3]);
    for (const minimum of [1, 10]) expect(endedKey({ state: "cancelled", minimum })).toBe("plan.cancelled");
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
    // The price that holds is another step's, everywhere the answer says it.
    const held = (index: number, provisional_xof: number) => ({
      provisional_xof,
      tiers: tiers.map((one, at) => ({ ...one, current: at === index })),
      next: { missing: 13, unit_xof: 10_000 },
    });
    const last = { ...tiers.at(-1), unit_xof: 9_000 };
    const empty = { ...last, to: Number(tiers.at(-1)?.["from"]) - 1, unit_xof: 9_500 };
    for (const [why, more] of [
      ["another maximum", { maximum_xof: 14_000 }],
      ["another lowest price", { lowest_xof: 9_000 }],
      ["a starting price that isn't above the maximum", { starting_xof: 13_500 }],
      ["a starting price that isn't whole", { starting_xof: 15_000.5 }],
      ["another price than the ladder's", { provisional_xof: 12_000 }],
      ["no current price", { tiers: step(0, { current: false }) }],
      ["two current prices", { tiers: step(1, { current: true }) }],
      ["a price that doesn't fall", { tiers: step(1, { unit_xof: 13_500 }), next: { missing: 3, unit_xof: 13_500 } }],
      ["a hole in the ladder", { tiers: step(1, { from: 21 }) }],
      ["a step for no number of pieces", { tiers: tiers.with(-1, last).toSpliced(-1, 0, empty) }],
      ["a ladder that starts later", { tiers: step(0, { from: 11 }) }],
      ["a ladder that ends before the last place", { places: 31 }],
      ["a single price that stops before the last place", { tiers: tiers.slice(0, 1) }],
      ["a final price before the close", { final_xof: 13_500 }],
      [
        "an amount that isn't whole",
        { upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: 0.5, total_xof: 3_000.5 } },
      ],
      ["fees below zero", { upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: -150, total_xof: 2_850 } }],
      ["another way to pay", { upfront: { kind: "later", amount_xof: 3_000, fees_xof: 0, total_xof: 3_000 } }],
      ["no word of the next price, still to reach", { next: undefined }],
      ["nothing missing for the next price", { next: { missing: 0, unit_xof: 12_000 } }],
      ["another next price than the ladder's", { next: { missing: 3, unit_xof: 9_000 } }],
      ["another count for the next price", { next: { missing: 1, unit_xof: 12_000 } }],
      ["fewer pieces than the price says", { ...held(1, 12_000), confirmed: 17 }],
      ["more pieces than the price says", { confirmed: 20 }],
      ["a deposit and a rest that aren't the maximum", { balance: { now_xof: 0, most_xof: 2_000 } }],
      [
        "a deposit as high as the maximum",
        {
          upfront: { kind: "deposit", amount_xof: 13_500, fees_xof: 0, total_xof: 13_500 },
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
          balance: { now_xof: 0, most_xof: 1_500 },
        },
      ],
    ] as const) {
      expect(pick(answer("deposit", more)), why).toBeNull();
    }
    expect(pick(answer("successful", { provisional_xof: 10_000 })), "provisional once decided").toBeNull();
    expect(pick(answer("unsuccessful", { final_xof: 9_500 })), "a final price for a failed plan").toBeNull();
    expect(pick(answer("cancelled", { final_xof: 13_500 })), "a final price for a cancelled plan").toBeNull();
    const { places } = answer("cancelled");
    expect(pick(answer("cancelled", { confirmed: Number(places) + 1 })), "more pieces than the plan has").toBeNull();
  });

  it("reads one price alone, and refuses one from another number of pieces or lower than its count (T31, ADR-085)", () => {
    const { places, minimum } = plan();
    const alone = {
      provisional_xof: 13_500,
      lowest_xof: 13_500,
      tiers: [{ from: minimum, to: places, unit_xof: 13_500, current: true }],
      next: undefined,
    };
    for (const confirmed of [0, minimum - 1, minimum, places]) {
      expect(plan("deposit", { ...alone, confirmed }), String(confirmed)).toMatchObject({
        steps: [{ from: minimum, to: places, priceXof: 13_500 }],
        maximumXof: 13_500,
        lowestXof: 13_500,
        next: null,
      });
    }
    const [first, second] = answer()["tiers"] as Body[];
    for (const [why, more] of [
      ["a start that isn't the minimum", { ...alone, confirmed: 3, minimum: minimum + 1 }],
      [
        "a lower price before its number is there",
        {
          confirmed: 3,
          provisional_xof: 12_000,
          next: { missing: 27, unit_xof: 10_000 },
          tiers: (answer()["tiers"] as Body[])
            .with(0, { ...first, current: false })
            .with(1, { ...second, current: true }),
        },
      ],
    ] as const) {
      expect(pick(answer("deposit", more)), why).toBeNull();
    }
  });

  it("reads a plan paid in full before its highest price was the one at its minimum, and shows only what it can end at (ADR-085)", () => {
    // What it was published with, and what its buyers paid: all of the price from one buyer.
    const upfront = { kind: "full", amount_xof: 14_000, fees_xof: 0, total_xof: 14_000 };
    const before = (confirmed: number, current: number, more: Body = {}): Body => ({
      confirmed,
      maximum_xof: 14_000,
      upfront,
      balance: { now_xof: 0, most_xof: 0 },
      tiers: [
        { from: 1, to: 29, unit_xof: 14_000, current: current === 0 },
        { from: 30, to: 74, unit_xof: 12_500, current: current === 1 },
        { from: 75, to: 75, unit_xof: 12_000, current: current === 2 },
      ],
      ...more,
    });
    const few = before(12, 0, { provisional_xof: 14_000, next: { missing: 18, unit_xof: 12_500 } });
    for (const [body, priceXof] of [
      [few, 14_000],
      [before(62, 1), 12_500],
    ] as const) {
      const { steps, maximumXof, priceXof: said, payment } = plan("full_payment", body);
      expect(steps.map(({ from, priceXof: xof }) => [from, xof])).toEqual([
        [30, 12_500],
        [75, 12_000],
      ]);
      expect([said, maximumXof, payment.nowXof]).toEqual([priceXof, 14_000, 14_000]);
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
    expect(taking).toEqual(["deposit", "several_each", "full_payment", "leave_earlier", "first_buyers"]);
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
      photos: [{ url, side: 160, alt: "Sac de riz", kind: "exact", shape: 1, sharper: null }],
    });
    expect(plan("deposit", image(`${STORAGE}sign/catalog/riz/160.webp`)).photos).toEqual([]);
    expect(plan("deposit", image("https://elsewhere.example/riz.webp")).photos).toEqual([]);
  });

  it("shows the version's photos in their order, each wide enough for the page, and leaves out one it can't trust (T71, T72; ADR-084)", () => {
    const sizes = (name: string, widths: readonly number[], prefix = `${STORAGE}public/`) =>
      widths.map((width) => ({ width, url: `${prefix}catalog/${name}/${String(width)}.webp` }));
    const one = (name: string, more: Body = {}) => ({
      id: name,
      kind: "exact",
      alt_text: name,
      sizes: sizes(name, [160, 320, 640, 1200]),
      ...more,
    });
    const images = [
      one("face"),
      one("dos", { kind: "representative", sizes: sizes("dos", [160, 320]) }),
      one("autre", { sizes: sizes("autre", [640], "https://elsewhere.example/") }),
    ];
    expect(plan("deposit", { images }).photos).toEqual([
      { url: `${STORAGE}public/catalog/face/640.webp`, side: 640, alt: "face", kind: "exact", shape: 1, sharper: null },
      {
        url: `${STORAGE}public/catalog/dos/320.webp`,
        side: 320,
        alt: "dos",
        kind: "representative",
        shape: 1,
        sharper: null,
      },
    ]);
  });
});

describe("startingXof", () => {
  it("is the shop's price without the plan, beside each price that can still move, and in no sum", () => {
    const starting = plan("deposit", { starting_xof: 15_000 });
    expect(starting).toEqual({ ...plan("deposit"), startingXof: 15_000 });
    for (const name of ["deposit", "first_buyers", "full_for_now", "suspended", "verifying"]) {
      const { startingXof, ...without } = planPrice(plan(name, { starting_xof: 15_000 })) ?? {};
      expect(startingXof, name).toBe(15_000);
      expect({ ...without, startingXof: null }, name).toEqual(planPrice(plan(name)));
    }
    for (const name of ["successful", "unsuccessful", "cancelled"])
      expect(planPrice(plan(name, { starting_xof: 15_000 })), name).toBeNull();
    expect(plan("deposit", { starting_xof: null }).startingXof).toBeNull();
  });
});

describe("priceSaid", () => {
  const FAN_NOW = {
    state: "open" as const,
    closedToNew: null,
    confirmed: 17,
    minimum: 10,
    priceXof: 15_000,
    maximumXof: 15_000,
    lowestXof: 10_000,
    startingXof: null,
    feesXof: 0,
    successXof: 15_000,
  };
  const AT_MOST = {
    xof: 15_000,
    from: 10,
    provisional: true,
    mostXof: null,
    lowestXof: 10_000,
    startingXof: null,
    fees: false,
  };

  it("says the price at the minimum until enough have paid, then the one of the moment, and the most it can be (T28, T37)", () => {
    expect(priceSaid(FAN_NOW)).toEqual(AT_MOST);
    expect(priceSaid({ ...FAN_NOW, priceXof: 13_500 })).toEqual({ ...AT_MOST, xof: 13_500, mostXof: 15_000 });
    for (const before of [{ confirmed: 9 }, { confirmed: 0 }, { state: "scheduled" as const }])
      expect(priceSaid({ ...FAN_NOW, ...before })).toEqual({ ...AT_MOST, provisional: false });
    expect(priceSaid({ ...FAN_NOW, confirmed: 10 }).provisional).toBe(true);
  });

  it("never says that a success brings a price above the one at the minimum (ADR-085)", () => {
    const before = { ...FAN_NOW, confirmed: 3 };
    expect(priceSaid({ ...before, successXof: 13_500 })).toMatchObject({
      xof: 13_500,
      provisional: false,
      mostXof: 15_000,
    });
    expect(priceSaid({ ...before, confirmed: 17, priceXof: 13_500, successXof: 13_500 })).toMatchObject({
      xof: 13_500,
      provisional: true,
      mostXof: 15_000,
    });
    expect(priceSaid({ ...before, successXof: 15_000 })).toMatchObject({
      xof: 15_000,
      provisional: false,
      mostXof: null,
    });
    // Where the API doesn't say it, nor from how many pieces the maximum holds.
    expect(priceSaid({ ...before, successXof: null })).toMatchObject({ xof: 15_000, from: null, mostXof: null });
    expect(priceSaid({ ...before, minimum: 1, confirmed: 0 }).from).toBeNull();
    // Nor promises something lower when the price at the minimum is the last one.
    expect(priceSaid({ ...before, successXof: 10_000 }).lowestXof).toBeNull();
  });

  it("knows when fees are paid beside the price: « Maximum » alone would be false", () => {
    expect(priceSaid({ ...FAN_NOW, feesXof: 150 }).fees).toBe(true);
    expect(planPrice(plan("deposit"))?.fees).toBe(false);
  });

  it("promises nothing lower once the price is the lowest, once nobody can join, or where the API doesn't say it", () => {
    expect(priceSaid({ ...FAN_NOW, confirmed: 30, priceXof: 10_000 }).lowestXof).toBeNull();
    // Once nobody can join, whether it falls again isn't known.
    expect(priceSaid({ ...FAN_NOW, state: "verifying" }).lowestXof).toBeNull();
    expect(priceSaid({ ...FAN_NOW, closedToNew: "stopped" }).lowestXof).toBeNull();
    expect(priceSaid({ ...FAN_NOW, closedToNew: "full" }).lowestXof).toBe(10_000);
    expect(priceSaid({ ...FAN_NOW, lowestXof: null }).lowestXof).toBeNull();
    expect(priceSaid({ ...FAN_NOW, confirmed: 0, lowestXof: 15_000 }).lowestXof).toBeNull();
  });
});
