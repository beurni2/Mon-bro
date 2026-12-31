// What a plan came to, for a buyer who was in it (Stage 6, slice 6; B21; ux §13; spec §12, §13; F07, F09 to F12, UX08;
// docs/plans/stage-6-app-outcome.md), over Expo Router's testing library and the fake API:
// - every sum is the server's (T38, T39), 0 at the counter included;
// - a refund has its own state's words and no other's (T34, T41);
// - what isn't there yet comes by itself, and what the phone keeps names no sum (T14).
import { hydrate, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import type { MyPlace, TheirPlan } from "../src/api/plans.ts";
import { tb } from "../src/copy/index.ts";
import { labPlans } from "../fixtures/lab.ts";
import { planViewOf } from "../src/plans/planWords.ts";
import {
  app,
  ben,
  gounghin,
  installFakeApi,
  offered,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { phoneCopy } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const page = (plan: FakePlan) => `/plans-d-offre/${plan.id}` as const;
const reads = (plan: FakePlan) => sent("GET", `/v1/me/campaigns/${plan.id}`).length;

/** The fan at 30 buyers and 10 000, or the rice paid in full, decided, with Ben among its buyers. */
function decided(more: Partial<FakePlan>, place: Partial<NonNullable<FakePlan["place"]>>) {
  // It's decided some minutes after its end (T36).
  const closesAt = new Date(Date.parse(world.priceTime) - 600_000).toISOString();
  const plan = offered({ confirmed: 30, ended: "successful", closesAt, ...more });
  const payment = `pay_${plan.id}`;
  world.payments.push({
    id: payment,
    reference: "P7QM-4TXD",
    kind: plan.upfront.kind,
    state: "confirmed",
    simulated: true,
    entry: plan.entry,
    shop: plan.shop,
    zone: plan.zone,
    amount: plan.upfront.amount,
    startedAt: world.priceTime,
    confirmedAt: world.priceTime,
    plan: plan.id,
  });
  plan.place = { state: "counted", payment, ...place };
  return plan;
}
async function open(path: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: path });
  await settle();
}
/** « Label, amount » of each row, as a screen reader hears it. */
const rows = () =>
  ["plan-paid", "plan-refund", "plan-left"].flatMap((id) => {
    const row = screen.queryByTestId(id);
    return row ? [plain(row.props.accessibilityLabel)] : [];
  });

const DECIDED = Date.parse(labPlans.decided);
const outcome = (plan: TheirPlan, place: Partial<MyPlace> = {}) =>
  planViewOf({ ...plan, place: plan.place && { ...plan.place, ...place } }, DECIDED).outcome;
const said = (plan: TheirPlan, place: Partial<MyPlace> = {}) =>
  outcome(plan, place)?.rows.map(({ label, amount }) => `${label} · ${plain(amount.text)}`);

describe("its words", () => {
  test("a deposit, all of it, 0 at the counter: the server's sums, each once (T38, T39; F07, F09)", () => {
    expect(said(labPlans.won)).toEqual(["Acompte payé · 3 000 F CFA", "À payer au retrait · 7 000 F CFA"]);
    expect(said(labPlans.wonPaidUp)).toEqual([
      "Déjà payé · 12 500 F CFA",
      "Remboursement en cours · 500 F CFA",
      "À payer au retrait · 0 F CFA",
    ]);
    expect(outcome(labPlans.won)?.reserved).toBe("30 pièces réservées");
    expect(outcome({ ...labPlans.won, confirmed: 1 })?.reserved).toBe("1 pièce réservée");
    expect(plain(outcome(labPlans.won)?.pickup?.said.text)).toMatch(/^Retrait du 5 décembre au 11 décembre à 18 h$/u);
  });

  test("too few buyers, or cancelled: what comes back, and nothing to collect (F10, F11)", () => {
    for (const plan of [labPlans.lost, labPlans.stopped])
      expect([outcome(plan)?.pickup, outcome(plan)?.reserved]).toEqual([null, null]);
    // Were the server to send one with a place that ended, nothing asks for money (T39).
    expect(said(labPlans.lost, { balance: 8_000, pickupId: "res_x" })).toEqual([
      "Remboursement en cours · 2 000 F CFA",
    ]);
    expect(outcome(labPlans.lost, { balance: 8_000, pickupId: "res_x" })?.pickup).toBeNull();
    expect(said(labPlans.lost)).toEqual(["Remboursement en cours · 2 000 F CFA"]);
    expect(said(labPlans.stopped)).toEqual(["Remboursement à venir · 3 000 F CFA"]);
  });

  test("each refund state has its own words, « confirmé » on the partner's alone (T34, T41; F12)", () => {
    const words = (["due", "in_progress", "to_verify", "confirmed"] as const).map(
      (state) => said(labPlans.lost, { refund: { state, amount: 2_000 } })?.[0],
    );
    expect(words).toEqual([
      "Remboursement à venir · 2 000 F CFA",
      "Remboursement en cours · 2 000 F CFA",
      "Remboursement à vérifier · 2 000 F CFA",
      "Remboursement confirmé · 2 000 F CFA",
    ]);
  });

  test("a payment the partner hasn't settled is said as such, whatever was decided (T35)", () => {
    expect(outcome(labPlans.lost, { checking: true })).toBeNull();
    const { place } = planViewOf(
      { ...labPlans.lost, place: labPlans.lost.place && { ...labPlans.lost.place, checking: true } },
      DECIDED,
    );
    expect(place?.title).toBe(tb("payments.states.checking"));
  });

  test("what is left to pay is what the server says, not a subtraction made here (T39)", () => {
    expect(said(labPlans.won, { paid: 3_000, balance: 6_500 })).toEqual([
      "Acompte payé · 3 000 F CFA",
      "À payer au retrait · 6 500 F CFA",
    ]);
  });

  test("the partner took the payment back itself: said, with the way to it, and no refund (T41)", () => {
    for (const plan of [labPlans.lost, labPlans.stopped]) {
      const view = outcome(plan, { settled: "reversed", refund: null, paid: 0 });
      expect([view?.rows, view?.notes]).toEqual([[], [tb("payments.states.reversed")]]);
      expect(view?.payment).toEqual({ id: "pay_ventilateur", label: tb("plan.participation.payment") });
    }
  });

  test("the way to the payment: named by the refund, there while something is left to know, else not", () => {
    const { won, wonPaidUp } = labPlans;
    expect(outcome(wonPaidUp)?.payment?.label).toBe(tb("plan.participation.refund"));
    expect(outcome(won)?.payment).toBeNull();
    // Looked at again: the place keeps its words, and its payment's page says so.
    expect(outcome(won, { settled: null })?.payment?.label).toBe(tb("plan.participation.payment"));
  });

  test("with fees, what comes back is said without them, and that they don't (spec §13)", () => {
    expect(outcome(labPlans.lost, { withFees: true })?.notes).toEqual([tb("plan.leave.fees")]);
    expect(outcome(labPlans.wonPaidUp, { withFees: true })?.notes).toEqual([]);
  });

  test("in the plan with more taken than asked: the place is confirmed, and what comes back is said apart (F13)", () => {
    const { joined } = labPlans;
    const { place } = planViewOf(
      { ...joined, place: joined.place && { ...joined.place, refund: { state: "due", amount: 500 } } },
      Date.parse(labPlans.now),
    );
    expect(place?.title).toBe(tb("plan.participation.confirmed.deposit"));
    expect([plain(place?.body?.text), place?.refunding]).toEqual(["Remboursement à venir · 500 F CFA", true]);
  });

  test("being checked, with a refund on its way: nothing is named by the refund that isn't said", () => {
    const { paying } = labPlans;
    const { place } = planViewOf(
      {
        ...paying,
        place: paying.place && { ...paying.place, state: "checking", refund: { state: "due", amount: 500 } },
      },
      Date.parse(labPlans.now),
    );
    expect([place?.title, place?.refunding]).toEqual([tb("payments.states.checking"), false]);
  });

  test("a payment found taken once the place had ended: what comes back is said, never that it failed (T35)", () => {
    for (const ended of ["payment_failed", "not_confirmed", null] as const) {
      const plan = {
        ...labPlans.won,
        place: labPlans.won.place && {
          ...labPlans.won.place,
          state: "ended" as const,
          ended,
          refund: { state: "due" as const, amount: 3_000 },
        },
      };
      const { place, outcome: result } = planViewOf(plan, DECIDED);
      expect(result).toBeNull();
      expect([place?.title, plain(place?.body?.text), place?.refunding]).toEqual([
        tb("payments.notIn"),
        "Remboursement à venir · 3 000 F CFA",
        true,
      ]);
    }
  });

  test("out of it before the end: the plan's page, with what comes back by the refund's words", () => {
    for (const ended of ["buyer_cancelled", "not_supplied", "dispute", "no_place", "amount_mismatch"] as const) {
      const plan = {
        ...labPlans.won,
        place: labPlans.won.place && { ...labPlans.won.place, state: "ended" as const, ended },
      };
      expect(outcome(plan)).toBeNull();
      const view = planViewOf(
        { ...plan, place: plan.place && { ...plan.place, refund: { state: "due", amount: 3_000 } } },
        DECIDED,
      );
      expect(view.place?.title).toBe(tb(`payments.reasons.${ended}`));
      expect(plain(view.place?.body?.text)).toBe("Remboursement à venir · 3 000 F CFA");
      expect(view.place?.refunding).toBe(true);
    }
  });

  test("nobody is told that they lose what they paid (T43)", () => {
    for (const plan of [labPlans.won, labPlans.wonPaidUp, labPlans.lost, labPlans.stopped])
      expect(JSON.stringify(planViewOf(plan, DECIDED))).not.toMatch(/perd/iu);
  });
});

describe("its page", () => {
  test("a deposit: the final price, what is left to pay, and the way to the pickup", async () => {
    const fan = decided({}, {});
    await open(page(fan));
    expect(screen.getByLabelText(/^Prix\sfinal, 10\s?000 francs CFA$/u)).toBeTruthy();
    expect(screen.getByTestId("plan-reserved")).toHaveTextContent("30 pièces réservées");
    // What, where, when, and that no real money is in it (T4, T44, T64).
    expect(screen.getByTestId("simulated")).toBeTruthy();
    expect(screen.getByText("Ventilateur sur pied 16 pouces")).toBeTruthy();
    expect(screen.getByText("TCL")).toBeTruthy();
    expect(screen.getByText("Boutique A · Gounghin")).toBeTruthy();
    expect(plain(screen.getByTestId("plan-when").props.accessibilityLabel)).toBe(
      "Retrait du samedi 12 décembre 2026 à 8 h au vendredi 18 décembre 2026 à 18 h",
    );
    expect(screen.getByTestId("plan-fixed")).toHaveTextContent(/^Prix fixé /u);
    expect(screen.queryByTestId("plan-payment")).toBeNull();
    expect(rows()).toEqual(["Acompte payé, 3000 francs CFA", "À payer au retrait, 7000 francs CFA"]);
    // One page for one thing: not that the plan is over, nor that they take part in it.
    expect(screen.queryByText(tb("plan.ended"))).toBeNull();
    expect(screen.queryByText(/Tu participes/u)).toBeNull();
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    await fireEvent.press(screen.getByTestId("plan-pickup"));
    await settle();
    expect(screen).toHavePathname(`/reservations/res_${fan.id}`);
  });

  test("all of it paid: 0 F CFA at the counter, and the refund one press away (UX08)", async () => {
    const rice = decided(
      { upfront: { kind: "full", amount: 13_500 } },
      { refund: { state: "in_progress", amount: 3_500 } },
    );
    await open(page(rice));
    expect(rows()).toContain("À payer au retrait, 0 franc CFA");
    expect(screen.getByTestId("plan-pickup")).toBeTruthy();
    await fireEvent.press(screen.getByText(tb("plan.participation.refund")));
    await settle();
    expect(screen).toHavePathname(`/paiements/pay_${rice.id}`);
  });

  test("the minimum missed: said, and « Suivre le remboursement » is the one thing to do", async () => {
    const fan = decided(
      { ended: "unsuccessful", confirmed: 7 },
      { state: "ended", ended: "minimum_not_met", refund: { state: "due", amount: 3_000 } },
    );
    await open(page(fan));
    expect(screen.getByTestId("plan-status")).toHaveTextContent(new RegExp(tb("plan.unsuccessful.title"), "u"));
    expect(screen.getByRole("header", { name: new RegExp(tb("plan.unsuccessful.title"), "u") })).toBeTruthy();
    expect(screen.getByText(/^7 pièces réservées sur les 10 nécessaires/u)).toBeTruthy();
    expect(screen.getByText("Boutique A · Gounghin")).toBeTruthy();
    expect(screen.getByTestId("simulated")).toBeTruthy();
    expect(screen.queryByTestId("plan-price")).toBeNull();
    expect(screen.queryByTestId("plan-pickup")).toBeNull();
    expect(screen.getAllByText(tb("plan.participation.refund"))).toHaveLength(1);
  });

  test("read a moment after the decision: the pickup comes by itself, then nothing is asked any more", async () => {
    const refund = { state: "confirmed", amount: 2_000 };
    const fan = decided({}, { made: false, refund });
    await open(page(fan));
    // The bar keeps its button, held: nothing else takes its place under a thumb.
    expect(screen.getByTestId("plan-pickup")).toBeDisabled();
    expect(screen.getByTestId("plan-pickup-soon")).toHaveTextContent(tb("plan.participation.pickupSoon"));
    const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    fan.place = { state: "counted", payment: `pay_${fan.id}`, refund };
    await pass(31_000);
    expect(screen.getByTestId("plan-pickup")).toBeEnabled();
    expect(screen.queryByTestId("plan-pickup-soon")).toBeNull();
    expect(heard.mock.calls.map(([text]) => plain(text))).toEqual([plain(tb("plan.participation.pickup"))]);
    const settled = reads(fan);
    await pass(120_000);
    expect(reads(fan)).toBe(settled);
  });

  test("a refund that gets there is said by itself, on the partner's word (T34)", async () => {
    const fan = decided(
      { ended: "cancelled" },
      { state: "ended", ended: "plan_cancelled", refund: { state: "in_progress", amount: 3_000 } },
    );
    await open(page(fan));
    expect(rows()).toEqual(["Remboursement en cours, 3000 francs CFA"]);
    const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    fan.place = {
      ...fan.place,
      state: "ended",
      ended: "plan_cancelled",
      payment: `pay_${fan.id}`,
      refund: { state: "confirmed", amount: 3_000 },
    };
    await pass(31_000);
    expect(rows()).toEqual(["Remboursement confirmé, 3000 francs CFA"]);
    expect(heard.mock.calls.map(([text]) => plain(text))).toEqual(["Remboursement confirmé, 3000 francs CFA"]);
    const settled = reads(fan);
    await pass(120_000);
    expect(reads(fan)).toBe(settled);
  });

  test("out of a plan that still runs: the way to the payment is named by what comes back", async () => {
    const fan = decided(
      { confirmed: 17, closesAt: "2026-12-11T18:00:00.000Z" },
      { state: "ended", ended: "no_place", refund: { state: "due", amount: 3_000 } },
    );
    delete fan.ended;
    await open(page(fan));
    expect(screen.getByTestId("plan-payment")).toHaveTextContent(tb("plan.participation.refund"));
    fan.place = { state: "ended", ended: "payment_failed", payment: `pay_${fan.id}` };
    await pass(31_000);
    expect(screen.getByTestId("plan-payment")).toHaveTextContent(tb("plan.participation.payment"));
  });

  test("open as it's decided: its result is said by ear, once (T51)", async () => {
    const fan = decided(
      { closesAt: new Date(Date.parse(world.priceTime) - 1_000).toISOString() },
      { state: "confirmed" },
    );
    delete fan.ended;
    await open(page(fan));
    const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    fan.ended = "successful";
    fan.place = { state: "counted", payment: `pay_${fan.id}` };
    await pass(31_000);
    expect(heard.mock.calls.map(([text]) => plain(text))).toEqual([
      "Ce plan est terminé. Prix final, 10000 francs CFA",
    ]);
  });

  test("collected: said, with nothing left to pay nor to come for", async () => {
    const fan = decided({}, { collected: true });
    await open(page(fan));
    expect(rows()).toEqual(["Acompte payé, 3000 francs CFA"]);
    expect(screen.getByTestId("plan-when")).toHaveTextContent(tb("plan.participation.collected"));
    expect(screen.queryByText(/^Retrait du/u)).toBeNull();
    expect(screen.getByTestId("plan-pickup")).toBeEnabled();
  });

  test.each([
    ["a refund to be verified", "confirmed", { refund: { state: "to_verify", amount: 2_000 } }],
    ["a payment looked at again", "to_verify", {}],
  ])("%s: read again until it's settled (T35)", async (_, state, place) => {
    const fan = decided({}, place);
    Object.assign(world.payments.at(-1) ?? {}, { state });
    await open(page(fan));
    const before = reads(fan);
    await pass(61_000);
    expect(reads(fan)).toBeGreaterThan(before);
  });

  test("left before the end, the plan is decided: what became of their place, not a result for them", async () => {
    const fan = decided(
      {},
      { state: "ended", ended: "buyer_cancelled", refund: { state: "confirmed", amount: 3_000 } },
    );
    await open(page(fan));
    expect(screen.queryByTestId("plan-pickup")).toBeNull();
    expect(screen.queryByTestId("plan-buyers")).toBeNull();
    expect(screen.getByTestId("plan-place")).toHaveTextContent(/Participation annulée/u);
    expect(plain(screen.getByTestId("plan-refund").props.accessibilityLabel)).toBe(
      "Montant remboursé, 3000 francs CFA",
    );
    expect(screen.queryByText(/Prix final/u)).toBeNull();
  });

  test("out of a plan that goes on: the refund's next step is said by itself, once, on the partner's word (T34)", async () => {
    const fan = decided(
      { confirmed: 17, closesAt: "2026-12-11T18:00:00.000Z" },
      { state: "ended", ended: "buyer_cancelled", refund: { state: "due", amount: 3_000 } },
    );
    delete fan.ended;
    await open(page(fan));
    const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    fan.place = {
      ...fan.place,
      state: "ended",
      payment: `pay_${fan.id}`,
      refund: { state: "confirmed", amount: 3_000 },
    };
    await pass(31_000);
    expect(heard.mock.calls.map(([text]) => plain(text))).toEqual(["Ton argent est revenu sur ton moyen de paiement."]);
    expect(plain(screen.getByTestId("plan-refund-state").props.accessibilityLabel)).toBe("Remboursement, Confirmé");
    await pass(62_000);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test("an old copy says it's old, and is read again until the server answers (T52)", async () => {
    const fan = decided(
      { ended: "unsuccessful", confirmed: 7 },
      { state: "ended", ended: "minimum_not_met", refund: { state: "due", amount: 3_000 } },
    );
    await open(page(fan));
    await settle(3_000);
    const copy = JSON.parse(phoneCopy("tag-ben")) as { clientState: Parameters<typeof hydrate>[1] };
    await screen.unmount();
    queryClient.clear();
    hydrate(queryClient, copy.clientState);
    const later = 5 * 3_600_000;
    world.priceTime = new Date(Date.parse(world.priceTime) + later).toISOString();
    jest.setSystemTime(Date.now() + later);
    // The connection takes long, then fails.
    const slow = () =>
      new Promise<never>((_, fail) => {
        setTimeout(() => {
          fail(new TypeError("Network request failed"));
        }, 15_000);
      });
    reply(`GET /v1/me/campaigns/${fan.id}`, slow, slow, slow);
    await open(page(fan));
    expect(screen.getByTestId("plan-status")).toHaveTextContent(new RegExp(tb("plan.unsuccessful.title"), "u"));
    expect(rows()).toEqual([]);
    expect(screen.getByTestId("day-read-at")).toBeTruthy();
    await pass(120_000);
    expect(rows()).toEqual(["Remboursement à venir, 3000 francs CFA"]);
    expect(screen.queryByTestId("day-read-at")).toBeNull();
  });

  test("the phone's copy: the way to the pickup, and no sum nor payment (T14, T52)", async () => {
    const fan = decided({}, { refund: { state: "due", amount: 2_000 } });
    Object.assign(world.payments.at(-1) ?? {}, { fees: 100 });
    await open(page(fan));
    await settle(3_000);
    const copy = phoneCopy("tag-ben");
    expect(copy).toContain(`"pickupId":"res_${fan.id}"`);
    expect(copy).not.toContain('"withFees":true');
    for (const hidden of [`pay_${fan.id}`, `par_${fan.id}`, '"balance":7000', '"paid":3000', '"state":"due"'])
      expect(copy).not.toContain(hidden);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(screen.getByTestId("plan-pickup")).toBeEnabled();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });
});
