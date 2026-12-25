// A buyer's payments as they're used (Stage 4, slice 2; B28, B04 / Paiement en attente;
// docs/plans/stage-4-app-payments.md), over Expo Router's testing library and the fake API:
// - while the partner hasn't said, the buyer is told so on Accueil and on the page, and nothing offers to pay (T33);
// - « Vérifier le statut » asks once a press, and starts nothing (T41);
// - only the server's answer changes what's said, everywhere, and never an older one after a later one (T1, T34);
// - the phone keeps which payment is being checked, and nothing else of any (T14, T52); another's reads like none (T7).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, StyleSheet, type TextStyle } from "react-native";

import { CACHE_KEY } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { FOLLOW_MS } from "../src/payments/PaymentsFlow.tsx";
import { tooManyTitle } from "../src/screens/failures.ts";
import { font } from "../src/ui/theme.ts";
import {
  app,
  ben,
  gounghin,
  installFakeApi,
  PAYMENT_SENTINELS,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  world,
  type Entry,
  type FakePayment,
} from "./fake-api.ts";
import { persisted, phoneCopy } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const Network = jest.requireMock<{ getNetworkStateAsync: jest.Mock }>("expo-network");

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

const LIST = "/v1/me/payments";
const READ = "/v1/payment-attempts/pay_riz";
const CHECK = `${READ}/checks`;
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
/** Paid at 07:50 on 9 December 2026; the server reads at 08:00. */
const riz: FakePayment = {
  id: "pay_riz",
  reference: "P7QM-4TXD",
  kind: "deposit",
  state: "to_verify",
  simulated: true,
  entry: pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg"),
  shop: "Alimentation Wend",
  zone: pissy,
  amount: 3_000,
  startedAt: "2026-12-09T07:50:00.000Z",
};
const settled = { state: "confirmed" as const, confirmedAt: "2026-12-09T08:01:00.000Z", taken: 3_000 };
const fan: FakePayment = {
  ...riz,
  id: "pay_ventilateur",
  reference: "B3KT-7WQE",
  kind: "full",
  state: "confirmed",
  confirmedAt: "2026-12-07T10:13:00.000Z",
  entry: pack("var_ventilateur", "Ventilateur sur pied 16 pouces"),
  shop: "Boutique A",
  zone: gounghin,
  amount: 15_000,
  taken: 15_000,
  finalPrice: 10_000,
  balance: 0,
  startedAt: "2026-12-07T10:12:00.000Z",
  refunds: [{ id: "ref_1", amount: 5_000, reason: "price_difference", state: "in_progress" }],
};
const pays = (...payments: FakePayment[]) => {
  world.payments = payments.map((one) => ({ ...one }));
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
/** The app closed and opened again on what the phone kept, without a connection. */
async function reopen(url: string) {
  const copy = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, copy);
  Network.getNetworkStateAsync.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
  onlineManager.setOnline(false);
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function go(url: string) {
  await act(() => {
    router.push(url);
  });
  await settle();
}
async function back() {
  await act(() => {
    void testRouter.back();
  });
  await settle();
}
const plain = (text: string) =>
  text
    .replace(/\u2060/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
const text = (testID: string) => {
  const say = (node: unknown): string =>
    typeof node === "string"
      ? node
      : node && typeof node === "object" && "children" in node
        ? ((node as { children: unknown[] | null }).children ?? []).map(say).join(" ")
        : "";
  const found = screen.getByTestId(testID) as unknown as { toJSON: () => unknown };
  return plain(say(found.toJSON()));
};
const shown = (testID: string) => screen.queryByTestId(testID) !== null;
const heard = () => {
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  return () => announced.mock.calls.map(([said]) => plain(said));
};
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const lost = (next: () => Response) => {
  next();
  return noAnswer();
};
/** Keeps the next answer to `call` as the server made it, until it's let go. */
function hold(call: string) {
  let release = () => {};
  reply(call, (next) => {
    const answer = next();
    return new Promise((resolve) => {
      release = () => {
        resolve(answer);
      };
    });
  });
  return async () => {
    release();
    await settle();
  };
}
const title = () => text("payment-title");
const CHECKING = tb("payments.states.checking");

test("Moi leads to Mes paiements once there's one, and each line to its page", async () => {
  await open("/moi");
  expect(shown("me-payments")).toBe(false);
  pays(riz, fan);
  await go("/accueil");
  await settle(31_000);
  await go("/moi");
  await press("me-payments");
  expect(text("payment-pay_riz")).toContain("Acompte · 3 000 F CFA · aujourd’hui");
  expect(text("payment-pay_ventilateur")).toContain("Remboursement en cours · 5 000 F CFA");
  expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  // Each line is heard whole, its sums in words (T51); the one being checked stands out (F02).
  const spoken = (id: string) => plain(String(screen.getByTestId(id).props.accessibilityLabel));
  expect(spoken("payment-pay_riz")).toMatch(/Pissy\. Acompte · 3000 francs CFA · .*\. Paiement en vérification$/u);
  expect(spoken("payment-pay_ventilateur")).toMatch(/\. Remboursement en cours · 5000 francs CFA$/u);
  const face = (words: RegExp) =>
    (StyleSheet.flatten(screen.getByText(words).props.style as TextStyle) as { fontFamily: string }).fontFamily;
  expect([face(/^Paiement en vérification$/u), face(/^Remboursement en cours/u)]).toEqual([font.bold, font.regular]);
  await press("payment-pay_ventilateur");
  expect(screen.getByTestId("payment-amount").props.accessibilityLabel).toBe("5000 francs CFA");
  expect([title(), text("payment-amount")]).toEqual(["Remboursement en cours", "5 000 F CFA"]);
  expect(text("payment-sums")).toBe(
    "Paiement intégral 15 000 F CFA Prix final 10 000 F CFA À payer au retrait 0 F CFA",
  );
  // Its outcome is known: nothing to ask the partner.
  expect(shown("payment-check")).toBe(false);
  await back();
  expect(shown("payments")).toBe(true);
});

test("no payment: Mes paiements says so, and nothing is said to be simulated", async () => {
  await open("/paiements");
  expect(screen.getByTestId("payments-empty")).toHaveTextContent(tb("payments.empty"));
  expect(shown("simulated")).toBe(false);
});

test("« Simulation — aucun argent réel » is the server's word, on every amount of the simulated partner's and no other (T44)", async () => {
  pays({ ...riz, simulated: false }, fan);
  await open("/accueil");
  expect(shown("home-payment")).toBe(true);
  expect(shown("simulated")).toBe(false);
  await press("home-payment-open");
  expect(title()).toBe(CHECKING);
  expect(shown("simulated")).toBe(false);
  await go("/paiements/pay_ventilateur");
  expect(screen.getByTestId("simulated")).toHaveTextContent("Simulation — aucun argent réel");
  pays({ ...riz, simulated: false }, { ...fan, simulated: false });
  await go("/paiements");
  expect([shown("payment-pay_ventilateur"), shown("simulated")]).toEqual([true, false]);
});

test("Accueil's card is there while a payment is being checked, and leaves with the partner's answer (T33, T34)", async () => {
  pays(riz, fan);
  await open("/accueil");
  expect(text("home-payment")).toBe(
    "Simulation — aucun argent réel Paiement en vérification Acompte · 3 000 F CFA Ne paie pas une deuxième fois. Suivre ce paiement",
  );
  expect(shown("home-payment-all")).toBe(false);
  const said = heard();
  await press("home-payment-open");
  expect(title()).toBe(CHECKING);
  world.partner = { reply: "answered", says: settled };
  await press("payment-check");
  expect(title()).toBe("Acompte confirmé");
  expect(shown("payment-check")).toBe(false);
  expect(said()).toEqual(["Acompte confirmé. 3000 francs CFA"]);
  // At once, before Accueil has read anything again.
  reply(`GET ${LIST}`, noAnswer, noAnswer, noAnswer, noAnswer, noAnswer, noAnswer);
  await back();
  expect(shown("home-payment")).toBe(false);
  expect(persisted()).not.toContain("P7QM-4TXD");
});

test("Accueil left open: its card goes with the partner's answer, and nothing more is read (T34)", async () => {
  pays(riz);
  await open("/accueil");
  const reads = () => sent("GET", LIST).length;
  const first = reads();
  await settle(FOLLOW_MS);
  expect([reads(), shown("home-payment")]).toEqual([first + 1, true]);
  Object.assign(world.payments[0] as FakePayment, settled);
  await settle(FOLLOW_MS);
  expect([shown("home-payment"), persisted().includes("P7QM")]).toEqual([false, false]);
  const after = reads();
  await settle(4 * FOLLOW_MS);
  expect(reads()).toBe(after);
});

test("the page left before the check's answer: Accueil still learns it", async () => {
  pays(riz);
  await open("/accueil");
  await press("home-payment-open");
  world.partner = { reply: "answered", says: settled };
  const answer = hold(`POST ${CHECK}`);
  await press("payment-check");
  await back();
  await answer();
  await settle(FOLLOW_MS);
  expect(shown("home-payment")).toBe(false);
});

test("Accueil's read still out when the page learns more doesn't bring the card back (T34)", async () => {
  pays(riz);
  await open("/accueil");
  const older = hold(`GET ${LIST}`);
  await settle(FOLLOW_MS);
  await press("home-payment-open");
  world.partner = { reply: "answered", says: settled };
  await press("payment-check");
  await older();
  expect(persisted()).not.toContain("P7QM");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await back();
  expect(shown("home-payment")).toBe(false);
});

test("Accueil's card is over everything else, and says its amount in words (T51, T53)", async () => {
  pays(riz);
  await open("/accueil");
  const page = JSON.stringify(screen.toJSON());
  expect(page.indexOf('"home-payment"')).toBeGreaterThan(0);
  expect(page.indexOf('"home-payment"')).toBeLessThan(page.indexOf('"home-find"'));
  expect(screen.getByLabelText("Acompte · 3000 francs CFA")).toBeTruthy();
});

test("several being checked: Accueil shows the last, and the way to all of them", async () => {
  pays({ ...fan, state: "pending", confirmedAt: undefined, refunds: [] } as unknown as FakePayment, riz);
  await open("/accueil");
  expect(text("home-payment")).toContain("Acompte · 3 000 F CFA");
  await press("home-payment-all");
  expect(shown("payment-pay_ventilateur")).toBe(true);
});

test("« Vérifier le statut »: asked once a press, nothing else sent, and the page says what came of it (T41)", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  const said = heard();
  for (const [reply, words] of [
    ["answered", "Toujours en vérification."],
    ["asked_recently", "Toujours en vérification."],
    ["unreachable", "Le prestataire ne répond pas pour le moment."],
  ] as const) {
    world.partner = { reply };
    await press("payment-check");
    expect([title(), text("payment-check-said")]).toEqual([CHECKING, words]);
  }
  expect(said()).toEqual([
    "Toujours en vérification.",
    "Toujours en vérification.",
    "Le prestataire ne répond pas pour le moment.",
  ]);
  const checks = sent("POST", CHECK);
  // The contract gives it no key and no body: it starts nothing.
  expect(checks.map(({ key, body }) => [key, body])).toEqual(Array(3).fill([undefined, undefined]));
  expect(world.calls.filter((call) => call.method !== "GET").map((call) => call.path)).toEqual([CHECK, CHECK, CHECK]);
});

test("its answer lost, pressed again: it asks again, and the page says where the payment stands", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  reply(`POST ${CHECK}`, lost);
  await press("payment-check");
  expect(text("payment-check-said")).toBe(tb("payments.unsure"));
  world.partner = { reply: "answered", says: settled };
  await press("payment-check");
  expect([title(), sent("POST", CHECK).length]).toEqual(["Acompte confirmé", 2]);
});

test("while it asks, the button says so and a second press sends nothing", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  const answer = hold(`POST ${CHECK}`);
  await press("payment-check");
  expect(text("payment-check")).toContain(tb("payments.checking"));
  await press("payment-check");
  await answer();
  expect(sent("POST", CHECK)).toHaveLength(1);
  expect(text("payment-check")).toContain(tb("payments.check"));
});

test("the check's older answer, after a read that knows more, changes nothing (T1, T34)", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  const answer = hold(`POST ${CHECK}`);
  await press("payment-check");
  Object.assign(world.payments[0] as FakePayment, settled);
  world.priceTime = "2026-12-09T08:01:15.000Z";
  await settle(FOLLOW_MS);
  expect(title()).toBe("Acompte confirmé");
  await answer();
  expect([title(), shown("payment-check-said")]).toEqual(["Acompte confirmé", false]);
  expect(persisted()).not.toContain("P7QM");
});

test("an older read that arrives after the check's answer doesn't put the payment back (T34)", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  const older = hold(`GET ${READ}`);
  await settle(FOLLOW_MS);
  world.partner = { reply: "answered", says: settled };
  await press("payment-check");
  expect(title()).toBe("Acompte confirmé");
  await older();
  expect(title()).toBe("Acompte confirmé");
});

test("signed out while the check is out: its answer isn't kept (T14)", async () => {
  pays(riz);
  await open("/moi");
  await go("/paiements/pay_riz");
  const answer = hold(`POST ${CHECK}`);
  await press("payment-check");
  await back();
  await press("me-sign-out");
  await settle(2_000);
  await answer();
  expect(queryClient.getQueryData(keys.payment("pay_riz"))).toBeUndefined();
  expect(persisted()).not.toContain("P7QM");
});

test("too many tries: the wait is counted down, and a press meanwhile sends nothing", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  reply(`POST ${CHECK}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 })));
  await press("payment-check");
  expect(text("payment-check-said")).toMatch(/^Trop d’essais\. Réessaie dans/u);
  await press("payment-check");
  expect(sent("POST", CHECK)).toHaveLength(1);
  await settle(30_000);
  expect(shown("payment-check-said")).toBe(false);
  await press("payment-check");
  expect(sent("POST", CHECK)).toHaveLength(2);
  expect(tooManyTitle(30)).toContain("30");
});

test("refused for another reason: nothing changes, and the page says so", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  reply(`POST ${CHECK}`, () => Promise.resolve(refusal(409, "STATE_CONFLICT")));
  await press("payment-check");
  expect([title(), text("payment-check-said")]).toEqual([CHECKING, tb("payments.notChecked")]);
});

test("the page follows the payment by itself while it's in front and being checked, and stops once it's settled", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  const reads = () => sent("GET", READ).length;
  const said = heard();
  const first = reads();
  await settle(FOLLOW_MS);
  expect(reads()).toBe(first + 1);
  // Behind another page, nothing.
  await go("/paiements");
  const behind = reads();
  await settle(4 * FOLLOW_MS);
  expect(reads()).toBe(behind);
  await back();
  Object.assign(world.payments[0] as FakePayment, settled);
  await settle(FOLLOW_MS);
  expect(title()).toBe("Acompte confirmé");
  expect(said()).toEqual(["Acompte confirmé. 3000 francs CFA"]);
  const after = reads();
  await settle(4 * FOLLOW_MS);
  expect(reads()).toBe(after);
});

test("a read that failed stays said until the buyer reads again: nothing comes and goes under their finger", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  for (let time = 0; time < 9; time += 1)
    reply(`GET ${READ}`, () => Promise.resolve(refusal(503, "PROVIDER_UNAVAILABLE")));
  await settle(FOLLOW_MS + 10_000);
  expect([title(), text("day-stale").includes("Impossible de charger ton paiement")]).toEqual([CHECKING, true]);
  const reads = sent("GET", READ).length;
  await settle(4 * FOLLOW_MS);
  expect([sent("GET", READ).length, shown("day-stale")]).toEqual([reads, true]);
});

test("read, then offline: as last read, with its hour; the check waits for the connection (T52)", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(title()).toBe(CHECKING);
  expect(text("day-stale")).toContain("Hors connexion");
  expect(text("payment-check-said")).toBe(tb("payments.offline"));
  await press("payment-check");
  expect(sent("POST", CHECK)).toEqual([]);
  // Nothing goes out meanwhile; the first read once it's back does.
  const reads = sent("GET", READ).length;
  await settle(4 * FOLLOW_MS);
  expect([sent("GET", READ).length, title()]).toEqual([reads, CHECKING]);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(sent("GET", READ)).toHaveLength(reads + 1);
  expect(shown("day-stale")).toBe(false);
});

test("what one page learns, Accueil and the phone know at once, without another read", async () => {
  pays(riz);
  await open("/paiements/pay_riz");
  // Accueil was never opened: the page alone has the phone keep it.
  expect(sent("GET", LIST)).toEqual([]);
  expect(persisted()).toContain("P7QM-4TXD");
  await go("/accueil");
  expect(shown("home-payment")).toBe(true);
  await press("home-payment-open");
  world.partner = { reply: "answered", says: settled };
  await press("payment-check");
  expect(persisted()).not.toContain("P7QM-4TXD");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await back();
  expect([shown("home"), shown("home-payment")]).toEqual([true, false]);
});

test("one that isn't there any more isn't kept on the phone either", async () => {
  pays(riz);
  await open("/accueil");
  expect(persisted()).toContain("P7QM-4TXD");
  pays();
  await go("/paiements/pay_riz");
  expect(shown("payment-gone")).toBe(true);
  expect(persisted()).not.toContain("P7QM-4TXD");
});

test("without a connection, real money isn't said to be simulated (T44)", async () => {
  pays({ ...riz, simulated: false });
  await open("/accueil");
  await reopen("/paiements/pay_riz");
  expect([shown("payment-kept"), shown("simulated")]).toEqual([true, false]);
});

test("the app opened again without a connection finds the payment being checked by its reference, and nothing else of it (ux §26, T14)", async () => {
  pays(riz, fan);
  await open("/accueil");
  await go("/paiements");
  await go("/paiements/pay_ventilateur");
  const copy = persisted();
  expect(copy).toContain("P7QM-4TXD");
  for (const never of [
    "Alimentation Wend",
    "Riz parfumé",
    "3000",
    "3_000",
    "B3KT-7WQE",
    "pay_ventilateur",
    "15000",
    ...Object.values(PAYMENT_SENTINELS),
  ])
    expect([never, copy.includes(never)]).toEqual([never, false]);
  await reopen("/accueil");
  expect(text("home-payment")).toBe(
    "Simulation — aucun argent réel Paiement en vérification Référence · P7QM-4TXD Ne paie pas une deuxième fois. Suivre ce paiement",
  );
  await press("home-payment-open");
  expect(text("payment-kept")).toContain("Connexion nécessaire pour vérifier ce paiement.");
  expect(text("payment-kept")).toContain("Ne paie pas une deuxième fois.");
  expect(text("payment-reference")).toBe("Référence P7QM-4TXD");
  expect(shown("payment-check")).toBe(false);
  // Another one, never read: its page says only that it can't be.
  await go("/paiements/pay_ventilateur");
  expect(shown("day-offline")).toBe(true);
  expect(shown("payment-kept")).toBe(false);
});

test("on a connection that hangs, what the phone kept is there at once (T52)", async () => {
  pays(riz);
  await open("/accueil");
  const copy = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, copy);
  const answers = [hold(`GET ${LIST}`), hold(`GET ${READ}`)];
  await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
  expect(text("home-payment")).toContain("Référence · P7QM-4TXD");
  await press("home-payment-open");
  expect([text("payment-kept"), text("payment-reference")]).toEqual([
    "Ne paie pas une deuxième fois.",
    "Référence P7QM-4TXD",
  ]);
  for (const answer of answers) await answer();
  expect(title()).toBe(CHECKING);
});

test("two being checked, opened again without a connection: Mes paiements still leads to each (ux §26)", async () => {
  pays(riz, { ...riz, id: "pay_huile", reference: "D9CW-3ZFA", startedAt: "2026-12-09T07:40:00.000Z" });
  await open("/accueil");
  await reopen("/accueil");
  await press("home-payment-all");
  expect([shown("day-offline"), text("payment-kept-pay_huile")]).toEqual([
    true,
    "Paiement en vérification Référence · D9CW-3ZFA",
  ]);
  await press("payment-kept-pay_huile");
  expect(text("payment-reference")).toBe("Référence D9CW-3ZFA");
});

test("back online, the server's answer replaces what the phone kept", async () => {
  pays(riz);
  await open("/accueil");
  await reopen("/accueil");
  expect(shown("home-payment")).toBe(true);
  Object.assign(world.payments[0] as FakePayment, settled);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(shown("home-payment")).toBe(false);
  expect(persisted()).not.toContain("P7QM-4TXD");
});

test("signing out leaves nothing of a payment on the phone, and a guest has no page of theirs", async () => {
  pays(riz);
  await open("/accueil");
  await go("/moi");
  await press("me-sign-out");
  await settle(2_000);
  expect(persisted()).not.toContain("P7QM");
  expect(await AsyncStorage.getItem(CACHE_KEY)).not.toEqual(expect.stringContaining("P7QM"));
  await go("/paiements/pay_riz");
  expect(shown("payment")).toBe(false);
  expect(shown("payment-waiting")).toBe(false);
  expect(sent("GET", READ)).toEqual([]);
});

test("another buyer's payment reads like one that isn't there (T7)", async () => {
  pays({ ...fan, id: "pay_autre", other: true }, riz);
  await open("/paiements/pay_autre");
  const theirs = text("payment-gone");
  await go("/paiements/pay_nulle_part");
  expect(text("payment-gone")).toBe(theirs);
  expect(theirs).toBe(tb("payments.gone"));
  expect(shown("payment-title")).toBe(false);
});

test("two refunds: why one was decided is read with it, never under the other's line", async () => {
  const back = { state: "confirmed" as const, confirmedAt: "2026-12-08T09:00:00.000Z" };
  const difference = { id: "ref_1", amount: 5_000, reason: "price_difference" as const, ...back };
  const second = { id: "ref_2", amount: 10_000, reason: "dispute" as const };
  const decided = { ...second, ...back };
  const order = () =>
    screen
      .getAllByTestId(/^payment-(amount|reason|body|final|refund-ref_1)$/u)
      .map((one) => (one.props as { testID: string }).testID);
  pays({ ...fan, refunds: [difference, decided] });
  await open("/paiements/pay_ventilateur");
  expect(screen.getByTestId("payment-amount")).toHaveTextContent(/^10\s000\sF\sCFA remboursés/u);
  expect(screen.getByTestId("payment-reason")).toHaveTextContent(/^Décision de Mon Bro en ta faveur/u);
  expect(order()).toEqual(["payment-amount", "payment-reason", "payment-final", "payment-refund-ref_1"]);
  await screen.unmount();
  // What it waits for comes after why.
  pays({ ...fan, refunds: [difference, { ...second, state: "to_verify" }] });
  queryClient.clear();
  await open("/paiements/pay_ventilateur");
  expect(order()).toEqual([
    "payment-amount",
    "payment-reason",
    "payment-body",
    "payment-final",
    "payment-refund-ref_1",
  ]);
  await screen.unmount();
  // One refund alone keeps its reason under the sums, where handoff 7 draws it (F07).
  pays({ ...fan, refunds: [decided] });
  queryClient.clear();
  await open("/paiements/pay_ventilateur");
  expect(order()).toEqual(["payment-amount", "payment-final", "payment-reason"]);
});

test("no page of a payment offers to pay (T33)", async () => {
  const states: Partial<FakePayment>[] = [
    { state: "pending" },
    { state: "to_verify" },
    { state: "failed" },
    settled,
    { state: "reversed", confirmedAt: settled.confirmedAt },
  ];
  pays(...states.map((state, index) => ({ ...riz, id: `pay_${String(index)}`, ...state })));
  await open("/paiements");
  for (const [index] of states.entries()) {
    await go(`/paiements/pay_${String(index)}`);
    const labels = screen
      .getAllByRole("button")
      .map((one) => plain(String(one.props.accessibilityLabel ?? "")))
      .filter((label) => label !== "");
    expect([index, labels.filter((label) => /payer|paie/iu.test(label))]).toEqual([index, []]);
    expect(shown("payment-check")).toBe(index < 2);
  }
});

test("a payment the app can't vouch for isn't shown: « confirmé » without the partner's time (T34)", async () => {
  pays({ ...riz, state: "confirmed" });
  await open("/paiements/pay_riz");
  await settle(10_000);
  expect(shown("payment-title")).toBe(false);
  expect(shown("day-failed")).toBe(true);
});
