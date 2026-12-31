// Stage 4, slice 5 (docs/plans/stage-4-app-payout-account.md): « Compte de versement » (M18), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - who reads the account, and who alone changes it (T20, FQ129);
// - the change: the new account, the code sent to the owner's own number, one code for both steps, one change whatever
//   the network does (T21, T54);
// - what the server refuses, each on its own field or in its own words;
// - the whole number nowhere but in the one request that gives it (T13, T14).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { ROOM } from "../src/ui/Txt.tsx";
import {
  ACCOUNT_CODE,
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  MONEY_SENTINELS,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakeAccount,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

// Each key its own, so that a try sent under another one shows.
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

const MERCHANT = "mer_1";
const READ = `/v1/merchants/${MERCHANT}/payout-account`;
const CODES = `${READ}/codes`;
const CHANGES = `${READ}/changes`;
const NUMBER = "70000017";
const verified: FakeAccount = {
  account: { network: "Réseau A", suffix: "42", state: "verified", given: "2026-11-20T09:00:00.000Z" },
};
const FINANCE = { roles: ["finance"], capabilities: ["view_settlements"] };

function awa(account: FakeAccount = verified, role?: { roles: string[]; capabilities: string[] }) {
  addMerchant("Maison Awa", [gounghin], "approved");
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  expect(access.branch.merchant_id).toBe(MERCHANT);
  if (role) world.pro.branches[0] = { ...access, ...role };
  world.accounts.set(MERCHANT, account);
}
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url = "/pro/boutique/argent") {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle(0);
}
/** From the money page to the new account, filled in. */
async function fill() {
  await open();
  await press("money-account");
  await press("account-change");
  await press("account-network-net_b");
  await type("account-phone", NUMBER);
  await press("account-holder-owner");
}
const answering = (status: number, code: string, more: object = {}) => Promise.resolve(refusal(status, code, more));
const down = () => Promise.resolve(new Response("{}", { status: 503 }));
/** All the phone and the app hold: what the cache keeps, storage, and React Query's two caches. */
const everything = async () =>
  [
    persisted(),
    JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys())),
    JSON.stringify([...SecureStore.__items]),
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey, state }) => [queryKey, state.data, String(state.error)]),
    ),
    JSON.stringify(
      queryClient
        .getMutationCache()
        .getAll()
        .map(({ state }) => state),
    ),
  ].join("\n");

test("the owner gives another number with the code sent to them, and reads that the payouts wait (F10, FQ129)", async () => {
  awa();
  await fill();
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(1);
  expect(Object.keys(sent("POST", CODES)[0]?.body as object)).toEqual(["installation_id"]);
  expect(screen.getByTestId("account-code")).toHaveTextContent(/Code envoyé à votre numéro \+226 .*27/u);
  // On one line whatever the text's size: the number's spaces don't break.
  expect(screen.getByTestId("account-new")).toHaveTextContent(`Réseau B · 70\u00A000\u00A000\u00A017${ROOM}`, {
    normalizer: (text) => text,
  });
  expect(screen.getByTestId("account-held")).toHaveTextContent("Au nom du propriétaire");
  await type("account-code-field", ACCOUNT_CODE);
  // The change's own answer is what shows, whether or not the page can be read again.
  reply(`GET ${READ}`, down, down, down);
  await press("account-confirm");
  const [change] = sent("POST", CHANGES);
  expect(change?.body).toEqual({
    challenge_id: expect.any(String) as string,
    code: ACCOUNT_CODE,
    installation_id: (sent("POST", CODES)[0]?.body as { installation_id: string }).installation_id,
    network_id: "net_b",
    holder: "owner",
    phone: `+226${NUMBER}`,
  });
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-line")).toHaveTextContent("Réseau B · numéro se terminant par 17");
  expect(screen.getByTestId("account-state")).toHaveTextContent(tp("account.states.checking"));
  const waits = screen.getByTestId("account-waits");
  expect(waits).toHaveTextContent(/et au moins jusqu’au\s\d+\sdécembre à/u);
  expect(waits.props.accessibilityLabel).toMatch(/et au moins jusqu’au\s[a-z]+\s\d+\sdécembre\s2026/u);
  // Back goes to the money, not to the form.
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/boutique/argent");
});

test("the whole number is in that one request and nowhere else, nor is the code (T13, T14)", async () => {
  awa({ ...verified });
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  const kept = await everything();
  for (const one of [NUMBER, `+226${NUMBER}`, "70 00 00 17", ACCOUNT_CODE, MONEY_SENTINELS.number])
    expect([one, kept.includes(one)]).toEqual([one, false]);
  expect(JSON.stringify(screen.toJSON())).not.toContain("70 00 00 17");
  expect(
    world.calls.filter(({ body }) => JSON.stringify(body ?? null).includes(NUMBER)).map(({ path }) => path),
  ).toEqual([CHANGES]);
  // The account itself isn't on the phone either: opened offline, nothing of it is known.
  expect(persisted()).not.toContain("Réseau");
});

test("the finance role reads the account and has no way to change it, not even by its address (T20, FQ129)", async () => {
  awa(verified, FINANCE);
  await open("/pro/ventes");
  await press("money-account");
  expect(screen.getByTestId("account-line")).toBeTruthy();
  expect(screen.queryByTestId("account-change")).toBeNull();
  expect(screen.queryByTestId("account-body")).toBeNull();
  await act(() => {
    router.navigate("/pro/boutique/argent/compte/changer");
  });
  await settle();
  expect(screen.queryByTestId("account-number")).toBeNull();
  expect(screen.getByTestId("account-line")).toBeTruthy();
  expect(sent("POST", CODES)).toEqual([]);
});

test.each([
  ["manager", ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"]],
  ["sales_clerk", ["answer_requests", "confirm_prices"]],
  ["cashier", ["confirm_pickups"]],
])("a %s opens neither page, and nothing is asked of the server (T20)", async (role, capabilities) => {
  awa(verified, { roles: [role], capabilities });
  await open("/pro/ventes");
  for (const url of ["/pro/boutique/argent/compte", "/pro/boutique/argent/compte/changer"] as const) {
    await act(() => {
      router.navigate(url);
    });
    await settle();
    expect(screen.getByTestId("denied-money")).toBeTruthy();
  }
  expect(world.calls.filter(({ path }) => path.includes("payout-account"))).toEqual([]);
});

test("the owner finds it from the shop's money, and Back returns there (M18)", async () => {
  awa();
  await open();
  expect(screen.getByTestId("money-account")).toHaveTextContent(new RegExp(tp("account.title"), "u"));
  await press("money-account");
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-body")).toHaveTextContent(tp("account.changeBody"));
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/boutique/argent");
});

test("the label says simulated money on each of the three pages, and is away with real money, by the answer alone (T44)", async () => {
  awa({ ...verified, simulated: false });
  await fill();
  expect(screen.queryByTestId("simulated")).toBeNull();
  await act(() => {
    router.dismissTo("/pro/boutique/argent/compte");
  });
  await settle();
  expect(screen.queryByTestId("simulated")).toBeNull();
  world.accounts.set(MERCHANT, verified);
  await act(() => queryClient.invalidateQueries());
  await settle();
  expect(screen.getByTestId("simulated")).toBeTruthy();
  await press("account-change");
  expect(within(screen.getByTestId("account-number")).getByTestId("simulated")).toBeTruthy();
  await press("account-network-net_a");
  await type("account-phone", NUMBER);
  await press("account-holder-shop");
  await press("account-ask");
  expect(within(screen.getByTestId("account-code")).getByTestId("simulated")).toBeTruthy();
});

test("another shop's page starts from its own account, and a form begun for the first is never sent for it (T20)", async () => {
  awa();
  addMerchant("Boutique Baba", [gounghin], "approved");
  world.accounts.set("mer_2", {
    account: { network: "Réseau B", suffix: "99", state: "checking", given: verified.account?.given ?? "" },
  });
  await fill();
  const other = world.pro.branches.find(({ branch }) => branch.merchant_id === "mer_2")?.branch.id ?? "";
  await press("pro-switch");
  await press(`switch-branch-${other}`);
  await press("switch-open");
  await act(() => {
    router.navigate("/pro/boutique/argent/compte/changer");
  });
  await settle();
  expect(screen.getByTestId("account-phone").props.value).toBe("");
  await press("account-ask");
  expect(sent("POST", CODES)).toEqual([]);
  await act(() => {
    router.dismissTo("/pro/boutique/argent/compte");
  });
  await settle();
  expect(screen.getByTestId("account-line")).toHaveTextContent("Réseau B · numéro se terminant par 99");
});

test("the first shop taken away with the form open: what was typed for it isn't there for the next (T20)", async () => {
  awa();
  addMerchant("Boutique Baba", [gounghin], "approved");
  world.accounts.set("mer_2", verified);
  await fill();
  expect(screen.getByTestId("account-phone").props.value).not.toBe("");
  // The next shop's account was read earlier, so its form can show at once.
  const next = world.pro.branches.find(({ branch }) => branch.merchant_id === "mer_2")?.branch.id ?? "";
  queryClient.setQueryData(
    keys.branch(next, "account"),
    queryClient.getQueryData(keys.branch(world.pro.branches[0]?.branch.id ?? "", "account")),
  );
  world.pro.branches = world.pro.branches.filter(({ branch }) => branch.merchant_id !== MERCHANT);
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro() }));
  await settle();
  expect(screen.getByTestId("account-phone").props.value).toBe("");
});

test("a first account: nothing given yet, then the same two steps", async () => {
  awa({});
  await open("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-none")).toHaveTextContent(tp("account.none"));
  expect(screen.getByTestId("account-change")).toHaveTextContent(tp("account.give"));
  await press("account-change");
  expect(screen.getByTestId("account-number")).toHaveTextContent(new RegExp(tp("account.title"), "u"));
});

test("a shop Mon Bro hasn't verified can't give one: it says so, and offers no button (FQ129)", async () => {
  awa({ holders: [] });
  await open("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-reason")).toHaveTextContent(tp("account.errors.shop"));
  expect(screen.getByTestId("account-none")).toHaveTextContent(tp("account.none"));
  expect(screen.queryByTestId("account-change")).toBeNull();
  await act(() => {
    router.navigate("/pro/boutique/argent/compte/changer");
  });
  await settle();
  expect(screen.queryByTestId("account-number")).toBeNull();
});

test("nothing is sent until the three answers are there, each asked for on its own field", async () => {
  awa();
  await open("/pro/boutique/argent/compte/changer");
  await press("account-ask");
  expect(screen.getByTestId("account-network-error")).toHaveTextContent(tp("account.errors.network"));
  expect(screen.getByText(tp("account.errors.phone"))).toBeTruthy();
  expect(screen.getByTestId("account-holder-error")).toHaveTextContent(tp("account.errors.holder"));
  await press("account-network-net_a");
  expect(screen.queryByTestId("account-network-error")).toBeNull();
  // One left out is enough to stop it.
  await type("account-phone", NUMBER);
  await press("account-ask");
  expect(screen.getByTestId("account-holder-error")).toBeTruthy();
  expect(sent("POST", CODES)).toEqual([]);
  await type("account-phone", "7000");
  await press("account-holder-shop");
  await press("account-ask");
  expect(screen.getByText(tp("account.errors.phone"))).toBeTruthy();
  expect(sent("POST", CODES)).toEqual([]);
});

test("one network and one verified name are chosen already", async () => {
  awa({ networks: [{ id: "net_a", name: "Réseau A" }], holders: ["shop"] });
  await open("/pro/boutique/argent/compte/changer");
  await type("account-phone", NUMBER);
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  expect(sent("POST", CHANGES)[0]?.body).toMatchObject({ network_id: "net_a", holder: "shop" });
});

test("going back to correct the number sends no other code while the first still works; Android's Back does the same (T21)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", "246");
  await pressBack();
  await settle();
  expect(screen.getByTestId("account-number")).toBeTruthy();
  await type("account-phone", "70000018");
  expect(screen.getByTestId("account-ask")).toHaveTextContent(tp("account.goOn"));
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(1);
  expect(screen.getByTestId("account-new")).toHaveTextContent("Réseau B · 70 00 00 18");
  await press("account-edit");
  expect(screen.getByTestId("account-number")).toBeTruthy();
  // Ten minutes on, that code no longer works: another is asked for.
  await settle(61_000);
  expect(screen.getByTestId("account-ask")).toHaveTextContent(tp("account.goOn"));
  await settle(540_000);
  expect(screen.getByTestId("account-ask")).toHaveTextContent(tp("account.ask"));
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(2);
});

test("another code can be asked for once the server's wait is over, and the last one typed goes (T1, T21)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", "111111");
  expect(screen.getByTestId("account-resend")).toBeDisabled();
  await press("account-resend");
  expect(sent("POST", CODES)).toHaveLength(1);
  await settle(61_000);
  await press("account-resend");
  expect(sent("POST", CODES)).toHaveLength(2);
  expect(screen.getByTestId("account-code-field").props.value).toBe("");
});

test("the phone's clock set back an hour lengthens neither the wait for another code nor a code's life (T1)", async () => {
  awa();
  await fill();
  await press("account-ask");
  jest.setSystemTime(Date.now() - 3_600_000);
  await settle(61_000);
  expect(screen.getByTestId("account-resend")).not.toBeDisabled();
  await press("account-edit");
  expect(screen.getByTestId("account-ask")).toHaveTextContent(tp("account.goOn"));
  await settle(540_000);
  expect(screen.getByTestId("account-ask")).toHaveTextContent(tp("account.ask"));
});

test.each(["CODE_INVALID", "CODE_EXPIRED"])(
  "%s is the code's own error, in the same words, and the account stays as it was",
  async (refused) => {
    awa();
    await fill();
    await press("account-ask");
    for (const typed of ["", "24681"]) {
      await type("account-code-field", typed);
      await press("account-confirm");
      expect([typed, screen.queryByText(tp("account.errors.codeIncomplete")) !== null]).toEqual([typed, true]);
    }
    expect(sent("POST", CHANGES)).toEqual([]);
    reply(`POST ${CHANGES}`, () => answering(422, refused, refused === "CODE_INVALID" ? { attempts_left: 3 } : {}));
    await type("account-code-field", ACCOUNT_CODE);
    await press("account-confirm");
    expect(screen.getByText(tp("account.errors.code"))).toBeTruthy();
    expect(world.accounts.get(MERCHANT)?.account?.suffix).toBe("42");
    // Typed again, it goes.
    await type("account-code-field", ACCOUNT_CODE);
    expect(screen.queryByText(tp("account.errors.code"))).toBeNull();
    await press("account-confirm");
    expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
  },
);

test("a change whose answer never came is sent again under the same key, and made once (T54)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  // The server did it, and its answer was lost.
  reply(`POST ${CHANGES}`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("account-confirm");
  expect(screen.getByTestId("account-stopped")).toBeTruthy();
  expect(screen.queryByTestId("account-line")).toBeNull();
  await press("account-retry");
  const changes = sent("POST", CHANGES);
  expect(changes).toHaveLength(2);
  expect(changes[1]?.key).toBe(changes[0]?.key);
  expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
});

/** The server makes the change, and its answer is lost on the way. */
async function loseAnswer() {
  reply(`POST ${CHANGES}`, (next) => {
    void next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("account-confirm");
  expect(screen.getByTestId("account-stopped")).toBeTruthy();
}

test("a change that may have been made can't be typed over: it's sent again as it was, or the account's page says what stands (T54)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  await loseAnswer();
  expect(screen.getByTestId("account-code-field").props.editable).toBe(false);
  expect(screen.queryByTestId("account-resend")).toBeNull();
  // Neither the number nor the code is anywhere but on this page meanwhile (T13).
  const kept = await everything();
  for (const one of [NUMBER, `+226${NUMBER}`, "70 00 00 17", ACCOUNT_CODE])
    expect([one, kept.includes(one)]).toEqual([one, false]);
  // Another tab and back: the same change is still there to send.
  await act(() => {
    router.navigate("/pro/accueil");
  });
  await settle();
  await act(() => {
    router.navigate("/pro/boutique/argent/compte/changer");
  });
  await settle();
  expect(screen.getByTestId("account-code-field").props.value).toBe(ACCOUNT_CODE);
  expect(screen.getByTestId("account-edit")).toHaveTextContent(tp("account.see"));
  await press("account-edit");
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-line")).toHaveTextContent("Réseau B · numéro se terminant par 17");
  expect(sent("POST", CHANGES)).toHaveLength(1);
});

test("the change sent again is the one that was lost, its network withdrawn meanwhile or not (T54)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  await loseAnswer();
  const made = world.accounts.get(MERCHANT);
  world.accounts.set(MERCHANT, { ...made, networks: [{ id: "net_a", name: "Réseau A" }] });
  await act(() => queryClient.invalidateQueries());
  await settle();
  await press("account-retry");
  const [first, second] = sent("POST", CHANGES);
  expect([second?.key, second?.body]).toEqual([first?.key, first?.body]);
  expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
});

test("Android's Back after a lost answer goes to the account as it stands, too", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  await loseAnswer();
  await pressBack();
  await settle();
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
});

test("a change that never left, then refused for its code: everything can be typed again", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", "111111");
  reply(`POST ${CHANGES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("account-confirm");
  expect(screen.getByTestId("account-code-field").props.editable).toBe(false);
  await press("account-retry");
  expect(screen.getByText(tp("account.errors.code"))).toBeTruthy();
  expect(screen.getByTestId("account-code-field").props.editable).toBe(true);
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
});

test("a read begun before the change never brings the last account back", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  reply(`GET ${READ}`, async (next) => {
    const old = next();
    await gate;
    return old;
  });
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.branch(world.pro.branches[0]?.branch.id ?? "", "account") });
  });
  await settle();
  await press("account-confirm");
  await act(async () => {
    open();
    await jest.advanceTimersByTimeAsync(0);
  });
  await settle();
  expect(screen.getByTestId("account-line")).toHaveTextContent(/17$/u);
});

test("a code that couldn't be asked for: « Réessayer » asks again, and a number edited since is checked first", async () => {
  awa();
  await fill();
  reply(`POST ${CODES}`, down);
  await press("account-ask");
  await type("account-phone", "7000");
  reply(`POST ${CODES}`, down);
  await press("account-ask");
  expect(screen.getByText(tp("account.errors.phone"))).toBeTruthy();
  await type("account-phone", NUMBER);
  await press("account-ask");
  expect(screen.getByTestId("account-stopped")).toBeTruthy();
  expect(sent("POST", CODES)).toHaveLength(2);
  await press("account-retry");
  expect(screen.getByTestId("account-new")).toHaveTextContent("Réseau B · 70 00 00 17");
});

test.each([
  ["networks", { networks: [{ id: "net_a", name: "Réseau A" }] }, "networkGone"],
  ["holders", { holders: ["shop"] }, "holderGone"],
] satisfies [string, Partial<FakeAccount>, "networkGone" | "holderGone"][])(
  "one of the %s withdrawn while the code is typed: the form says so and nothing is sent",
  async (_, now, words) => {
    awa();
    await fill();
    await press("account-ask");
    world.accounts.set(MERCHANT, { ...verified, ...now });
    await act(() => queryClient.invalidateQueries());
    await settle();
    expect(screen.getByTestId("account-code")).toBeTruthy();
    await type("account-code-field", ACCOUNT_CODE);
    await press("account-confirm");
    expect(screen.getByTestId("account-number")).toBeTruthy();
    expect(screen.getByText(tp(`account.errors.${words}`))).toBeTruthy();
    expect(sent("POST", CHANGES)).toEqual([]);
  },
);

test("a refused field takes the focus, a group of choices included, and the form drawn again after the server's refusal (ux §03, T51)", async () => {
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  const groups = () =>
    focus.mock.calls
      .filter(([, event]) => event === "focus")
      .map(([one]) => (one as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel);
  awa();
  await open("/pro/boutique/argent/compte/changer");
  focus.mockClear();
  await press("account-ask");
  expect(groups()).toEqual([`${tp("account.network")}. ${tp("account.errors.network")}`]);
  await press("account-network-net_b");
  await type("account-phone", NUMBER);
  focus.mockClear();
  await press("account-ask");
  expect(groups()).toEqual([`${tp("account.holder")}. ${tp("account.errors.holder")}`]);
  await press("account-holder-owner");
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  focus.mockClear();
  reply(`POST ${CHANGES}`, () => answering(422, "INVALID_REQUEST", { param: "holder" }));
  await press("account-confirm");
  expect(groups()).toEqual([`${tp("account.holder")}. ${tp("account.errors.holderGone")}`]);
  focus.mockRestore();
});

test("the code typed goes when another tab is chosen (T13)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", "246");
  await act(() => {
    router.navigate("/pro/accueil");
  });
  await settle();
  await act(() => {
    router.navigate("/pro/boutique/argent/compte/changer");
  });
  await settle();
  expect(screen.getByTestId("account-code-field").props.value).toBe("");
});

test("two presses send one code and one change", async () => {
  awa();
  await fill();
  await act(async () => {
    const ask = screen.getByTestId("account-ask");
    await Promise.all([fireEvent.press(ask), fireEvent.press(ask)]);
  });
  await settle();
  expect(sent("POST", CODES)).toHaveLength(1);
  await type("account-code-field", ACCOUNT_CODE);
  await act(async () => {
    const confirm = screen.getByTestId("account-confirm");
    await Promise.all([fireEvent.press(confirm), fireEvent.press(confirm)]);
  });
  await settle();
  expect(sent("POST", CHANGES)).toHaveLength(1);
});

test("too many tries: the server's wait counts down, and nothing is sent until it ends (T21)", async () => {
  awa();
  await fill();
  reply(`POST ${CODES}`, () => answering(429, "RATE_LIMITED", { retry_after_seconds: 90 }));
  await press("account-ask");
  expect(screen.getByTestId("account-too-many")).toHaveTextContent(/01:(30|29)/u);
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(1);
  await settle(91_000);
  expect(screen.queryByTestId("account-too-many")).toBeNull();
  await press("account-ask");
  expect(screen.getByTestId("account-code")).toBeTruthy();
});

test("too many tries with no wait given: the words say later, and nothing is held for good", async () => {
  awa();
  await fill();
  reply(`POST ${CODES}`, () => answering(429, "RATE_LIMITED"));
  await press("account-ask");
  expect(screen.getByTestId("account-too-many")).toHaveTextContent(tp("account.rateLimitedLater"));
  await press("account-ask");
  expect(screen.getByTestId("account-code")).toBeTruthy();
});

test("too many wrong codes: that wait holds the change alone, on this step and back from the other (T21)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  reply(`POST ${CHANGES}`, () => answering(429, "RATE_LIMITED", { retry_after_seconds: 600 }));
  await press("account-confirm");
  expect(screen.getByTestId("account-too-many")).toHaveTextContent(/1?[0-9]:[0-9]{2}/u);
  await press("account-edit");
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  expect(screen.getByTestId("account-confirm")).toBeDisabled();
  await press("account-confirm");
  // Another code asked for ends nothing of it.
  await settle(61_000);
  await press("account-resend");
  expect(sent("POST", CODES)).toHaveLength(2);
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  expect(sent("POST", CHANGES)).toHaveLength(1);
});

test("another code typed after a refusal that judged nothing is another change, under a key of its own (T54)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", "111111");
  reply(`POST ${CHANGES}`, () => answering(429, "RATE_LIMITED", { retry_after_seconds: 5 }));
  await press("account-confirm");
  await settle(6_000);
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  const [first, second] = sent("POST", CHANGES);
  expect(second?.key).not.toBe(first?.key);
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
});

test("a wait before another code leaves the one received to use (T21)", async () => {
  awa();
  await fill();
  await press("account-ask");
  await settle(61_000);
  reply(`POST ${CODES}`, () => answering(429, "RATE_LIMITED", { retry_after_seconds: 600 }));
  await press("account-resend");
  expect(screen.getByTestId("account-resend")).toBeDisabled();
  await type("account-code-field", ACCOUNT_CODE);
  await press("account-confirm");
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
});

test("a shop whose check was taken back meanwhile: the account's page says so (FQ129)", async () => {
  awa();
  await fill();
  world.accounts.set(MERCHANT, { ...verified, holders: [] });
  await press("account-ask");
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-reason")).toHaveTextContent(tp("account.errors.shop"));
  expect(screen.queryByTestId("account-change")).toBeNull();
  // Left once: Back goes to the money at the first press.
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/boutique/argent");
});

test("an owner who can't change the account reads why, whatever the account; the finance role reads no such line", async () => {
  awa({ ...verified, networks: [] });
  await open("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-reason")).toHaveTextContent(tp("account.noNetwork"));
  expect(screen.queryByTestId("account-change")).toBeNull();
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, ...FINANCE };
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro() }));
  await settle();
  expect(screen.queryByTestId("account-reason")).toBeNull();
  expect(screen.getByTestId("account-line")).toBeTruthy();
});

test("one account for every branch of the shop: said when the person follows more than one of them", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  world.accounts.set(MERCHANT, verified);
  await open("/pro/boutique/argent/compte");
  expect(screen.getByTestId("account-several")).toHaveTextContent(tp("account.several"));
  world.pro.branches = world.pro.branches.slice(0, 1);
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro() }));
  await settle();
  expect(screen.queryByTestId("account-several")).toBeNull();
});

test.each([
  ["network_id", "account.errors.networkGone"],
  ["phone", "account.errors.phoneRefused"],
  ["holder", "account.errors.holderGone"],
] as const)("a change refused on its %s goes back to that field, and asks for no other code", async (param, words) => {
  awa();
  await fill();
  await press("account-ask");
  await type("account-code-field", ACCOUNT_CODE);
  reply(`POST ${CHANGES}`, () => answering(422, "INVALID_REQUEST", { param }));
  await press("account-confirm");
  expect(screen.getByTestId("account-number")).toBeTruthy();
  expect(screen.getByText(tp(words))).toBeTruthy();
  if (param !== "phone") {
    // Nothing is chosen in its place: a network or a name that's gone has to be chosen again.
    await press("account-ask");
    expect(screen.getByTestId("account-number")).toBeTruthy();
  }
  if (param === "network_id") await press("account-network-net_a");
  if (param === "phone") await type("account-phone", "70000018");
  if (param === "holder") await press("account-holder-shop");
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(1);
  await press("account-confirm");
  expect(screen).toHavePathname("/pro/boutique/argent/compte");
});

test("no longer an owner: the change is refused, and Espace Pro shows where it stands (T20)", async () => {
  awa();
  await fill();
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, ...FINANCE };
  await press("account-ask");
  expect(sent("POST", CODES)).toHaveLength(1);
  expect(screen.queryByTestId("account-number")).toBeNull();
  expect(screen.getByTestId("account-line")).toHaveTextContent(/42$/u);
  expect(screen.queryByTestId("account-change")).toBeNull();
});

test("offline, the account stays readable with its time and can't be changed; what's typed stays (T52)", async () => {
  awa();
  await fill();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("account-ask")).toBeDisabled();
  await press("account-ask");
  expect(sent("POST", CODES)).toEqual([]);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  await press("account-ask");
  expect(screen.getByTestId("account-new")).toHaveTextContent("Réseau B · 70 00 00 17");
  await act(() => {
    router.dismissTo("/pro/boutique/argent/compte");
  });
  await settle();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("account-stale")).toBeTruthy();
  expect(screen.getByTestId("account-line")).toBeTruthy();
  expect(screen.getByTestId("account-change")).toBeDisabled();
});

test("the service down: what was asked can be tried again, and the page says so in its own words", async () => {
  awa();
  await fill();
  reply(`POST ${CODES}`, down);
  await press("account-ask");
  expect(screen.getByTestId("account-stopped")).toBeTruthy();
  await press("account-retry");
  expect(screen.getByTestId("account-code")).toBeTruthy();
  reply(`GET ${READ}`, down, down, down);
  queryClient.clear();
  await act(() => {
    router.dismissTo("/pro/boutique/argent/compte");
  });
  await settle(10_000);
  expect(screen.getByTestId("account-failed")).toHaveTextContent(new RegExp(tp("account.failed"), "u"));
});
