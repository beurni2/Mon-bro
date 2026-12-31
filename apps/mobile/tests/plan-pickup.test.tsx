// « Ma réservation » for what a Plan d'offre sold (Stage 6, slice 6; B22, B23; spec §13, §14; FQ135;
// docs/plans/stage-6-app-outcome.md), over Expo Router's testing library and the fake API:
// - what's left to pay, 0 included, and the two parts of its final price, each the server's (T39);
// - its last day passed: it's still there, with its code, and nothing is decided of its money (T43);
// - no way to cancel it, and its help is its payment's;
// - ended without a handover: why, and its refund by its own state's words (T34, T41);
// - none of its money on the phone (T14).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  atDayPrice,
  ben,
  held,
  installFakeApi,
  offered,
  paymentCase,
  PICKUP_CODE,
  planned,
  published,
  removeFakeApi,
  reply,
  reservation,
  sent,
  serverClockRuns,
  session,
  theirOffer,
  world,
  type FakePayment,
  type FakePlanSale,
  type FakeReservation,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(async () => {
  await installFakeApi();
  serverClockRuns();
});
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const noAnswer = new TypeError("Network request failed");
const PAYMENT = "pay_ventilateur";
const PAGE = "/reservations/res_1";
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(path: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: path });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
/** Every page's reads, as coming back to the app does; one with no answer is tried again meanwhile. */
async function readAgain() {
  await act(() => {
    void queryClient.invalidateQueries();
  });
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const said = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const shown = () => plain(JSON.stringify(screen.toJSON()));

/** Its payment, not answered however often it's asked for (two reads, each tried three times). */
const unread = (times = 6) => {
  reply(`GET /v1/payment-attempts/${PAYMENT}`, ...Array.from({ length: times }, () => noAnswer));
};

/** The fan at 10 000 F CFA, 3 000 of it paid online, unless said otherwise; and its payment. */
function sold(
  { online = 3_000, ...more }: Partial<FakeReservation> & { online?: number } = {},
  end: Partial<FakePlanSale> = {},
  paid: Partial<FakePayment> = {},
) {
  const offer = theirOffer(published({ offers_received: 1 }), {});
  const one = atDayPrice(reservation(offer));
  Object.assign(
    one,
    { source: "campaign", purchase_id: "pur_plan", payment_id: PAYMENT, unit_price_xof: 10_000 },
    planned(10_000, online, end),
    more,
  );
  world.payments.push({
    id: PAYMENT,
    reference: "P7QM-4TXD",
    kind: online === 10_000 ? "full" : "deposit",
    state: "confirmed",
    simulated: true,
    entry: (offer.product as { variant: FakePayment["entry"] }).variant,
    shop: "Wend Électronique",
    zone: (offer.branch as { zone: FakePayment["zone"] }).zone,
    amount: online,
    startedAt: world.intentTime,
    confirmedAt: world.intentTime,
    ...paid,
  });
  return one;
}

const itsPayment = () => {
  const [paid] = world.payments;
  if (!paid) throw new Error("a payment");
  return paid;
};

test("what's left, the two parts of its price, and the code; no way to cancel it (F11; T39, T43)", async () => {
  sold();
  await open(PAGE);
  expect(screen.getByTestId("reservation-ready")).toBeTruthy();
  expect(shown()).toContain("Simulation");
  expect(said("reserve-pay")).toBe("À payer au retrait : 7000 francs CFA");
  expect(said("reservation-final")).toBe("Prix final, 10000 francs CFA");
  expect(said("reservation-paid")).toBe("Acompte payé, 3000 francs CFA");
  expect(screen.getByTestId("reserve-deadline")).toBeTruthy();
  expect(said("pickup-check")).toContain("7000");
  for (const gone of ["reservation-cancel", "reservation-report", "reservation-conversation", "reservation-payment"])
    expect(screen.queryByTestId(gone)).toBeNull();
  await press("pickup-check");
  await press("pickup-show");
  expect(plain(screen.getByTestId("pickup-digits").props.children)).toBe(PICKUP_CODE);
  expect(shown()).toContain("Règle le montant convenu au comptoir");
});

test("all of it paid online: 0 F CFA, and no money asked for at the counter", async () => {
  sold({ online: 10_000 });
  await open(PAGE);
  expect(said("reserve-pay")).toBe("À payer au retrait : 0 franc CFA");
  // 0 F CFA says it, beside the price: what was paid isn't said again, nor before what came back of it.
  expect(said("reservation-final")).toBe("Prix final, 10000 francs CFA");
  expect(screen.queryByTestId("reservation-paid")).toBeNull();
  expect(said("pickup-check")).toBe("J’ai vérifié le produit.");
  await press("pickup-check");
  await press("pickup-show");
  expect(shown()).toContain("Présente ce code au moment de recevoir ton achat.");
  expect(shown()).not.toContain("Règle le montant");
});

test("an ordinary reservation keeps its own ways, and no part of a price", async () => {
  reservation(theirOffer(published({ offers_received: 1 }), {}));
  await open(PAGE);
  for (const id of ["reservation-cancel", "reservation-report", "pickup-check"])
    expect(screen.getByTestId(id)).toBeTruthy();
  for (const id of ["reservation-help", "reservation-final", "reservation-paid"])
    expect(screen.queryByTestId(id)).toBeNull();
  expect(shown()).not.toContain("Simulation");
  expect(world.calls.filter(({ path }) => path.startsWith("/v1/payment"))).toEqual([]);
});

describe("its last day passed (FQ135)", () => {
  const late = () => sold({ deadline: new Date(Date.parse(world.intentTime) - 60_000).toISOString() });

  test("it's still there with its code, and nothing is said to be lost (T43)", async () => {
    late();
    await open(PAGE);
    expect(screen.getByTestId("reservation-ready")).toBeTruthy();
    expect(shown()).toContain("Le délai de retrait est passé");
    expect(shown()).toContain("Rien n’est décidé sur ton argent : Mon Bro s’en occupe avec toi et la boutique.");
    expect(screen.queryByTestId("reserve-deadline")).toBeNull();
    await press("pickup-check");
    await press("pickup-show");
    expect(screen.getByTestId("pickup-digits")).toBeTruthy();
    expect(shown().toLowerCase()).not.toContain("perdu");
  });

  test("it passes while the page is open: the code on screen stays, and it's said once (T1)", async () => {
    // Before the page is read again: its own countdown says it.
    sold({ deadline: new Date(Date.parse(world.intentTime) + 15_000).toISOString() });
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await open(PAGE);
    await press("pickup-check");
    await press("pickup-show");
    expect(screen.queryByTestId("reservation-status")).toBeNull();
    for (let step = 0; step < 20; step += 1) await settle(1_000);
    expect(shown()).toContain("Le délai de retrait est passé");
    expect(screen.getByTestId("pickup-digits")).toBeTruthy();
    expect(screen.queryByTestId("reservation-expired")).toBeNull();
    const told = say.mock.calls.filter(([text]) => text.includes("Le délai de retrait est passé"));
    expect(told).toEqual([[`${tb("reserve.expiredTitle")}. ${tb("pickup.lateBody")}`]]);
  });

  test("already passed when the page opens: read where it stands, never said over it", async () => {
    late();
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await open(PAGE);
    expect(say.mock.calls.filter(([text]) => text.includes("Le délai de retrait"))).toEqual([]);
  });

  test("read a while ago: nothing said of what is or isn't decided since (T34)", async () => {
    late();
    await open("/moi/reservations");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await press("reservation-card-res_1-open");
    expect(shown()).toContain("Le délai de retrait est passé");
    expect(shown()).not.toContain("Rien n’est décidé");
  });

  test("Accueil no longer calls it the day's pickup", async () => {
    const one = sold({ deadline: new Date(Date.parse(world.intentTime) + 60_000).toISOString() });
    await open("/accueil");
    expect(screen.getByTestId("home-pickups")).toBeTruthy();
    one.deadline = new Date(Date.parse(world.intentTime) - 60_000).toISOString();
    await readAgain();
    expect(screen.queryByTestId("home-pickups")).toBeNull();
  });

  test("Mes réservations keeps it to collect, and says so (T43)", async () => {
    late();
    await open("/moi/reservations");
    expect(said("reservation-card-res_1-open")).toContain("Le délai de retrait est passé");
    expect(shown()).toContain(tb("reserve.toCollect"));
    expect(shown()).not.toContain(tb("reserve.badges.expired"));
    expect(shown()).not.toContain("Avant le");
  });
});

describe("money that isn't real is always said (T44)", () => {
  const labels = () => screen.queryAllByTestId("simulated");
  const today = () => ({ deadline: new Date(Date.parse(world.intentTime) + 3_600_000).toISOString() });

  test("once over the reservations to collect, on Accueil and in Mes réservations; and nowhere for one paid for real", async () => {
    const one = sold(today());
    await open("/accueil");
    expect(screen.getByTestId("home-pickups")).toBeTruthy();
    expect(screen.getAllByText(tb("payments.simulated"))).toHaveLength(1);
    await act(async () => {
      router.push("/moi/reservations");
      await Promise.resolve();
    });
    await settle();
    expect(screen.getAllByText(tb("payments.simulated"))).toHaveLength(1);
    Object.assign(one, planned(10_000, 3_000, { simulated: false }));
    await readAgain();
    expect(screen.getByTestId("reservation-card-res_1")).toBeTruthy();
    expect(shown()).not.toContain("Simulation");
  });

  test("beside an ordinary reservation, in the plan's card alone: never over money that's real", async () => {
    sold(today());
    reservation(theirOffer(published({ offers_received: 1 }), {}), today());
    for (const path of ["/accueil", "/moi/reservations"]) {
      await open(path);
      expect(screen.getByTestId("reservation-card-res_2")).toBeTruthy();
      expect(labels()).toHaveLength(1);
      expect(within(screen.getByTestId("reservation-card-res_1")).getAllByTestId("simulated")).toHaveLength(1);
    }
  });

  test("Accueil says it once for a pickup, a plan and a payment being checked", async () => {
    sold(today());
    const plan = offered({ confirmed: 18 });
    const [first] = world.payments;
    if (!first) throw new Error("no payment");
    world.payments.push({ ...first, id: "pay_place", plan: plan.id });
    plan.place = { state: "confirmed", payment: "pay_place" };
    await open("/accueil");
    for (const id of ["home-pickups", "home-plans"]) expect(screen.getByTestId(id)).toBeTruthy();
    expect(labels()).toHaveLength(1);
    const unsure: FakePayment = { ...first, id: "pay_other", state: "to_verify" };
    delete unsure.confirmedAt;
    world.payments.push(unsure);
    await readAgain();
    expect(screen.getByTestId("home-payment")).toBeTruthy();
    expect(screen.getByTestId("home-pickups")).toBeTruthy();
    expect(labels()).toHaveLength(1);
  });

  test("on its own page before its payment is read, and as the purchase says it", async () => {
    sold({}, { simulated: true }, { simulated: false });
    const slow = held();
    reply(`GET /v1/payment-attempts/${PAYMENT}`, slow.reply);
    await open(PAGE);
    expect(said("reservation-final")).toBe("Prix final, 10000 francs CFA");
    expect(labels()).toHaveLength(1);
    await slow.release();
    await settle();
    expect(labels()).toHaveLength(1);
  });

  test("and not on its page for one paid for real, whatever its payment says", async () => {
    sold({}, { simulated: false }, { simulated: true });
    await open(PAGE);
    expect(said("reservation-final")).toBe("Prix final, 10000 francs CFA");
    expect(labels()).toHaveLength(0);
  });
});

describe("its help is its payment's (B30)", () => {
  test("no case yet: a new one, about that payment", async () => {
    sold();
    await open(PAGE);
    await press("reservation-help");
    expect(screen).toHavePathname("/assistance/nouveau");
    expect(screen).toHaveSearchParams({ paiement: PAYMENT });
  });

  /** Its payment, for a case about it. */

  test("one open about its refund: the shop can still be reported, and nothing else (FQ130)", async () => {
    sold();
    paymentCase(itsPayment(), "refund_missing");
    await open(PAGE);
    await press("reservation-help");
    expect(screen).toHavePathname("/assistance/nouveau");
    expect(screen.getByTestId("support-problem-not_supplied")).toBeTruthy();
    expect(screen.queryByTestId("support-problem-refund_missing")).toBeNull();
  });

  test("one open that leaves nothing more to report: that one", async () => {
    sold();
    const its = paymentCase(itsPayment(), "not_supplied");
    await open(PAGE);
    await press("reservation-help");
    expect(screen).toHavePathname(`/assistance/${its.id}`);
  });

  test("the shop reported: what it stops is said before, and the page behind hides its code (T25)", async () => {
    const one = sold({}, {}, { balance: 7_000, finalPrice: 10_000 });
    await open(PAGE);
    await press("pickup-check");
    await press("pickup-show");
    expect(screen.getByTestId("pickup-digits")).toBeTruthy();
    await press("reservation-help");
    await press("support-problem-other");
    await fireEvent.changeText(screen.getByTestId("support-text"), "Il ne tourne pas.");
    expect(screen.queryByTestId("support-holds")).toBeNull();
    await press("support-problem-defective");
    expect(screen.getByTestId("support-holds")).toBeTruthy();
    one.on_hold = true;
    await press("support-send");
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen.getByTestId("reservation-held")).toBeTruthy();
    expect(screen.queryByTestId("pickup-digits")).toBeNull();
  });

  test("handed over, or not there yet: reporting the shop stops nothing, and nothing says it does", async () => {
    sold({ state: "collected" });
    await open(`/assistance/nouveau?paiement=${PAYMENT}`);
    await press("support-problem-defective");
    await fireEvent.changeText(screen.getByTestId("support-text"), "Il ne tourne pas.");
    expect(screen.getByTestId("support-send")).toBeTruthy();
    expect(screen.queryByTestId("support-holds")).toBeNull();
  });

  test("decided while it was being read: the page behind has its code back", async () => {
    const one = sold({ on_hold: true });
    const its = paymentCase(itsPayment(), "defective", { on_hold: true });
    await open(PAGE);
    expect(screen.getByTestId("reservation-held")).toBeTruthy();
    one.on_hold = false;
    Object.assign(its, { on_hold: false });
    await press("reservation-follow");
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen.getByTestId("reservation-ready")).toBeTruthy();
  });

  test("its payment can't be read: its price, what's left and its code all the same, made up as they are (T44), and its case", async () => {
    const one = sold();
    unread();
    const its = paymentCase(itsPayment(), "defective", { on_hold: true });
    await open(PAGE);
    expect(said("reserve-pay")).toBe("À payer au retrait : 7000 francs CFA");
    expect(screen.getByTestId("pickup-check")).toBeTruthy();
    expect(said("reservation-final")).toBe("Prix final, 10000 francs CFA");
    expect(shown()).toContain("Simulation");
    one.on_hold = true;
    await readAgain();
    await press("reservation-follow");
    expect(screen).toHavePathname(`/assistance/${its.id}`);
  });

  test("the shop suspended: how to collect it still, with the names this page has (FQ46)", async () => {
    sold({ branch_standing: "suspended", deadline: new Date(Date.parse(world.intentTime) - 60_000).toISOString() });
    await open(PAGE);
    expect(plain(shown())).toContain(
      "Tu peux quand même retirer ton achat. En cas de souci, touche « Obtenir de l’aide ».",
    );
    expect(shown()).not.toContain("avant la date");
    expect(screen.getByTestId("reservation-help")).toBeTruthy();
  });

  test("held by it: no code, and the way to follow it", async () => {
    sold({ on_hold: true });
    const [paid] = world.payments;
    if (!paid) throw new Error("a payment");
    const its = paymentCase(paid, "not_supplied");
    await open(PAGE);
    expect(screen.getByTestId("reservation-held")).toBeTruthy();
    expect(screen.queryByTestId("pickup-check")).toBeNull();
    expect(screen.queryByTestId("reservation-help")).toBeNull();
    await press("reservation-follow");
    expect(screen).toHavePathname(`/assistance/${its.id}`);
  });
});

describe("ended without a handover", () => {
  test.each([
    ["not_supplied", "La boutique ne peut pas fournir le produit."],
    ["dispute", "Décision de Mon Bro en ta faveur"],
    ["payment_taken_back", "Ton opérateur a annulé ton paiement."],
    [undefined, "Cette réservation est terminée."],
    ["later_word", "Cette réservation est terminée."],
  ])("%s: why, no code, and the way to its money", async (ended, words) => {
    sold({ state: "resolved" }, ended === undefined ? {} : { ended_because: ended as "dispute" });
    await open(PAGE);
    expect(screen.getByTestId("reservation-resolved")).toBeTruthy();
    expect(shown()).toContain(words);
    expect(shown()).not.toContain(tb("reserve.resolvedBody"));
    for (const id of ["reserve-pay", "pickup-check", "reservation-paid", "reservation-help"])
      expect(screen.queryByTestId(id)).toBeNull();
    await press("reservation-payment");
    expect(screen).toHavePathname(`/paiements/${PAYMENT}`);
  });

  test.each([
    ["due", "Remboursement à venir"],
    ["in_progress", "Remboursement en cours"],
    ["to_verify", "Remboursement à vérifier"],
    ["confirmed", "Remboursement confirmé"],
  ] as const)("its refund %s: its own words, and no other's (T34, T41)", async (state, words) => {
    // All of it paid at 12 000, 2 000 of it given back at the close: never taken for this one.
    sold(
      { state: "resolved", online: 10_000 },
      { ended_because: "not_supplied" },
      {
        amount: 12_000,
        refunds: [
          { id: "ref_1", amount: 2_000, reason: "price_difference", state: "confirmed", confirmedAt: world.intentTime },
          {
            id: "ref_2",
            amount: 10_000,
            reason: "not_supplied",
            state,
            ...(state === "confirmed" ? { confirmedAt: world.intentTime } : {}),
          },
        ],
      },
    );
    await open(PAGE);
    expect(said("reservation-when")).toBe(`${words} · 10000 francs CFA`);
    expect(plain(screen.getByTestId("reservation-when").props.children)).toBe(`${words} · 10 000 F CFA`);
  });

  test("ended while the page was open: why, and what comes back, read together (T41)", async () => {
    const one = sold();
    await open(PAGE);
    Object.assign(one, { state: "resolved" }, planned(10_000, 3_000, { ended_because: "not_supplied" }), {
      amount_due_xof: 0,
    });
    const [paid] = world.payments;
    if (!paid) throw new Error("a payment");
    paid.refunds = [{ id: "ref_1", amount: 3_000, reason: "not_supplied", state: "due" }];
    await press("pickup-check");
    await press("pickup-show");
    expect(shown()).toContain("La boutique ne peut pas fournir le produit.");
    expect(said("reservation-when")).toBe("Remboursement à venir · 3000 francs CFA");
  });

  test("ended while it's on screen, nobody touching it: why and what comes back, by themselves, said once (T41)", async () => {
    const one = sold();
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await open(PAGE);
    say.mockClear();
    Object.assign(one, { state: "resolved" }, planned(10_000, 3_000, { ended_because: "not_supplied" }), {
      amount_due_xof: 0,
    });
    const [paid] = world.payments;
    if (!paid) throw new Error("a payment");
    paid.refunds = [{ id: "ref_1", amount: 3_000, reason: "not_supplied", state: "due" }];
    await settle(31_000);
    expect(shown()).toContain("La boutique ne peut pas fournir le produit.");
    expect(said("reservation-when")).toBe("Remboursement à venir · 3000 francs CFA");
    expect(say.mock.calls.filter(([text]) => text.includes("ne peut pas fournir"))).toHaveLength(1);
  });

  test("a refund read earlier, its payment not read since: nothing said of where it stands now (T41)", async () => {
    sold(
      { state: "resolved" },
      { ended_because: "not_supplied" },
      { refunds: [{ id: "ref_1", amount: 3_000, reason: "not_supplied", state: "in_progress" }] },
    );
    await open(PAGE);
    expect(screen.getByTestId("reservation-when")).toBeTruthy();
    unread();
    await readAgain();
    await settle(20_000);
    expect(shown()).toContain("La boutique ne peut pas fournir le produit.");
    expect(screen.queryByTestId("reservation-when")).toBeNull();
  });

  test("decided by Mon Bro: its case, though the payment no longer names it", async () => {
    sold({ state: "resolved" }, { ended_because: "dispute" });
    const [paid] = world.payments;
    if (!paid) throw new Error("a payment");
    const its = paymentCase(paid, "defective", { state: "resolved" });
    await open(PAGE);
    await press("reservation-follow");
    expect(screen).toHavePathname(`/assistance/${its.id}`);
  });

  test("its payment can't be read: why it ended, and nothing said of a refund", async () => {
    sold({ state: "resolved" }, { ended_because: "not_supplied" });
    unread();
    await open(PAGE);
    expect(shown()).toContain("La boutique ne peut pas fournir le produit.");
    expect(screen.queryByTestId("reservation-when")).toBeNull();
    expect(screen.getByTestId("reservation-payment")).toBeTruthy();
  });
});

test("collected: its receipt, and no code, sum to pay or payment any more", async () => {
  sold({ state: "collected" });
  await open(PAGE);
  expect(screen.getByTestId("reservation-collected")).toBeTruthy();
  for (const id of ["reserve-pay", "pickup-check", "reservation-final", "reservation-payment", "reservation-help"])
    expect(screen.queryByTestId(id)).toBeNull();
  await press("reservation-receipt");
  expect(screen).toHavePathname("/recu/pur_plan");
});

describe("its receipt (B24; T39, T41, T44, T45)", () => {
  const RECEIPT = "/recu/pur_plan";
  /** The part of the price paid at the counter goes with the shop's own receipt number. */
  function collected(online = 3_000, paid: Partial<FakePayment> = {}) {
    const one = sold({ state: "collected", online, amount_due_xof: 0 }, {}, paid);
    world.handedOver.pur_plan = world.intentTime;
    if (online < 10_000) world.counterReceipts.pur_plan = "B-0417";
    return one;
  }
  const back = (state: "due" | "confirmed", amount: number): Pick<FakePayment, "refunds"> => ({
    refunds: [
      {
        id: "ref_1",
        reason: "price_difference",
        state,
        amount,
        ...(state === "confirmed" ? { confirmedAt: world.intentTime } : {}),
      },
    ],
  });

  test("its price, then what was paid of it online and at the counter; nothing of a refund", async () => {
    collected();
    await open(RECEIPT);
    expect(said("receipt-paid")).toBe(
      "Prix final : 10000 francs CFA. Payé en ligne : 3000 francs CFA. Payé au comptoir : 7000 francs CFA. Reste à payer : 0 franc CFA",
    );
    expect(shown()).toContain("Simulation");
    expect(shown()).toContain("B-0417");
    expect(shown()).not.toContain("Remboursement");
    await press("receipt-payment");
    expect(screen).toHavePathname(`/paiements/${PAYMENT}`);
  });

  test("all of it paid online: nothing is said of the counter", async () => {
    collected(10_000);
    await open(RECEIPT);
    expect(said("receipt-paid")).toBe(
      "Prix final : 10000 francs CFA. Payé en ligne : 10000 francs CFA. Reste à payer : 0 franc CFA",
    );
  });

  test("what comes back, by its refund's own words, and never in what was paid (T41, T45)", async () => {
    collected(10_000, { amount: 14_000, ...back("due", 4_000) });
    await open(RECEIPT);
    expect(said("receipt-refund-0")).toBe("Remboursement à venir · 4000 francs CFA");
    expect(screen.getByTestId("receipt-refund-0-why")).toHaveTextContent(tb("payments.reasons.price_difference"));
    expect(said("receipt-paid")).toContain("Payé en ligne : 10000 francs CFA");
    expect(shown()).not.toContain("économi");
    Object.assign(itsPayment(), back("confirmed", 4_000));
    await readAgain();
    expect(said("receipt-refund-0")).toBe("Remboursement confirmé · 4000 francs CFA");
    expect(screen.queryByTestId("receipt-refund-0-why")).toBeNull();
  });

  test("a decision's refund says why, and what it waits for when the shop was already paid (FQ126)", async () => {
    const refund = { id: "ref_1", reason: "dispute" as const, state: "due" as const, amount: 3_000 };
    collected(3_000, { refunds: [{ ...refund, waits: true }] });
    await open(RECEIPT);
    expect(screen.getByTestId("receipt-refund-0-why")).toHaveTextContent(tb("payments.refund.waits"));
    Object.assign(itsPayment(), { refunds: [refund] });
    await readAgain();
    expect(screen.getByTestId("receipt-refund-0-why")).toHaveTextContent(tb("payments.reasons.dispute"));
  });

  test("nothing of its money until its payment has said that it's simulated (T44)", async () => {
    collected();
    const slow = held();
    reply(`GET /v1/payment-attempts/${PAYMENT}`, slow.reply);
    await open(RECEIPT);
    expect(screen.getByTestId("receipt-loading")).toBeTruthy();
    expect(shown()).not.toContain("F CFA");
    await slow.release();
    await settle();
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
    expect(shown()).toContain("Simulation");
  });

  test("its payment can't be read at all: it says so, and « Réessayer » reads it", async () => {
    collected();
    unread(3);
    await open(RECEIPT);
    await settle(20_000);
    expect(shown()).not.toContain("F CFA");
    await press("receipt-failed-retry");
    await settle();
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  });

  test("opened again: where its refund stood an hour ago isn't said before it's read (T41)", async () => {
    collected(10_000, { amount: 14_000, ...back("due", 4_000) });
    await open(RECEIPT);
    expect(screen.getByTestId("receipt-refund-0")).toBeTruthy();
    await act(() => {
      void testRouter.replace("/moi/reservations");
    });
    await settle();
    Object.assign(itsPayment(), back("confirmed", 4_000));
    const slow = held();
    reply(`GET /v1/payment-attempts/${PAYMENT}`, slow.reply);
    await act(() => {
      void testRouter.push(RECEIPT);
    });
    await settle();
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
    expect(screen.queryByTestId("receipt-refund-0")).toBeNull();
    await slow.release();
    await settle();
    expect(said("receipt-refund-0")).toBe("Remboursement confirmé · 4000 francs CFA");
  });

  test("the partner's fees are beside the price, never in it (T38)", async () => {
    collected(3_000, { fees: 100 });
    await open(RECEIPT);
    expect(said("receipt-paid")).toBe(
      "Prix final : 10000 francs CFA. Payé en ligne : 3000 francs CFA. Payé au comptoir : 7000 francs CFA. " +
        "Frais : 100 francs CFA. Reste à payer : 0 franc CFA",
    );
  });

  test("its payment can't be read again: nothing said of where a refund stands now (T41)", async () => {
    collected(10_000, { amount: 14_000, ...back("due", 4_000) });
    await open(RECEIPT);
    unread(3);
    await readAgain();
    await settle(20_000);
    expect(screen.queryByTestId("receipt-refund-0")).toBeNull();
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
    // It says that something couldn't be read, with the way to read it.
    await press("receipt-stale-retry");
    await settle();
    expect(said("receipt-refund-0")).toBe("Remboursement à venir · 4000 francs CFA");
  });

  test("help is about its payment", async () => {
    collected();
    await open(RECEIPT);
    await press("receipt-help");
    expect(screen).toHavePathname("/assistance/nouveau");
    expect(screen).toHaveSearchParams({ paiement: PAYMENT });
  });

  test("beside a case about its money, the shop can still be reported: the form opens with nothing chosen, the words kept (FQ130)", async () => {
    collected(10_000, { amount: 14_000, ...back("due", 4_000) });
    await open(RECEIPT);
    await press("receipt-help");
    await press("support-problem-other");
    await fireEvent.changeText(screen.getByTestId("support-text"), "Le ventilateur ne tourne plus.");
    await act(() => {
      void testRouter.back();
    });
    paymentCase(itsPayment(), "other");
    await readAgain();
    await press("receipt-help");
    expect(screen).toHavePathname("/assistance/nouveau");
    expect(screen.queryByTestId("support-problem-other")).toBeNull();
    expect(screen.getByTestId("support-text").props.value).toBe("Le ventilateur ne tourne plus.");
    expect(screen.getByTestId("support-send").props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("neither can be read again: « Réessayer » reads the purchase and its payment", async () => {
    collected(10_000, { amount: 14_000, ...back("due", 4_000) });
    await open(RECEIPT);
    // Each is tried three times.
    for (const read of ["GET /v1/purchases/pur_plan", `GET /v1/payment-attempts/${PAYMENT}`])
      reply(read, noAnswer, noAnswer, noAnswer);
    await readAgain();
    await settle(20_000);
    expect(screen.queryByTestId("receipt-refund-0")).toBeNull();
    await press("receipt-stale-retry");
    await settle();
    expect(said("receipt-refund-0")).toBe("Remboursement à venir · 4000 francs CFA");
    expect(screen.queryByTestId("receipt-stale-retry")).toBeNull();
  });

  test("its review reads no payment", async () => {
    collected();
    await open(`${RECEIPT}/avis`);
    expect(sent("GET", "/v1/purchases/pur_plan")).not.toHaveLength(0);
    expect(sent("GET", `/v1/payment-attempts/${PAYMENT}`)).toHaveLength(0);
  });

  test("an ordinary purchase's receipt reads no payment, and has no way to one", async () => {
    const offer = theirOffer(published({ offers_received: 1 }), {});
    Object.assign(reservation(offer), { state: "collected", purchase_id: "pur_other", amount_due_xof: 0 });
    world.handedOver.pur_other = world.intentTime;
    await open("/recu/pur_other");
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
    expect(screen.queryByTestId("receipt-payment")).toBeNull();
    expect(shown()).not.toContain("Simulation");
    expect(world.calls.filter(({ path }) => path.startsWith("/v1/payment-attempts"))).toEqual([]);
    await press("receipt-help");
    expect(screen).toHaveSearchParams({ achat: "pur_other" });
  });
});

test("the phone keeps that a plan made it, and none of its money (T14); without a connection, its code is masked (T13)", async () => {
  sold();
  await open("/moi/reservations");
  const kept = persisted();
  expect(kept).toContain("res_1");
  for (const word of [PAYMENT, "paidOnline", "paid_online", "finalPrice", "final_xof", "cmp_1", "3000", "10000"])
    expect(kept).not.toContain(word);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("reservation-card-res_1-open");
  expect(screen.getByTestId("pickup-masked")).toBeTruthy();
  expect(said("reserve-pay")).toBe("À payer au retrait : 7000 francs CFA");
  expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  expect(screen.queryByTestId("reservation-paid")).toBeNull();
  expect(sent("GET", `/v1/payment-attempts/${PAYMENT}`)).toHaveLength(0);
});
