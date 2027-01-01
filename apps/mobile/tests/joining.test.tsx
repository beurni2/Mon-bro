// « Vérifier et payer » as a person reads it (Stage 6, slice 3; B17; ux §11; spec §11; docs/plans/
// stage-6-app-pay.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - every amount is the server's, with its name; what's paid now, what's left, and the most it can be (T28, T38);
// - « Payer » is held until the buyer chose, and nothing is chosen for them; what they ticked is good for the
//   figures they read (T33);
// - its last instant is the server's, and it's asked for again (T1); nothing of it stays on the phone (T14);
// - a shop outside the zones shows its address and asks for a word more (T18); a guest signs in first (T19).
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";
import { onlineManager } from "@tanstack/react-query";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  offered,
  ouaga,
  pissy,
  PLAN_SENTINELS,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { phoneText } from "./persisted.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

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
const waits = () => screen.getByTestId("join-waits");
const ticked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked?: boolean }).checked;

test("what a place commits to, with nothing chosen for the buyer (T28, T33, T38)", async () => {
  const fan = offered();
  await open(fan);
  expect(quotes(fan)).toHaveLength(1);
  expect(quotes(fan)[0]?.key).toBeTruthy();
  expect(spoken("join-total")).toBe("À payer maintenant, 3000 francs CFA");
  expect(spoken("join-most")).toBe("Prix maximum, 13500 francs CFA");
  expect(spoken("join-left")).toBe("Reste à payer au maximum, 10500 francs CFA");
  expect(screen.getByText(tb("join.price.final.rest"))).toBeTruthy();
  expect(spoken("join-pickup")).toBe(
    "Retrait du samedi 12 décembre 2026 à 8 h au vendredi 18 décembre 2026 à 18 h · Gounghin",
  );
  expect(screen.getByTestId("join-pickup")).toHaveTextContent(/^Retrait du 12 au 18 décembre · Gounghin/u);
  // Its last day and hour, before anything is paid (T4).
  expect(plain(screen.getByTestId("join-pickup-last").props.children)).toBe("Dernier retrait le 18 décembre à 18 h.");
  expect(few(10)).toBeTruthy();
  expect(spoken("join-accept")).toBe("J’accepte de payer 13500 francs CFA au maximum, et les conditions du plan.");
  expect(screen.queryByTestId("join-collect")).toBeNull();
  expect(screen.queryByTestId("join-fees")).toBeNull();
  expect(screen.queryByText(tb("join.feesKept"))).toBeNull();
  expect([ticked("join-network-net_a"), ticked("join-network-net_b"), ticked("join-accept")]).toEqual([
    false,
    false,
    false,
  ]);
  expect(pay()).toBeDisabled();
  expect(waits()).toHaveTextContent(tb("join.wait.network"));
  await press("join-network-net_b");
  expect(waits()).toHaveTextContent(tb("join.wait.box"));
  await press("join-accept");
  expect(screen.queryByTestId("join-waits")).toBeNull();
  expect(pay()).toBeEnabled();
  expect(spoken("join-pay")).toBe("Payer mon acompte, 3000 francs CFA");
  await press("join-accept");
  expect(pay()).toBeDisabled();
});

test("the conditions open without ticking the box, and what was chosen is still there after (D7)", async () => {
  const fan = offered();
  await open(fan);
  await press("join-conditions");
  expect(screen).toHavePathname(`${page(fan)}/conditions`);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(ticked("join-accept")).toBe(false);
  await press("join-network-net_a");
  await press("join-accept");
  await press("join-conditions");
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect([ticked("join-network-net_a"), ticked("join-accept")]).toEqual([true, true]);
});

test("at its last instant it's asked for again: the same figures keep the box, others untick it (T1, T33)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = offered();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  await pass(590_000);
  expect(quotes(fan)).toHaveLength(1);
  await pass(20_000);
  expect(quotes(fan)).toHaveLength(2);
  expect(quotes(fan)[1]?.key).not.toBe(quotes(fan)[0]?.key);
  expect(ticked("join-accept")).toBe(true);
  expect(screen.queryByTestId("join-changed")).toBeNull();
  said.mockClear();
  fan.fees = 100;
  await pass(620_000);
  expect(quotes(fan)).toHaveLength(3);
  expect(screen.getByTestId("join-changed")).toHaveTextContent(/Un montant a changé/u);
  expect(spoken("join-total")).toBe("À payer maintenant, 3100 francs CFA, Avant · 3000 francs CFA");
  expect(spoken("join-most")).toBe("Prix maximum, 13500 francs CFA");
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "Un montant a changé. Vérifie-le, puis coche de nouveau la case.",
  ]);
  expect(ticked("join-accept")).toBe(false);
  expect(ticked("join-network-net_a")).toBe(true);
  expect(pay()).toBeDisabled();
  await press("join-accept");
  expect(pay()).toBeEnabled();
});

test("a shop outside the zones: its address, and a box for this plan alone (T18)", async () => {
  const far = offered({ shop: "Alimentation Wend", zone: pissy });
  await open(far);
  expect(screen.getByText("Rue du marché")).toBeTruthy();
  await press("join-network-net_a");
  await press("join-accept");
  expect(waits()).toHaveTextContent(tb("join.wait.boxes"));
  expect(pay()).toBeDisabled();
  await press("join-collect");
  expect(pay()).toBeEnabled();
});

test("all of it paid online, with its fees on a line of their own and one way to pay (T38)", async () => {
  world.networks = 1;
  const rice = offered({
    upfront: { kind: "full", amount: 15_000 },
    fees: 150,
    minimum: 1,
    steps: [
      [1, 15_000],
      [30, 10_000],
    ],
  });
  await open(rice);
  expect(spoken("join-total")).toBe("À payer maintenant, 15150 francs CFA");
  expect(spoken("join-due")).toBe("Paiement intégral, 15000 francs CFA");
  expect(spoken("join-fees")).toBe("Frais, 150 francs CFA");
  expect(screen.getByText(tb("join.nothingLeft"))).toBeTruthy();
  expect([screen.queryByTestId("join-most"), screen.queryByTestId("join-left")]).toEqual([null, null]);
  expect(screen.queryByText(/pièces réservées à la fin/u)).toBeNull();
  expect(spoken("join-accept")).toBe(
    "J’accepte de payer 15000 francs CFA au maximum, 150 francs CFA de frais, et les conditions du plan.",
  );
  expect(ticked("join-network-net_a")).toBe(true);
  expect(waits()).toHaveTextContent(tb("join.wait.box"));
});

test.each([
  ["full", { full: true }, "join.full"],
  ["ended", { closesAt: "2026-12-09T07:00:00.000Z" }, "join.closed"],
] as const)("a plan that's %s takes nobody, and leads back to its page", async (_, more, words) => {
  const plan = offered(more);
  await open(plan);
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb(words), "u"));
  expect(screen.queryByTestId("join-pay")).toBeNull();
  await press("join-back");
  expect(screen).toHavePathname(page(plan));
});

test.each([
  [
    "someone of the shop that made it",
    { status: 403, code: "FORBIDDEN" },
    "Ce plan est celui de ta boutique. Tu ne peux pas y participer.",
  ],
  [
    "who took three places in it and paid none",
    { status: 409, code: "PLACE_LIMIT", wait: 2_461 },
    "Tu as commencé 3 fois à participer à ce plan sans payer. Réessaie dans 42 minutes.",
  ],
  [
    "the same in the last minute",
    { status: 409, code: "PLACE_LIMIT", wait: 60 },
    "Tu as commencé 3 fois à participer à ce plan sans payer. Réessaie dans 1 minute.",
  ],
  [
    "who is paying two others",
    { status: 409, code: "PLACE_LIMIT" },
    "Tu as déjà 2 paiements en cours dans d’autres plans. Réessaie dans quelques minutes.",
  ],
] as const)("a plan refuses %s, and says why (FQ174)", async (_, refuses, words) => {
  const plan = offered({ refuses });
  await open(plan);
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(words, "u"));
  expect(screen.queryByTestId("join-pay")).toBeNull();
  await press("join-back");
  expect(screen).toHavePathname(page(plan));
});

test("« Payer » refused since too many places aren't paid says so, and that page is read again on the way back (FQ174)", async () => {
  const plan = offered();
  await open(plan);
  await press("join-network-net_a");
  await press("join-accept");
  plan.refuses = { status: 409, code: "PLACE_LIMIT" };
  await press("join-pay");
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb("join.twoUnpaid"), "u"));
  expect(world.payments).toHaveLength(0);
  delete plan.refuses;
  await press("join-back");
  await press("plan-join");
  expect(pay()).toBeTruthy();
});

test("a plan that ends while its page is open stops taking payments at once (T1)", async () => {
  const fan = offered({ closesAt: "2026-12-09T08:01:00.000Z" });
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  expect(pay()).toBeEnabled();
  await pass(70_000);
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb("join.closed"), "u"));
});

test("a guest is sent to the plan's page, and nothing is quoted (T19)", async () => {
  const fan = offered();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: `${page(fan)}/payer` });
  await settle();
  expect(screen).toHavePathname(page(fan));
  expect(quotes(fan)).toHaveLength(0);
  // Nor by a link opened over the plan they're reading.
  await act(() => {
    router.push(`/plans-d-offre/${fan.id}/payer`);
  });
  await settle();
  expect(screen).toHavePathname(page(fan));
  expect(quotes(fan)).toHaveLength(0);
});

test("a quote that can't be read says so, and is asked again (T9)", async () => {
  const fan = offered();
  const unread = () => Promise.resolve(json(201, { id: "cqt_1", campaign_id: fan.id }));
  reply(`POST /v1/campaigns/${fan.id}/quotes`, unread, unread, unread);
  await open(fan);
  await settle(10_000);
  expect(screen.getByText(tb("join.failed"))).toBeTruthy();
  expect(screen.queryByTestId("join-pay")).toBeNull();
  await press("day-retry");
  expect(pay()).toBeTruthy();
});

test("nothing of the quote stays on the phone, and nothing a buyer may not read is shown (T9, T14)", async () => {
  const fan = offered();
  await open(fan);
  await settle(3_000);
  const drawn = JSON.stringify(screen.toJSON());
  const copy = phoneText("tag-ben");
  for (const secret of [PLAN_SENTINELS.member, String(PLAN_SENTINELS.floor), ...Object.values(LEAD_SENTINELS)]) {
    expect(drawn).not.toContain(String(secret));
    expect(copy).not.toContain(String(secret));
  }
  expect(copy).not.toContain("terms_hash");
  expect(copy).not.toContain("cqt_1");
  expect(copy).not.toContain("net_a");
});

test("figures that move, then come back, aren't agreed to again by themselves (T33)", async () => {
  const fan = offered({ fees: 100 });
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  fan.fees = 150;
  await pass(610_000);
  expect(ticked("join-accept")).toBe(false);
  fan.fees = 100;
  await pass(610_000);
  expect(quotes(fan)).toHaveLength(3);
  expect(spoken("join-fees")).toMatch(/^Frais, 100 francs CFA/u);
  expect(ticked("join-accept")).toBe(false);
  expect(pay()).toBeDisabled();
});

test("others pay meanwhile: nothing the buyer reads or agrees to has moved, and the box stays ticked (T33)", async () => {
  const fan = offered();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  fan.confirmed = 20;
  await pass(610_000);
  expect(quotes(fan)).toHaveLength(2);
  expect(screen.queryByTestId("join-changed")).toBeNull();
  expect(ticked("join-accept")).toBe(true);
  expect(spoken("join-left")).toBe("Reste à payer au maximum, 10500 francs CFA");
  expect(pay()).toBeEnabled();
});

/** What the button waits for once `what` changed. */
const toCheck = (what: "amount" | "terms") => `${tb(`join.changed.${what}.title`)}. ${tb(`join.changed.${what}.body`)}`;

test.each([
  ["its fees", "amount", { fees: 200 }],
  ["its terms", "terms", { terms: "0".repeat(64) }],
  [
    "its maximum",
    "amount",
    {
      steps: [
        [10, 14_500],
        [20, 12_000],
        [30, 10_000],
      ],
    },
  ],
] as const)("%s alone untick the box, and is what's said to have changed (T33)", async (_, what, change) => {
  const fan = offered();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  Object.assign(fan, change);
  await pass(610_000);
  expect(quotes(fan)).toHaveLength(2);
  expect(ticked("join-accept")).toBe(false);
  expect(waits()).toHaveTextContent(toCheck(what));
  await press("join-accept");
  expect(screen.getByTestId("join-changed")).toHaveTextContent(new RegExp(tb(`join.changed.${what}.accepted`), "u"));
});

/** The buyer has read it, chosen and ticked. */
async function ready(plan: FakePlan) {
  await open(plan);
  await press("join-network-net_a");
  await press("join-accept");
  expect(pay()).toBeEnabled();
}
const few = (count: number) => screen.queryByText(tb("join.price.final.deposit", { count }));
/** Terms with others: fifteen buyers at least, so its steps start there. */
const FIFTEEN: Pick<FakePlan, "minimum" | "steps"> = {
  minimum: 15,
  steps: [
    [15, 13_500],
    [20, 12_000],
    [30, 10_000],
  ],
};

test.each([
  ["with their hash", { terms: "0".repeat(64), ...FIFTEEN }],
  ["with the same hash", FIFTEEN],
])("terms that move while the page is open, %s: read at once, shown, and ticked again (T33)", async (_, change) => {
  const fan = offered();
  await ready(fan);
  Object.assign(fan, change);
  // Its half-minute's read, long before the quote's end.
  await pass(40_000);
  expect(quotes(fan)).toHaveLength(2);
  expect([few(10) !== null, few(15) !== null]).toEqual([false, true]);
  expect(ticked("join-accept")).toBe(false);
  expect(pay()).toBeDisabled();
  expect(waits()).toHaveTextContent(toCheck("terms"));
});

test("terms that move as they're quoted: the page never shows the ones before (T33)", async () => {
  const fan = offered();
  reply(`POST /v1/campaigns/${fan.id}/quotes`, (next) => {
    const quoted = next();
    Object.assign(fan, { terms: "0".repeat(64), ...FIFTEEN });
    return Promise.resolve(quoted);
  });
  await open(fan);
  expect([few(10) !== null, few(15) !== null]).toEqual([false, true]);
});

test("the plan can't be read any more: other terms are never accepted under the words of the old ones (T33)", async () => {
  const fan = offered();
  await ready(fan);
  Object.assign(fan, { terms: "0".repeat(64), ...FIFTEEN });
  const read = `GET /v1/me/campaigns/${fan.id}`;
  for (let one = 0; one < 300; one += 1) reply(read, refusal(503, "UNAVAILABLE"));
  await pass(610_000);
  expect(screen.queryByTestId("join-pay")).toBeNull();
  expect(screen.queryByTestId("join-accept")).toBeNull();
});

test("opened from the phone's copy, it says what the plan says now, and so do its conditions (T33, T52)", async () => {
  const fan = offered();
  await open(fan);
  expect(few(10)).toBeTruthy();
  await screen.unmount();
  await pass(60_000);
  Object.assign(fan, { terms: "0".repeat(64), ...FIFTEEN });
  // The plan's own read doesn't come back; the one that follows the quote does.
  reply(`GET /v1/me/campaigns/${fan.id}`, () => new Promise(() => undefined));
  await open(fan);
  expect([few(10) !== null, few(15) !== null]).toEqual([false, true]);
  await press("join-conditions");
  expect(screen.getByText(new RegExp(tb("plan.terms.back.body", { count: 15 }), "u"))).toBeTruthy();
});

test("the place to collect moves alone: it's shown, and both boxes are ticked again (T18, T33)", async () => {
  const fan = offered({ shop: "Boutique C", zone: pissy });
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  await press("join-collect");
  fan.address = "Avenue de l’école";
  await pass(610_000);
  expect(screen.getByText("Avenue de l’école")).toBeTruthy();
  expect([ticked("join-accept"), ticked("join-collect")]).toEqual([false, false]);
  expect(waits()).toHaveTextContent(toCheck("terms"));
});

test("the network chosen is no longer there: another is never taken in its place (T33)", async () => {
  const fan = offered();
  await open(fan);
  await press("join-network-net_b");
  await press("join-accept");
  world.networks = 1;
  await pass(610_000);
  expect(quotes(fan)).toHaveLength(2);
  expect(screen.queryByTestId("join-network-net_b")).toBeNull();
  expect(screen.getByTestId("join-network-net_a")).not.toBeChecked();
  expect(waits()).toHaveTextContent(tb("join.wait.network"));
  expect(pay()).toBeDisabled();
  await press("join-network-net_a");
  expect(pay()).toBeEnabled();
});

test("outside the zones, both boxes are ticked again when anything changed (T18, T33)", async () => {
  const fan = offered({ shop: "Boutique C", zone: pissy });
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  await press("join-collect");
  expect(pay()).toBeEnabled();
  fan.fees = 100;
  await pass(610_000);
  expect(ticked("join-accept")).toBe(false);
  expect(ticked("join-collect")).toBe(false);
});

test("with fees, what comes back is what was paid for the product (T38)", async () => {
  const fan = offered({ fees: 150 });
  await open(fan);
  expect(screen.getByText(tb("join.minimumFees", { count: 10 }))).toBeTruthy();
  expect(screen.queryByText(tb("join.minimum", { count: 10 }))).toBeNull();
  // Said before the box, and only when there are any (spec §13).
  expect(screen.getByText(tb("join.feesKept"))).toBeTruthy();
});

test("what changed is said by the button too, with what each amount was, until it's agreed to", async () => {
  const fan = offered({ fees: 100 });
  await open(fan);
  await press("join-network-net_a");
  Object.assign(fan, {
    fees: 150,
    steps: [
      [10, 14_500],
      [20, 12_000],
      [30, 10_000],
    ],
  });
  await pass(610_000);
  expect(spoken("join-total")).toBe("À payer maintenant, 3150 francs CFA, Avant · 3100 francs CFA");
  expect(spoken("join-fees")).toBe("Frais, 150 francs CFA, Avant · 100 francs CFA");
  expect(spoken("join-most")).toBe("Prix maximum, 14500 francs CFA, Avant · 13500 francs CFA");
  expect(spoken("join-left")).toBe("Reste à payer au maximum, 11500 francs CFA, Avant · 10500 francs CFA");
  expect(spoken("join-accept")).toMatch(/14500 francs CFA au maximum.*Avant · 13500 francs CFA$/u);
  expect(waits()).toHaveTextContent(toCheck("amount"));
  await press("join-accept");
  expect(screen.queryByTestId("join-waits")).toBeNull();
  // The card stays where it was: the box doesn't move under the finger.
  expect(screen.getByTestId("join-changed")).toHaveTextContent(new RegExp(tb("join.changed.amount.accepted"), "u"));
});

test("with fees, the button says all that's taken: a deposit isn't (T38, T48)", async () => {
  const fan = offered({ fees: 100 });
  await open(fan);
  expect(plain(pay().props.accessibilityLabel)).toBe("Payer 3100 francs CFA");
  expect(pay()).toHaveTextContent(/^Payer\s3\s100\sF\sCFA/u);
});

test("the last instant to leave the plan passes: it's read again, and agreed to again (T33)", async () => {
  const fan = offered();
  fan.cancelBefore = new Date(Date.parse(world.priceTime) + 300_000).toISOString();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  await pass(290_000);
  expect([quotes(fan).length, ticked("join-accept")]).toEqual([1, true]);
  await pass(20_000);
  expect(quotes(fan)).toHaveLength(2);
  expect(screen.getByText(/^On ne peut plus annuler depuis/u)).toBeTruthy();
  expect(ticked("join-accept")).toBe(false);
  expect(screen.getByTestId("join-changed")).toHaveTextContent(/Les conditions du plan ont changé/u);
});

test("past its last instant with nothing newer, no amount is offered (T1)", async () => {
  const fan = offered();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  const lost = () => Promise.reject(new TypeError("Network request failed"));
  reply(`POST /v1/campaigns/${fan.id}/quotes`, ...Array.from({ length: 8 }, () => lost));
  await pass(590_000);
  expect(pay()).toBeEnabled();
  await pass(30_000);
  expect(screen.queryByTestId("join-pay")).toBeNull();
  expect(screen.queryByTestId("join-total")).toBeNull();
  expect(screen.getByTestId("day-retry")).toBeTruthy();
});

test("offline, « Payer » waits with its reason (T52)", async () => {
  const fan = offered();
  await open(fan);
  await press("join-network-net_a");
  await press("join-accept");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(waits()).toHaveTextContent(tb("join.wait.offline"));
  expect(pay()).toBeDisabled();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(pay()).toBeEnabled();
});

test("simulated money says so over the amounts (T44)", async () => {
  await open(offered());
  expect(screen.getByTestId("simulated")).toHaveTextContent(tb("payments.simulated"));
});

test("a shop outside the zones shows where it is, with its landmark (T18)", async () => {
  await open(offered({ shop: "Alimentation Wend", zone: pissy }));
  expect(screen.getByText(/En face de la pharmacie/u)).toBeTruthy();
});

test("a shop that has moved since its plan began: its new address, even in the buyer's zones (FQ176)", async () => {
  await open(offered({ movedTo: { address: "Avenue de la Liberté", landmark: "À côté de la station-service" } }));
  expect(screen.getByText(tb("reserve.addressNow", { address: "Avenue de la Liberté" }))).toBeTruthy();
  expect(screen.getByText(/À côté de la station-service/u)).toBeTruthy();
  expect(screen.queryByText(/Rue du marché|En face de la pharmacie/u)).toBeNull();
});

test("a plan's last moment to leave, passed, is said as passed (T1)", async () => {
  await open(offered({ cancelBefore: "2026-12-09T07:30:00.000Z" }));
  expect(screen.getByText(/^On ne peut plus annuler depuis le 9 décembre/u)).toBeTruthy();
  expect(screen.queryByText(/^Tu peux annuler/u)).toBeNull();
});

test("a plan that closes between two reads: said, by ear too (T1)", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const fan = offered();
  reply(`POST /v1/campaigns/${fan.id}/quotes`, refusal(409, "STATE_CONFLICT"));
  await open(fan);
  expect(screen.getByTestId("join-ended")).toHaveTextContent(new RegExp(tb("join.closed"), "u"));
  expect(said.mock.calls.map(([text]) => plain(text))).toContain(plain(tb("join.closed")));
});
