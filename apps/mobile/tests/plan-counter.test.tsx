// A plan's purchase at the shop's counter (Stage 6, slice 9; ux §16; spec §13, §14; docs/plans/stage-6-app-counter.md),
// over Expo Router's testing library and the fake API (tests/fake-api.ts):
// - M16 and M17: what was paid online beside what's left to collect, 0 F CFA included; its last day passed, it can still
//   be handed over (FQ135), and never leaves the board or M12 by itself;
// - « Je ne peux pas fournir ce produit » (F12, FQ140) for whoever publishes plans: what goes back is said first, why is
//   asked, one press ends it once (T54), and nothing says « remboursé » (T34);
// - whoever publishes plans without the counter reads those a plan made and no other, with no code to type (T20);
// - what's left to hand over of one plan, from its own page;
// - why a sale is over only as far as the answer says it (T9); no buyer anywhere; nothing typed is kept (T13).
import { formatAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  PICKUP_CODE,
  pissy,
  planned,
  pressBack,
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

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const PLAN = "cmp_1";
/** Before the plan's last day; the server's clock is 9 December at 08:00. */
const LAST = "2026-12-10T18:00:00.000Z";
const PASSED = "2026-12-08T18:00:00.000Z";
const BOARD = `/v1/branches/${BRANCH}/purchases`;
const SALE = `${BOARD}/pur_plan`;
const REDEEM = "/v1/purchases/pur_plan/redeem";
const CANNOT = `${SALE}/not-supplied`;

function as(roles: string[], capabilities: string[]) {
  const own = world.pro.branches[0];
  if (!own) throw new Error("no branch");
  world.pro.branches[0] = { ...own, roles, capabilities };
}
const cashier = () => {
  as(["cashier"], ["confirm_pickups"]);
};
const manager = () => {
  as(["manager"], ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"]);
};
const owner = () => {
  as(["owner"], ["confirm_pickups", "publish_offers", "adjust_stock", "answer_requests"]);
};

/** One no plan made. */
const ORDINARY = { total_xof: 125_000, amount_due_xof: 125_000, campaign: undefined };
/** One a plan made at Awa's branch: sold at 10 000, 3 000 of it paid online. */
function sale(more: Partial<FakeReservation> = {}, purchaseId = "pur_plan") {
  const branch = world.branches.get(BRANCH)?.ref;
  if (!branch) throw new Error("no branch");
  const offer = theirOffer(published({ offers_received: 1, state: "reserved" }), { state: "reserved", branch });
  return reservation(offer, { purchase_id: purchaseId, deadline: LAST, ...planned(10_000, 3_000), ...more });
}

const settle = (ms = 500) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const shown = () => plain(JSON.stringify(screen.toJSON()));
const says = (words: string) => shown().split(plain(words)).length - 1;
const noAnswer = new TypeError("Network request failed");

beforeEach(() => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
});

describe("Handing it over", () => {
  test("what was paid online is beside what's left to collect, and the final price they make", async () => {
    cashier();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover")).toBeTruthy();
    expect(screen.getByTestId("handover-due")).toHaveTextContent(formatAmount(7_000), { exact: false });
    expect(screen.getByTestId("handover-paid-online")).toHaveTextContent(formatAmount(3_000), { exact: false });
    expect(screen.getByTestId("handover-final")).toHaveTextContent(formatAmount(10_000), { exact: false });
    expect(screen.queryByTestId("handover-late")).toBeNull();
    // A cashier hands over; whether the shop can supply is for whoever publishes (FQ140).
    expect(screen.queryByTestId("handover-cannot")).toBeNull();
    await type("handover-code", PICKUP_CODE);
    await type("handover-receipt", "A-3218");
    await press("handover-ack");
    await press("handover-confirm");
    expect(sent("POST", REDEEM).map((call) => call.body)).toEqual([
      { branch_id: BRANCH, code: PICKUP_CODE, expected_balance_xof: 7_000, counter_receipt_reference: "A-3218" },
    ]);
    expect(screen.getByTestId("handover-receipt-counter")).toHaveTextContent(formatAmount(7_000), { exact: false });
    expect(screen.getByTestId("handover-receipt-online")).toHaveTextContent(formatAmount(3_000), { exact: false });
  });

  test("paid in full: 0 F CFA is said, no receipt number is asked, and the tick says there's nothing to collect", async () => {
    cashier();
    sale(planned(10_000, 10_000));
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover-due")).toHaveTextContent(formatAmount(0), { exact: false });
    expect(screen.queryByTestId("handover-receipt")).toBeNull();
    expect(says(tp("counter.handover.ackNothing"))).toBeGreaterThan(0);
    await type("handover-code", PICKUP_CODE);
    await press("handover-ack");
    await press("handover-confirm");
    expect(sent("POST", REDEEM).map((call) => call.body)).toEqual([
      { branch_id: BRANCH, code: PICKUP_CODE, expected_balance_xof: 0 },
    ]);
    expect(screen.getByTestId("handover-receipt-counter")).toHaveTextContent(formatAmount(0), { exact: false });
  });

  test("its last day passed: it stays on the board, says so, and is handed over all the same (FQ135)", async () => {
    cashier();
    sale({ deadline: PASSED });
    // An ordinary reservation of the same day has left it.
    sale({ ...ORDINARY, deadline: PASSED }, "pur_reserved");
    await open("/pro/ventes");
    expect(screen.queryByTestId("counter-card-pur_reserved")).toBeNull();
    expect(screen.getByTestId("counter-card-pur_plan-time")).toHaveTextContent(/^Dernier jour passé le 8\sdécembre/u);
    await press("counter-card-pur_plan-open");
    expect(screen.getByTestId("handover-late")).toHaveTextContent(tp("counter.handover.late"), { exact: false });
    await type("handover-code", PICKUP_CODE);
    await type("handover-receipt", "A-3219");
    await press("handover-ack");
    await press("handover-confirm");
    expect(sent("POST", REDEEM)).toHaveLength(1);
    expect(screen.getByTestId("handover-receipt-counter")).toBeTruthy();
  });

  test("it passes while the page is open: the form stays, with what was typed", async () => {
    cashier();
    sale({ deadline: "2026-12-09T08:01:00.000Z" });
    world.intentTime = "2026-12-09T08:00:00.000Z";
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.queryByTestId("handover-late")).toBeNull();
    await type("handover-code", PICKUP_CODE);
    for (let passed = 0; passed < 61; passed += 1) await settle(1_000);
    expect(screen.getByTestId("handover-late")).toBeTruthy();
    expect(screen.getByTestId("handover-code").props.value).toBe(PICKUP_CODE);
  });
});

describe("« Je ne peux pas fournir ce produit »", () => {
  test("what goes back is said first, why is asked, and one press ends it (F12)", async () => {
    owner();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-cannot");
    expect(screen).toHavePathname("/pro/ventes/impossible");
    expect(screen.getByTestId("cannot-back")).toHaveTextContent(plain(`${formatAmount(3_000)} reviennent au client`), {
      exact: false,
      normalizer: plain,
    });
    expect(screen.getByTestId("cannot-confirm")).toBeDisabled();
    await type("cannot-reason", "   ");
    expect(screen.getByTestId("cannot-confirm")).toBeDisabled();
    await type("cannot-reason", " La pièce est arrivée cassée. ");
    await press("cannot-confirm");
    expect(sent("POST", CANNOT).map((call) => call.body)).toEqual([{ reason: "La pièce est arrivée cassée." }]);
    // Its sale is over: why, in the shop's words, and never a refund called done (T34).
    expect(screen).toHavePathname("/pro/ventes/remise");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    expect(screen.getByTestId("handover-over-why")).toHaveTextContent(plain("Vous n’avez pas pu fournir ce produit."), {
      exact: false,
      normalizer: plain,
    });
    expect(shown().toLowerCase()).not.toContain("remboursé");
    expect(screen.queryByTestId("handover-code")).toBeNull();
    // A broken piece is still counted: its stock is a step away.
    expect(screen.getByTestId("handover-over-stock")).toBeTruthy();
    await press("handover-back");
    expect(screen).toHavePathname("/pro/ventes");
    expect(screen.queryByTestId("counter-card-pur_plan")).toBeNull();
  });

  test("its answer lost but the sale ended: it's read again at once, and says so", async () => {
    owner();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-ack");
    await press("handover-cannot");
    await type("cannot-reason", "Cassé");
    reply(`POST ${CANNOT}`, (next) => {
      next();
      return Promise.reject(noAnswer);
    });
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await press("cannot-confirm");
    expect(sent("POST", CANNOT)).toHaveLength(1);
    expect(screen).toHavePathname("/pro/ventes/remise");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    // Nothing says that an amount changed, though one was ticked before.
    expect(said.mock.calls.map(([words]) => words)).not.toContain(tp("counter.handover.balanceChanged"));
  });

  test("ended after that read: « Garder cette vente » reads it again, and never asks for its money", async () => {
    owner();
    const one = sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-cannot");
    await type("cannot-reason", "Cassé");
    reply(`POST ${CANNOT}`, noAnswer);
    await press("cannot-confirm");
    expect(screen.getByTestId("cannot-notice")).toBeTruthy();
    Object.assign(one, { state: "resolved", campaign: { ...one.campaign, ended_because: "not_supplied" } });
    await press("cannot-keep");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    expect(screen.queryByTestId("handover-due")).toBeNull();
  });

  test("neither the try nor the read after it answered: what was typed stays, and it goes again", async () => {
    owner();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-cannot");
    await type("cannot-reason", "Cassé");
    reply(`POST ${CANNOT}`, noAnswer);
    reply(`GET ${SALE}`, noAnswer);
    await press("cannot-confirm");
    expect(sent("GET", SALE).length).toBeGreaterThan(1);
    expect(screen.getByTestId("cannot-notice")).toHaveTextContent(plain(tp("counter.cannot.unknown")), {
      exact: false,
      normalizer: plain,
    });
    expect(screen.getByTestId("cannot-reason").props.value).toBe("Cassé");
    await press("cannot-confirm");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
  });

  test("ended elsewhere while the handover is open: it says so, not that its amount changed", async () => {
    owner();
    const one = sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-ack");
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    Object.assign(one, { state: "resolved", campaign: { ...one.campaign, ended_because: "not_supplied" } });
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "purchase", "pur_plan"), exact: true });
    });
    await settle();
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    expect(said.mock.calls.map(([words]) => words)).not.toContain(tp("counter.handover.balanceChanged"));
  });

  test("a handover unanswered, then a check that finds it over: « Vente terminée » is said (ux §22)", async () => {
    cashier();
    const one = sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await type("handover-code", PICKUP_CODE);
    await type("handover-receipt", "A-3218");
    await press("handover-ack");
    reply(`POST ${REDEEM}`, noAnswer);
    await press("handover-confirm");
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    Object.assign(one, { state: "resolved", campaign: { ...one.campaign, ended_because: "not_supplied" } });
    await press("handover-check");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    expect(said.mock.calls.map(([words]) => words)).toEqual([tp("counter.over.title")]);
  });

  test("while it's on its way, Back waits for its answer", async () => {
    owner();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-cannot");
    await type("cannot-reason", "Cassé");
    const wait = held();
    reply(`POST ${CANNOT}`, wait.reply);
    await press("cannot-confirm");
    expect(await pressBack()).toBe(true);
    expect(screen).toHavePathname("/pro/ventes/impossible");
    await wait.release();
    await settle();
    expect(screen.getByTestId("handover-over")).toBeTruthy();
  });

  test("a lost answer goes again under the same key, and ends it once (T54)", async () => {
    owner();
    sale();
    await open("/pro/ventes/impossible?id=pur_plan");
    await type("cannot-reason", "Cassé");
    reply(`POST ${CANNOT}`, noAnswer);
    await press("cannot-confirm");
    expect(screen.getByTestId("cannot-notice")).toHaveTextContent(tp("counter.cannot.unknown"), { exact: false });
    await press("cannot-confirm");
    const calls = sent("POST", CANNOT);
    expect(calls).toHaveLength(2);
    expect(new Set(calls.map((call) => call.key)).size).toBe(1);
    expect(screen.getByTestId("handover-over")).toBeTruthy();
  });

  test("two presses in a row send it once, and nothing goes offline", async () => {
    owner();
    sale();
    await open("/pro/ventes/impossible?id=pur_plan");
    await type("cannot-reason", "Cassé");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(screen.getByTestId("cannot-confirm")).toBeDisabled();
    expect(screen.getByTestId("cannot-offline")).toHaveTextContent(tp("stopped.offlineReason"));
    await act(() => {
      onlineManager.setOnline(true);
    });
    const wait = held();
    reply(`POST ${CANNOT}`, wait.reply);
    await fireEvent.press(screen.getByTestId("cannot-confirm"));
    await fireEvent.press(screen.getByTestId("cannot-confirm"));
    await settle();
    expect(sent("POST", CANNOT)).toHaveLength(1);
    expect(screen.getByTestId("cannot-keep")).toBeDisabled();
    await wait.release();
    await settle();
    expect(screen.getByTestId("handover-over")).toBeTruthy();
  });

  test("handed over meanwhile: nothing is stopped, and its receipt says so", async () => {
    owner();
    const one = sale();
    await open("/pro/ventes/impossible?id=pur_plan");
    await type("cannot-reason", "Cassé");
    one.state = "collected";
    world.handedOver.pur_plan = world.intentTime;
    await press("cannot-confirm");
    expect(screen).toHavePathname("/pro/ventes/remise");
    expect(screen.getByTestId("handover-receipt-counter")).toBeTruthy();
    expect(screen.queryByTestId("handover-over")).toBeNull();
  });

  test("« Garder cette vente » sends nothing and goes back to it", async () => {
    owner();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await press("handover-cannot");
    await type("cannot-reason", "Cassé");
    await press("cannot-keep");
    expect(screen).toHavePathname("/pro/ventes/remise");
    expect(sent("POST", CANNOT)).toHaveLength(0);
    // What was typed stayed on that page.
    await press("handover-cannot");
    expect(screen.getByTestId("cannot-reason").props.value).toBe("");
    expect(persisted()).not.toContain("Cassé");
  });

  test("a reservation no plan made has no such way, and its link opens the handover (T7)", async () => {
    owner();
    sale(ORDINARY);
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover")).toBeTruthy();
    expect(screen.queryByTestId("handover-final")).toBeNull();
    expect(screen.queryByTestId("handover-cannot")).toBeNull();
    await act(() => {
      void testRouter.push("/pro/ventes/impossible?id=pur_plan");
    });
    await settle();
    expect(screen.getByTestId("handover")).toBeTruthy();
    expect(screen.queryByTestId("cannot-supply")).toBeNull();
  });

  test("too many tries: the wait the server gave, and the reason stays", async () => {
    owner();
    sale();
    await open("/pro/ventes/impossible?id=pur_plan");
    await type("cannot-reason", "Cassé");
    reply(`POST ${CANNOT}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 120 }));
    await press("cannot-confirm");
    expect(screen.getByTestId("cannot-notice")).toHaveTextContent("02:00", { exact: false });
    expect(screen.getByTestId("cannot-reason").props.value).toBe("Cassé");
  });

  test("a cashier's link to it asks the server nothing (T20)", async () => {
    cashier();
    sale();
    await open("/pro/ventes/impossible?id=pur_plan");
    expect(screen.getByTestId("denied-sales")).toBeTruthy();
    expect(sent("GET", SALE)).toHaveLength(0);
  });
});

describe("Whoever publishes plans, without the counter", () => {
  test("reads one a plan made, types no code, and may say it can't be supplied (T20, FQ140)", async () => {
    manager();
    sale({ deadline: PASSED });
    await open("/pro/offres/retrait?id=pur_plan");
    expect(screen.getByTestId("handover-to-read")).toBeTruthy();
    expect(screen.queryByTestId("handover-code")).toBeNull();
    expect(screen.queryByTestId("handover-confirm")).toBeNull();
    expect(screen.getByTestId("handover-order-final")).toHaveTextContent(formatAmount(10_000), { exact: false });
    expect(screen.getByTestId("handover-order-online")).toHaveTextContent(formatAmount(3_000), { exact: false });
    expect(screen.getByTestId("handover-late")).toBeTruthy();
    await press("handover-cannot");
    expect(screen).toHavePathname("/pro/offres/impossible");
    await type("cannot-reason", "Perdu");
    await press("cannot-confirm");
    expect(screen).toHavePathname("/pro/offres/retrait");
    expect(screen.getByTestId("handover-over")).toBeTruthy();
    expect(screen.getByTestId("handover-over-stock")).toBeTruthy();
    await press("handover-back");
    expect(screen).toHavePathname("/pro/offres/retraits");
  });

  test("another purchase of the branch is missing to them, like one that never was (T7)", async () => {
    manager();
    sale(ORDINARY);
    await open("/pro/offres/retrait?id=pur_plan");
    expect(screen.getByTestId("handover-missing")).toBeTruthy();
    expect(shown()).not.toContain("Hisense");
  });

  test("the counter taken from them while the page is open: an ordinary sale is as if it weren't there, a plan's to read", async () => {
    for (const [more, page] of [
      [ORDINARY, "handover-missing"],
      [{}, "handover-to-read"],
    ] as const) {
      world.reservations.length = 0;
      owner();
      sale(more);
      await open("/pro/ventes/remise?id=pur_plan");
      expect(screen.getByTestId("handover")).toBeTruthy();
      manager();
      await act(async () => {
        await queryClient.refetchQueries({ queryKey: keys.pro(), exact: true });
      });
      await settle();
      expect(screen.getByTestId(page)).toBeTruthy();
      expect(screen.queryByTestId("handover-code")).toBeNull();
      await screen.unmount();
      queryClient.clear();
    }
  });

  test("the context read again takes nothing from under them", async () => {
    manager();
    sale();
    await open("/pro/offres/impossible?id=pur_plan");
    await type("cannot-reason", "Cassé");
    const before = sent("GET", SALE).length;
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.pro(), exact: true });
    });
    expect(screen.getByTestId("cannot-supply")).toBeTruthy();
    expect(sent("GET", SALE)).toHaveLength(before);
  });

  test("held by a case: nothing is handed over, and it can still be ended", async () => {
    owner();
    sale({ on_hold: true });
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover-suspended")).toBeTruthy();
    expect(screen.getByTestId("handover-cannot")).toBeTruthy();
  });
});

describe("What's left to hand over of one plan", () => {
  test("its own purchases alone, to hand over then held, from the server's filter", async () => {
    manager();
    sale();
    sale({ on_hold: true }, "pur_held");
    sale({ state: "collected" }, "pur_done");
    sale(planned(12_000, 12_000, { campaign_id: "cmp_2" }), "pur_other");
    await open(`/pro/offres/retraits?id=${PLAN}`);
    expect(screen.getByTestId("plan-sales")).toBeTruthy();
    expect(sent("GET", BOARD).every((call) => call.query.includes(`campaign_id=${PLAN}`))).toBe(true);
    const order = [...shown().matchAll(/counter-card-(pur_\w+)-open/gu)].map(([, id]) => id);
    expect([...new Set(order)]).toEqual(["pur_plan", "pur_held"]);
    await press("counter-card-pur_plan-open");
    expect(screen).toHavePathname("/pro/offres/retrait");
    await press("handover-back");
    expect(screen).toHavePathname("/pro/offres/retraits");
  });

  test("one handed over isn't listed any more on the way back", async () => {
    owner();
    sale();
    sale({}, "pur_next");
    await open(`/pro/offres/retraits?id=${PLAN}`);
    await press("counter-card-pur_plan-open");
    await type("handover-code", PICKUP_CODE);
    await type("handover-receipt", "A-3220");
    await press("handover-ack");
    const wait = held();
    reply(`POST ${REDEEM}`, wait.reply);
    await press("handover-confirm");
    // While it's on its way, nothing offers to end the same sale.
    expect(screen.queryByTestId("handover-cannot")).toBeNull();
    await wait.release();
    await settle();
    await press("handover-back");
    expect(screen.getByTestId("counter-card-pur_next")).toBeTruthy();
    expect(screen.queryByTestId("counter-card-pur_plan")).toBeNull();
  });

  test("another shop chosen: its own page of plans, and nothing asked of it about this one (T7)", async () => {
    owner();
    sale();
    const own = world.pro.branches[0];
    const other = world.pro.branches[1];
    if (!own || !other) throw new Error("two branches");
    world.pro.branches[1] = { ...other, roles: own.roles, capabilities: own.capabilities };
    await open(`/pro/offres/retraits?id=${PLAN}`);
    expect(screen.getByTestId("plan-sales")).toBeTruthy();
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    await fireEvent.press(screen.getByTestId("tab-offres"));
    await settle();
    expect(screen.queryByTestId("plan-sales")).toBeNull();
    expect(
      sent("GET", "/v1/branches/brn_mer_1_2/purchases").filter((call) => call.query.includes("campaign_id")),
    ).toEqual([]);
  });

  test("none left says so; without an answer, « Réessayer » asks again", async () => {
    manager();
    reply(`GET ${BOARD}`, noAnswer);
    reply(`GET ${BOARD}`, noAnswer);
    reply(`GET ${BOARD}`, noAnswer);
    await open(`/pro/offres/retraits?id=${PLAN}`);
    await settle(10_000);
    expect(screen.getByTestId("plan-sales-waiting")).toBeTruthy();
    await press("pro-retry");
    expect(screen.getByTestId("plan-sales-none")).toHaveTextContent(tp("counter.none.ready"));
  });

  test("a stock clerk's link asks nothing (T20)", async () => {
    as(["stock_clerk"], ["adjust_stock"]);
    sale();
    await open(`/pro/offres/retraits?id=${PLAN}`);
    expect(screen.queryByTestId("plan-sales")).toBeNull();
    expect(sent("GET", BOARD)).toHaveLength(0);
  });
});

describe("A sale that's over", () => {
  test.each([
    ["dispute", tp("counter.over.dispute")],
    ["payment_taken_back", tp("counter.over.takenBack")],
    // The answer doesn't say why to this person: the page doesn't guess (T9).
    [undefined, tp("counter.over.unsaid")],
  ] as const)("%s: said as far as the answer says it", async (why, words) => {
    cashier();
    sale({ state: "resolved", ...planned(10_000, 3_000, why ? { ended_because: why } : {}) });
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover-over-why")).toHaveTextContent(words);
    expect(screen.queryByTestId("handover-over-stock")).toBeNull();
    expect(screen.queryByTestId("handover-code")).toBeNull();
  });
});

test("M12 keeps one a plan made past its last day, and opens its page; an ordinary one is released", async () => {
  owner();
  sale({ deadline: PASSED });
  sale({ ...ORDINARY, deadline: PASSED }, "pur_reserved");
  await open("/pro/ventes/reservations");
  const [plan, ordinary] = world.reservations;
  expect(screen.getByTestId(`shop-reservation-${String(plan?.id)}`)).toBeTruthy();
  expect(shown()).toContain("Dernier jour passé");
  // Still to collect, with the others: the ordinary one is among those that lapsed.
  await press("shop-reservations-filter-expired");
  expect(screen.queryByTestId(`shop-reservation-${String(plan?.id)}`)).toBeNull();
  expect(screen.getByTestId(`shop-reservation-${String(ordinary?.id)}`)).toBeTruthy();
  await press("shop-reservations-filter-reserved");
  await press(`shop-reservation-${String(plan?.id)}-open`);
  expect(screen).toHavePathname("/pro/ventes/remise");
  expect(screen.getByTestId("handover-late")).toBeTruthy();
  expect(ordinary?.purchase_id).toBe("pur_reserved");
});

describe("The simulated partner's money (T44)", () => {
  const labels = () => screen.queryAllByTestId("simulated").length;
  const go = async (url: string) => {
    await act(() => {
      router.push(url);
    });
    await settle();
  };
  /** Every page a shop reads such a sale on. */
  async function everyPage() {
    const seen: Record<string, number> = {};
    await open("/pro/ventes");
    seen.board = labels();
    await press("counter-board-filter-held");
    seen.held = labels();
    await go("/pro/ventes/reservations");
    seen.reservations = labels();
    for (const [name, url] of [
      ["ofPlan", `/pro/offres/retraits?id=${PLAN}`],
      ["handover", "/pro/ventes/remise?id=pur_plan"],
      ["suspended", "/pro/ventes/remise?id=pur_held"],
      ["receipt", "/pro/ventes/remise?id=pur_done"],
      ["over", "/pro/ventes/remise?id=pur_over"],
      ["cannot", "/pro/ventes/impossible?id=pur_plan"],
    ] as const) {
      await go(url);
      seen[name] = labels();
    }
    return seen;
  }
  const sales = (more: Partial<FakeReservation>) => {
    sale(more);
    sale({ on_hold: true, ...more }, "pur_held");
    sale({ state: "collected", ...more }, "pur_done");
    sale({ state: "resolved", ...more }, "pur_over");
  };

  test("« Simulation » is said once on each page that shows such a sale", async () => {
    owner();
    sales({});
    expect(await everyPage()).toEqual({
      board: 1,
      held: 1,
      reservations: 1,
      ofPlan: 1,
      handover: 1,
      suspended: 1,
      receipt: 1,
      over: 1,
      cannot: 1,
    });
  });

  test("and never on one paid with real money", async () => {
    owner();
    sales(planned(10_000, 3_000, { simulated: false }));
    expect(new Set(Object.values(await everyPage()))).toEqual(new Set([0]));
  });

  test("a cashier's Accueil says it over what they hand over", async () => {
    cashier();
    sale();
    await open("/pro/accueil");
    expect(screen.getByTestId("counter-card-pur_plan")).toBeTruthy();
    expect(labels()).toBe(1);
  });

  test("beside an ordinary sale, in the plan's card alone: never over money that's real", async () => {
    cashier();
    sale();
    sale(ORDINARY, "pur_reserved");
    for (const url of ["/pro/accueil", "/pro/ventes", "/pro/ventes/reservations"]) {
      await open(url);
      const own = url.endsWith("reservations")
        ? `shop-reservation-${String(world.reservations[0]?.id)}`
        : "counter-card-pur_plan";
      expect([url, labels()]).toEqual([url, 1]);
      expect(within(screen.getByTestId(own)).getAllByTestId("simulated")).toHaveLength(1);
    }
    await go("/pro/ventes/comptoir");
    for (const [at, count] of [
      [0, 1],
      [1, 0],
    ] as const) {
      await type("counter-search-reference", String(world.reservations[at]?.reference));
      await press("counter-search-send");
      expect(labels()).toBe(count);
    }
  });

  test("one handed over shows no sum in the lists, so nothing over it", async () => {
    cashier();
    sale({ state: "collected" }, "pur_done");
    await open("/pro/ventes");
    await press("counter-board-filter-collected");
    expect(screen.getByTestId("counter-card-pur_done")).toBeTruthy();
    expect(labels()).toBe(0);
  });

  test("to read, for whoever publishes plans without the counter", async () => {
    manager();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    expect(screen.getByTestId("handover-to-read")).toBeTruthy();
    expect(labels()).toBe(1);
  });

  test("when a handover's answer is lost", async () => {
    cashier();
    sale();
    await open("/pro/ventes/remise?id=pur_plan");
    await type("handover-code", PICKUP_CODE);
    await type("handover-receipt", "A-3218");
    await press("handover-ack");
    reply(`POST ${REDEEM}`, noAnswer);
    reply(`GET ${SALE}`, ...Array.from({ length: 6 }, () => noAnswer));
    await press("handover-confirm");
    await settle(20_000);
    expect(screen.getByTestId("handover-unconfirmed")).toBeTruthy();
    expect(labels()).toBe(1);
  });
});

test("nothing kept on the phone names what was paid online, a plan or why a sale ended", async () => {
  cashier();
  sale();
  await open("/pro/ventes");
  await press("counter-card-pur_plan-open");
  const kept = persisted();
  expect(kept).toContain("pur_plan");
  for (const word of ["paidOnline", "finalPrice", "cmp_1", "ended"]) expect(kept).not.toContain(word);
  expect(queryClient.getQueryData(keys.branch(BRANCH, "purchase", "pur_plan"))).toBeTruthy();
});
