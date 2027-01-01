// Stage 4, slice 4 (docs/plans/stage-4-app-shop-money.md): « Argent de la boutique » and « Bloqué » (M18), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the way in: a line in Ventes for the owner, with sales or none; Ventes itself for the finance role;
// - who reads it: the five roles (T20), a role taken away, another branch, whose money is never the last one's;
// - the sums as sent, « réglé » for what the partner says it paid alone (T34, T38);
// - the simulation's label, there or not by the answer alone (T44);
// - offline, stopped and tried again (T52); nothing of it on the phone, and nothing of a buyer's, the partner's or the
//   account's anywhere (T9, T13, T14).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  MONEY_SENTINELS,
  pissy,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakeMoney,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const OTHER = "brn_mer_1_2";
const at = (what: string, branch = BRANCH) => `/v1/branches/${branch}/${what}`;
const FAN = "Ventilateur sur pied 16 pouces";
const some: FakeMoney = {
  sums: {
    at_partner_xof: 180_000,
    ready_xof: 40_000,
    waiting_xof: 120_000,
    blocked_xof: 20_000,
    paid_out_xof: 165_000,
    undecided_xof: 9_000,
    to_give_back_xof: 6_000,
  },
  payouts: [
    { id: "pyo_3", reference: "Z3HK-9QLD", amount: 77_000, at: "2026-12-08T06:00:00.000Z", state: "to_verify" },
    { id: "pyo_2", reference: "Q4LT-8BNH", amount: 120_000, at: "2026-12-07T08:00:00.000Z" },
    { id: "pyo_1", reference: "T9CD-3WXK", amount: 45_000, at: "2026-11-24T09:04:00.000Z" },
  ],
  sales: [
    {
      id: "ord_1",
      reference: "V5KD-8HWN",
      title: FAN,
      amount: 10_000,
      collectedAt: "2026-12-05T11:00:00.000Z",
      reasons: ["dispute"],
      caseId: "cas_shop_1",
    },
    { id: "ord_2", reference: "H6WN-2PQD", title: FAN, quantity: 2, amount: 10_000, reasons: ["partner_difference"] },
  ],
};

function awa(role?: { roles: string[]; capabilities: string[] }, zones = [gounghin], money: FakeMoney = some) {
  addMerchant("Maison Awa", zones, "approved");
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  if (role) world.pro.branches[0] = { ...access, ...role };
  world.money.set(BRANCH, money);
}
const FINANCE = { roles: ["finance"], capabilities: ["view_settlements"] };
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
const plain = (text: string) => text.replace(/[\s\u200a]+/gu, " ").trim();
const words = () => {
  const said: string[] = [];
  const read = (node: unknown): void => {
    if (typeof node === "string") said.push(plain(node));
    else if (Array.isArray(node)) node.forEach(read);
    else if (node && typeof node === "object") read((node as { children?: unknown }).children);
  };
  read(screen.toJSON());
  return said.filter(Boolean);
};
const asked = () => world.calls.filter(({ path }) => /finances|payouts|blocked-sales/u.test(path));

/** The buttons of the page itself, without the header's own two: its branch, and its arrow back. */
const pageButtons = () =>
  screen
    .queryAllByRole("button")
    .map((one) => String(one.props.testID))
    .filter((id) => !["pro-switch", "pro-header-back"].includes(id));

test("the owner opens it from Boutique: both totals as sent, and only what the partner says it paid under « Montant réglé » (F08, T34)", async () => {
  awa();
  await open("/pro/boutique");
  await press("shop-way-money");
  expect(screen).toHavePathname("/pro/boutique/argent");
  expect(screen.getByTestId("money-at-partner")).toHaveTextContent(/180.000/u);
  expect(screen.getByTestId("money-paid-out")).toHaveTextContent(/165.000/u);
  expect(new URLSearchParams(sent("GET", at("payouts"))[0]?.query).getAll("state")).toEqual(["paid"]);
  const said = words();
  expect(said).toEqual(expect.arrayContaining(["7 décembre", "24 novembre"]));
  const labels = ["money-ready", "money-waiting", "money-blocked", "money-undecided", "money-to-give-back"].map((id) =>
    plain(String(screen.getByTestId(id).props.accessibilityLabel)),
  );
  expect(labels).toEqual([
    "Prêt à verser, 40000 francs CFA",
    "En attente, 120000 francs CFA",
    "Bloqué, 20000 francs CFA",
    "Plans d’offre en cours, 9000 francs CFA",
    "À rembourser aux clients, 6000 francs CFA",
  ]);
  expect(plain(String(screen.getByTestId("money-at-partner").props.accessibilityLabel))).toBe(
    "Fonds confirmés auprès du prestataire, 180000 francs CFA",
  );
  expect(said.join(" ")).not.toContain("77 000");
  expect(screen.getByTestId("simulated")).toHaveTextContent(tb("payments.simulated"));
});

test("a payout the partner hasn't confirmed never shows as paid, even answered among them (T34)", async () => {
  awa();
  reply(`GET ${at("payouts")}`, async (next) => {
    const answer = (await next().json()) as { items: { state: string; paid_at?: string }[] };
    const items = answer.items.map(({ paid_at, ...one }, index) =>
      index === 0 ? { ...one, state: "later" } : { ...one, paid_at },
    );
    return new Response(JSON.stringify({ ...answer, items }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  await open();
  expect(screen.queryByTestId("money-payout-pyo_2")).toBeNull();
  expect(screen.getByTestId("money-payout-pyo_1")).toBeTruthy();
});

test("« Bloqué » opens each sale and why, and offers no way into a case yet (F09, T42)", async () => {
  awa();
  await open();
  await press("money-blocked");
  expect(screen).toHavePathname("/pro/boutique/argent/bloque");
  expect(screen.getByTestId("blocked-amount")).toHaveTextContent(/20.000/u);
  expect(screen.getByTestId("blocked-said")).toHaveTextContent(tp("money.others"));
  expect(screen.getByTestId("blocked-ord_1")).toHaveTextContent(new RegExp(tp("money.reasons.dispute"), "u"));
  expect(screen.getByTestId("blocked-ord_1")).toHaveTextContent(/Retiré.*5 décembre/u);
  expect(screen.getByTestId("blocked-ord_2")).toHaveTextContent(/Pas encore retiré/u);
  // The sum is for both pieces; one alone says no number (T38, T49).
  expect(within(screen.getByTestId("blocked-ord_2")).getByText(`${FAN} · 2 pièces`)).toBeTruthy();
  expect(within(screen.getByTestId("blocked-ord_1")).getByText(FAN)).toBeTruthy();
  expect(screen.getByTestId("simulated")).toBeTruthy();
  expect(pageButtons()).toEqual([]);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/boutique/argent");
});

test("the finance role's Ventes leads to it, in Boutique, and never a sale to hand over", async () => {
  awa(FINANCE);
  await open("/pro/ventes");
  expect(screen).toHavePathname("/pro/boutique/argent");
  expect(screen.getByTestId("money")).toBeTruthy();
  expect(world.calls.filter(({ path }) => /purchases|reservations/u.test(path))).toEqual([]);
  await press("money-blocked");
  expect(screen.getByTestId("blocked")).toBeTruthy();
});

test.each([
  ["manager", ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"]],
  ["sales_clerk", ["answer_requests", "confirm_prices"]],
  ["cashier", ["confirm_pickups"]],
])(
  "a %s neither sees the way to it nor opens it, and nothing is asked of the server (T20)",
  async (role, capabilities) => {
    awa({ roles: [role], capabilities });
    await open("/pro/ventes");
    expect(screen.queryByTestId("sales-money")).toBeNull();
    await act(() => {
      router.navigate("/pro/boutique");
    });
    await settle();
    expect(screen.queryByTestId("shop-way-money")).toBeNull();
    for (const url of ["/pro/boutique/argent", "/pro/boutique/argent/bloque"] as const) {
      await act(() => {
        router.navigate(url);
      });
      await settle();
      expect(screen.getByTestId("denied-money")).toBeTruthy();
    }
    expect(asked()).toEqual([]);
  },
);

test("another branch's page starts from its own money: nothing of the last one's stays on screen (T20)", async () => {
  awa(undefined, [gounghin, pissy]);
  world.money.set(OTHER, { sums: { at_partner_xof: 5_000, ready_xof: 5_000 } });
  await open();
  expect(screen.getByTestId("money-at-partner")).toHaveTextContent(/180.000/u);
  // The other branch's answer takes its time.
  const late = held();
  reply(`GET ${at("finances", OTHER)}`, late.reply);
  await press("pro-switch");
  await press(`switch-branch-${OTHER}`);
  await press("switch-open");
  await act(() => {
    router.navigate("/pro/boutique/argent");
  });
  await settle();
  expect(screen.queryByTestId("money")).toBeNull();
  expect(words().join(" ")).not.toContain("180 000");
  await late.release();
  await settle();
  expect(screen.getByTestId("money-at-partner")).toHaveTextContent(/^Fonds confirmés auprès du prestataire5.000/u);
});

test("the right taken away while it's open: nothing of it stays (T7, T20)", async () => {
  awa(FINANCE);
  await open();
  expect(screen.getByTestId("money")).toBeTruthy();
  world.pro.branches[0] = {
    ...(world.pro.branches[0] as never as object),
    roles: ["cashier"],
    capabilities: ["confirm_pickups"],
  } as never;
  await act(() => {
    router.navigate("/pro/accueil");
  });
  await settle();
  await act(() => {
    router.navigate("/pro/boutique/argent");
  });
  await settle();
  expect(screen.queryByTestId("money")).toBeNull();
  expect(queryClient.getQueryData(keys.branch(BRANCH, "money"))).toBeUndefined();
});

test("the right taken away with the page open: the next read refused turns it to « Accès refusé » (T20)", async () => {
  awa(FINANCE);
  await open();
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles: ["cashier"], capabilities: ["confirm_pickups"] };
  await press("money-blocked");
  expect(screen.getByTestId("denied-money")).toBeTruthy();
  expect(screen.queryByTestId("blocked-failed")).toBeNull();
  expect(queryClient.getQueryData(keys.branch(BRANCH, "money"))).toBeUndefined();
});

test("the label says simulated money, and is away with real money, by the answer alone (T44)", async () => {
  awa(undefined, undefined, { ...some, simulated: false });
  await open();
  expect(screen.getByTestId("money")).toBeTruthy();
  expect(screen.queryByTestId("simulated")).toBeNull();
  await press("money-blocked");
  expect(screen.getByTestId("blocked")).toBeTruthy();
  expect(screen.queryByTestId("simulated")).toBeNull();
});

test("one simulated line among them is enough for the label (T44)", async () => {
  awa(undefined, undefined, { ...some, simulated: false });
  reply(`GET ${at("payouts")}`, async (next) => {
    const answer = (await next().json()) as { items: object[] };
    const items = answer.items.map((one, index) => (index === 1 ? { ...one, simulated: true } : one));
    return new Response(JSON.stringify({ ...answer, items }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  await open();
  expect(screen.getByTestId("simulated")).toBeTruthy();
});

test("nothing for the shop yet, its payout account not given either: one sentence, no total and no way to « Bloqué »", async () => {
  awa(undefined, undefined, { wide: ["account_not_verified"] });
  await open();
  expect(screen.getByTestId("money-none")).toHaveTextContent(tp("money.none"));
  expect(screen.queryByTestId("money-at-partner")).toBeNull();
  expect(screen.queryByTestId("money-wide")).toBeNull();
  await act(() => {
    router.navigate("/pro/boutique/argent/bloque");
  });
  await settle();
  expect(screen.getByTestId("blocked-none")).toHaveTextContent(tp("money.noneBlocked"));
});

test("what the shop has to give back comes first, with the reference to give; and it's there with no other sum (FQ128)", async () => {
  const owed = {
    sums: { to_return_xof: 10_000 },
    debts: [{ reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: 10_000 }],
  };
  awa(FINANCE, undefined, owed);
  await open();
  expect(screen.queryByTestId("money-none")).toBeNull();
  const said = words()
    .join(" ")
    .replace(/\u2060/gu, "");
  expect(said).toMatch(/À rendre au prestataire 10 000 F CFA .*Référence à donner : R6YB-2KVN .*Fonds confirmés/u);
  // Neither a way to pay it here nor a way into the case, which a finance role can't open.
  expect(pageButtons()).toEqual([]);
});

test("what blocks every sale is said on both pages", async () => {
  awa(undefined, undefined, { ...some, wide: ["account_not_verified"] });
  await open();
  expect(screen.getByTestId("money-wide")).toHaveTextContent(tp("money.wide.account_not_verified"));
  await press("money-blocked");
  expect(screen.getByTestId("blocked-said")).toHaveTextContent(tp("money.wide.account_not_verified"));
  expect(screen.queryByText(tp("money.others"))).toBeNull();
});

test("offline, what was read stays with its time; opened offline, it says what it needs, and comes with the connection (T52)", async () => {
  awa();
  await open();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("money-stale")).toBeTruthy();
  expect(screen.getByTestId("money-at-partner")).toHaveTextContent(/180.000/u);
  await press("money-blocked");
  expect(screen.getByTestId("blocked-failed")).toHaveTextContent(new RegExp(tp("stopped.offlineBody"), "u"));
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByTestId("blocked")).toBeTruthy();
});

test.each(["finances", "payouts"])(
  "a read of the %s that fails says so once, and « Réessayer » reads both again",
  async (what) => {
    awa();
    // The first read and its two retries.
    const down = () => Promise.resolve(new Response("{}", { status: 503 }));
    reply(`GET ${at(what)}`, down, down, down);
    await open();
    await settle(10_000);
    expect(screen.getByTestId("money-failed")).toHaveTextContent(new RegExp(tp("money.failed"), "u"));
    expect(screen.queryByTestId("money")).toBeNull();
    await press("money-retry");
    expect(screen.getByTestId("money")).toBeTruthy();
  },
);

test("it's read again each time the page shows: a payout may have left since", async () => {
  awa();
  await open();
  await press("money-blocked");
  world.money.set(BRANCH, { ...some, sums: { ...some.sums, ready_xof: 0, on_its_way_xof: 40_000 } });
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen.getByTestId("money-on-its-way")).toHaveTextContent(/40.000/u);
  expect(screen.queryByTestId("money-ready")).toBeNull();
});

test("while it's read again, what's shown says when it was read; the server failing says so, not « Hors connexion » (T52)", async () => {
  awa();
  await open();
  await press("money-blocked");
  const late = held();
  const down = () => Promise.resolve(new Response("{}", { status: 503 }));
  // Only this page reads the payouts.
  reply(`GET ${at("payouts")}`, late.reply, down, down, down);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen.getByTestId("money-refreshing")).toHaveTextContent(/^Dernière actualisation · /u);
  expect(screen.getByTestId("money-at-partner")).toBeTruthy();
  await late.release();
  await settle();
  expect(screen.queryByTestId("money-refreshing")).toBeNull();
  expect(screen.queryByTestId("money-stale")).toBeNull();
  await press("money-blocked");
  await act(() => {
    void testRouter.back();
  });
  await settle(10_000);
  expect(screen.getByTestId("money-stale")).toHaveTextContent(new RegExp(`^${tp("stopped.unavailableTitle")}`, "u"));
  expect(screen.getByTestId("money-at-partner")).toBeTruthy();
});

test("a hundred payouts and more are all read, each once: the latest ten drawn, the older ones at a press", async () => {
  const payouts = Array.from({ length: 130 }, (_, n) => ({
    id: `pyo_${String(n)}`,
    reference: "Q4LT-8BNH",
    amount: 1_000 + n,
    at: "2026-12-07T08:00:00.000Z",
  }));
  awa(undefined, undefined, { ...some, payouts });
  await open();
  expect(sent("GET", at("payouts"))).toHaveLength(2);
  const drawn = () => screen.getAllByTestId(/^money-payout-/u).length;
  expect(drawn()).toBe(10);
  await press("money-older");
  expect(drawn()).toBe(40);
  for (let presses = 0; presses < 3; presses += 1) await press("money-older");
  expect(drawn()).toBe(130);
  expect(screen.queryByTestId("money-older")).toBeNull();
});

test("a list that never ends fails, rather than show part of the money as all of it (T38)", async () => {
  awa();
  let page = 0;
  world.replies.set(
    `GET ${at("payouts")}`,
    Array.from({ length: 200 }, () => async (next: () => Promise<Response>) => {
      page += 1;
      const answer = (await (await next()).json()) as object;
      return new Response(JSON.stringify({ ...answer, next_cursor: `more-${String(page)}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as never,
  );
  await open();
  await settle(10_000);
  expect(screen.getByTestId("money-failed")).toBeTruthy();
  expect(screen.queryByTestId("money")).toBeNull();
});

test("nothing of it is kept on the phone, nor anywhere of a buyer, the partner or the account (T9, T13, T14)", async () => {
  awa();
  await open();
  await press("money-blocked");
  const kept = persisted();
  for (const one of ["180000", "V5KD", "Q4LT", FAN, "cas_shop_1"]) expect(kept).not.toContain(one);
  const read = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map(({ state }) => state.data),
  );
  expect(read).toContain("V5KD");
  for (const one of Object.values(MONEY_SENTINELS)) {
    expect(read).not.toContain(one);
    expect(JSON.stringify(screen.toJSON())).not.toContain(one);
  }
});
