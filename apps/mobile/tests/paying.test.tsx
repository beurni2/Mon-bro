// « Payer » and what follows, as a person goes through it (Stage 6, slice 4; B17 to B20; ux §11, UX06; spec §11, §15;
// F01, F03, F05; docs/plans/stage-6-app-pay.md), over Expo Router's testing library and the fake API:
// - what was read is what's sent, once, whatever is lost on the way (T33, T54);
// - the partner's page opens by itself once, and nothing but the server's word makes anyone a participant (T34);
// - whoever has a place, or a payment being checked, isn't offered another (T32, T35).
import { focusManager, onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { dismissBrowser, openBrowserAsync, WebBrowserResultType, type WebBrowserResult } from "expo-web-browser";
import { AccessibilityInfo } from "react-native";

import { appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import type { Fetched } from "../src/api/query.ts";
import type { TheirPlan } from "../src/api/plans.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  offered,
  ouaga,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { persisted, phoneCopy } from "./persisted.ts";

type Body = Record<string, unknown>;

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

const browser = jest.mocked(openBrowserAsync);
beforeEach(async () => {
  browser.mockClear();
  jest.mocked(dismissBrowser).mockClear();
  await installFakeApi();
});
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The time that passes with the page open, the server's too. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
const page = (plan: FakePlan) => `/plans-d-offre/${plan.id}`;
const quotes = (plan: FakePlan) => sent("POST", `/v1/campaigns/${plan.id}/quotes`);
async function open(plan: FakePlan) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: `${page(plan)}/payer` });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const pay = () => screen.getByTestId("join-pay");
const ticked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked?: boolean }).checked;

const PAGE = "https://partenaire.example/p/1";
const joins = (plan: FakePlan) => sent("POST", `/v1/campaigns/${plan.id}/participations`);
const payment = () => {
  const one = world.payments.at(-1);
  if (!one) throw new Error("no payment");
  return one;
};
async function accept() {
  await press("join-network-net_a");
  await press("join-accept");
}
const title = () => screen.getByTestId("payment-title");

test("« Payer » sends what was read, opens the partner's page once, and waits for its word (UX06, T33, T34)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  expect(joins(fan).map((one) => one.body)).toEqual([
    {
      quote_id: "cqt_1",
      terms_hash: "5f2b8c0d9e7a4136b1c4d8e2f7a90b3c6d5e8f1a2b4c7d9e0f3a6b8c1d4e7f20",
      network_id: "net_a",
      accepts_maximum_xof: 13_500,
      accepts_terms: true,
    },
  ]);
  expect(screen).toHavePathname("/paiements/pay_1");
  expect(title()).toHaveTextContent(/Paiement en vérification/u);
  expect(screen.getByTestId("payment-opening")).toBeTruthy();
  expect(browser).not.toHaveBeenCalled();
  payment().payUrl = PAGE;
  await pass(2_000);
  expect(browser.mock.calls.map(([url]) => url)).toEqual([PAGE]);
  expect(screen.getByTestId("payment-body")).toHaveTextContent(tb("payments.unopened"));
  // Back in the app, nothing is confirmed, and it doesn't open by itself again.
  await pass(40_000);
  expect(title()).toHaveTextContent(/Paiement en vérification/u);
  expect(browser).toHaveBeenCalledTimes(1);
  await press("payment-open");
  expect(browser).toHaveBeenCalledTimes(2);
  // The partner's word, and that alone.
  Object.assign(payment(), { state: "confirmed", confirmedAt: world.priceTime, payUrl: undefined });
  fan.place = { state: "confirmed", payment: "pay_1" };
  fan.confirmed = 18;
  await pass(20_000);
  expect(title()).toHaveTextContent(/Acompte confirmé/u);
  expect(screen.queryByTestId("payment-open")).toBeNull();
  await press("payment-plan");
  expect(screen).toHavePathname(page(fan));
  expect(screen.getByTestId("plan-place")).toHaveTextContent(/Ton acompte est confirmé\. Tu participes/u);
  expect(screen.queryByTestId("plan-join")).toBeNull();
});

test("a lost answer keeps what was accepted, and goes again under the same key: one payment (F01, T54)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  // The server took it, and its answer never came.
  reply(`POST /v1/campaigns/${fan.id}/participations`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("join-pay");
  expect(screen.getByTestId("join-said")).toHaveTextContent(tb("payments.unsure"));
  expect(ticked("join-accept")).toBe(true);
  expect(screen.getByTestId("join-accept")).toBeDisabled();
  // Past the quote's end, with another price: still the same thing, not another.
  fan.confirmed = 20;
  await pass(610_000);
  expect(quotes(fan)).toHaveLength(1);
  expect(pay()).toBeEnabled();
  await press("join-pay");
  const [first, second] = joins(fan);
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
  expect(world.payments).toHaveLength(1);
  expect(screen).toHavePathname("/paiements/pay_1");
  // They may have paid from another phone meanwhile: the partner's page is theirs to open (T35).
  payment().payUrl = PAGE;
  await pass(20_000);
  expect(browser).not.toHaveBeenCalled();
  expect(screen.getByTestId("payment-open")).toBeEnabled();
});

test("a lost answer, then a press the server didn't judge: nobody is told that nothing began (T34)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  const join = `POST /v1/campaigns/${fan.id}/participations`;
  reply(join, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("join-pay");
  expect(world.payments).toHaveLength(1);
  // Its key can't be read from the phone for a moment: the request goes without it, and is refused.
  const kept = new Map(SecureStore.__items);
  SecureStore.__items.clear();
  reply(join, refusal(401, "UNAUTHENTICATED"));
  await press("join-pay");
  for (const [key, value] of kept) SecureStore.__items.set(key, value);
  expect(joins(fan)).toHaveLength(2);
  expect(world.payments).toHaveLength(1);
  expect(screen.getByTestId("join-said")).toHaveTextContent(tb("payments.unsure"));
});

test.each([
  ["an account that may not any more", refusal(403, "FORBIDDEN"), "payments.unsure"],
  ["terms that moved, judged for a payment that never began", refusal(409, "QUOTE_STALE"), "join.notStarted"],
] as const)("a lost answer, then a refusal: %s (T34, T35)", async (_, refused, words) => {
  const fan = offered();
  await open(fan);
  await accept();
  const join = `POST /v1/campaigns/${fan.id}/participations`;
  reply(join, new TypeError("Network request failed"), refused);
  await press("join-pay");
  await press("join-pay");
  expect(joins(fan)).toHaveLength(2);
  expect(screen.getByTestId("join-said")).toHaveTextContent(tb(words));
});

test("the session ends while « Payer » is on its way, or with the partner's page open: nothing of the payment stays (T13, T14)", async () => {
  const end = async () => {
    const tokens = await appTokens.read();
    await act(async () => {
      if (tokens) await appTokens.ended(tokens);
    });
    await settle();
  };
  const memory = () =>
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => [query.queryKey, query.state.data]),
    );
  const fan = offered();
  await open(fan);
  await accept();
  const slow = held();
  reply(`POST /v1/campaigns/${fan.id}/participations`, slow.reply);
  await press("join-pay");
  await end();
  await slow.release();
  await settle(3_000);
  expect(world.payments).toHaveLength(1);
  expect(memory()).not.toContain("pay_1");
  expect(browser).not.toHaveBeenCalled();
  await screen.unmount();
  queryClient.clear();

  world.payments.length = 0;
  jest.mocked(dismissBrowser).mockClear();
  await toPay();
  expect(browser).toHaveBeenCalledTimes(1);
  expect(dismissBrowser).not.toHaveBeenCalled();
  await end();
  // The iPhone's sheet is over the app: it goes with the session.
  expect(dismissBrowser).toHaveBeenCalledTimes(1);
  expect(memory()).not.toContain(PAGE);
});

test("the partner's address is only ever opened: no screen, no label and no announcement has it (T14)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  browser.mockRejectedValueOnce(new Error(`cannot open ${PAGE}`));
  await toPay();
  expect(browser).toHaveBeenCalledWith(PAGE);
  expect(screen.getByText(tb("payments.notOpened"))).toBeTruthy();
  const host = new URL(PAGE).host;
  expect(JSON.stringify(screen.toJSON())).not.toContain(host);
  expect(JSON.stringify(said.mock.calls)).not.toContain(host);
});

test("the app closed while « Payer » is on its way: its copy of the plan offers no place (T33, T52)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, held().reply);
  await press("join-pay");
  // The plan isn't read again meanwhile: its answer could be from before the payment.
  const reads = () => sent("GET", `/v1/me/campaigns/${fan.id}`).length;
  const before = reads();
  await pass(40_000);
  expect(reads()).toBe(before);
  const copy = JSON.parse(phoneCopy("tag-ben")) as {
    clientState: { queries: { queryKey: unknown; state: { data: unknown } }[] };
  };
  const kept = copy.clientState.queries.find(
    (one) => JSON.stringify(one.queryKey) === JSON.stringify(keys.plan(fan.id)),
  );
  expect(kept?.state.data).toMatchObject({ data: { id: fan.id, place: null, outside: null } });
});

test("two presses send it once (F01)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  const button = pay();
  await fireEvent.press(button);
  await fireEvent.press(button);
  await settle();
  expect(joins(fan)).toHaveLength(1);
});

test("started meanwhile from another phone, « Payer » leads to that payment, and opens nothing by itself (F01, T35)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  world.payments.push({
    id: "pay_autre",
    reference: "K2MN-7RXD",
    kind: "deposit",
    state: "pending",
    simulated: true,
    entry: fan.entry,
    shop: fan.shop,
    zone: fan.zone,
    amount: 3_000,
    startedAt: world.priceTime,
    plan: fan.id,
    payUrl: PAGE,
  });
  fan.place = { state: "paying", payment: "pay_autre" };
  await press("join-pay");
  await pass(4_000);
  expect(screen).toHavePathname("/paiements/pay_autre");
  expect(world.payments).toHaveLength(1);
  // They may have paid there a moment ago: that's said first, and the page is theirs to open.
  expect(browser).not.toHaveBeenCalled();
  expect(screen.getByText(tb("payments.unopened"))).toBeTruthy();
  expect(screen.getByTestId("payment-open")).toBeEnabled();
});

test("terms that moved start nothing: the new figures are read, and ticked again (T33)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  for (const one of world.placeQuotes.values()) one.expiresAt = world.priceTime;
  fan.fees = 100;
  await press("join-pay");
  expect(world.payments).toHaveLength(0);
  expect(screen.getByTestId("join-changed")).toBeTruthy();
  expect(ticked("join-accept")).toBe(false);
  await press("join-accept");
  await press("join-pay");
  expect(world.payments).toHaveLength(1);
});

test("the last seat went to someone else: said, with the way back (F02)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  fan.full = true;
  await press("join-pay");
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb("join.full"), "u"));
  expect(world.payments).toHaveLength(0);
  await press("join-back");
  expect(screen).toHavePathname(page(fan));
  expect(screen.queryByTestId("plan-join")).toBeNull();
});

test("too many tries wait, then the same goes again (T54)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 5 }));
  await press("join-pay");
  expect(screen.getByTestId("join-said")).toBeTruthy();
  await press("join-pay");
  expect(joins(fan)).toHaveLength(1);
  await pass(6_000);
  await press("join-pay");
  expect(joins(fan)).toHaveLength(2);
  expect(joins(fan)[1]?.key).toBe(joins(fan)[0]?.key);
  expect(screen).toHavePathname("/paiements/pay_1");
  // The first was refused, not lost: this one is the first the server took.
  payment().payUrl = PAGE;
  await pass(2_000);
  expect(browser).toHaveBeenCalledTimes(1);
});

test("a shop outside the zones: accepted for this plan alone (T18)", async () => {
  const far = offered({ shop: "Alimentation Wend", zone: pissy });
  await open(far);
  await accept();
  await press("join-collect");
  await press("join-pay");
  expect(joins(far)[0]?.body).toMatchObject({ accepts_pickup_outside_my_zones: true });
  expect(world.profile.zones.map((zone) => zone.id)).toEqual([gounghin.id]);
});

test("the partner's page that never comes: the payment is followed as any other (B18)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  await pass(40_000);
  expect(screen.queryByTestId("payment-opening")).toBeNull();
  expect(screen.getByTestId("payment-body")).toHaveTextContent(tb("payments.leave"));
  expect(browser).not.toHaveBeenCalled();
});

test("a page that doesn't open says so, and can be opened again (B18)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  browser.mockRejectedValueOnce(new Error("no browser"));
  payment().payUrl = PAGE;
  await pass(2_000);
  expect(screen.getByTestId("payment-not-opened")).toHaveTextContent(tb("payments.notOpened"));
  await press("payment-open");
  expect(screen.queryByTestId("payment-not-opened")).toBeNull();
  expect(browser).toHaveBeenCalledTimes(2);
});

/** The payment's page, with the partner's page opened once and closed. */
async function toPay() {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  payment().payUrl = PAGE;
  await pass(2_000);
  expect(browser).toHaveBeenCalledTimes(1);
  return fan;
}

test("« Ouvrir la page de paiement » opens the address the server gives then, never the one shown (B18, T35)", async () => {
  await toPay();
  payment().payUrl = `${PAGE}?2`;
  await press("payment-open");
  expect(browser.mock.calls.map(([url]) => url)).toEqual([PAGE, `${PAGE}?2`]);
});

test("paid meanwhile, or its time over: a press opens nothing, and the page says where it stands (T35)", async () => {
  await toPay();
  delete payment().payUrl;
  await press("payment-open");
  expect(browser).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("payment-open")).toBeNull();
  expect(screen.getByText(tb("payments.still"))).toBeTruthy();
});

test("the server doesn't answer: a press opens nothing, and says so (T35)", async () => {
  await toPay();
  Object.assign(payment(), { state: "confirmed", confirmedAt: world.priceTime, payUrl: undefined });
  for (let one = 0; one < 4; one += 1) reply("GET /v1/payment-attempts/pay_1", refusal(503, "UNAVAILABLE"));
  await press("payment-open");
  await pass(4_000);
  expect(browser).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("payment-not-opened")).toHaveTextContent(tb("payments.notOpened"));
});

test("while it's opening, by itself or by a press, it isn't opened a second time (B18)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  let close: () => void = () => undefined;
  const sheet = () =>
    new Promise<WebBrowserResult>((resolve) => {
      close = () => {
        resolve({ type: WebBrowserResultType.CANCEL });
      };
    });
  browser.mockImplementationOnce(sheet).mockImplementationOnce(sheet);
  payment().payUrl = PAGE;
  await pass(2_000);
  await press("payment-open");
  expect(browser).toHaveBeenCalledTimes(1);
  close();
  await settle();
  await press("payment-open");
  await press("payment-open");
  expect(browser).toHaveBeenCalledTimes(2);
  close();
  await settle();
  expect(screen.getByTestId("payment-open")).toBeEnabled();
});

test.each([
  ["left", false],
  ["left, then signed out of", true],
])("the page %s while its address is asked for: it opens over nothing else (B18, T14)", async (_, out) => {
  await toPay();
  const slow = held();
  reply("GET /v1/payment-attempts/pay_1", slow.reply);
  await press("payment-open");
  await act(() => {
    router.push("/moi");
  });
  await settle();
  if (out) await press("me-sign-out");
  await slow.release();
  await settle(3_000);
  expect(browser).toHaveBeenCalledTimes(1);
});

test("a payment found again later doesn't open anything by itself (F03)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  await screen.unmount();
  queryClient.clear();
  payment().payUrl = PAGE;
  await renderRouter(app, { initialUrl: "/paiements/pay_1" });
  await settle();
  expect(screen.getByTestId("payment-open")).toBeEnabled();
  expect(browser).not.toHaveBeenCalled();
});

describe("the plan's page by where the buyer's place stands (B20, T32, T35)", () => {
  async function openPlan(plan: FakePlan) {
    SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
    world.profile = { ...ben(), zones: [gounghin] };
    await renderRouter(app, { initialUrl: page(plan) });
    await settle();
  }
  function placed(
    state: NonNullable<FakePlan["place"]>["state"],
    paid: "pending" | "to_verify" | "confirmed" | "failed" | "reversed",
  ) {
    const plan = offered();
    world.payments.push({
      id: "pay_1",
      reference: "P7QM-4TXD",
      kind: "deposit",
      state: paid,
      simulated: true,
      entry: plan.entry,
      shop: plan.shop,
      zone: plan.zone,
      amount: 3_000,
      startedAt: world.priceTime,
      ...(paid === "confirmed" ? { confirmedAt: world.priceTime } : {}),
      plan: plan.id,
    });
    plan.place = { state, payment: "pay_1", ...(state === "ended" ? { ended: "payment_failed" } : {}) };
    return plan;
  }

  test("nobody's: « Je participe » opens the review", async () => {
    const fan = offered();
    await openPlan(fan);
    expect(spoken("plan-join")).toBe("Je participe. Acompte : 3000 francs CFA");
    await press("plan-join");
    expect(screen).toHavePathname(`${page(fan)}/payer`);
  });

  test.each([
    ["checking", "to_verify"],
    // Its place is gone, but the partner may still take the money: nothing is paid again.
    ["ended", "to_verify"],
  ] as const)("%s, with a payment %s: no second one", async (state, paid) => {
    await openPlan(placed(state, paid));
    expect(screen.getByTestId("plan-place")).toHaveTextContent(
      /Paiement en vérification.*Ne paie pas une deuxième fois/u,
    );
    expect(screen.queryByTestId("plan-join")).toBeNull();
    await press("plan-payment");
    expect(screen).toHavePathname("/paiements/pay_1");
  });

  test("still to be paid: the way to that payment, never to a second one", async () => {
    await openPlan(placed("paying", "pending"));
    expect(screen.getByTestId("plan-place")).toHaveTextContent(new RegExp(tb("plan.participation.paying"), "u"));
    expect(screen.queryByTestId("plan-join")).toBeNull();
    await press("plan-payment");
    expect(screen).toHavePathname("/paiements/pay_1");
  });

  test.each([
    ["no_place", "confirmed", "payments.reasons.no_place"],
    ["payment_taken_back", "reversed", "payments.states.reversed"],
    // Found taken since: it's no longer said to have failed (T34, T35).
    ["payment_failed", "confirmed", "payments.notIn"],
    ["payment_failed", "reversed", "payments.states.reversed"],
  ] as const)("ended because of %s, its money %s: said in its own words", async (ended, paid, words) => {
    const plan = placed("ended", paid);
    if (plan.place) plan.place.ended = ended;
    await openPlan(plan);
    expect(screen.getByTestId("plan-place")).toHaveTextContent(new RegExp(tb(words), "u"));
    expect(screen.queryByText(tb("payments.states.failed"))).toBeNull();
  });

  test("all of it paid: said as a payment, with nothing left at the counter", async () => {
    const plan = placed("confirmed", "confirmed");
    plan.upfront = { kind: "full", amount: 13_500 };
    Object.assign(world.payments[0] ?? {}, { kind: "full", amount: 13_500 });
    await openPlan(plan);
    expect(screen.getByTestId("plan-place")).toHaveTextContent(/Ton paiement est confirmé\. Tu participes/u);
    expect(screen.queryByTestId("plan-left-0")).toBeNull();
  });

  test("with fees, « Je participe » says what will be asked for (T38)", async () => {
    await openPlan(offered({ fees: 150 }));
    expect(spoken("plan-join")).toBe("Je participe. Acompte : 3000 francs CFA + 150 francs CFA de frais");
  });

  test("from the phone's copy: where the place stands, and neither its payment nor its amount (T14, T52)", async () => {
    const plan = placed("confirmed", "confirmed");
    await openPlan(plan);
    await settle(3_000);
    const copy = phoneCopy("tag-ben");
    const queries = (JSON.parse(copy) as { clientState: { queries: { queryKey: unknown; state: { data: Body } }[] } })
      .clientState.queries;
    const kept = queries.find((one) => JSON.stringify(one.queryKey) === JSON.stringify(keys.plan(plan.id)));
    // These fields and no other: one more is a choice to make (T9).
    expect((kept?.state.data.data as Body).place).toEqual({
      state: "confirmed",
      ended: null,
      checking: false,
      settled: "confirmed",
      pickupId: null,
      id: null,
      quantity: null,
      paymentId: null,
      paid: null,
      canLeave: false,
      withFees: false,
      back: null,
      refund: null,
      balance: null,
    });
    expect(copy).not.toContain('"pay_1"');
  });

  test("confirmed: what was paid, and what's left at the counter", async () => {
    await openPlan(placed("confirmed", "confirmed"));
    expect(screen.getByTestId("plan-paid")).toHaveTextContent(/Acompte payé/u);
    expect(spoken("plan-left-0")).toBe("Reste à payer au maximum, 10500 francs CFA");
    expect(screen.getByRole("header", { name: tb("plan.mine") })).toBeTruthy();
    expect(screen.queryByTestId("plan-upfront")).toBeNull();
    expect(screen.queryByTestId("plan-join")).toBeNull();
  });

  test("confirmed, and its payment looked at again: the place keeps its words (T34)", async () => {
    await openPlan(placed("confirmed", "to_verify"));
    expect(screen.getByTestId("plan-place")).toHaveTextContent(/Tu participes/u);
    expect(screen.queryByText(tb("payments.once"))).toBeNull();
  });

  test("failed for certain: said, and a new one may start", async () => {
    await openPlan(placed("ended", "failed"));
    expect(screen.getByTestId("plan-place")).toHaveTextContent(/Le paiement a échoué/u);
    expect(screen.getByTestId("plan-join")).toBeEnabled();
  });

  test("a guest signs in first, then finds the plan again (T19)", async () => {
    const fan = offered();
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: page(fan) });
    await settle();
    await press("plan-join");
    expect(screen).toHavePathname("/connexion");
    expect(screen).toHaveSearchParams({ next: page(fan) });
  });

  test("read as a guest, then signed in: « Je participe » waits until it's read for them (T32)", async () => {
    const fan = offered();
    await openPlan(fan);
    await act(() => {
      queryClient.setQueryData<Fetched<TheirPlan | null>>(keys.plan(fan.id), (was) =>
        was?.data ? { ...was, data: { ...was.data, outside: null } } : was,
      );
    });
    expect(screen.queryByTestId("plan-join")).toBeNull();
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.plan(fan.id) });
    });
    await settle();
    expect(screen.getByTestId("plan-join")).toBeTruthy();
  });
});

test("the partner's page and the payment stay out of the phone's copy (T14)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  payment().payUrl = PAGE;
  await pass(4_000);
  for (const copy of [persisted(), phoneCopy("tag-ben")]) {
    expect(copy).not.toContain("partenaire.example");
    expect(copy).not.toContain("net_a");
    expect(copy).not.toContain("sim-sentinel");
  }
});

describe("whoever leaves while it's on its way", () => {
  /** « Payer », whose answer waits for `answer`. */
  async function payingSlowly(fan: FakePlan, opens = true) {
    let answer: () => void = () => undefined;
    reply(
      `POST /v1/campaigns/${fan.id}/participations`,
      (next) =>
        new Promise((done) => {
          answer = () => {
            void Promise.resolve(next()).then(done);
          };
        }),
    );
    if (opens) await open(fan);
    await accept();
    await press("join-pay");
    return async () => {
      await act(() => {
        answer();
      });
      await settle();
    };
  }

  test("the page left, the payment is still known: the plan is read again, and nobody is taken anywhere (T33)", async () => {
    const fan = offered();
    SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
    world.profile = { ...ben(), zones: [gounghin] };
    await renderRouter(app, { initialUrl: page(fan) });
    await settle();
    await press("plan-join");
    const answer = await payingSlowly(fan, false);
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen.getByTestId("plan-join")).toBeTruthy();
    await answer();
    payment().payUrl = PAGE;
    expect(screen).toHavePathname(page(fan));
    expect(screen.queryByTestId("plan-join")).toBeNull();
    expect(screen.getByTestId("plan-payment")).toBeTruthy();
    await press("plan-payment");
    await pass(4_000);
    expect(browser).not.toHaveBeenCalled();
  });

  test("the page left, then its answer lost: the plan is read again all the same (T54)", async () => {
    const fan = offered();
    SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
    world.profile = { ...ben(), zones: [gounghin] };
    await renderRouter(app, { initialUrl: page(fan) });
    await settle();
    await press("plan-join");
    let lose: () => void = () => undefined;
    // The server takes it, and its answer never comes.
    reply(`POST /v1/campaigns/${fan.id}/participations`, async (next) => {
      await new Promise<void>((done) => {
        lose = done;
      });
      next();
      throw new TypeError("Network request failed");
    });
    await accept();
    await press("join-pay");
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen.getByTestId("plan-join")).toBeTruthy();
    await act(() => {
      lose();
    });
    await settle();
    expect(world.payments).toHaveLength(1);
    expect(screen.queryByTestId("plan-join")).toBeNull();
    expect(screen.getByTestId("plan-payment")).toBeTruthy();
  });

  test("another page opened over it, by a link say: the payment's page waits its turn", async () => {
    const fan = offered();
    const answer = await payingSlowly(fan);
    await act(() => {
      void testRouter.push("/mes-zones");
    });
    await settle();
    await answer();
    payment().payUrl = PAGE;
    expect(screen).toHavePathname("/mes-zones");
    await act(() => {
      void testRouter.back();
    });
    await pass(16_000);
    expect(screen).toHavePathname("/paiements/pay_1");
    expect(browser).not.toHaveBeenCalled();
    expect(screen.getByTestId("payment-open")).toBeEnabled();
  });

  test("while it's on its way, the conditions don't open and nothing chosen can change", async () => {
    const fan = offered();
    const answer = await payingSlowly(fan);
    expect(screen.getByTestId("join-conditions")).toBeDisabled();
    expect(screen.getByTestId("join-network-net_b")).toBeDisabled();
    expect(screen.getByTestId("join-accept")).toBeDisabled();
    await answer();
    expect(screen).toHavePathname("/paiements/pay_1");
  });

  test("a read of the plan asked before « Payer », and answered after it, isn't believed (T33)", async () => {
    const fan = offered();
    const answer = await payingSlowly(fan);
    const late = held();
    reply(`GET /v1/me/campaigns/${fan.id}`, late.reply);
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.plan(fan.id), exact: true });
    });
    await act(() => {
      void testRouter.push("/mes-zones");
    });
    await settle();
    await answer();
    await late.release();
    await settle();
    expect(queryClient.getQueryData<Fetched<TheirPlan | null>>(keys.plan(fan.id))?.data?.outside).toBeNull();
  });

  test("another page opened before the partner's page came: it doesn't open over it, nor on the way back (B18)", async () => {
    const fan = offered();
    await open(fan);
    await accept();
    await press("join-pay");
    expect(screen.getByTestId("payment-opening")).toBeTruthy();
    await act(() => {
      void testRouter.push("/mes-zones");
    });
    await settle();
    payment().payUrl = PAGE;
    await pass(10_000);
    expect(browser).not.toHaveBeenCalled();
    await act(() => {
      void testRouter.back();
    });
    await pass(16_000);
    expect(screen).toHavePathname("/paiements/pay_1");
    expect(browser).not.toHaveBeenCalled();
    expect(screen.getByTestId("payment-open")).toBeEnabled();
  });
});

test("a lost answer, then no connection: both are said, and what was chosen stays (T52, T54)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, () => Promise.reject(new TypeError("Network request failed")));
  await press("join-pay");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("join-said")).toHaveTextContent(tb("payments.unsure"));
  expect(screen.getByTestId("join-waits")).toHaveTextContent(tb("join.wait.offline"));
  expect(screen.getByTestId("join-network-net_b")).toBeDisabled();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("a payment the partner already checks opens nothing by itself (B18, T35)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  world.payments.push({
    id: "pay_autre",
    reference: "K2MN-7RXD",
    kind: "deposit",
    state: "to_verify",
    simulated: true,
    entry: fan.entry,
    shop: fan.shop,
    zone: fan.zone,
    amount: 3_000,
    startedAt: world.priceTime,
    plan: fan.id,
    payUrl: PAGE,
  });
  fan.place = { state: "checking", payment: "pay_autre" };
  await press("join-pay");
  await pass(4_000);
  expect(screen).toHavePathname("/paiements/pay_autre");
  expect(browser).not.toHaveBeenCalled();
});

test("the partner is checking by the time its page is known: it doesn't open by itself (B18, T35)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  Object.assign(payment(), { state: "to_verify", payUrl: PAGE });
  await pass(4_000);
  expect(browser).not.toHaveBeenCalled();
  // Nor is it offered: it may have been paid there.
  expect(screen.queryByTestId("payment-open")).toBeNull();
});

test("nor is it waited for once the partner is checking (B18)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  expect(screen.getByTestId("payment-opening")).toBeTruthy();
  payment().state = "to_verify";
  await pass(2_000);
  expect(screen.queryByTestId("payment-opening")).toBeNull();
  expect(screen.getByText(new RegExp(tb("payments.once"), "u"))).toBeTruthy();
});

describe("once « Payer » was pressed, nothing read before it is believed (T33, UX06, ux §26)", () => {
  /** « Payer » from the plan's page, after Accueil and Mes paiements said there was no payment. */
  async function fromThePlan(fan: FakePlan) {
    SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
    world.profile = { ...ben(), zones: [gounghin] };
    await renderRouter(app, { initialUrl: "/accueil" });
    await settle();
    expect(screen.queryByTestId("home-payment")).toBeNull();
    await act(() => {
      router.push("/paiements");
    });
    await settle();
    expect(screen.getByTestId("payments-empty")).toBeTruthy();
    await act(() => {
      router.back();
    });
    await act(() => {
      router.push(`/plans-d-offre/${fan.id}`);
    });
    await settle();
    await press("plan-join");
    await accept();
  }
  const lost = () => Promise.reject(new TypeError("Network request failed"));
  /** The plan can't be read any more. */
  const cutOff = (fan: FakePlan) => {
    for (const path of [`/v1/campaigns/${fan.id}`, `/v1/me/campaigns/${fan.id}`])
      reply(`GET ${path}`, ...Array.from({ length: 12 }, () => lost));
  };

  test("the plan's page offers no second place while it can't be read again", async () => {
    const fan = offered();
    await fromThePlan(fan);
    cutOff(fan);
    await press("join-pay");
    expect(screen).toHavePathname("/paiements/pay_1");
    await act(() => {
      router.back();
    });
    await pass(20_000);
    expect(screen).toHavePathname(page(fan));
    expect(screen.queryByTestId("plan-join")).toBeNull();
  });

  test("nor does it still say that the payment before it failed", async () => {
    const fan = offered();
    world.payments.push({
      id: "pay_avant",
      reference: "K2MN-7RXD",
      kind: "deposit",
      state: "failed",
      simulated: true,
      entry: fan.entry,
      shop: fan.shop,
      zone: fan.zone,
      amount: 3_000,
      startedAt: world.priceTime,
      plan: fan.id,
    });
    fan.place = { state: "ended", ended: "payment_failed", payment: "pay_avant" };
    await open(fan);
    await accept();
    cutOff(fan);
    await press("join-pay");
    await press("payment-plan");
    await pass(20_000);
    expect(screen).toHavePathname(page(fan));
    expect(screen.queryByTestId("plan-place")).toBeNull();
    expect(screen.queryByTestId("plan-join")).toBeNull();
  });

  test("nor after a lost answer", async () => {
    const fan = offered();
    await fromThePlan(fan);
    cutOff(fan);
    reply(`POST /v1/campaigns/${fan.id}/participations`, lost);
    await press("join-pay");
    await act(() => {
      router.back();
    });
    await pass(20_000);
    expect(screen).toHavePathname(page(fan));
    expect(screen.queryByTestId("plan-join")).toBeNull();
  });

  test("offline, Accueil and Mes paiements show the payment being checked, never that there's none", async () => {
    const fan = offered();
    await fromThePlan(fan);
    await press("join-pay");
    expect(screen).toHavePathname("/paiements/pay_1");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await act(() => {
      router.dismissTo("/accueil");
    });
    await settle();
    expect(screen.getByTestId("home-payment")).toBeTruthy();
    await act(() => {
      router.push("/paiements");
    });
    await settle();
    expect(screen.queryByTestId("payments-empty")).toBeNull();
    expect(screen.getByTestId("payment-kept-pay_1")).toBeTruthy();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });
});

test("each time the partner's page doesn't open is said, by ear too (T53)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  browser.mockRejectedValueOnce(new Error("no browser")).mockRejectedValueOnce(new Error("no browser"));
  payment().payUrl = PAGE;
  await pass(2_000);
  said.mockClear();
  await press("payment-open");
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([plain(tb("payments.notOpened"))]);
});

test("once the partner's page has closed, the server is asked at once; offline, it can't be opened", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  payment().payUrl = PAGE;
  await pass(2_000);
  const reads = () => sent("GET", "/v1/payment-attempts/pay_1").length;
  const before = reads();
  await press("payment-open");
  // Before it opens, then once it has closed.
  expect(reads()).toBe(before + 2);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("payment-open")).toBeDisabled();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("a refusal that isn't about the plan: nothing began, said by ear too (T53)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = offered();
  await open(fan);
  await accept();
  reply(`POST /v1/campaigns/${fan.id}/participations`, refusal(422, "INVALID_REQUEST"));
  await press("join-pay");
  expect(screen.getByTestId("join-said")).toHaveTextContent(tb("join.notStarted"));
  expect(said.mock.calls.map(([text]) => plain(text))).toContain(plain(tb("join.notStarted")));
  expect(world.payments).toHaveLength(0);
});

test("back in the app from the partner's page, the server is asked at once, however recent the last answer (B18)", async () => {
  const fan = offered();
  await open(fan);
  await accept();
  await press("join-pay");
  payment().payUrl = PAGE;
  await pass(2_000);
  const reads = () => sent("GET", "/v1/payment-attempts/pay_1").length;
  const before = reads();
  await act(() => {
    focusManager.setFocused(false);
  });
  Object.assign(payment(), { state: "confirmed", confirmedAt: world.priceTime, payUrl: undefined });
  await act(() => {
    focusManager.setFocused(true);
  });
  await settle();
  expect(reads()).toBe(before + 1);
  expect(title()).toHaveTextContent(/Acompte confirmé/u);
  await act(() => {
    focusManager.setFocused(undefined);
  });
});

test("« Voir le plan » goes back to the plan under it, never a second one over it", async () => {
  const fan = offered();
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: page(fan) });
  await settle();
  await press("plan-join");
  await accept();
  await press("join-pay");
  await press("payment-plan");
  expect(screen).toHavePathname(page(fan));
  expect(testRouter.canGoBack()).toBe(false);
});
