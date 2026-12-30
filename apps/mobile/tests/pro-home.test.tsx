// Slice 8d (docs/plans/stage-2-app-dashboard.md): Espace Pro's Accueil, M04, over Expo Router's testing
// library and the fake API in tests/fake-api.ts, whose counts come from the branch's own rows and only
// for the rights held there, as the server gives them (T20):
// - the owner reads what waits and how many, the pickups first (KD11), each line opening where it's
//   handled, Ventes at its filter;
// - nothing waiting: F12;
// - the cashier reads « Réservations à remettre »: the next purchases to hand over, and nothing else is asked;
// - a role reads only its own counts; one with none asks nothing;
// - the counts are read again each time Accueil shows, and kept for reading offline by numbers alone.
import { formatDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import type { TestInstance } from "test-renderer";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  LEAD_SENTINELS,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  sent,
  session,
  stockAt,
  theirOffer,
  TV,
  world,
  type FakeReservation,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";
import { proMode } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const DASHBOARD = `/v1/branches/${BRANCH}/dashboard`;
const PURCHASES = `/v1/branches/${BRANCH}/purchases`;

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben at Maison Awa · Gounghin, approved: its owner, or in the role given. */
function awa(role?: { roles: string[]; capabilities: string[] }) {
  addMerchant("Maison Awa", [gounghin], "approved");
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  if (role) world.pro.branches[0] = { ...access, ...role };
}
const CASHIER = { roles: ["cashier"], capabilities: ["confirm_pickups"] };
const CLERK = { roles: ["sales_clerk"], capabilities: ["answer_requests", "confirm_prices"] };
const MANAGER = {
  roles: ["manager"],
  capabilities: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
};
const FINANCE = { roles: ["finance"], capabilities: ["view_settlements"] };

/** A purchase to hand over at the branch: a reservation of an offer it made. */
function purchase(id: string, more: Partial<FakeReservation> = {}) {
  const branch = world.branches.get(BRANCH)?.ref;
  if (!branch) throw new Error("no branch");
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved", branch });
  return reservation(offer, { purchase_id: id, deadline: "2026-12-09T14:00:00.000Z", ...more });
}

/** Two pickups, a sale a case holds, a stock line short of what it promised, two requests without an
 * answer and an offer to reconfirm. */
function busy() {
  purchase("pur_1");
  purchase("pur_2", { deadline: "2026-12-09T12:00:00.000Z" });
  purchase("pur_held", { on_hold: true });
  stockAt(BRANCH, TV, { on_hand: 1, free: 0, reserved: 2, uncovered: 1 });
  addLead(BRANCH, { id: "int_a" });
  addLead(BRANCH, { id: "int_b" });
  addOffer(addLead(BRANCH, { id: "int_c" }), { state: "to_reconfirm" });
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url = "/pro/accueil") {
  signIn();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const go = async (href: Parameters<typeof navigation.navigate>[0]) => {
  await act(() => {
    navigation.navigate(href);
  });
  await settle();
};

/** A line's words as they're read, with plain spaces and without the hair space that ends a link. */
const wordsOf = (node: TestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : wordsOf(child))).join("");
const said = (one: TestInstance) => wordsOf(one).replace(/\s+/gu, " ").trim();
/** « Dernière actualisation · 8 décembre à 10:40 », the server's time as of now. */
const lastRead = () =>
  tp("stopped.lastRefresh", { when: formatDateTime(world.intentTime, { now: world.intentTime }) }).replace(/\s/gu, " ");
const line = (kind: string) => screen.queryByTestId(`pro-home-${kind}`);

test("the owner's Accueil is one list: what waits and how many, the reservations to hand over first (F19, KD11)", async () => {
  awa();
  busy();
  await open();
  expect(await screen.findByTestId("pro-home-todos")).toBeTruthy();
  expect(screen.getAllByRole("header").map((one) => String(one.props.children))).toEqual([tp("home.title")]);
  const lines = screen.getAllByTestId(/^pro-home-(?:pickups|held|stock|leads|offers)$/u);
  expect(lines.map((one) => said(one))).toEqual([
    "2 réservations à remettre",
    "1 réservation contestée, à ne pas remettre",
    "1 problème de stock à régler",
    "2 demandes sans réponse",
    "1 offre à reconfirmer",
  ]);
  expect(lines.every((one) => one.props.accessibilityRole === "link")).toBe(true);
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  // Read now: the time of the last refresh goes with a copy kept (T52).
  expect(screen.queryByTestId("pro-home-stale")).toBeNull();
  expect(screen.queryByTestId("pro-home-refreshing")).toBeNull();
  // The owner reads the counts alone: no purchase, no request.
  expect(sent("GET", PURCHASES)).toHaveLength(0);
  expect(world.calls.filter((call) => /\/(leads|offers|stock)$/u.test(call.path))).toHaveLength(0);
});

test("each line opens where it's handled: Ventes at its filter, the stock, Demandes, Offres", async () => {
  awa();
  busy();
  await open();
  await press("pro-home-held");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId("counter-board-filter-held").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("counter-card-pur_held")).toBeTruthy();
  // Ventes already open at another filter follows the line pressed, and its own chips still choose.
  await go("/pro/accueil");
  await press("pro-home-pickups");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId("counter-board-filter-ready").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("counter-card-pur_1")).toBeTruthy();
  await press("counter-board-filter-collected");
  expect(screen.getByTestId("counter-board-filter-collected").props.accessibilityState).toMatchObject({
    checked: true,
  });
  await go("/pro/accueil");
  await press("pro-home-stock");
  expect(screen).toHavePathname("/pro/boutique/stock");
  await go("/pro/accueil");
  await press("pro-home-leads");
  expect(screen).toHavePathname("/pro/demandes");
  await go("/pro/accueil");
  await press("pro-home-offers");
  expect(screen).toHavePathname("/pro/offres");
});

test("a purchase left open in Ventes doesn't stand in for the list a line asks for, and Back returns to it", async () => {
  awa();
  busy();
  await open("/pro/ventes");
  await press("counter-card-pur_1-open");
  expect(screen).toHavePathname("/pro/ventes/remise");
  await go("/pro/accueil");
  await press("pro-home-held");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId("counter-card-pur_held")).toBeTruthy();
  // As every link to another tab: what was left open there is still beneath, read afresh.
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/ventes/remise");
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/ventes");
});

test("« Revenir aux ventes » finds Ventes at the filter it was left at", async () => {
  awa();
  busy();
  await open("/pro/ventes");
  await press("counter-board-filter-held");
  await press("counter-card-pur_held-open");
  expect(screen).toHavePathname("/pro/ventes/remise");
  await press("handover-back");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId("counter-board-filter-held").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("counter-card-pur_held")).toBeTruthy();
});

test("a line opens its list as it is now, not as an earlier visit left it: Demandes, Offres and the stock", async () => {
  awa();
  await open("/pro/demandes");
  expect(screen.getByText(tp("empty.requestsTitle"))).toBeTruthy();
  await go("/pro/offres");
  expect(screen.getByText(tp("empty.offersTitle"))).toBeTruthy();
  await go("/pro/boutique/stock");
  expect(screen.getByTestId("stock-settled")).toBeTruthy();
  // Within the lists' stale time: only the line pressed reads them again.
  busy();
  await go("/pro/accueil");
  await press("pro-home-leads");
  expect(screen.queryByText(tp("empty.requestsTitle"))).toBeNull();
  expect(screen.getByTestId("leads-item-int_a")).toBeTruthy();
  await go("/pro/accueil");
  await press("pro-home-offers");
  expect(screen.queryByText(tp("empty.offersTitle"))).toBeNull();
  await go("/pro/accueil");
  await press("pro-home-stock");
  expect(screen.queryByTestId("stock-settled")).toBeNull();
  expect(screen.getByTestId("stock-list")).toBeTruthy();
});

test("a list left open an earlier visit ago is read again when its tab shows, once", async () => {
  awa();
  await open("/pro/demandes");
  expect(screen.getByText(tp("empty.requestsTitle"))).toBeTruthy();
  const leads = `/v1/branches/${BRANCH}/leads`;
  const reads = sent("GET", leads).length;
  await go("/pro/accueil");
  addLead(BRANCH, { id: "int_a" });
  await settle(60 * 60 * 1000);
  expect(sent("GET", leads)).toHaveLength(reads);
  await go("/pro/demandes");
  expect(sent("GET", leads)).toHaveLength(reads + 1);
  expect(screen.getByTestId("leads-item-int_a")).toBeTruthy();
});

test("nothing waiting: F12 says so, and what will appear there", async () => {
  awa();
  await open();
  expect(await screen.findByTestId("pro-home-none")).toBeTruthy();
  expect(screen.getByText(tp("empty.homeTitle"))).toBeTruthy();
  expect(screen.getByText(tp("empty.homeBody"))).toBeTruthy();
});

test("the counts are read again each time Accueil shows: what was just done elsewhere has left them", async () => {
  awa();
  busy();
  await open();
  expect(line("pickups")).toHaveTextContent("2 réservations", { exact: false });
  const read = sent("GET", DASHBOARD).length;
  await press("pro-home-pickups");
  const one = world.reservations.find((it) => it.purchase_id === "pur_1");
  if (one) one.state = "collected";
  await go("/pro/accueil");
  expect(sent("GET", DASHBOARD).length).toBe(read + 1);
  expect(line("pickups")).toHaveTextContent("1 réservation", { exact: false });
});

test("a copy kept says when it was read while it's read again, and no longer once it's fresh (T52)", async () => {
  awa();
  await open();
  expect(screen.getByTestId("pro-home-none")).toBeTruthy();
  await go("/pro/boutique");
  // Two hours later on the server, a purchase to hand over that this phone hasn't read.
  const readAt = lastRead();
  world.intentTime = new Date(Date.parse(world.intentTime) + 2 * 60 * 60 * 1000).toISOString();
  purchase("pur_1");
  const slow = held();
  reply(`GET ${DASHBOARD}`, slow.reply);
  await go("/pro/accueil");
  expect(screen.getByTestId("pro-home-none")).toBeTruthy();
  expect(said(screen.getByTestId("pro-home-refreshing"))).toBe(readAt);
  await slow.release();
  await settle();
  expect(line("pickups")).toHaveTextContent("1 réservation", { exact: false });
  expect(screen.queryByTestId("pro-home-refreshing")).toBeNull();
});

test("a role reads only its own counts (T20)", async () => {
  awa(CLERK);
  busy();
  await open();
  expect(line("leads")).toBeTruthy();
  expect(line("offers")).toBeTruthy();
  for (const kind of ["pickups", "held", "stock"]) expect([kind, line(kind)]).toEqual([kind, null]);
});

test("a manager with nothing waiting isn't told of pickups they'll never see", async () => {
  awa(MANAGER);
  await open();
  expect(await screen.findByTestId("pro-home-none")).toBeTruthy();
  expect(screen.getByText(tp("empty.homeTitle"))).toBeTruthy();
  expect(screen.queryByText(tp("empty.homeBody"))).toBeNull();
});

test("Finance finds the branch's money there, and Accueil reads its own count alone (M04 / Finance, T20)", async () => {
  awa(FINANCE);
  busy();
  await open();
  expect(await screen.findByTestId("pro-home-money")).toBeTruthy();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  expect(screen.queryByTestId("pro-home-todos")).toBeNull();
  expect(world.calls.map((call) => call.path).filter((path) => path.startsWith("/v1/branches/"))).toEqual([DASHBOARD]);
  await press("sales-money");
  expect(screen).toHavePathname("/pro/ventes");
  expect(await screen.findByTestId("money")).toBeTruthy();
});

test("a role with nothing there at all reads that nothing waits", async () => {
  awa({ roles: ["manager"], capabilities: ["publish_offers"] });
  await open();
  expect(await screen.findByTestId("pro-home-none")).toBeTruthy();
  expect(screen.queryByText(tp("empty.homeBody"))).toBeNull();
  expect(screen.queryByTestId("sales-money")).toBeNull();
});

test("the cashier reads « Réservations à remettre »: the next ones and the search, from the list Ventes keeps (F01)", async () => {
  awa(CASHIER);
  busy();
  await open();
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  expect(proMode()).toBe("Espace Pro · Caisse");
  expect(screen.getAllByRole("header").map((one) => String(one.props.children))).toEqual([tp("home.counter.title")]);
  // The nearest deadline first; the one a case holds isn't to hand over.
  const cards = screen.getAllByTestId(/^counter-card-pur_[a-z0-9]+$/u).map((one) => String(one.props.testID));
  expect(cards).toEqual(["counter-card-pur_2", "counter-card-pur_1"]);
  expect(screen.getAllByText("43 pouces · Smart TV · Wi-Fi · Neuf · quantité 1")).toHaveLength(2);
  // The title says they're to hand over: no card says it again, and no way to more when all are there.
  expect(screen.queryByTestId("counter-card-pur_2-state")).toBeNull();
  expect(String(screen.getByTestId("counter-card-pur_2-open").props.accessibilityLabel)).not.toContain(
    tp("counter.filters.ready"),
  );
  expect(screen.queryByTestId("pro-home-more")).toBeNull();
  expect(sent("GET", DASHBOARD)).toHaveLength(0);

  await press("counter-card-pur_2-open");
  expect(screen).toHavePathname("/pro/ventes/remise");
  // Back from the purchase finds the sales beneath it, never an empty tab.
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/ventes");
  await go("/pro/accueil");
  await press("pro-home-search");
  expect(screen).toHavePathname("/pro/ventes/comptoir");
});

test("the cashier reads the next three only, with the way to them all, and is told when there's none", async () => {
  awa(CASHIER);
  for (const [n, hour] of [
    [1, "15"],
    [2, "12"],
    [3, "18"],
    [4, "10"],
  ] as const)
    purchase(`pur_${String(n)}`, { deadline: `2026-12-09T${hour}:00:00.000Z` });
  await open();
  await screen.findByTestId("pro-home-counter");
  const cards = screen.getAllByTestId(/^counter-card-pur_[0-9]$/u).map((one) => String(one.props.testID));
  expect(cards).toEqual(["counter-card-pur_4", "counter-card-pur_2", "counter-card-pur_1"]);
  // Ventes, left on another filter, shows them all the same.
  await go("/pro/ventes");
  await press("counter-board-filter-held");
  await go("/pro/accueil");
  await press("pro-home-more");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId("counter-board-filter-ready").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("counter-card-pur_3")).toBeTruthy();
  await go("/pro/accueil");
  for (const one of world.reservations) one.state = "collected";
  await act(() => queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "purchases") }));
  await settle();
  expect(screen.getByTestId("pro-home-none")).toHaveTextContent(tp("counter.none.ready"));
});

test("offline, the counts kept read with the time they came, by numbers alone (T8, T9, T52)", async () => {
  awa();
  busy();
  await open();
  await screen.findByTestId("pro-home-todos");
  expect(queryClient.getQueryData(keys.branch(BRANCH, "dashboard"))).toMatchObject({
    data: { pickups: 2, held: 1, stock: 1, leads: 2, offers: 1, serverTime: world.intentTime },
  });
  const kept = persisted();
  for (const secret of [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone])
    expect(kept).not.toContain(secret);
  expect(kept).toContain('"dashboard"');
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(said(screen.getByTestId("pro-home-stale"))).toContain(lastRead());
  expect(line("pickups")).toBeTruthy();
});

test("a first read that fails says so, and « Réessayer » reads again", async () => {
  awa();
  busy();
  const down = refusal(503, "UNAVAILABLE");
  reply(`GET ${DASHBOARD}`, down, down, down);
  await open();
  await settle(10_000);
  expect(screen.getByTestId("pro-home-failed")).toBeTruthy();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  await press("pro-home-retry");
  expect(await screen.findByTestId("pro-home-todos")).toBeTruthy();
});

test("a right lost meanwhile takes its counts with it, and the cashier's view follows (T20)", async () => {
  awa();
  busy();
  await open();
  await screen.findByTestId("pro-home-todos");
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, ...CASHIER };
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro() }));
  await settle();
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  expect(line("leads")).toBeNull();
});

test("a right given meanwhile: its count is read at once, and nothing says that nothing waits before it", async () => {
  awa(MANAGER);
  purchase("pur_1");
  await open();
  expect(await screen.findByTestId("pro-home-none")).toBeTruthy();
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  const down = refusal(503, "UNAVAILABLE");
  reply(`GET ${DASHBOARD}`, down, down, down);
  world.pro.branches[0] = { ...access, capabilities: [...MANAGER.capabilities, "confirm_pickups"] };
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro() }));
  await settle();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  expect(screen.getByTestId("pro-home-loading")).toBeTruthy();
  await settle(10_000);
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  await press("pro-home-retry");
  expect(line("pickups")).toHaveTextContent("1 réservation", { exact: false });
});

test("the cashier's first read that fails says so, the search still there, and « Réessayer » reads again", async () => {
  awa(CASHIER);
  busy();
  const down = refusal(503, "UNAVAILABLE");
  reply(`GET ${PURCHASES}`, down, down, down);
  await open();
  await settle(10_000);
  expect(screen.getByTestId("pro-home-failed")).toBeTruthy();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  expect(screen.getByTestId("pro-home-search")).toBeTruthy();
  await press("pro-home-retry");
  expect(await screen.findByTestId("counter-card-pur_2")).toBeTruthy();
});

test("offline, the cashier keeps the next purchases with the time they were read (T52)", async () => {
  awa(CASHIER);
  busy();
  await open();
  await screen.findByTestId("counter-card-pur_2");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(said(screen.getByTestId("pro-home-stale"))).toContain(lastRead());
  expect(screen.getByTestId("counter-card-pur_2")).toBeTruthy();
});

test("someone with no business yet lands on Boutique (D3)", async () => {
  await open();
  expect(screen).toHavePathname("/pro/boutique");
});
