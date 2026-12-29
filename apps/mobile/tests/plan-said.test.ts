// What a shop said of its plan, on M13's pages (src/pro/planSaid.ts; Stage 6, slice 12; ai §10.1; T31, T67):
// - each field the server heard is written as the shop would type it, and reads back as the same terms; the others keep
//   what they had;
// - the prices said replace the page's, or join them, as the contract says;
// - what has no one value, or that a field can't hold, is named for the shop to write, never dropped in silence;
// - the line each page draws, until the shop has gone past it.
import openapi from "@monbro/contracts/openapi.json";

import type { CampaignGuidanceBody } from "../src/api/shapes.ts";
import { changePlan, forgetPlans, planDraft, restorePlans } from "../src/pro/planDrafts.ts";
import { NEW_PLAN, termsOf, type PlanFields } from "../src/pro/planForm.ts";
import { fillOf, joinSaid, saidOn, type SaidField } from "../src/pro/planSaid.ts";
import { parseTime } from "../src/pro/words.ts";

type Heard = CampaignGuidanceBody["heard"];
const typed: PlanFields = {
  ...NEW_PLAN,
  warranty: "12",
  places: "40",
  rows: [
    { from: "", price: "15 000" },
    { from: "10", price: "13500" },
    { from: "20", price: "12 000" },
  ],
  upfront: "full",
  endDay: "2026-12-04",
  endTime: "18 h",
  pickupFrom: "2026-12-06",
  pickupUntil: "2026-12-12",
};
const fill = (heard: Heard, fields = NEW_PLAN, unsure: SaidField[] = []) => fillOf({ heard, unsure }, fields);
const after = (heard: Heard, fields = NEW_PLAN) => ({ ...fields, ...fill(heard, fields).patch });
/** Whatever spaces hold the words together. */
const plain = (text: string | null) => text?.replace(/\s+/gu, " ") ?? null;

const EVERYTHING: Heard = {
  places: 30,
  minimum: 10,
  warranty_months: 6,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 10, unit_xof: 13_500 },
    { from: 20, unit_xof: 12_000 },
  ],
  upfront: "deposit",
  deposit_xof: 3_000,
  closes_on: "2026-12-04",
  closes_time: "18:00",
  pickup_from: "2026-12-05",
  pickup_until: "2026-12-11",
};

test("a whole plan said at once is typed for the shop, and reads back as the same terms", () => {
  const { patch, said } = fill(EVERYTHING);
  expect(patch).toMatchObject({
    warranty: "6",
    places: "30",
    minimum: "10",
    rows: [
      { from: "", price: "15 000" },
      { from: "10", price: "13 500" },
      { from: "20", price: "12 000" },
    ],
    upfront: "deposit",
    deposit: "3 000",
    endDay: "2026-12-04",
    pickupFrom: "2026-12-05",
    pickupUntil: "2026-12-11",
  });
  const fields = after(EVERYTHING);
  expect(termsOf(fields, { from: fields.pickupFrom, until: fields.pickupUntil })).toEqual({
    places: 30,
    minimum: 10,
    warranty_months: 6,
    tiers: EVERYTHING.tiers,
    upfront: "deposit",
    deposit_xof: 3_000,
    closes_at: "2026-12-04T18:00:00Z",
    pickup_from: "2026-12-05",
    pickup_until: "2026-12-11",
  });
  expect([...said.filled].sort()).toEqual(Object.keys(EVERYTHING).sort());
  expect(said.left).toEqual([]);
});

test("a field the words don't speak of keeps what it had, and nothing is made up (T67)", () => {
  expect(fill({ places: 30 }, typed)).toEqual({
    patch: { places: "30" },
    said: { filled: ["places"], left: [], seen: [] },
    gone: [],
  });
  expect(fill({}, typed)).toEqual({ patch: {}, said: { filled: [], left: [], seen: [] }, gone: [] });
  // No deposit is written for a shop that didn't say how much.
  expect(fill({ upfront: "deposit" }).patch).toEqual({ upfront: "deposit" });
  // Everything paid now: the deposit typed before goes with it.
  const held: PlanFields = { ...NEW_PLAN, upfront: "deposit", deposit: "3 000" };
  expect(fill({ upfront: "full" }, held).patch).toEqual({ upfront: "full", deposit: "" });
});

test("prices said with a « prix de départ » are left to the shop: that name is the price nobody pays (ADR-087)", () => {
  const heard: Heard = {
    places: 30,
    tiers: [
      { from: 1, unit_xof: 18_000 },
      { from: 10, unit_xof: 15_000 },
    ],
  };
  const said = (words: string) => fillOf({ heard, unsure: [] }, NEW_PLAN, words);
  for (const words of [
    "30 pièces, prix de départ 18 000, 15 000 à partir de 10",
    "PRIX DE DÉPART : 18 000",
    "prix de depart 18 000",
  ]) {
    const { patch, said: what } = said(words);
    expect([words, patch]).toEqual([words, { places: "30" }]);
    expect([words, what.filled, what.left]).toEqual([words, ["places"], ["tiers"]]);
  }
  // « Au départ » is the first price buyers pay, as before.
  expect(said("30 pièces, 18 000 au départ, 15 000 à partir de 10").said.filled).toEqual(["places", "tiers"]);
});

test("a first price said from the plan's minimum is its first price: nobody buys below it (ADR-085)", () => {
  const rows = (heard: Heard, fields = NEW_PLAN) => after(heard, fields).rows;
  const tiers = [
    { from: 3, unit_xof: 14_000 },
    { from: 7, unit_xof: 13_000 },
  ];
  const three = [
    { from: "", price: "14 000" },
    { from: "7", price: "13 000" },
  ];
  // The minimum is said with it, or typed already. With none typed yet, one said from fewer buyers holds there too.
  expect(rows({ minimum: 3, tiers })).toEqual(three);
  expect(rows({ tiers }, { ...NEW_PLAN, minimum: "3" })).toEqual(three);
  expect(rows({ tiers }, { ...NEW_PLAN, minimum: "5" })).toEqual(three);
  // It takes the place of the first price typed, and the others stay: they weren't said.
  const twenty = { ...typed, minimum: "10", rows: [...typed.rows.slice(0, 1), ...typed.rows.slice(2)] };
  const more = { ...twenty, rows: [...twenty.rows, { from: "30", price: "10 000" }] };
  expect(
    rows(
      {
        tiers: [
          { from: 10, unit_xof: 14_500 },
          { from: 20, unit_xof: 11_500 },
        ],
      },
      more,
    ),
  ).toEqual([
    { from: "", price: "14 500" },
    { from: "20", price: "11 500" },
    { from: "30", price: "10 000" },
  ]);
  // A row already typed from the minimum is the same price.
  expect(rows({ tiers: [{ from: 10, unit_xof: 14_500 }] }, { ...typed, minimum: "10" })).toEqual([
    { from: "", price: "14 500" },
    { from: "20", price: "12 000" },
  ]);
  // From fewer buyers than the minimum, it never takes the place of a first price typed: the server says why it can't be.
  expect(rows({ tiers: [{ from: 10, unit_xof: 13_500 }] }, { ...twenty, minimum: "20" })).toEqual([
    { from: "", price: "15 000" },
    { from: "10", price: "13 500" },
    { from: "20", price: "12 000" },
  ]);
  // Above the minimum, or with none known, it's a later price, and the first is left to type.
  for (const minimum of ["2", ""])
    expect(rows({ tiers }, { ...NEW_PLAN, minimum })[0]).toEqual({ from: "", price: "" });
  // Said from the first buyer too, both are kept: the server says which one nobody could pay.
  expect(rows({ minimum: 3, tiers: [{ from: 1, unit_xof: 15_000 }, ...tiers] })).toEqual([
    { from: "", price: "15 000" },
    { from: "3", price: "14 000" },
    { from: "7", price: "13 000" },
  ]);
});

test("prices said from the first buyer on are all the plan's; one alone, or others, join the page's, each in its place", () => {
  const rows = (tiers: NonNullable<Heard["tiers"]>, fields = typed) => after({ tiers }, fields).rows;
  expect(
    rows([
      { from: 1, unit_xof: 9_000 },
      { from: 30, unit_xof: 8_000 },
    ]),
  ).toEqual([
    { from: "", price: "9 000" },
    { from: "30", price: "8 000" },
  ]);
  // « 14 000 au début » alone changes the first price, and leaves the others as typed.
  expect(rows([{ from: 1, unit_xof: 14_500 }])).toEqual([{ from: "", price: "14 500" }, ...typed.rows.slice(1)]);
  expect(rows([{ from: 1, unit_xof: 14_500 }], NEW_PLAN)).toEqual([
    { from: "", price: "14 500" },
    { from: "", price: "" },
  ]);
  expect(rows([{ from: 30, unit_xof: 10_000 }])).toEqual([...typed.rows, { from: "30", price: "10 000" }]);
  expect(
    rows([
      { from: 5, unit_xof: 14_000 },
      { from: 10, unit_xof: 13_000 },
    ]),
  ).toEqual([
    { from: "", price: "15 000" },
    { from: "5", price: "14 000" },
    { from: "10", price: "13 000" },
    { from: "20", price: "12 000" },
  ]);
  // The empty row an unwritten plan starts with gives way; one half typed stays, last.
  expect(rows([{ from: 10, unit_xof: 12_000 }], NEW_PLAN)).toEqual([
    { from: "", price: "" },
    { from: "10", price: "12 000" },
  ]);
  const half = {
    ...NEW_PLAN,
    rows: [
      { from: "", price: "15 000" },
      { from: "", price: "11 000" },
    ],
  };
  expect(rows([{ from: 10, unit_xof: 12_000 }], half)).toEqual([
    { from: "", price: "15 000" },
    { from: "10", price: "12 000" },
    { from: "", price: "11 000" },
  ]);
});

test("each day said changes alone, and the days to collect wait for the end", () => {
  // The contract leaves every field the words don't give as it is: a day chosen before isn't lost in silence.
  expect(fill({ closes_on: "2026-12-08" }, typed).patch).toEqual({ endDay: "2026-12-08" });
  expect(fill({ pickup_from: "2026-12-07" }, typed).patch).toEqual({ pickupFrom: "2026-12-07" });
  expect(fill({ pickup_until: "2026-12-10" }, typed).patch).toEqual({ pickupUntil: "2026-12-10" });
  // No end yet: its fields aren't there, so the shop is told.
  const early = fill({ pickup_from: "2026-12-07", pickup_until: "2026-12-10" });
  expect(early.patch).toEqual({});
  expect(early.said.left).toEqual(["pickup_from", "pickup_until"]);
});

test("what a field can't hold, or that has no one value, is left to the shop by name", () => {
  const left = (heard: Heard, fields = NEW_PLAN) => {
    const { patch, said } = fill(heard, fields);
    expect(patch).toEqual({});
    expect(said.filled).toEqual([]);
    return said.left;
  };
  expect(left({ places: 100_000 })).toEqual(["places"]);
  expect(left({ minimum: 100_000 })).toEqual(["minimum"]);
  expect(left({ warranty_months: 61 })).toEqual(["warranty_months"]);
  expect(left({ tiers: [{ from: 1, unit_xof: 1_000_000_000 }] })).toEqual(["tiers"]);
  expect(left({ tiers: [{ from: 0, unit_xof: 1_000 }] })).toEqual(["tiers"]);
  expect(left({ closes_on: "2026-02-31" })).toEqual(["closes_on"]);
  // A sum for a deposit where the full price was chosen.
  expect(left({ deposit_xof: 3_000 }, typed)).toEqual(["deposit_xof"]);
  // More prices than a plan's page keeps.
  const many = Array.from({ length: 10 }, (_, index) => ({ from: index + 2, unit_xof: 1_000 }));
  expect(left({ tiers: many })).toEqual(["tiers"]);
  expect(fill({ places: 30 }, NEW_PLAN, ["tiers", "closes_on"]).said).toEqual({
    filled: ["places"],
    left: ["tiers", "closes_on"],
    seen: [],
  });
  // A name the app doesn't know yet says nothing.
  expect(fill({}, NEW_PLAN, ["colour" as SaidField]).said.left).toEqual([]);
});

test("whatever the contract allows is written, or left by name: the draft never refuses it in silence", async () => {
  const numbers = [0, 1, 9, 60, 61, 99, 100, 1_000, 99_999, 100_000];
  const sums = [0, 1, 999, 15_000, 999_999_999, 1_000_000_000];
  const heards: Heard[] = [
    EVERYTHING,
    ...numbers.map((one): Heard => ({ places: one, minimum: one })),
    ...numbers.filter((one) => one <= 1_000).map((one): Heard => ({ warranty_months: one })),
    ...sums.map((one): Heard => ({ tiers: [{ from: 1, unit_xof: one }], upfront: "deposit", deposit_xof: one })),
    ...numbers.map((from): Heard => ({ tiers: [{ from, unit_xof: 5 }] })),
  ];
  await restorePlans("tag");
  for (const heard of heards) {
    const { patch, said } = fill(heard, typed);
    changePlan("tag", "brn_1", "bpr_1", typed);
    changePlan("tag", "brn_1", "bpr_1", patch);
    expect(planDraft("brn_1", "bpr_1").fields).toEqual({ ...typed, ...patch });
    expect([...said.filled, ...said.left].sort()).toEqual(Object.keys(heard).sort());
  }
  forgetPlans();
});

test("every hour of the day reads back as itself", () => {
  for (let minutes = 0; minutes < 1_440; minutes += 1) {
    const time = [Math.floor(minutes / 60), minutes % 60].map((one) => String(one).padStart(2, "0")).join(":");
    expect(parseTime(after({ closes_time: time }).endTime)).toBe(time);
  }
});

test("each page says what the words filled there and what they left, the first page all of it", () => {
  const heard: Heard = {
    places: 30,
    minimum: 10,
    warranty_months: 6,
    upfront: "deposit",
    deposit_xof: 3_000,
    closes_on: "2026-12-04",
    pickup_from: "2026-12-05",
    pickup_until: "2026-12-11",
  };
  const { said } = fill(heard, NEW_PLAN, ["tiers", "closes_time"]);
  expect(plain(saidOn(said, "pieces"))).toBe(
    "Rempli d’après vos mots : garantie, pièces, minimum d’acheteurs, acompte, jour de fin et jours de retrait. À vérifier. À préciser vous-même : prix et heure de fin.",
  );
  expect(plain(saidOn(said, "prices"))).toBe(
    "Rempli d’après vos mots : acompte. À vérifier. À préciser vous-même : prix.",
  );
  expect(plain(saidOn(said, "publish"))).toBe(
    "Rempli d’après vos mots : jour de fin et jours de retrait. À vérifier. À préciser vous-même : heure de fin.",
  );
  const { said: pieces } = fill({ places: 30 });
  expect(plain(saidOn(pieces, "pieces"))).toBe("Rempli d’après vos mots : pièces. À vérifier.");
  expect(saidOn(pieces, "prices")).toBeNull();
  // Gone past: not said again there.
  expect(saidOn({ ...pieces, seen: ["pieces"] }, "pieces")).toBeNull();
  expect(saidOn(null, "pieces")).toBeNull();
  expect(plain(saidOn(fill({ upfront: "full" }).said, "prices"))).toBe(
    "Rempli d’après vos mots : paiement. À vérifier.",
  );
});

test("every field the contract names has its page and its word", () => {
  for (const field of openapi.components.schemas.CampaignTermsHeardField.enum as SaidField[])
    expect(saidOn({ filled: [field], left: [], seen: [] }, "pieces")).not.toMatch(/plans\.said/u);
  expect(fill(EVERYTHING).said.filled).toHaveLength(openapi.components.schemas.CampaignTermsHeardField.enum.length);
});

test("the days to collect are named apart when only one of them was understood", () => {
  const { said } = fill({ closes_on: "2026-12-04", pickup_from: "2026-12-05" }, NEW_PLAN, ["pickup_until"]);
  expect(plain(saidOn(said, "publish"))).toBe(
    "Rempli d’après vos mots : jour de fin et premier jour de retrait. À vérifier. À préciser vous-même : dernier jour de retrait.",
  );
});

test("later words join what earlier ones did on the pages not seen yet, and only there", () => {
  const { said: first } = fill({ places: 30, closes_time: "18:00" }, NEW_PLAN, ["tiers", "closes_on"]);
  const last = fill({ closes_on: "2026-12-04" }, NEW_PLAN, ["places"]);
  expect(joinSaid(null, last)).toEqual(last.said);
  expect(joinSaid(first, last)).toEqual({
    filled: ["closes_on", "closes_time"],
    left: ["places", "tiers"],
    seen: [],
  });
  expect(joinSaid({ ...first, seen: ["prices", "publish"] }, last)).toEqual({
    filled: ["closes_on"],
    left: ["places"],
    seen: [],
  });
});

test("a deposit said, then « tout payé d'avance »: the line speaks of the payment, no more of a deposit", () => {
  const now = { ...typed, upfront: "deposit" as const, deposit: "3 000" };
  const full = fill({ upfront: "full" }, now);
  expect(full.patch).toEqual({ upfront: "full", deposit: "" });
  for (const [before, unsure] of [
    [{ upfront: "deposit", deposit_xof: 3_000 }, []],
    [{ upfront: "deposit" }, ["deposit_xof"]],
  ] satisfies [Heard, SaidField[]][])
    expect(plain(saidOn(joinSaid(fill(before, NEW_PLAN, unsure).said, full), "prices"))).toBe(
      "Rempli d’après vos mots : paiement. À vérifier.",
    );
  // Nor is a deposit asked for beside it, where its field isn't.
  expect(fill({ upfront: "full" }, now, ["deposit_xof"]).said).toMatchObject({ filled: ["upfront"], left: [] });
});

test("days said, then another end: they are still on the page, as the line says", () => {
  const first = fill({ closes_on: "2026-12-11", pickup_from: "2026-12-14", pickup_until: "2026-12-16" });
  const held = { ...NEW_PLAN, ...first.patch };
  const last = fill({ closes_on: "2026-12-10" }, held);
  expect({ ...held, ...last.patch }).toMatchObject({
    endDay: "2026-12-10",
    pickupFrom: "2026-12-14",
    pickupUntil: "2026-12-16",
  });
  expect(plain(saidOn(joinSaid(first.said, last), "publish"))).toBe(
    "Rempli d’après vos mots : jour de fin et jours de retrait. À vérifier.",
  );
});
