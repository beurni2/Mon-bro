// Help from a payment (Stage 4, slice 3; B30 from B28; docs/plans/stage-4-app-payment-help.md), over Expo Router's
// testing library and the fake API:
// - « Obtenir de l’aide » opens B30's form about that payment, which asks what's wrong among what the server takes now;
// - once a case is open, the payment leads to it, and no form opens a second about the same thing (T54); beside one
//   about something else, a problem with the shop may still be reported (FQ130);
// - a refund decided that waits for the shop's money is never said to be on its way, nor to be back (T34, T41; FQ128);
// - the simulated partner's money says so wherever a case shows it (T44); another's payment reads like none (T7).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  PAYMENT_SENTINELS,
  paymentCase,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  TCL,
  world,
  type FakePayment,
} from "./fake-api.ts";
import { nextPhoto } from "./files.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const CASES = "/v1/support-cases";
const FORM = "/assistance/nouveau?paiement=pay_ventilateur";
const WORDS = "Le remboursement n’est pas arrivé.";
/** Paid in full on 7 December 2026, closed lower: the difference is on its way back on the 9th. */
const fan: FakePayment = {
  id: "pay_ventilateur",
  reference: "B3KT-7WQE",
  kind: "full",
  state: "confirmed",
  simulated: true,
  entry: { ...TCL, id: "var_ventilateur", title: "Ventilateur sur pied", attributes: [] },
  shop: "Boutique A",
  zone: gounghin,
  amount: 15_000,
  taken: 15_000,
  finalPrice: 10_000,
  balance: 0,
  startedAt: "2026-12-07T10:12:00.000Z",
  confirmedAt: "2026-12-07T10:13:00.000Z",
  refunds: [{ id: "ref_1", amount: 5_000, reason: "price_difference", state: "in_progress" }],
};
const checking: Partial<FakePayment> = { state: "to_verify", confirmedAt: undefined, refunds: [] } as never;
const pays = (more: Partial<FakePayment> = {}) => {
  const one = { ...fan, ...more };
  world.payments = [one];
  return one;
};
/** Decided for the buyer after the shop was paid. */
const decided = (waits: boolean) => ({
  state: "resolved" as const,
  resolution: {
    outcome: "closed",
    message: "L’article a été remis cassé : il t’est remboursé.",
    decided_at: world.intentTime,
    money: { paid_online_xof: 15_000, paid_at_counter_xof: 0, refund_due_xof: 10_000 },
  },
  payment: {
    ...paymentCase(world.payments[0] as FakePayment, "defective").payment,
    decision: "given_back",
    awaiting_recovery: waits,
  } as never,
});
const decide = (waits: boolean) => {
  const made = decided(waits);
  world.cases = [];
  return paymentCase(world.payments[0] as FakePayment, "defective", made);
};

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function write(words: string) {
  await fireEvent.changeText(screen.getByTestId("support-text"), words);
  await settle();
}
async function back() {
  await act(() => {
    void testRouter.back();
  });
  await settle();
}
const state = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean; checked?: boolean } | undefined;
const choices = () =>
  screen.getAllByRole("radio").map((one) => String(one.props.testID).replace("support-problem-", ""));
const SHOP = ["not_supplied", "asked_more", "defective", "different"];
const plain = (words: string) => new RegExp(words.replace(/[.?()]/gu, "\\$&").replace(/\s/gu, "\\s"), "u");
const page = () => JSON.stringify(screen.toJSON());

describe("the form", () => {
  test("a payment's « Obtenir de l’aide » asks what's wrong with it, then what happened; the case it opens is the one the payment leads to from then on", async () => {
    pays();
    await open("/paiements/pay_ventilateur");
    expect(screen.getByRole("link", { name: tb("payments.help") })).toBeTruthy();
    const started = testRouter.canGoBack();
    await press("payment-help");
    expect(await screen.findByTestId("support-form")).toBeTruthy();
    expect(screen.getByTestId("support-about")).toHaveTextContent(
      /Paiement.*B3KT.*7WQE.*Ventilateur sur pied · Boutique A/u,
    );
    expect(screen.getByTestId("support-about")).toHaveTextContent(/Paiement intégral.*15\s000\sF\sCFA/u);
    // The server's own list, in its order; none is chosen for the buyer, and nothing else is asked yet.
    expect(choices()).toEqual(["refund_missing", "not_supplied", "asked_more", "defective", "different", "other"]);
    expect(choices().filter((one) => state(`support-problem-${one}`)?.checked)).toEqual([]);
    expect(screen.queryByTestId("support-text")).toBeNull();
    expect(screen.queryByTestId("support-evidence")).toBeNull();
    expect(state("support-send")?.disabled).toBe(true);
    // The first choice brings what comes next, under the choices, and says it; another one moves nothing.
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    said.mockClear();
    await press("support-problem-other");
    expect(said.mock.calls).toEqual([[tb("support.what")]]);
    await press("support-problem-refund_missing");
    expect(said.mock.calls).toHaveLength(1);
    expect(state("support-problem-refund_missing")?.checked).toBe(true);
    expect(state("support-send")?.disabled).toBe(true);
    await write(`  ${WORDS} `);
    await press("support-send");
    expect(sent("POST", CASES).map(({ body }) => body)).toEqual([
      {
        kind: "payment_problem",
        payment: { payment_id: "pay_ventilateur", problem: "refund_missing" },
        statement: WORDS,
      },
    ]);
    // Its case: the payment by our reference, the shop, the problem, and the way back to the payment.
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.getByTestId("case-about-0")).toHaveTextContent(/Paiement.*B3KT.*7WQE.*Ventilateur sur pied/u);
    expect(screen.getByTestId("case-about-1")).toHaveTextContent(/Boutique A · Gounghin/u);
    expect(screen.getByTestId("case-about-2")).toHaveTextContent(tb("support.problems.refund_missing"));
    await press("case-payment");
    expect(await screen.findByTestId("payment")).toBeTruthy();
    expect(testRouter.canGoBack()).toBe(started);
    expect(screen.getByRole("button", { name: tb("support.follow") })).toBeTruthy();
    expect(screen.queryByText(tb("payments.help"))).toBeNull();
    await press("payment-help");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(sent("POST", CASES)).toHaveLength(1);
  });

  test("one thing to say isn't a choice: what happened is asked at once", async () => {
    pays({ ...checking, state: "pending" });
    await open(FORM);
    expect(await screen.findByTestId("support-form")).toBeTruthy();
    expect(screen.queryByTestId("support-problem")).toBeNull();
    await write(WORDS);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toMatchObject({
      payment: { payment_id: "pay_ventilateur", problem: "other" },
    });
  });

  test("what's chosen and written is kept when the buyer leaves and comes back", async () => {
    pays();
    await open("/paiements/pay_ventilateur");
    await press("payment-help");
    await press("support-problem-other");
    await write(WORDS);
    await back();
    await press("payment-help");
    expect(state("support-problem-other")?.checked).toBe(true);
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
    expect(state("support-send")?.disabled).toBeFalsy();
  });

  test("an answer that's lost holds the problem as sent, and the same command goes again (T54)", async () => {
    pays();
    await open(FORM);
    await press("support-problem-defective");
    await write(WORDS);
    reply(`POST ${CASES}`, () => Promise.reject(new Error("network")));
    await press("support-send");
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(plain(tb("support.unconfirmed")));
    expect(state("support-problem-other")?.disabled).toBe(true);
    await press("support-problem-other");
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(calls[1]?.body).toEqual(calls[0]?.body);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("a payment with a case opens no second one: the form leads to it, and nothing is sent", async () => {
    const one = pays();
    paymentCase(one, "defective");
    await open(FORM);
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(plain(tb("support.already.payment")));
    expect(screen.queryByTestId("support-problem")).toBeNull();
    expect(screen.queryByTestId("support-text")).toBeNull();
    expect(screen.queryByTestId("support-send")).toBeNull();
    await press("support-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(sent("POST", CASES)).toHaveLength(0);
  });

  test("a case opened meanwhile from another phone: the form says so once it's refused", async () => {
    const one = pays();
    await open(FORM);
    await press("support-problem-other");
    await write(WORDS);
    paymentCase(one, "defective");
    // The payment says it, whatever becomes of the list of cases.
    reply("GET /v1/support-cases", () => Promise.reject(new Error("network")));
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    said.mockClear();
    await press("support-send");
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(plain(tb("support.already.payment")));
    // Nor does a screen reader hear that something can be sent again.
    expect(said).not.toHaveBeenCalled();
    expect(screen.getByTestId("support-refused")).toHaveTextContent(plain(tb("support.alreadyBody")));
    await press("support-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(world.cases).toHaveLength(1);
  });

  test("a problem the server no longer takes is chosen again, with the words kept", async () => {
    const one = pays();
    await open(FORM);
    await press("support-problem-refund_missing");
    await write(WORDS);
    one.refunds = [
      { ...(fan.refunds?.[0] as never as object), state: "confirmed", confirmedAt: world.priceTime } as never,
    ];
    await press("support-send");
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(plain(tb("support.chooseAgain")));
    expect(choices()).toEqual(["not_supplied", "asked_more", "defective", "different", "other"]);
    expect(choices().filter((it) => state(`support-problem-${it}`)?.checked)).toEqual([]);
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
    expect(state("support-send")?.disabled).toBe(true);
    await press("support-problem-other");
    expect(screen.queryByTestId("support-send-notice")).toBeNull();
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls.map(({ body }) => (body as { payment: { problem: string } }).payment.problem)).toEqual([
      "refund_missing",
      "other",
    ]);
    expect(calls[1]?.key).not.toBe(calls[0]?.key);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("nothing left to choose: the payment moved on, which is said; the words are kept", async () => {
    const one = pays({ hasPlace: false });
    await open(FORM);
    expect(choices()).toEqual(["refund_missing", "other"]);
    await press("support-problem-refund_missing");
    await write(WORDS);
    one.refunds = [
      { ...(fan.refunds?.[0] as never as object), state: "confirmed", confirmedAt: world.priceTime } as never,
    ];
    await press("support-send");
    expect(screen.queryByTestId("support-problem")).toBeNull();
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(plain(tb("support.paymentMoved")));
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
    expect(world.cases).toHaveLength(0);
  });

  /** « Autre problème » sent, its case open, and its answer never come; then the buyer leaves the form. */
  const lose = async (one: FakePayment) => {
    reply(`POST ${CASES}`, () => {
      paymentCase(one, "other");
      return Promise.reject(new Error("network"));
    });
    await press("support-send");
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(plain(tb("support.unconfirmed")));
    await back();
  };
  /** The payment's page, as it is now. */
  const again = async () => {
    await screen.unmount();
    await open("/paiements/pay_ventilateur");
  };

  test("the same problem, reported meanwhile from another phone, leads to its case: no other problem is asked for (FQ130)", async () => {
    const one = pays();
    await open(FORM);
    await press("support-problem-refund_missing");
    await write(WORDS);
    paymentCase(one, "refund_missing");
    await press("support-send");
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(plain(tb("support.already.payment")));
    expect(screen.queryByTestId("support-send-notice")).toBeNull();
    expect(screen.queryByTestId("support-problem")).toBeNull();
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
    await press("support-follow");
    expect(await screen.findByTestId("case")).toHaveTextContent(plain(tb("support.problems.refund_missing")));
    expect(world.cases).toHaveLength(1);
  });

  test("a lost answer's case, found when the form opens again or refuses, is said to be open", async () => {
    const one = pays();
    await open("/paiements/pay_ventilateur");
    await press("payment-help");
    await press("support-problem-other");
    await write(WORDS);
    await lose(one);
    await press("payment-help");
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(plain(tb("support.already.payment")));
    // Its words are in that case: nothing says to add them.
    expect(screen.getByTestId("support-refused")).not.toHaveTextContent(plain(tb("support.alreadyBody")));
    expect(screen.queryByTestId("support-send")).toBeNull();
    await press("support-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(sent("POST", CASES)).toHaveLength(1);
  });

  test("a problem with the shop, after a lost answer: nothing of the first case goes with it, its photo included", async () => {
    // One thing to say, so nothing is chosen; then the payment is confirmed.
    const one = pays({ ...checking, state: "pending" });
    await open("/paiements/pay_ventilateur");
    await press("payment-help");
    await write(WORDS);
    nextPhoto({ name: "preuve.jpg" });
    await press("support-photo-add");
    expect(await screen.findByTestId("support-photo-sent")).toBeTruthy();
    await lose(one);
    Object.assign(one, { state: "confirmed", confirmedAt: fan.confirmedAt });
    await again();
    await press("payment-shop");
    expect(choices()).toEqual(SHOP);
    expect(choices().filter((it) => state(`support-problem-${it}`)?.checked)).toEqual([]);
    expect(screen.queryByTestId("support-text")).toBeNull();
    await press("support-problem-defective");
    expect(screen.getByTestId("support-text").props.value).toBe("");
    await write("La grille est cassée.");
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.body).toMatchObject({ statement: WORDS, photo_upload_ids: ["upl_1"] });
    expect(calls[1]?.body).toEqual({
      kind: "payment_problem",
      statement: "La grille est cassée.",
      payment: { payment_id: "pay_ventilateur", problem: "defective" },
    });
    expect(calls[1]?.key).not.toBe(calls[0]?.key);
  });

  test("words that were never sent stay for the problem with the shop", async () => {
    const one = pays();
    await open("/paiements/pay_ventilateur");
    await press("payment-help");
    await press("support-problem-other");
    await write(WORDS);
    await back();
    paymentCase(one, "other");
    await again();
    await press("payment-shop");
    expect(choices()).toEqual(SHOP);
    expect(choices().filter((it) => state(`support-problem-${it}`)?.checked)).toEqual([]);
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
    await press("support-problem-defective");
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
  });

  test("a lost try that opened nothing keeps its words when the payment moves on with no case", async () => {
    const one = pays();
    await open("/paiements/pay_ventilateur");
    await press("payment-help");
    await press("support-problem-refund_missing");
    await write(WORDS);
    reply(`POST ${CASES}`, () => Promise.reject(new Error("network")));
    await press("support-send");
    await back();
    one.refunds = [
      { ...(fan.refunds?.[0] as never as object), state: "confirmed", confirmedAt: world.priceTime } as never,
    ];
    await press("payment-help");
    expect(screen.queryByTestId("support-refused")).toBeNull();
    expect(choices()).toEqual([...SHOP, "other"]);
    expect(screen.getByTestId("support-text").props.value).toBe(WORDS);
  });

  test("a try refused for its pace, then another problem: another command (T54)", async () => {
    pays();
    await open(FORM);
    await press("support-problem-refund_missing");
    await write(WORDS);
    reply(`POST ${CASES}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 })));
    await press("support-send");
    await press("support-problem-defective");
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls.map(({ body }) => (body as { payment: { problem: string } }).payment.problem)).toEqual([
      "refund_missing",
      "defective",
    ]);
    expect(calls[1]?.key).not.toBe(calls[0]?.key);
  });

  test("a payment read again while an answer is unknown keeps the problem as it was sent", async () => {
    const one = pays();
    await open(FORM);
    await press("support-problem-refund_missing");
    await write(WORDS);
    reply(`POST ${CASES}`, () => Promise.reject(new Error("network")));
    await press("support-send");
    one.refunds = [
      { ...(fan.refunds?.[0] as never as object), state: "confirmed", confirmedAt: world.priceTime } as never,
    ];
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.payment(one.id) });
    });
    await settle();
    expect(state("support-problem-refund_missing")).toEqual({ checked: true, disabled: true });
    expect(state("support-problem-other")).toEqual({ checked: false, disabled: true });
  });

  test("a problem this version doesn't know isn't offered, and with none it knows, « Autre problème » is what's sent", async () => {
    pays();
    const later = (problems: string[]) => {
      reply("GET /v1/payment-attempts/pay_ventilateur", async (next) => {
        const answer = next();
        return new Response(JSON.stringify({ ...((await answer.json()) as object), problems }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      });
    };
    later(["later", "defective", "other"]);
    await open(FORM);
    expect(choices()).toEqual(["defective", "other"]);
    await screen.unmount();
    queryClient.clear();
    later(["later"]);
    await open(FORM);
    expect(screen.queryByTestId("support-problem")).toBeNull();
    await write(WORDS);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toMatchObject({ payment: { problem: "other" } });
  });

  test("without a connection the form says so before a problem is chosen", async () => {
    pays();
    await open("/paiements/pay_ventilateur");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await press("payment-help");
    expect(screen.queryByTestId("support-text")).toBeNull();
    expect(screen.getByTestId("support-send-offline")).toHaveTextContent(tb("support.offline"));
  });

  test("another buyer's payment reads like one that isn't there (T7)", async () => {
    pays({ other: true });
    await open(FORM);
    const theirs = screen.getByTestId("support-form-gone");
    expect(theirs).toHaveTextContent(tb("payments.gone"));
    const drawn = page();
    await screen.unmount();
    queryClient.clear();
    world.payments = [];
    await open(FORM);
    expect(page()).toBe(drawn);
    expect(screen.queryByTestId("support-send")).toBeNull();
  });

  test("a guest is sent to Moi, and nothing of the payment is read", async () => {
    pays();
    await renderRouter(app, { initialUrl: FORM });
    await settle();
    expect(screen.queryByTestId("support-form")).toBeNull();
    expect(sent("GET", "/v1/payment-attempts/pay_ventilateur")).toHaveLength(0);
  });
});

describe("the payment's page", () => {
  test("while it can be checked, that stays its button, and its case is a link under it", async () => {
    const one = pays(checking);
    paymentCase(one, "not_confirmed");
    await open("/paiements/pay_ventilateur");
    expect(screen.getByTestId("payment-check")).toBeTruthy();
    expect(screen.getByTestId("payment-help")).toHaveTextContent(tb("support.follow"));
    expect(screen.getByRole("link", { name: tb("support.follow") })).toBeTruthy();
    await press("payment-help");
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("beside a case about its refund, a problem with the shop may still be reported; then the payment leads to that one, and nothing is left to report (FQ130)", async () => {
    const one = pays();
    paymentCase(one, "refund_missing");
    await open("/paiements/pay_ventilateur");
    expect(screen.getByRole("button", { name: tb("support.follow") })).toBeTruthy();
    expect(screen.getByRole("link", { name: tb("payments.withShop") })).toBeTruthy();
    await press("payment-shop");
    expect(screen.queryByTestId("support-refused")).toBeNull();
    expect(choices()).toEqual(SHOP);
    await press("support-problem-defective");
    await write(WORDS);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toMatchObject({
      payment: { payment_id: "pay_ventilateur", problem: "defective" },
    });
    expect(await screen.findByTestId("case")).toHaveTextContent(plain(tb("support.problems.defective")));
    await press("case-payment");
    expect(screen.queryByTestId("payment-shop")).toBeNull();
    await press("payment-help");
    expect(await screen.findByTestId("case")).toHaveTextContent(plain(tb("support.problems.defective")));
  });

  test("with no case, or one that leaves nothing else to report, there's one way in", async () => {
    const one = pays();
    await open("/paiements/pay_ventilateur");
    expect(screen.getByTestId("payment-help")).toHaveTextContent(tb("payments.help"));
    expect(screen.queryByTestId("payment-shop")).toBeNull();
    await screen.unmount();
    queryClient.clear();
    paymentCase(one, "defective");
    await open("/paiements/pay_ventilateur");
    expect(screen.getByTestId("payment-help")).toHaveTextContent(tb("support.follow"));
    expect(screen.queryByTestId("payment-shop")).toBeNull();
  });

  test("a case that's resolved gives « Obtenir de l’aide » back, unless its refund still waits for the shop's money", async () => {
    pays();
    decide(true);
    await open("/paiements/pay_ventilateur");
    expect(screen.getByTestId("payment-help")).toHaveTextContent(tb("support.follow"));
    await screen.unmount();
    queryClient.clear();
    decide(false);
    await open("/paiements/pay_ventilateur");
    expect(screen.getByTestId("payment-help")).toHaveTextContent(tb("payments.help"));
  });
});

describe("the case", () => {
  test("a refund decided that waits says what it waits for: never that it's on its way, nor back (T34, T41)", async () => {
    pays();
    const one = decide(true);
    await open(`/assistance/${one.id}`);
    expect(screen.getByTestId("case-status")).toHaveTextContent(plain(tb("payments.reasons.dispute")));
    const money = screen.getByTestId("case-consequences");
    expect(money).toHaveTextContent(/Payé en ligne\s*15\s000\sF\sCFA/u);
    expect(money).toHaveTextContent(/Payé au comptoir\s*0\sF\sCFA/u);
    expect(money).toHaveTextContent(/Remboursement décidé\s*10\s000\sF\sCFA/u);
    expect(money).toHaveTextContent(plain(tb("payments.refund.waits")));
    const drawn = page();
    for (const never of ["in_progress", "confirmed", "due"] as const)
      expect(drawn).not.toContain(tb(`payments.refund.${never}.title`));
    expect(drawn).not.toContain(tb("support.refundDue"));
    // Once the money is back at the partner, its payment says what became of the refund.
    await screen.unmount();
    queryClient.clear();
    const later = decide(false);
    await open(`/assistance/${later.id}`);
    expect(page()).not.toContain(tb("payments.refund.waits"));
    await press("case-payment");
    expect(await screen.findByTestId("payment")).toBeTruthy();
  });

  test("a decision for the shop gives no sum: another refund of the payment may still be owed, and its page says so (T34)", async () => {
    const paid = pays();
    const made = decided(false);
    world.cases = [];
    const { id } = paymentCase(paid, "defective", {
      ...made,
      resolution: {
        ...made.resolution,
        money: { paid_online_xof: 15_000, paid_at_counter_xof: 0, refund_due_xof: 0 },
      },
      payment: { ...(made.payment as object), decision: "supplied_as_agreed" } as never,
    });
    await open(`/assistance/${id}`);
    expect(screen.getByTestId("case-status")).toHaveTextContent(plain(tb("support.outcomes.closed")));
    expect(screen.queryByTestId("case-consequences")).toBeNull();
    await press("case-payment");
    expect(screen.getByTestId("payment-title")).toHaveTextContent(tb("payments.refund.in_progress.title"));
  });

  test("Mes dossiers lists it with the others, by its payment, and leads to it", async () => {
    const one = pays();
    const made = paymentCase(one, "defective");
    await open("/moi/dossiers");
    const words = screen.getByTestId(`case-card-${made.id}-words`);
    expect(words).toHaveTextContent(/Paiement.*B3KT.*7WQE.*Ventilateur sur pied.*Boutique A · Gounghin/u);
    await press(`case-card-${made.id}-open`);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("two cases about one payment are told apart by their problems, on the page and aloud (FQ130)", async () => {
    const one = pays();
    const refund = paymentCase(one, "refund_missing");
    const shop = paymentCase(one, "defective");
    await open("/moi/dossiers");
    for (const [made, problem, other] of [
      [refund, "refund_missing", "defective"],
      [shop, "defective", "refund_missing"],
    ] as const) {
      const card = screen.getByTestId(`case-card-${made.id}-words`);
      expect(card).toHaveTextContent(plain(tb(`support.problems.${problem}`)));
      expect(card).not.toHaveTextContent(plain(tb(`support.problems.${other}`)));
      expect(card.props.accessibilityLabel).toMatch(plain(tb(`support.problems.${problem}`)));
    }
  });

  test("the simulated partner's money says so on the form, its photo's wait, the case and the list; a real one never does (T44)", async () => {
    for (const simulated of [true, false]) {
      const one = pays({ simulated });
      world.cases = [];
      const says = () => screen.queryAllByText(tb("payments.simulated")).length;
      await open(FORM);
      expect(says()).toBe(simulated ? 1 : 0);
      // The case is open before its photo is there.
      await press("support-problem-other");
      await write(WORDS);
      nextPhoto({ name: "preuve.jpg" });
      const slow = held();
      reply(`PUT ${STORAGE}`, slow.reply);
      await press("support-photo-add");
      await press("support-send");
      expect(await screen.findByTestId("support-photo-pending")).toBeTruthy();
      expect(says()).toBe(simulated ? 1 : 0);
      await screen.unmount();
      await slow.release();
      queryClient.clear();
      world.cases = [];
      const { id } = paymentCase(one, "other");
      await open(`/assistance/${id}`);
      expect(says()).toBe(simulated ? 1 : 0);
      await act(() => {
        router.push("/moi/dossiers");
      });
      await settle();
      expect(await screen.findByTestId("my-cases")).toBeTruthy();
      expect(says()).toBe(simulated ? 1 : 0);
      await screen.unmount();
      queryClient.clear();
    }
  });

  test("nothing of a payment's case is kept on the phone, nor anything the app doesn't know of it, anywhere (T9, T14)", async () => {
    const one = pays();
    const { id } = paymentCase(one, "defective", { statement: WORDS });
    await open(`/assistance/${id}`);
    await press("case-payment");
    const memory = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ state: { data } }) => data),
    );
    for (const secret of Object.values(PAYMENT_SENTINELS)) {
      expect(memory).not.toContain(secret);
      expect(page()).not.toContain(secret);
    }
    for (const theirs of [id, WORDS, one.reference]) expect(persisted()).not.toContain(theirs);
  });
});
