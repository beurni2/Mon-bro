// Slice 8b (docs/plans/stage-2-app-counter.md): the counter, M16 and M17, over Expo Router's testing
// library and the fake API in tests/fake-api.ts, where each purchase is a reservation's and the code
// the buyer presents is its pickup code:
// - M17 waits for six digits, the shop's receipt number and the tick, then hands over once, under one
//   key (T54); a refused code reads the same whatever the cause and shows no other order (T25);
// - no answer: « Remise non confirmée », and « Vérifier la vente » reads the purchase before any new
//   try, which keeps the key, so the server hands over once (spec §14);
// - a changed amount, a case's hold, one handed over meanwhile: the purchase read again says so;
// - the code typed is in no query, cache, route or log, and goes when the branch changes (T13);
// - any other role reads M03 / Accès refusé and asks the server nothing (T20).
import { onlineManager } from "@tanstack/react-query";
import { formatAmount } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { AccessibilityInfo } from "react-native";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { shownReference, spokenReference } from "../src/ui/reference.ts";
import { ROOM } from "../src/ui/Txt.tsx";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  pissy,
  PICKUP_CODE,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  sent,
  session,
  theirOffer,
  world,
  type FakeReservation,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command's own key, so that « the same key » is one kept, never the only one there is (T54).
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

const BRANCH = "brn_mer_1_1";
const OTHER = "brn_mer_1_2";
const BOARD = `/v1/branches/${BRANCH}/purchases`;
/** A code that isn't the purchase's: made up, nobody's. */
const WRONG = "000027";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, in Gounghin (and Pissy). */
function awa(zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
}

/** Ben's role at the branch he works at first. */
function as(roles: string[], capabilities: string[]) {
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles, capabilities };
}

/** A purchase at one of Awa's branches: a reservation of an offer it made, with its own purchase id. */
function at(branchId: string, purchaseId: string, more: Partial<FakeReservation> = {}) {
  const branch = world.branches.get(branchId)?.ref;
  if (!branch) throw new Error(`no branch ${branchId}`);
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved", branch });
  return reservation(offer, { purchase_id: purchaseId, deadline: "2026-12-09T14:00:00.000Z", ...more });
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url = "/pro/ventes") {
  signIn();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
}

/** The product each purchase here is, as the counter names it (tests/fake-api.ts's reservation). */
const TITLE = "Hisense 43″ Smart TV Wi-Fi";
const PRODUCT_LINE = "43 pouces · Smart TV · Wi-Fi · Neuf · quantité\u00a01";

/** The phone's seconds going by, one at a time, as a countdown reads them. */
async function tick(seconds: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(seconds * 1000);
  });
}

/** A purchase's card in Ventes: named by its reservation. */
const cardOf = (purchaseId: string) =>
  `sale-${String(world.reservations.find((one) => one.purchase_id === purchaseId)?.id)}`;

const redeemed = (purchaseId: string) => sent("POST", `/v1/purchases/${purchaseId}/redeem`);

/** Fills M17 as the cashier would: the code (pasted with spaces), the receipt number, the tick. */
async function fill(code = PICKUP_CODE) {
  await type("handover-code", `${code.slice(0, 2)} ${code.slice(2, 4)} ${code.slice(4)}`);
  await type("handover-receipt", "A-3218");
  await press("handover-ack");
}

test("« Ouvrir cette réservation » opens M17, which waits for six digits, the receipt number and the tick, then hands over once", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const { reference } = at(BRANCH, "pur_ready");
  await open();
  await press(`${cardOf("pur_ready")}-open`);
  expect(screen).toHavePathname("/pro/ventes/remise");
  expect(await screen.findByTestId("handover")).toBeTruthy();
  // The product, then its number, read letter by letter.
  expect(screen.getByTestId("handover-title")).toHaveTextContent(TITLE);
  expect(screen.getByTestId("handover-line")).toHaveTextContent(`${shownReference(reference)} · ${PRODUCT_LINE}`);
  expect(screen.getByTestId("handover-line").props.accessibilityLabel).toBe(
    `${spokenReference(reference)} · ${PRODUCT_LINE}`,
  );
  expect(screen.getByTestId("handover-due-amount")).toHaveTextContent(formatAmount(125_000));
  expect(screen.queryByTestId("handover-paid")).toBeNull();
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByText(tp("counter.handover.ack", { amount: formatAmount(125_000) }))).toBeTruthy();

  // The branch that hands the goods over, right above the button (T20).
  expect(screen.getByTestId("dock-place")).toHaveTextContent("Maison Awa · Gounghin");
  // Held until all three are there, and says so over the button: a press sends nothing.
  const waits = (words: string) => {
    expect(screen.getByTestId("handover-waits")).toHaveTextContent(words);
    expect(screen.getByTestId("handover-confirm").props.accessibilityHint).toBe(words);
  };
  waits("Saisissez le code et le numéro du reçu, puis cochez la case.");
  await press("handover-confirm");
  await type("handover-code", PICKUP_CODE);
  waits("Saisissez le numéro du reçu, puis cochez la case.");
  await press("handover-confirm");
  await type("handover-receipt", "A-3218");
  waits("Cochez la case.");
  await press("handover-confirm");
  expect(redeemed("pur_ready")).toHaveLength(0);

  // A paste « 58 31 04 » is the code 583104.
  await type("handover-code", "58 31 04");
  expect(screen.getByTestId("handover-code").props.value).toBe(PICKUP_CODE);
  await press("handover-ack");
  expect(screen.queryByTestId("handover-waits")).toBeNull();
  // Two presses at once send one handover.
  const button = screen.getByTestId("handover-confirm");
  await act(async () => {
    await Promise.all([fireEvent.press(button), fireEvent.press(button)]);
  });
  await settle();
  expect(redeemed("pur_ready")).toHaveLength(1);
  const [call] = redeemed("pur_ready");
  expect(call?.body).toEqual({
    branch_id: BRANCH,
    code: PICKUP_CODE,
    expected_balance_xof: 125_000,
    counter_receipt_reference: "A-3218",
  });
  expect(call?.key).toMatch(/^[0-9a-f-]{36}$/u);

  // The receipt: « Remise confirmée », the shop's receipt number, money at the counter apart.
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt-title")).toHaveTextContent(tp("counter.receipt.done"));
  expect(screen.getByTestId("handover-receipt-number")).toHaveTextContent(
    tp("counter.receipt.number", { number: "A-3218" }),
  );
  // The shop's number is the title, so the reservation's reference is the first row (F40).
  expect(screen.getByTestId("handover-receipt-reservation")).toHaveTextContent(
    `${tp("counter.receipt.reservation")}${ROOM}${shownReference(reference)}`,
  );
  expect(screen.getByTestId("handover-receipt-counter")).toHaveTextContent(formatAmount(125_000), { exact: false });
  expect(screen.getByTestId("handover-receipt-by")).toHaveTextContent(tp("roles.cashier"), { exact: false });
  expect(screen.queryByTestId("handover-receipt-met")).toBeNull();

  // The code is nowhere: not on screen, in a query, the cache or the route (T13).
  expect(JSON.stringify(screen.toJSON())).not.toContain(PICKUP_CODE);
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((one) => one.queryKey),
    ),
  ).not.toContain(PICKUP_CODE);
  expect(persisted()).not.toContain(PICKUP_CODE);
});

test("a wrong code reads the same whatever its cause, names no other order, and stays to correct (T25)", async () => {
  awa([gounghin, pissy]);
  as(["cashier"], ["confirm_pickups"]);
  const mine = at(BRANCH, "pur_ready");
  // A code that works at another branch is no code here.
  const elsewhere = at(OTHER, "pur_elsewhere");
  world.pickupCodes[elsewhere.id] = WRONG;
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill(WRONG);
  await press("handover-confirm");
  expect(redeemed("pur_ready")).toHaveLength(1);
  expect(screen.getByText(tp("counter.handover.codeRefused"))).toBeTruthy();
  // Said at its field, and nothing else is asked for again.
  expect(screen.queryByTestId("handover-waits")).toBeNull();
  expect(screen.getByTestId("handover-code").props.value).toBe(WRONG);
  expect(JSON.stringify(screen.toJSON())).not.toContain(elsewhere.reference);
  expect(screen.getByText(tp("counter.handover.ack", { amount: formatAmount(125_000) }))).toBeTruthy();
  // Corrected, it hands over.
  await type("handover-code", PICKUP_CODE);
  expect(screen.queryByText(tp("counter.handover.codeRefused"))).toBeNull();
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(mine.state).toBe("collected");
});

test("no answer: « Remise non confirmée », « Vérifier la vente » reads first, and the next try keeps its key", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, () => Promise.reject(new TypeError("Network request failed")));
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-unconfirmed")).toBeTruthy();
  expect(screen.getByText(tp("counter.unconfirmed.lead"))).toBeTruthy();
  expect(screen.getByTestId("handover-confirm-held").props.accessibilityState).toMatchObject({ disabled: true });
  const reads = sent("GET", `${BOARD}/pur_ready`).length;
  await press("handover-check");
  expect(sent("GET", `${BOARD}/pur_ready`)).toHaveLength(reads + 1);
  // Still to hand over: the form back, as it was, and the same key for the same handover.
  expect(await screen.findByTestId("handover")).toBeTruthy();
  expect(screen.getByTestId("handover-code").props.value).toBe(PICKUP_CODE);
  await press("handover-confirm");
  const [first, second] = redeemed("pur_ready");
  expect(second?.key).toBe(first?.key);
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
});

test("handed over but the answer lost: « Vérifier la vente » shows the recorded receipt, and nothing more is sent", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-unconfirmed")).toBeTruthy();
  await press("handover-check");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt-title")).toHaveTextContent(tp("counter.receipt.already"));
  expect(screen.getByTestId("handover-receipt-met")).toHaveTextContent(tp("counter.receipt.noneNew"), { exact: false });
  expect(redeemed("pur_ready")).toHaveLength(1);
  expect(world.redemptions).toEqual(["pur_ready"]);
});

/** What a screen reader was told since the last look, without its marks. */
const told = () => {
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const words = heard.mock.calls.map(([text]) => text);
  heard.mockClear();
  return words;
};

test("the page that takes the form's place is said to a screen reader: confirmed, not confirmed, checked, then recorded (ux §22)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  told();
  // No answer, twice: said each time, and the check that finds it still to hand over says the form is back.
  reply(`POST /v1/purchases/pur_ready/redeem`, () => Promise.reject(new TypeError("Network request failed")));
  await press("handover-confirm");
  expect(told()).toEqual([tp("counter.unconfirmed.lead")]);
  await press("handover-check");
  expect(told()).toEqual([tp("counter.handover.title")]);
  reply(`POST /v1/purchases/pur_ready/redeem`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("handover-confirm");
  expect(told()).toEqual([tp("counter.unconfirmed.lead")]);
  // The check itself unanswered: said again, for the press.
  reply(`GET ${BOARD}/pur_ready`, () => Promise.reject(new TypeError("Network request failed")));
  await press("handover-check");
  expect(told()).toEqual([tp("counter.unconfirmed.lead")]);
  await press("handover-check");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(told()).toEqual([tp("counter.receipt.already")]);
});

test("« Remise confirmée » is said once, and so is a sale a case stopped as it was handed over (ux §22)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  const held = at(BRANCH, "pur_held");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  told();
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  await tick(5);
  expect(told()).toEqual([tp("counter.receipt.done")]);
  await act(() => {
    navigation.replace("/pro/ventes/remise?id=pur_held");
  });
  await settle();
  await fill(world.pickupCodes[held.id] ?? PICKUP_CODE);
  held.on_hold = true;
  told();
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-suspended")).toBeTruthy();
  expect(told()).toEqual([tp("counter.suspended.title")]);
});

const noAnswer = () => Promise.reject(new TypeError("Network request failed"));

test("a try with no answer, then a check that finds the sale past its time or gone: what's shown is what's said (ux §22)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  const other = at(BRANCH, "pur_other");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, noAnswer);
  await press("handover-confirm");
  told();
  // Past its time meanwhile: M12 opens, and nobody hears that the form is back.
  one.deadline = "2026-12-09T07:00:00.000Z";
  await press("handover-check");
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(told()).not.toContain(tp("counter.handover.title"));
  await act(() => {
    navigation.replace("/pro/ventes/remise?id=pur_other");
  });
  await settle();
  await fill(world.pickupCodes[other.id] ?? PICKUP_CODE);
  reply(`POST /v1/purchases/pur_other/redeem`, noAnswer);
  await press("handover-confirm");
  told();
  reply(`GET ${BOARD}/pur_other`, refusal(404, "NOT_FOUND"));
  await press("handover-check");
  expect(screen.getByText(tp("counter.missing.title"))).toBeTruthy();
  expect(told()).toEqual([tp("counter.missing.title")]);
});

test("a handover answered while another tab is in front is said back on its page, not over the other (ux §22)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  let answer: () => void = () => undefined;
  const waiting = new Promise<void>((resolve) => {
    answer = resolve;
  });
  reply(`POST /v1/purchases/pur_ready/redeem`, async (next) => {
    await waiting;
    return next();
  });
  await press("handover-confirm");
  await act(() => {
    navigation.navigate("/pro/accueil");
  });
  await settle();
  told();
  await act(async () => {
    answer();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(told()).not.toContain(tp("counter.receipt.done"));
  await act(() => {
    navigation.navigate("/pro/ventes/remise?id=pur_ready");
  });
  await settle();
  expect(screen.getByTestId("handover-receipt")).toBeTruthy();
  expect(told()).toContain(tp("counter.receipt.done"));
});

test("a changed amount ticked again after a check says nothing twice (ux §22)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, noAnswer);
  await press("handover-confirm");
  told();
  await press("handover-check");
  expect(told()).toEqual([tp("counter.handover.title")]);
  await act(async () => {
    queryClient.setQueryData<{ data: { amountDue: number } }>(
      keys.branch(BRANCH, "purchase", "pur_ready"),
      (kept) => kept && { ...kept, data: { ...kept.data, amountDue: 90_000 } },
    );
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(told()).toEqual([tp("counter.handover.balanceChanged")]);
  await press("handover-ack");
  expect(told()).toEqual([]);
});

test("a sale opened by someone who no longer works at the shop: nothing of the shop stays on the phone (T7, T20)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open();
  expect(persisted()).toContain(one.reference);
  world.pro.branches = [];
  reply(`GET ${BOARD}/pur_ready`, refusal(404, "NOT_FOUND"));
  await press(`${cardOf("pur_ready")}-open`);
  await tick(30);
  expect(persisted()).not.toContain(one.reference);
});

test("offline, the counter's form says why its button waits, in words on the page (T52)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  await fill();
  expect(screen.queryByText(tp("stopped.offlineReason"))).toBeNull();
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("handover-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.queryByText(tp("stopped.offlineReason"))).toBeNull();
});

test("a changed amount reads the purchase again and clears the tick; a case's hold shows Remise suspendue", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  one.amount_due_xof = 120_000;
  await press("handover-confirm");
  expect(screen.getByText(tp("counter.handover.balanceChanged"))).toBeTruthy();
  expect(screen.getByTestId("handover-due-amount")).toHaveTextContent(formatAmount(120_000));
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("handover-code").props.value).toBe("");

  await type("handover-code", PICKUP_CODE);
  await press("handover-ack");
  one.on_hold = true;
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-suspended")).toBeTruthy();
  expect(screen.getByText(tp("reservations.held"))).toBeTruthy();
  expect(one.state).toBe("reserved");
});

test("one handed over meanwhile answers with its recorded receipt (STATE_CONFLICT)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  one.state = "collected";
  world.handedOver.pur_ready = "2026-12-09T07:55:00.000Z";
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt-title")).toHaveTextContent(tp("counter.receipt.already"));
  expect(screen.getByTestId("handover-receipt-met")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt-at")).toHaveTextContent(/9\sdécembre à 07:55/);
});

test("another branch chosen starts the counter afresh: nothing typed carries over (T13)", async () => {
  awa([gounghin, pissy]);
  as(["owner"], ["confirm_pickups", "manage_branches"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await type("handover-code", PICKUP_CODE);
  await type("handover-receipt", "A-3218");
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId(`switch-branch-${OTHER}`));
  await press("switch-open");
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/remise", params: { id: "pur_ready" } });
  });
  await settle();
  // Another branch's purchase reads as missing (T7), and the code typed is gone.
  expect(await screen.findByTestId("handover-missing")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain(PICKUP_CODE);
  // Back at the first branch, its M17 starts afresh: nothing typed for it before carries over.
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId(`switch-branch-${BRANCH}`));
  await press("switch-open");
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/remise", params: { id: "pur_ready" } });
  });
  await settle();
  expect(await screen.findByTestId("handover")).toBeTruthy();
  expect(screen.getByTestId("handover-code").props.value).toBe("");
  expect(screen.getByTestId("handover-receipt").props.value).toBe("");
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(redeemed("pur_ready")).toHaveLength(0);
});

test("any other role reads M03 / Accès refusé and asks the server nothing (T20)", async () => {
  awa();
  as(["sales_clerk"], ["answer_requests"]);
  at(BRANCH, "pur_ready");
  await open();
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/remise", params: { id: "pur_ready" } });
  });
  await settle();
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/purchases"))).toHaveLength(0);
});

test("the tick acknowledges one amount: read again at another, it reads unticked, and nothing goes at an amount nobody ticked", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: true });
  // Read again from anywhere (the app back in front, a reconnection) at another amount.
  one.amount_due_xof = 130_000;
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "purchase", "pur_ready") });
  });
  await settle();
  expect(screen.getByTestId("handover-due-amount")).toHaveTextContent(formatAmount(130_000));
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByText(tp("counter.handover.balanceChanged"))).toBeTruthy();
  expect(screen.getByTestId("handover-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await press("handover-confirm");
  expect(redeemed("pur_ready")).toHaveLength(0);
  // Ticked again, at the amount now shown: that amount goes.
  await press("handover-ack");
  await press("handover-confirm");
  expect(
    redeemed("pur_ready").map((call) => (call.body as { expected_balance_xof: number }).expected_balance_xof),
  ).toEqual([130_000]);
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
});

test("« Vérifier la vente » at another amount brings the form back unticked", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, () => Promise.reject(new TypeError("Network request failed")));
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-unconfirmed")).toBeTruthy();
  one.amount_due_xof = 130_000;
  await press("handover-check");
  expect(await screen.findByTestId("handover")).toBeTruthy();
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByText(tp("counter.handover.balanceChanged"))).toBeTruthy();
  expect(redeemed("pur_ready")).toHaveLength(1);
});

test("a handover on its way waits for its answer, even past the deadline by the phone's reckoning (T1)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  // Five seconds before its deadline by the server's time.
  at(BRANCH, "pur_ready", { deadline: "2026-12-09T08:00:05.000Z" });
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  const slow = held();
  reply(`POST /v1/purchases/pur_ready/redeem`, slow.reply);
  await press("handover-confirm");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  // The deadline has passed on the phone's clock: the page still waits for the server's word.
  expect(screen).toHavePathname("/pro/ventes/remise");
  expect(screen.getByTestId("handover")).toBeTruthy();
  await slow.release();
  await settle();
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt-title")).toHaveTextContent(tp("counter.receipt.done"));
});

test("another tab chosen forgets the code and the tick (T13); the receipt number stays", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  await act(() => {
    navigation.navigate("/pro/boutique");
  });
  await settle();
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/remise", params: { id: "pur_ready" } });
  });
  await settle();
  // The same page, kept by Ventes' stack (its receipt number is still there), without the code.
  expect(await screen.findByTestId("handover")).toBeTruthy();
  expect(screen.getByTestId("handover-receipt").props.value).toBe("A-3218");
  expect(screen.getByTestId("handover-code").props.value).toBe("");
  expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: false });
  expect(JSON.stringify(screen.toJSON())).not.toContain(PICKUP_CODE);
});

test("too many tries: the wait counts down and holds the form, then the same code goes under the same key (F43, T54)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  say.mockClear();
  await press("handover-confirm");
  expect(screen.getByTestId("handover-notice")).toHaveTextContent(/^Trop d’essais pour cette remise\. .* 00:42\.$/u);
  expect(screen.getByTestId("handover-code").props.value).toBe("");
  // Until the server's wait has ended, no code can be typed and nothing goes.
  expect(screen.getByTestId("handover-code").props.editable).toBe(false);
  await tick(10);
  expect(screen.getByTestId("handover-notice")).toHaveTextContent(/ 00:32\.$/u);
  // A screen reader hears why the form waits, once: never each second.
  expect(say.mock.calls.map(([words]) => words)).toEqual([expect.stringMatching(/^Trop d’essais.* 00:42\.$/u)]);
  await press("handover-confirm");
  expect(redeemed("pur_ready")).toHaveLength(1);
  await tick(33);
  expect(screen.queryByTestId("handover-notice")).toBeNull();
  expect(screen.getByTestId("handover-code").props.editable).toBe(true);
  // The receipt number and the tick stayed.
  expect(screen.getByTestId("handover-receipt").props.value).toBe("A-3218");
  await type("handover-code", PICKUP_CODE);
  await press("handover-confirm");
  const [first, second] = redeemed("pur_ready");
  expect(second?.key).toBe(first?.key);
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
});

test("too many tries with no wait given: said, and nothing is held", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, refusal(429, "RATE_LIMITED"));
  await press("handover-confirm");
  expect(screen.getByTestId("handover-notice")).toHaveTextContent(/Trop d’essais pour cette remise/u);
  expect(screen.getByTestId("handover-code").props.editable).toBe(true);
  await type("handover-code", PICKUP_CODE);
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-receipt")).toBeTruthy();
});

test("a receipt number refused marks its field and keeps the code", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, refusal(422, "INVALID_REQUEST", { param: "counter_receipt_reference" }));
  await press("handover-confirm");
  expect(screen.getByText(tp("counter.handover.receiptInvalid"))).toBeTruthy();
  expect(screen.getByTestId("handover-code").props.value).toBe(PICKUP_CODE);
});

test("a role that lost confirm_pickups meanwhile reads M03 / Accès refusé (T20)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  as(["sales_clerk"], ["answer_requests"]);
  await press("handover-confirm");
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain(PICKUP_CODE);
});

test("one gone from the branch reads « Réservation introuvable » (T7)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  reply(`POST /v1/purchases/pur_ready/redeem`, refusal(404, "NOT_FOUND"));
  reply(`GET ${BOARD}/pur_ready`, refusal(404, "NOT_FOUND"));
  await press("handover-confirm");
  expect(await screen.findByTestId("handover-missing")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain(PICKUP_CODE);
});

test("one past its deadline when confirmed (STATE_CONFLICT) shows its reservation released", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const one = at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  await fill();
  one.state = "expired";
  await press("handover-confirm");
  await settle();
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(one.state).toBe("expired");
});

test("a failed read holds the form back: nothing acts on a copy that may be out of date", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  at(BRANCH, "pur_ready");
  await open(`/pro/ventes/remise?id=pur_ready`);
  expect(await screen.findByTestId("handover")).toBeTruthy();
  reply(`GET ${BOARD}/pur_ready`, refusal(500, "INTERNAL"));
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "purchase", "pur_ready") });
  });
  await settle();
  expect(screen.queryByTestId("handover")).toBeNull();
  expect(screen.getByTestId("handover-waiting")).toBeTruthy();
});
