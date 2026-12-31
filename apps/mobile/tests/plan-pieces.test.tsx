// « Combien en veux-tu ? » (B17; ADR-098; docs/plans/stage-6-app-plan-pieces.md), over Expo Router's testing library and
// the fake API's plans (tests/fake-api.ts):
// - a buyer takes one unless they say more, up to what the shop lets each take, and to what is left (T23, T32);
// - every amount is the server's for the number shown, and none of another number is on the page meanwhile (T38);
// - the box is ticked for what is read: another number, or fewer left, is ticked again (T33);
// - one place and one payment, whatever the number: then every page says how many it's for (T32, T49).
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";
import { onlineManager } from "@tanstack/react-query";

import { labPayments, labPlanPickup, labPlans, labPlanSales } from "../fixtures/lab.ts";
import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { paymentViewOf } from "../src/payments/paymentWords.ts";
import { planTermsOf, planViewOf } from "../src/plans/planWords.ts";
import { handoverOf, orderOf } from "../src/pro/counterWords.ts";
import { reservationViewOf } from "../src/requests/pickupWords.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  offered,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { phoneCopy } from "./persisted.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 700) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const page = (plan: FakePlan) => `/plans-d-offre/${plan.id}`;
/** The fan, up to three each, from its first piece: 17 of 30 reserved. */
const several = (more: Partial<FakePlan> = {}) =>
  offered({
    maxEach: 3,
    minimum: 1,
    steps: [
      [1, 13_500],
      [20, 12_000],
      [30, 10_000],
    ],
    ...more,
  });
async function open(plan: FakePlan, url = `${page(plan)}/payer`) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
/** The server's clock and the phone's, on together. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
/** Its press alone: the amounts aren't asked for yet. */
async function tap(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle(0);
}
async function back() {
  await act(() => {
    void testRouter.back();
  });
  await settle();
}
async function accept() {
  await press("join-network-net_a");
  await press("join-accept");
}
const quotes = (plan: FakePlan) => sent("POST", `/v1/campaigns/${plan.id}/quotes`);
const joins = (plan: FakePlan) => sent("POST", `/v1/campaigns/${plan.id}/participations`);
const asked = (plan: FakePlan) => quotes(plan).map((one) => (one.body as { quantity: number }).quantity);
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const drawn = () => plain(JSON.stringify(screen.toJSON()));
const pay = () => screen.getByTestId("join-pay");
const waits = () => plain(screen.getByTestId("join-waits").props.children);
const ticked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked?: boolean }).checked;
const value = () => screen.getByTestId("join-pieces-value").props.children as string;

test("a plan of one each asks nothing: one piece is quoted, as before (T32)", async () => {
  const fan = offered();
  await open(fan);
  expect(screen.queryByTestId("join-pieces")).toBeNull();
  expect(asked(fan)).toEqual([1]);
});

test("one, unless the buyer says more: each amount is then the server's for all of them (T28, T38)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = several({ fees: 150 });
  await open(fan);
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 1. 3 au maximum");
  expect(screen.getByTestId("join-pieces-less")).toBeDisabled();
  expect(spoken("join-total")).toBe("À payer maintenant, 3150 francs CFA");
  said.mockClear();
  await press("join-pieces-more");
  expect(asked(fan)).toEqual([1, 2]);
  expect(new Set(quotes(fan).map((one) => one.key)).size).toBe(2);
  expect(spoken("join-total")).toBe("À payer maintenant, 6150 francs CFA");
  expect(spoken("join-due")).toBe("Acompte, 6000 francs CFA");
  // Paid once, however many are taken.
  expect(spoken("join-fees")).toBe("Frais, 150 francs CFA");
  expect(spoken("join-most")).toBe("Prix maximum pour 2, 27000 francs CFA");
  expect(spoken("join-left")).toBe("Reste à payer au maximum, 21000 francs CFA");
  expect(spoken("join-accept")).toContain("payer 27000 francs CFA au maximum, 150 francs CFA de frais");
  // Asked for by the buyer, another number isn't said to have changed.
  expect(screen.queryByTestId("join-changed")).toBeNull();
  // The number, then what's paid now: the button pressed keeps the focus.
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "2. 3 au maximum",
    "À payer maintenant, 6150 francs CFA",
  ]);
  await press("join-pieces-more");
  expect(screen.getByTestId("join-pieces-more")).toBeDisabled();
  expect(value()).toBe("3");
  said.mockRestore();
});

test("pressed quickly, the amounts are asked for once, and none of another number is on the page meanwhile (T38)", async () => {
  const fan = several();
  await open(fan);
  await accept();
  expect(pay()).toBeEnabled();
  await tap("join-pieces-more");
  // At once: the number, and no amount that isn't its own.
  expect(value()).toBe("2");
  expect(drawn()).not.toMatch(/3 000|13 500|10 500|3000 francs|13500 francs/u);
  expect(spoken("join-total")).toBe(`À payer maintenant, ${tb("join.loading")}`);
  expect(screen.getByTestId("join-accept")).toBeDisabled();
  expect([ticked("join-accept"), pay().props.accessibilityState]).toMatchObject([false, { disabled: true }]);
  expect(waits()).toBe(plain(tb("join.loading")));
  await tap("join-pieces-more");
  expect(asked(fan)).toEqual([1]);
  await settle();
  expect(asked(fan)).toEqual([1, 3]);
  expect(spoken("join-total")).toBe("À payer maintenant, 9000 francs CFA");
  // What was chosen stays, but for the box: it's ticked for what is read (T33).
  expect([ticked("join-network-net_a"), ticked("join-accept")]).toEqual([true, false]);
  expect(waits()).toBe(plain(tb("join.wait.box")));
  await press("join-accept");
  expect(pay()).toBeEnabled();
});

test("there and back to one: ticked again all the same (T33)", async () => {
  const fan = several();
  await open(fan);
  await accept();
  await press("join-pieces-more");
  await press("join-pieces-less");
  expect(asked(fan)).toEqual([1, 2, 1]);
  expect(ticked("join-accept")).toBe(false);
  expect(screen.queryByTestId("join-changed")).toBeNull();
});

test("an answer for another number is never read as this one's (T38)", async () => {
  const fan = several();
  let first: object = {};
  reply(`POST /v1/campaigns/${fan.id}/quotes`, async (next) => {
    first = (await next().json()) as object;
    return json(201, first);
  });
  await open(fan);
  expect(spoken("join-total")).toBe("À payer maintenant, 3000 francs CFA");
  // Whole and valid, but for one piece.
  const wrong = () => Promise.resolve(json(201, { ...first, id: "cqt_9" }));
  reply(`POST /v1/campaigns/${fan.id}/quotes`, wrong, wrong, wrong, wrong);
  await press("join-pieces-more");
  await settle(20_000);
  expect(screen.queryByTestId("join-pay")).toBeNull();
  expect(screen.getByTestId("day-retry")).toBeTruthy();
});

test("fewer left than asked for: the number goes down to them, and says so (T23)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = several({ left: 2 });
  await open(fan);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  expect(value()).toBe("3");
  said.mockClear();
  await settle();
  await settle();
  expect(asked(fan)).toEqual([1, 3, 2]);
  expect(value()).toBe("2");
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. Il n’en reste que 2.");
  expect(screen.getByTestId("join-pieces-more")).toBeDisabled();
  expect(spoken("join-total")).toBe("À payer maintenant, 6000 francs CFA");
  expect(said.mock.calls.map(([text]) => plain(text))).toContain("2. Il n’en reste que 2.");
  await accept();
  await press("join-pay");
  expect(world.payments.at(-1)).toMatchObject({ amount: 6_000 });
  said.mockRestore();
});

test("none left at all: the plan is full, with the way back (F02)", async () => {
  const fan = several();
  await open(fan);
  fan.left = 0;
  await press("join-pieces-more");
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb("join.full"), "u"));
  expect(screen.queryByTestId("join-pay")).toBeNull();
});

test("« Payer » sends the number that was read; the place, its payment and the plan say how many (T32, T33, T49)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  expect(spoken("join-pay")).toBe("Payer mon acompte, 6000 francs CFA");
  await press("join-pay");
  expect(joins(fan).map((one) => one.body)).toMatchObject([{ quote_id: "cqt_2", accepts_maximum_xof: 27_000 }]);
  expect(screen).toHavePathname("/paiements/pay_1");
  expect(drawn()).toContain("2 pièces");
  const [paid] = world.payments;
  if (!paid) throw new Error("no payment");
  Object.assign(paid, { state: "confirmed", confirmedAt: world.priceTime });
  fan.place = { ...fan.place, state: "confirmed", payment: "pay_1", quantity: 2 };
  fan.confirmed = 19;
  await settle(30_000);
  await press("payment-plan");
  expect(screen).toHavePathname(page(fan));
  // One place, for both: never a second one to pay for.
  expect(screen.queryByTestId("plan-join")).toBeNull();
  expect(screen.getByTestId("plan-place")).toHaveTextContent(/Tu participes\s!\s?Tu as réservé 2 pièces\.$/u);
  expect(spoken("plan-paid")).toBe("Acompte payé, 6000 francs CFA");
  expect(spoken("plan-left-0")).toBe("Reste à payer au maximum, 21000 francs CFA");
  // The phone's copy of it has neither the number nor the money (T14).
  await settle(3_000);
  expect(phoneCopy("tag-ben")).toContain('"quantity":null,"state":"confirmed"');
});

test("fewer left by the time of « Payer »: nothing began, the page goes down to them, and is ticked again (T23, T33)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = several();
  await open(fan);
  await tap("join-pieces-more");
  await press("join-pieces-more");
  await accept();
  fan.left = 2;
  said.mockClear();
  await press("join-pay");
  expect(world.payments).toHaveLength(0);
  expect(screen).toHavePathname(`${page(fan)}/payer`);
  expect(value()).toBe("2");
  expect(spoken("join-total")).toBe("À payer maintenant, 6000 francs CFA");
  expect(ticked("join-accept")).toBe(false);
  expect(waits()).toBe("Il n’en reste que 2. Vérifie les montants, puis coche de nouveau la case.");
  // Said by ear once each: the number and how few are left, then what's paid now and what to do.
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "2. Il n’en reste que 2.",
    "À payer maintenant, 6000 francs CFA. Vérifie les montants, puis coche de nouveau la case.",
  ]);
  await press("join-accept");
  expect(screen.queryByTestId("join-waits")).toBeNull();
  await press("join-pay");
  const [first, second] = joins(fan);
  expect(second?.key).not.toBe(first?.key);
  expect(world.payments.at(-1)).toMatchObject({ amount: 6_000 });
  said.mockRestore();
});

test("one left by the time of « Payer »: said in the singular, with no other number to choose (T23)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  fan.left = 1;
  await press("join-pay");
  expect(value()).toBe("1");
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 1. Il n’en reste qu’une.");
  expect([screen.getByTestId("join-pieces-less"), screen.getByTestId("join-pieces-more")].map(isHeld)).toEqual([
    true,
    true,
  ]);
  expect(waits()).toMatch(/^Il n’en reste qu’une\. /u);
});
const isHeld = (button: { props: { accessibilityState?: { disabled?: boolean } } }) =>
  button.props.accessibilityState?.disabled;

test("fewer left twice in a row: the button says the last of them, and never a box that's ticked (T23, T33)", async () => {
  const fan = several();
  await open(fan);
  await tap("join-pieces-more");
  await press("join-pieces-more");
  await accept();
  fan.left = 2;
  await press("join-pay");
  await press("join-accept");
  fan.left = 1;
  await press("join-pay");
  expect(value()).toBe("1");
  expect(waits()).toBe("Il n’en reste qu’une. Vérifie les montants, puis coche de nouveau la case.");
  await press("join-accept");
  expect(screen.queryByTestId("join-waits")).toBeNull();
  await press("join-pay");
  expect(world.payments.at(-1)).toMatchObject({ amount: 3_000 });
});

test("how few are left is forgotten once the page is read again: another number can be chosen (T23)", async () => {
  const fan = several({ left: 2 });
  await open(fan);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await settle();
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. Il n’en reste que 2.");
  // Someone's hold ends while the conditions are read.
  fan.left = 17;
  await press("join-conditions");
  expect(screen).toHavePathname(`${page(fan)}/conditions`);
  await back();
  expect(screen).toHavePathname(`${page(fan)}/payer`);
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. 3 au maximum");
  await press("join-pieces-more");
  expect([value(), spoken("join-total")]).toEqual(["3", "À payer maintenant, 9000 francs CFA"]);
});

test("fewer left, found while the conditions are read: said on the way back, and nothing by ear meanwhile (T23)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = several({ left: 2 });
  await open(fan);
  const slow = held();
  reply(`POST /v1/campaigns/${fan.id}/quotes`, slow.reply);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await press("join-conditions");
  expect(screen).toHavePathname(`${page(fan)}/conditions`);
  said.mockClear();
  await slow.release();
  await settle();
  expect(said.mock.calls.map(([text]) => plain(text)).filter((text) => /reste|payer/u.test(text))).toEqual([]);
  await back();
  expect([value(), spoken("join-pieces")]).toEqual(["2", "Combien en veux-tu ?, 2. Il n’en reste que 2."]);
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "2. Il n’en reste que 2.",
    "À payer maintenant, 6000 francs CFA",
  ]);
  said.mockRestore();
});

test("« Payer » refused for fewer left while another page is over it: said on the way back, and ticked again (T23, T33)", async () => {
  const fan = several();
  await open(fan);
  await tap("join-pieces-more");
  await press("join-pieces-more");
  await accept();
  fan.left = 2;
  const slow = held();
  reply(`POST /v1/campaigns/${fan.id}/participations`, slow.reply);
  await tap("join-pay");
  await act(() => {
    router.push({ pathname: "/plans-d-offre/[id]/conditions", params: { id: fan.id } });
  });
  expect(screen).toHavePathname(`${page(fan)}/conditions`);
  await slow.release();
  await settle();
  expect(world.payments).toHaveLength(0);
  await back();
  expect(screen).toHavePathname(`${page(fan)}/payer`);
  expect([value(), ticked("join-accept")]).toEqual(["2", false]);
  expect(waits()).toBe("Il n’en reste que 2. Vérifie les montants, puis coche de nouveau la case.");
});

test.each([
  [
    "the server refused what was read",
    async (fan: FakePlan) => {
      await accept();
      reply(`POST /v1/campaigns/${fan.id}/participations`, refusal(409, "QUOTE_STALE"));
      await press("join-pay");
    },
  ],
  [
    "the connection came back",
    async () => {
      for (const online of [false, true]) {
        await act(() => {
          onlineManager.setOnline(online);
        });
        await settle();
      }
    },
  ],
])("nor once the amounts are read again because %s (T23)", async (_, again) => {
  const fan = several({ left: 2 });
  await open(fan);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await settle();
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. Il n’en reste que 2.");
  fan.left = 17;
  await again(fan);
  await settle();
  expect(asked(fan)).toEqual([1, 3, 2, 2]);
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. 3 au maximum");
  expect(screen.getByTestId("join-pieces-more")).toBeEnabled();
});

test("one less after « Il n’en reste que 2 »: still said, since only those two were left (T23)", async () => {
  const fan = several({ left: 2 });
  await open(fan);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await settle();
  await press("join-pieces-less");
  expect([value(), spoken("join-pieces")]).toEqual(["1", "Combien en veux-tu ?, 1. Il n’en reste que 2."]);
  await press("join-pieces-more");
  expect(value()).toBe("2");
  expect(isHeld(screen.getByTestId("join-pieces-more"))).toBe(true);
});

test("a refusal for a number no longer wanted changes nothing: the one on the page is asked for (T23)", async () => {
  const fan = several({ left: 1 });
  await open(fan);
  const slow = held("answer");
  reply(`POST /v1/campaigns/${fan.id}/quotes`, slow.reply);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await tap("join-pieces-less");
  await slow.release();
  await settle(0);
  expect(value()).toBe("2");
  await settle();
  await settle();
  expect(asked(fan)).toEqual([1, 3, 2, 1]);
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 1. Il n’en reste qu’une.");
});

test("a new place for another number than was accepted is never opened as this one's (T33)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, async (next) => {
    const answer = (await next().json()) as { participation: object };
    return json(202, { ...answer, participation: { ...answer.participation, quantity: 3 } });
  });
  await press("join-pay");
  expect(joins(fan)).toHaveLength(1);
  expect(screen).toHavePathname(`${page(fan)}/payer`);
  // Nor told as a place they had before: the answer can't be read, and nobody knows what began (T34).
  expect(screen.queryByTestId("join-ended")).toBeNull();
  expect(screen.getByTestId("join-said")).toHaveTextContent(plain(tb("payments.unsure")));
});

test("nor is it still said once the amounts are past their last instant (T1, T23)", async () => {
  const fan = several({ left: 2 });
  await open(fan);
  await tap("join-pieces-more");
  await tap("join-pieces-more");
  await settle();
  await settle();
  fan.left = 17;
  await pass(610_000);
  expect(spoken("join-pieces")).toBe("Combien en veux-tu ?, 2. 3 au maximum");
  expect(screen.getByTestId("join-pieces-more")).toBeEnabled();
});

test.each([1, 2])(
  "amounts refused for %i: nothing of them can be paid while they're read again (T33)",
  async (count) => {
    const fan = several();
    await open(fan);
    if (count > 1) await press("join-pieces-more");
    await accept();
    expect(pay()).toBeEnabled();
    const slow = held();
    reply(`POST /v1/campaigns/${fan.id}/quotes`, slow.reply, slow.reply);
    reply(`POST /v1/campaigns/${fan.id}/participations`, refusal(409, "QUOTE_STALE"));
    await press("join-pay");
    expect(joins(fan)).toHaveLength(1);
    // Ticked or not, there's no amount to agree to.
    expect([ticked("join-accept"), isHeld(screen.getByTestId("join-accept")), isHeld(pay())]).toEqual([
      false,
      true,
      true,
    ]);
    expect(spoken("join-total")).toBe(`À payer maintenant, ${tb("join.loading")}`);
    await press("join-pay");
    expect(joins(fan)).toHaveLength(1);
    await slow.release();
    await settle();
    expect(spoken("join-total")).toBe(`À payer maintenant, ${String(3_000 * count)} francs CFA`);
    expect(world.payments).toHaveLength(0);
  },
);

test("amounts refused, and never read again: nothing is offered (T33)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  const lost = () => Promise.reject(new TypeError("Network request failed"));
  reply(`POST /v1/campaigns/${fan.id}/quotes`, ...Array.from({ length: 8 }, () => lost));
  reply(`POST /v1/campaigns/${fan.id}/participations`, refusal(409, "QUOTE_STALE"));
  await press("join-pay");
  await settle(20_000);
  expect(screen.queryByTestId("join-pay")).toBeNull();
  expect(screen.getByTestId("day-retry")).toBeTruthy();
  expect(joins(fan)).toHaveLength(1);
});

test("« + » then « − » over amounts past their last instant: they're asked for again before anything is paid (T1)", async () => {
  const fan = several();
  await open(fan);
  await accept();
  const slow = held();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await pass(610_000);
  // Nothing of what was read holds: there's nothing to agree to, nor to go back on.
  expect([isHeld(screen.getByTestId("join-accept")), isHeld(pay())]).toEqual([true, true]);
  await tap("join-pieces-more");
  await tap("join-pieces-less");
  expect(isHeld(pay())).toBe(true);
  reply(`POST /v1/campaigns/${fan.id}/quotes`, slow.reply);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect([ticked("join-accept"), isHeld(pay())]).toEqual([false, true]);
  await slow.release();
  await settle();
  await press("join-accept");
  expect(isHeld(pay())).toBe(false);
  expect(asked(fan).at(-1)).toBe(1);
});

test.each([
  [1, "paying", "Tu as déjà commencé à payer 1 pièce de ce plan."],
  [3, "paying", "Tu as déjà commencé à payer 3 pièces de ce plan."],
  // Paid by the partner's word: no longer only begun (T34).
  [1, "confirmed", "Tu as déjà réservé 1 pièce de ce plan."],
  [3, "confirmed", "Tu as déjà réservé 3 pièces de ce plan."],
] as const)(
  "a place of %i, %s on another phone: its payment doesn't open as if it were this one's (T33, T34, T35)",
  async (count, state, words) => {
    const fan = several();
    await open(fan);
    await press("join-pieces-more");
    await accept();
    world.payments.push({
      id: "pay_other",
      reference: "P7QM-4TXD",
      kind: "deposit",
      state: state === "paying" ? "pending" : "confirmed",
      simulated: true,
      entry: fan.entry,
      shop: fan.shop,
      zone: fan.zone,
      amount: 3_000 * count,
      quantity: count,
      startedAt: world.priceTime,
      plan: fan.id,
    });
    fan.place = { state, payment: "pay_other", quantity: count, quote: "cqt_autre" };
    await press("join-pay");
    expect(screen).toHavePathname(`${page(fan)}/payer`);
    expect(screen.getByTestId("join-ended")).toBeTruthy();
    expect(drawn()).toContain(words);
    expect(screen.queryByTestId("join-pay")).toBeNull();
    expect(world.payments).toHaveLength(1);
  },
);

test("a lost answer keeps the number that was accepted, and goes again as it was: one payment (F01, T54)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("join-pay");
  expect(value()).toBe("2");
  expect([screen.getByTestId("join-pieces-less"), screen.getByTestId("join-pieces-more")].map(isHeld)).toEqual([
    true,
    true,
  ]);
  await press("join-pay");
  const [first, second] = joins(fan);
  expect([second?.key, second?.body]).toEqual([first?.key, first?.body]);
  expect(world.payments).toHaveLength(1);
});

test("on its way, the number can't change (T33)", async () => {
  const fan = several();
  await open(fan);
  await press("join-pieces-more");
  await accept();
  const slow = held();
  reply(`POST /v1/campaigns/${fan.id}/participations`, slow.reply);
  await tap("join-pay");
  expect([screen.getByTestId("join-pieces-less"), screen.getByTestId("join-pieces-more")].map(isHeld)).toEqual([
    true,
    true,
  ]);
  await slow.release();
  await settle();
  expect(screen).toHavePathname("/paiements/pay_1");
});

test("terms that move with the number: that's said, and not that an amount has (T33)", async () => {
  const fan = several();
  await open(fan);
  await accept();
  fan.terms = "0".repeat(64);
  await press("join-pieces-more");
  expect(screen.getByTestId("join-changed")).toHaveTextContent(new RegExp(tb("join.changed.terms.title"), "u"));
  expect(ticked("join-accept")).toBe(false);
});

test("a maximum lowered while the page is open: the number follows it, and its amounts are asked for again", async () => {
  const fan = several();
  await open(fan);
  await tap("join-pieces-more");
  await press("join-pieces-more");
  expect(value()).toBe("3");
  fan.maxEach = 2;
  await settle(40_000);
  expect(value()).toBe("2");
  expect(spoken("join-total")).toBe("À payer maintenant, 6000 francs CFA");
});

test("offline, a number can be chosen, and its amounts come back with the connection (T52)", async () => {
  const fan = several();
  await open(fan);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("join-pieces-more");
  expect(asked(fan)).toEqual([1]);
  expect(drawn()).not.toMatch(/3 000|13 500|3000 francs/u);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(asked(fan)).toEqual([1, 2]);
  expect(spoken("join-total")).toBe("À payer maintenant, 6000 francs CFA");
});

test("the amounts of another number don't come: nothing is offered, and « Réessayer » asks for that number", async () => {
  const fan = several();
  await open(fan);
  const lost = () => Promise.reject(new TypeError("Network request failed"));
  reply(`POST /v1/campaigns/${fan.id}/quotes`, ...Array.from({ length: 8 }, () => lost));
  await press("join-pieces-more");
  await settle(20_000);
  expect(screen.queryByTestId("join-pay")).toBeNull();
  expect(screen.queryByTestId("join-total")).toBeNull();
  world.replies.delete(`POST /v1/campaigns/${fan.id}/quotes`);
  await press("day-retry");
  expect(asked(fan).at(-1)).toBe(2);
  expect(spoken("join-total")).toBe("À payer maintenant, 6000 francs CFA");
});

test("too many asked, by a rule that isn't the page's: the server's refusal ends nothing (T9)", async () => {
  const fan = several();
  await open(fan);
  reply(`POST /v1/campaigns/${fan.id}/quotes`, refusal(422, "INVALID_REQUEST", { param: "quantity" }));
  await press("join-pieces-more");
  expect(screen.queryByTestId("join-ended")).toBeNull();
  expect(screen.getByTestId("day-retry")).toBeTruthy();
});

describe("the plan's page (B16)", () => {
  test("how many each may take, the amounts for each piece, and no minimum spoken of", async () => {
    const fan = several({ fees: 150 });
    await open(fan, page(fan));
    expect(drawn()).toContain("jusqu’à 3 par personne");
    expect(drawn()).not.toMatch(/débloquer|minimum/u);
    expect(drawn()).toMatch(/par pièce/u);
    await act(() => {
      void testRouter.push(`${page(fan)}/conditions`);
    });
    await settle();
    const terms = drawn();
    for (const line of [
      "13 500 F CFA par pièce",
      "Pour participer, tu paies 3 000 F CFA par pièce.",
      "Il te reste 10 500 F CFA par pièce à payer, ou moins si le prix est plus bas à la fin.",
      "Les frais, 150 F CFA, se paient une seule fois.",
      "Il s’arrête si la boutique ou Mon Bro l’annule.",
    ])
      expect(terms).toContain(line);
  });

  test("closed with a final price: for all the pieces, and what's left to pay for them (T36, T39)", async () => {
    world.priceTime = "2026-12-12T09:00:00.000Z";
    const fan = several({ ended: "successful", confirmed: 30 });
    world.payments.push({
      id: "pay_1",
      reference: "P7QM-4TXD",
      kind: "deposit",
      state: "confirmed",
      simulated: true,
      entry: fan.entry,
      shop: fan.shop,
      zone: fan.zone,
      quantity: 2,
      amount: 6_000,
      startedAt: world.priceTime,
      confirmedAt: world.priceTime,
      plan: fan.id,
    });
    fan.place = { state: "counted", payment: "pay_1", quantity: 2 };
    await open(fan, page(fan));
    const words = drawn();
    expect(words).toContain("Prix final pour 2 pièces");
    expect(words).toContain("20 000 F");
    expect(words).toContain("14 000 F");
  });
});

describe("two pieces, on every page after: how many, and each sum for both (T28, T38, T39)", () => {
  const at = Date.parse;
  const labelled = (rows: readonly { label: string; amount: { text: string } }[] | undefined) =>
    rows?.map(({ label, amount }) => `${label} · ${plain(amount.text)}`);

  test("in the plan, then once its price is fixed", () => {
    const { two, twoWon } = labPlans;
    const { place } = planViewOf(two, at(two.serverTime));
    expect([place?.body?.text, place?.spoken]).toEqual([
      "Tu as réservé 2 pièces.",
      `${tb("plan.participation.confirmed.deposit")} Tu as réservé 2 pièces.`,
    ]);
    expect([place?.paid?.label, plain(place?.paid?.amount.text)]).toEqual(["Acompte payé", "5 000 F CFA"]);
    // With more taken than asked, what comes back is said after it.
    const back = planViewOf(
      { ...two, place: { ...two.place, refund: { state: "due", amount: 500 } } },
      at(two.serverTime),
    ).place;
    expect([plain(back?.body?.text), back?.refunding]).toEqual([
      "Tu as réservé 2 pièces. Remboursement à venir · 500 F CFA",
      true,
    ]);
    // The phone's copy doesn't hold how many: nothing is said of it, nor of what's left to pay.
    const kept = planViewOf({ ...two, place: { ...two.place, quantity: null, paid: null } }, at(two.serverTime)).place;
    expect([kept?.confirmed, kept?.body, kept?.left]).toEqual([true, null, []]);
    expect(labelled(place?.left)).toEqual(["Reste à payer au maximum · 23 000 F CFA"]);
    expect(plain(place?.leave?.text)).toBe("Tu perds ta place. Tes 5 000 F CFA reviennent sur ton moyen de paiement.");
    const view = planViewOf(twoWon, at(twoWon.serverTime));
    // The plan's price is the same for all, and theirs is said beside it.
    expect(plain(view.price?.amount.text)).toBe("12 500 F");
    expect(labelled(view.outcome?.rows)).toEqual([
      "Prix final pour 2 pièces · 25 000 F CFA",
      "Acompte payé · 5 000 F CFA",
      "À payer au retrait · 20 000 F CFA",
    ]);
  });

  test("its payment, its reservation, and the shop's counter", () => {
    const payment = paymentViewOf(labPayments.two, "2026-12-05T10:00:00Z");
    expect([payment.detail, payment.sums.map((one) => `${one.label} · ${plain(one.value)}`)]).toEqual([
      "2 pièces",
      ["Prix final pour 2 pièces · 5 000 F CFA", "À payer au retrait · 3 000 F CFA"],
    ]);
    const reservation = reservationViewOf(labPlanPickup.two, at(labPlanPickup.readAt));
    expect(reservation.product.lines).toContain("Neuf · quantité 2");
    expect([plain(reservation.pay?.text), labelled(reservation.parts)]).toEqual([
      "14 000 F CFA",
      ["Prix final pour 2 pièces · 20 000 F CFA", "Acompte payé · 6 000 F CFA"],
    ]);
    const { deposit } = labPlanSales;
    const sale = {
      ...deposit,
      quantity: 2,
      amountDue: 14_000,
      plan: { ...deposit.plan, finalPrice: 20_000, paidOnline: 6_000 },
    };
    const now = at("2026-12-06T10:00:00Z");
    const handover = handoverOf(sale, now);
    expect(plain(handover.head.text)).toContain("quantité 2");
    expect([handover.final, handover.paidOnline, handover.due].map((one) => one && plain(one.spoken))).toEqual([
      "Prix final pour 2 pièces : 20000 francs CFA",
      "Déjà payé en ligne : 6000 francs CFA",
      "Montant à encaisser en boutique : 14000 francs CFA",
    ]);
    expect(plain(orderOf(sale).line)).toBe("Ventilateur sur pied 16 pouces · Neuf · quantité 2");
  });

  test("one alone says no number, on any of them", () => {
    const said = JSON.stringify([
      planViewOf(labPlans.won, at(labPlans.decided)).outcome,
      paymentViewOf(labPayments.deposit, "2026-12-05T10:00:00Z"),
      reservationViewOf(labPlanPickup.deposit, at(labPlanPickup.readAt)).parts,
      handoverOf(labPlanSales.deposit, at("2026-12-06T10:00:00Z")).final,
    ]);
    expect(said).not.toMatch(/pour \d+ pièces|\d+ pièces"/u);
    expect(said).toContain("Prix final");
  });

  test("the conditions of a plan whose buyers take several, and of one with a minimum", () => {
    const { several, tele } = labPlans;
    const terms = (plan: typeof tele) =>
      Object.fromEntries((planTermsOf(plan, at(plan.serverTime)) ?? []).map(({ id, text }) => [id, plain(text)]));
    expect(terms(several)).toMatchObject({
      start: "14 000 F CFA par pièce. Le prix ne peut pas monter plus haut.",
      upfront: "Pour participer, tu paies 2 500 F CFA par pièce. Au retrait, tu paies le reste.",
      back: "Il s’arrête si la boutique ou Mon Bro l’annule. Ce que tu as payé te revient en entier.",
    });
    expect(terms(tele).start).toBe("14 000 F CFA. Le prix ne peut pas monter plus haut.");
    expect(terms(tele).back).toMatch(/^Il s’arrête s’il a moins de \d+ pièces réservées à la fin/u);
  });
});
