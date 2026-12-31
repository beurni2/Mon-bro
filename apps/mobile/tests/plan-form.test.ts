// A shop's Plan d'offre as its three pages hold it (src/pro/planForm.ts; Stage 6, slice 7; M13; spec §10; T1, T31, T48):
// the fields to the contract's terms, the days offered, and each of the server's refusals in words, on its own field and
// only while that field still holds what was checked.
import { formatAmount, formatDateTime, formatDay } from "@monbro/domain/format";

import type { PlanCheck, PlanEdition, PlanLimits, PlanProblem } from "../src/api/branchPlans.ts";
import { tp } from "../src/copy/index.ts";
import { editionView, heldView } from "../src/pro/planEdition.ts";
import {
  dayLabel,
  eachOf,
  endDays,
  errorsOf,
  firstDays,
  hasErrors,
  isDay,
  lastDays,
  NEW_PLAN,
  pageOf,
  pickupOf,
  severalEach,
  standing,
  termsOf,
  type PlanFields,
} from "../src/pro/planForm.ts";

const limits: PlanLimits = {
  maxEach: 50,
  tiersMin: 2,
  tiersMax: 4,
  runsDaysMin: 1,
  runsDaysMax: 14,
  pickupWithinDays: 7,
  pickupDaysMin: 3,
  pickupDaysMax: 14,
  pickupDaysUsual: 7,
};
const NOW = "2026-12-01T09:00:00Z";
const NONE = { from: "", until: "" };
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
/** Open but on Sundays. */
const hours = WEEKDAYS.map((day) => ({ day, opens: "08:00", closes: "18:00" }));

const fan: PlanFields = {
  warranty: "12",
  places: "30",
  each: "1",
  minimum: "",
  rows: [
    { from: "", price: "15 000" },
    { from: "10", price: "13500" },
    { from: "30", price: "10 000" },
  ],
  starting: "",
  upfront: "deposit",
  deposit: "3 000",
  endDay: "2026-12-04",
  endTime: "18 h",
  pickupFrom: "",
  pickupUntil: "",
};
/** The same words, whatever spaces hold them together. */
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ");
const problem = (field: string, what: string, more: Partial<PlanProblem> = {}): PlanProblem => ({
  field,
  problem: what,
  row: null,
  least: null,
  most: null,
  earliest: null,
  latest: null,
  ...more,
});
const words = (problems: PlanProblem[], fields = fan, deposit: PlanCheck["deposit"] = null) =>
  errorsOf(problems, { fields, zone: "Gounghin", deposit, maxEach: 50, now: NOW });

test("what's typed goes as whole numbers and one instant; what's empty is left out, for the server to say", () => {
  expect(termsOf(fan, { from: "2026-12-05", until: "2026-12-11" })).toEqual({
    places: 30,
    max_each: 1,
    warranty_months: 12,
    tiers: [
      { from: 1, unit_xof: 15_000 },
      { from: 10, unit_xof: 13_500 },
      { from: 30, unit_xof: 10_000 },
    ],
    upfront: "deposit",
    deposit_xof: 3_000,
    closes_at: "2026-12-04T18:00:00Z",
    pickup_from: "2026-12-05",
    pickup_until: "2026-12-11",
  });
  expect(termsOf(NEW_PLAN, NONE)).toEqual({ max_each: 1, tiers: [{ from: 1 }, {}] });
  // A plan is never sent with a minimum any more; one that was, and whose answer isn't known, goes again as it went (T54).
  expect(termsOf(fan, NONE)).not.toHaveProperty("minimum");
  expect(termsOf({ ...fan, minimum: "5" }, NONE)).toMatchObject({ minimum: 5 });
  // No warranty is a choice, not an empty field; and a deposit typed before « le prix maximum » doesn't go with it.
  expect(termsOf({ ...fan, warranty: "0", upfront: "full" }, NONE)).toMatchObject({
    warranty_months: 0,
    upfront: "full",
  });
  expect(termsOf({ ...fan, upfront: "full" }, NONE)).not.toHaveProperty("deposit_xof");
  // Half an end isn't one.
  for (const half of [{ endTime: "" }, { endDay: "" }, { endTime: "25 h" }])
    expect(termsOf({ ...fan, ...half }, NONE)).not.toHaveProperty("closes_at");
});

test("« Maximum par acheteur » goes from one up to the plan's pieces, and never above what the server allows (ADR-098)", () => {
  const each = (more: Partial<PlanFields>) => eachOf({ ...fan, ...more }, limits);
  expect(each({ each: "3" })).toEqual({ value: 3, most: 30 });
  expect(each({ places: "5" }).most).toBe(5);
  expect(each({ places: "400" }).most).toBe(50);
  // Before its pieces are typed, the server's most is all that's known.
  expect(each({ places: "" }).most).toBe(50);
  expect(each({ places: "0" }).most).toBe(1);
  expect([severalEach({ each: "1" }), severalEach({ each: "" }), severalEach({ each: "2" })]).toEqual([
    false,
    false,
    true,
  ]);
});

test("the end and the days to collect are offered from the server's time and limits (T1; FQ133)", () => {
  const ends = endDays(limits, NOW, "");
  expect([ends[0]?.value, ends.at(-1)?.value, ends.length]).toEqual(["2026-12-02", "2026-12-15", 14]);
  expect(plain(ends[2]?.label)).toBe("vendredi 4 décembre");
  expect(plain(dayLabel("2027-01-01", "2026-12-30T08:00:00Z"))).toBe("vendredi 1er janvier 2027");
  // One chosen a while ago stays in sight, in its place.
  expect(endDays(limits, NOW, "2026-12-01")[0]?.value).toBe("2026-12-01");
  const firsts = firstDays(limits, "2026-12-04", NOW, "");
  expect([firsts[0]?.value, firsts.at(-1)?.value]).toEqual(["2026-12-05", "2026-12-11"]);
  // From the third day to the fourteenth, but for Sunday 13, when the shop is closed.
  const lasts = lastDays(limits, "2026-12-05", NOW, "", hours).map((one) => one.value);
  expect([lasts[0], lasts.at(-1), lasts.length]).toEqual(["2026-12-07", "2026-12-18", 11]);
  expect(lasts).not.toContain("2026-12-13");
  expect(lastDays(limits, "2026-12-05", NOW, "", null)).toHaveLength(12);
  expect(isDay("2026-12-04")).toBe(true);
  for (const not of ["2026-02-30", "4 décembre", "2026-12-4", ""]) expect(isDay(not)).toBe(false);
});

test("the days to collect fill themselves in: the day after the end, a week, until a day the shop opens", () => {
  const none = { endDay: "", pickupFrom: "", pickupUntil: "" };
  expect(pickupOf(none, limits, hours)).toEqual(NONE);
  expect(pickupOf({ ...none, endDay: "2026-12-04" }, limits, hours)).toEqual({
    from: "2026-12-05",
    until: "2026-12-11",
  });
  // From Monday 7, a week ends on Sunday 13: the shop opens on the 14th.
  expect(pickupOf({ ...none, endDay: "2026-12-06" }, limits, hours)).toEqual({
    from: "2026-12-07",
    until: "2026-12-14",
  });
  expect(pickupOf({ ...none, endDay: "2026-12-06" }, limits, null).until).toBe("2026-12-13");
  expect(pickupOf({ ...none, endDay: "2026-12-06" }, limits, []).until).toBe("2026-12-13");
  const chosen = { endDay: "2026-12-04", pickupFrom: "2026-12-06", pickupUntil: "2026-12-08" };
  expect(pickupOf(chosen, limits, hours)).toEqual({ from: "2026-12-06", until: "2026-12-08" });
});

test("each refusal is said on its own field, with how far it may go", () => {
  expect(words([problem("places", "missing")]).places).toBe(tp("plans.errors.places"));
  expect(words([problem("places", "too_low", { least: 2 })]).places).toBe("Il faut au moins 2 pièces.");
  expect(words([problem("places", "not_enough_stock", { most: 22 })]).places).toBe(
    tp("plans.errors.stock", { count: "22", zone: "Gounghin" }),
  );
  expect(words([problem("places", "not_enough_stock", { most: 1 })]).places).toBe(
    tp("plans.errors.stockOne", { count: "1", zone: "Gounghin" }),
  );
  expect(words([problem("places", "not_enough_stock", { most: 0 })]).places).toBe(
    tp("plans.errors.stockNone", { zone: "Gounghin" }),
  );
  expect(words([problem("warranty_months", "missing")]).warranty).toBe(tp("plans.errors.warranty"));
  expect(words([problem("upfront", "full_only")]).upfront).toBe(tp("plans.errors.fullOnly"));
  expect(words([problem("upfront", "missing")]).upfront).toBe(tp("plans.errors.upfront"));
  expect(words([problem("deposit_xof", "wrong_step")], fan, { least: 2_000, most: 3_000, step: 500 }).deposit).toBe(
    tp("plans.depositRange", { least: formatAmount(2_000), most: formatAmount(3_000), step: formatAmount(500) }),
  );
  expect(words([problem("deposit_xof", "too_low")], fan, { least: 500, most: 500, step: 500 }).deposit).toBe(
    tp("plans.depositOne", { amount: formatAmount(500) }),
  );
  expect(words([problem("closes_at", "too_early", { earliest: "2026-12-02T09:03:00Z" })])).toMatchObject({
    endTime: tp("plans.errors.endEarliest", { when: formatDateTime("2026-12-02T09:03:00Z", { now: NOW }) }),
  });
  // For a day, the server says when it starts.
  expect(words([problem("pickup_from", "too_late", { latest: "2026-12-12T00:00:00Z" })]).pickupFrom).toBe(
    tp("plans.errors.dayLatest", { day: formatDay("2026-12-12T00:00:00Z", { now: NOW }) }),
  );
  expect(words([problem("pickup_until", "shop_closed")]).pickupUntil).toBe(tp("plans.errors.closed"));
  // One the app doesn't know yet is still said, and never as an empty page.
  expect(words([problem("opens_at", "too_late")]).other).toBe(tp("plans.errors.other"));
  expect(words([problem("places", "too_many_colours")]).places).toBe(tp("plans.errors.other"));
});

test("a price's refusal is on its pieces or on its price, and names the one before (T31)", () => {
  const { rows } = words([
    problem("tiers", "not_rising", { row: 3 }),
    problem("tiers", "not_falling", { row: 3 }),
    problem("tiers", "not_falling", { row: 2 }),
  ]);
  expect(rows).toEqual([
    {},
    { price: tp("plans.errors.notFalling", { amount: formatAmount(15_000) }) },
    {
      from: tp("plans.errors.notRising", { count: "10" }),
      price: tp("plans.errors.notFalling", { amount: formatAmount(13_500) }),
    },
  ]);
  // The one before the second is the first price, from one piece: the second takes more than that.
  for (const one of [problem("tiers", "not_rising", { row: 2 }), problem("tiers", "too_low", { row: 2, least: 2 })])
    expect(words([one]).rows[1]).toEqual({ from: tp("plans.errors.notRising", { count: "1" }) });
  // Never more pieces than the plan has.
  expect(plain(words([problem("tiers", "too_high", { row: 3, most: 20 })]).rows[2]?.from)).toBe(
    "20 au plus : c’est le nombre de pièces.",
  );
  const half = { ...fan, rows: [...fan.rows.slice(0, 1), { from: "10", price: "" }, { from: "", price: "" }] };
  expect(words([problem("tiers", "missing", { row: 2 }), problem("tiers", "missing", { row: 3 })], half).rows).toEqual([
    {},
    { price: tp("plans.errors.price") },
    { from: tp("plans.errors.from"), price: tp("plans.errors.price") },
  ]);
  // The first price is always from one piece: only its sum can be missing.
  const first = { ...fan, rows: [{ from: "", price: "" }, ...fan.rows.slice(1)] };
  expect(words([problem("tiers", "missing", { row: 1 })], first).rows[0]).toEqual({ price: tp("plans.errors.price") });
});

test("a maximum per buyer too high says why when it's the pieces, and how far when it's not", () => {
  const each = (most: number, places = fan.places) =>
    plain(words([problem("max_each", "too_high", { most })], { ...fan, places }).each);
  expect(each(30)).toBe("30 au plus : c’est le nombre de pièces.");
  expect(each(50, "400")).toBe("50 au plus.");
  expect(each(50, "")).toBe("50 au plus.");
  expect(each(3)).toBe("3 au plus : au-delà, le paiement serait trop élevé.");
  expect(plain(words([problem("max_each", "too_low", { least: 1 })]).each)).toBe(tp("plans.errors.other"));
  // With pieces that don't hold either, how many each may take is judged on what the plan could have: no other reason.
  const both = words([problem("places", "too_high", { most: 12 }), problem("max_each", "too_high", { most: 12 })], {
    ...fan,
    places: "30",
  });
  expect(plain(both.each)).toBe("12 au plus.");
});

test("how many prices a plan may have is said on their table (T31)", () => {
  const table = (what: string, more: Partial<PlanProblem>) => plain(words([problem("tiers", what, more)]).table);
  expect(table("too_high", { most: 2 })).toBe("2 prix au plus pour ce nombre de pièces. Retirez le dernier.");
  expect(table("too_low", { least: 2 })).toBe("Il faut au moins 2 prix.");
  expect(table("missing", {})).toBe(plain(tp("plans.errors.table")));
});

test("a refusal about the maximum per buyer goes when it changes, or the pieces do", () => {
  const terms = termsOf(fan, { from: "2026-12-05", until: "2026-12-12" });
  const answer = { terms, problems: [problem("max_each", "too_high", { most: 30 })] } as unknown as PlanCheck;
  expect(standing(answer, terms)).toHaveLength(1);
  expect(standing(answer, { ...terms, max_each: 4 })).toEqual([]);
  expect(standing(answer, { ...terms, places: 40 })).toEqual([]);
  expect(standing(answer, { ...terms, warranty_months: 0 })).toHaveLength(1);
  // Bounded by the pieces, the prices change nothing; bounded by what a buyer would pay, they do.
  expect(standing(answer, { ...terms, deposit_xof: 2_500 })).toHaveLength(1);
  const dear = { ...answer, problems: [problem("max_each", "too_high", { most: 2 })] };
  expect(standing(dear, terms)).toHaveLength(1);
  for (const change of [{ deposit_xof: 2_500 }, { upfront: "full" as const }, { tiers: [{ from: 1, unit_xof: 900 }] }])
    expect(standing(dear, { ...terms, ...change })).toEqual([]);
});

test("half an end says which half is missing", () => {
  const missing = [problem("closes_at", "missing")];
  expect(words(missing, { ...fan, endDay: "", endTime: "" })).toMatchObject({
    endDay: tp("plans.errors.endDay"),
    endTime: tp("plans.errors.endTime"),
  });
  expect(words(missing, { ...fan, endTime: "" }).endDay).toBeUndefined();
  expect(words(missing, { ...fan, endDay: "" }).endTime).toBeUndefined();
});

test("a refusal goes as soon as what it was about changes, and only then", () => {
  const checked = termsOf(fan, NONE);
  const check = {
    terms: checked,
    problems: [
      problem("places", "not_enough_stock", { most: 22 }),
      problem("tiers", "not_falling", { row: 2 }),
      problem("deposit_xof", "wrong_step"),
      problem("closes_at", "too_early"),
      problem("product", "no_photo"),
    ],
  } as unknown as PlanCheck;
  const left = (patch: Partial<PlanFields>) =>
    standing(check, termsOf({ ...fan, ...patch }, NONE)).map((one) => one.field);
  expect(left({})).toHaveLength(5);
  expect(left({ places: "20" })).toEqual(["tiers", "deposit_xof", "closes_at", "product"]);
  // A deposit is judged by the lowest price: a price changed judges it afresh too.
  expect(left({ rows: fan.rows.slice(0, 2) })).toEqual(["places", "closes_at", "product"]);
  expect(left({ endDay: "2026-12-05" })).toEqual(["places", "tiers", "deposit_xof", "product"]);
  expect(left({ warranty: "0", each: "3" })).toHaveLength(5);
});

test("each problem has its page, and one that no page asks about is on the last", () => {
  const on = (field: string) => pageOf(problem(field, "missing"));
  expect(["product", "places", "max_each", "warranty_months"].map(on)).toEqual(Array(4).fill("pieces"));
  expect(["tiers", "upfront", "deposit_xof"].map(on)).toEqual(Array(3).fill("prices"));
  expect(["closes_at", "pickup_from", "pickup_until", "opens_at", "a_later_one"].map(on)).toEqual(
    Array(5).fill("publish"),
  );
});

test("an end out of its days is said on the day, one out by hours on the hour, each to the whole minute", () => {
  const early = problem("closes_at", "too_early", { earliest: "2026-12-05T09:03:20Z" });
  const when = formatDateTime("2026-12-05T09:04:00Z", { now: NOW });
  // The 4th, when the first day is the 5th.
  expect(words([early])).toEqual({ rows: [{}, {}, {}], endDay: tp("plans.errors.endEarliest", { when }) });
  expect(words([early], { ...fan, endDay: "2026-12-05", endTime: "8 h" })).toEqual({
    rows: [{}, {}, {}],
    endTime: tp("plans.errors.endEarliest", { when }),
  });
  const late = problem("closes_at", "too_late", { latest: "2026-12-04T09:00:00Z" });
  const last = tp("plans.errors.endLatest", { when: formatDateTime("2026-12-04T09:00:00Z", { now: NOW }) });
  expect(words([late]).endTime).toBe(last);
  expect(words([late], { ...fan, endDay: "2026-12-05" })).toMatchObject({ endDay: last });
  expect(words([late], { ...fan, endDay: "2026-12-05" }).endTime).toBeUndefined();
});

test("the starting price goes as typed, or not at all, and its refusal says which price it's judged by (ADR-087)", () => {
  const typed = termsOf({ ...fan, starting: "18 000" }, NONE);
  expect(typed).toMatchObject({ starting_xof: 18_000 });
  expect(termsOf(fan, NONE)).not.toHaveProperty("starting_xof");
  const low = problem("starting_xof", "too_low", { least: 15_001 });
  expect(pageOf(low)).toBe("prices");
  expect(plain(words([low]).starting)).toBe("Il doit être plus haut que 15 000 F CFA, votre premier prix.");
  expect(plain(words([problem("starting_xof", "too_high", { most: 30_000 })]).starting)).toBe(
    "30 000 F CFA au plus : le double de votre premier prix.",
  );
  expect(hasErrors(words([low]))).toBe(true);
  // Judged beside the first price alone: it stands until one of the two changes.
  const check = { terms: typed, problems: [low] } as unknown as PlanCheck;
  const after = (more: Partial<PlanFields>) => standing(check, termsOf({ ...fan, starting: "18 000", ...more }, NONE));
  type Row = PlanFields["rows"][number];
  const [first, second, third] = fan.rows as [Row, Row, Row];
  expect(after({ rows: [first, { ...second, price: "13 000" }, third] })).toEqual([low]);
  expect(after({ starting: "19 000" })).toEqual([]);
  expect(after({ rows: [{ ...first, price: "14 000" }, second, third] })).toEqual([]);
});

test("whether a page has something to correct", () => {
  expect(hasErrors(words([]))).toBe(false);
  expect(hasErrors(words([problem("tiers", "not_falling", { row: 2 })]))).toBe(true);
  expect(hasErrors(words([problem("max_each", "too_high", { most: 30 })]))).toBe(true);
  // The product's own trouble takes the page's place.
  expect(hasErrors(words([problem("product", "no_photo")]))).toBe(false);
});

const edition: PlanEdition = {
  hash: "0".repeat(64),
  places: 30,
  each: 1,
  warrantyMonths: 12,
  start: null,
  highest: 15_000,
  lowest: 10_000,
  upfront: { kind: "deposit", amount: 3_000, fees: 0 },
  closesAt: "2026-12-04T18:00:00Z",
  cancelBefore: "2026-12-04T18:00:00Z",
  pickup: { from: "2026-12-05T08:00:00Z", until: "2026-12-11T18:00:00Z" },
  online: 3_000,
  counter: 7_000,
};
const readAs = (more: Partial<PlanEdition> = {}) =>
  editionView(
    { ...edition, ...more },
    { card: { id: "var_fan", title: "Ventilateur", attributes: [] }, condition: "new", account: null, now: NOW },
  );

test("what's read before publishing is the server's reading: the end, the sums, who may still leave (T28, T31, T38)", () => {
  const plan = readAs();
  expect([plan.end.label, plain(plan.end.when.text)]).toEqual(["Fin du plan", "4 décembre à 18 h"]);
  expect(plan.fees).toBeNull();
  expect(plan.cancel).toBe(tp("plans.publish.cancel"));
  expect(plain(plan.count)).toBe("30 pièces, 1 par acheteur");
  expect(plan.atOnce).toBe("Le plan a lieu dès la première pièce réservée.");
  expect(plain(plan.yields.text)).toContain("10 000 F CFA");
  expect(plain(plan.yields.text)).toContain("7 000 F CFA");
  // The partner's fees have their own line, never inside the deposit.
  const fees = readAs({ upfront: { kind: "deposit", amount: 3_000, fees: 100 } });
  expect([plain(fees.upfront.amount.text), plain(fees.fees?.amount.text)]).toEqual(["3 000 F CFA", "100 F CFA"]);
  // Several each: what's paid is said for each piece, and the fees once.
  const several = readAs({ each: 3, upfront: { kind: "deposit", amount: 3_000, fees: 100 } });
  expect(plain(several.count)).toBe("30 pièces, 3 par acheteur au maximum");
  expect([several.upfront.label, several.fees?.label]).toEqual(["Acompte par pièce", "Frais, une seule fois"]);
  expect(readAs({ cancelBefore: "2026-12-04T17:00:00Z" }).cancel).toBe(
    tp("plans.publish.cancelUntil", { when: formatDateTime("2026-12-04T17:00:00Z", { now: NOW }) }),
  );
  // Paid in full now: nothing is said of the counter.
  const full = readAs({ upfront: { kind: "full", amount: 15_000, fees: 0 }, online: 10_000, counter: 0 });
  expect(full.upfront.label).toBe(tp("plans.publish.full"));
  expect(full.yields.text).toBe(
    tp("plans.publish.yieldFull", { price: formatAmount(10_000), to: tp("plans.publish.toShop") }),
  );
});

test("a plan sent and not answered is named by what the phone kept (T54)", () => {
  const one = heldView(fan, "Ventilateur", NOW);
  expect([one.title, plain(one.places), plain(one.end?.when.text)]).toEqual([
    "Ventilateur",
    "30 pièces",
    "4 décembre à 18 h",
  ]);
  expect(one.range?.text).toBe(
    tp("plans.publish.range", { highest: formatAmount(15_000), lowest: formatAmount(10_000) }),
  );
  expect(one.minimum).toBeNull();
  // One sent before a plan had no minimum goes again with it, so it's said (ADR-098).
  expect(plain(heldView({ ...fan, minimum: "10" }, "Ventilateur", NOW).minimum)).toBe(
    "Moins de 10 pièces réservées à la fin : le plan s’arrête et l’argent revient aux acheteurs.",
  );
  expect(heldView(NEW_PLAN, "", NOW)).toMatchObject({ range: null, end: null });
});
