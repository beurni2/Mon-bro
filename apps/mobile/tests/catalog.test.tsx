// M11 as a person uses it (docs/plans/stage-1-app-pro-catalog-stock.md, docs/plans/simple-count.md),
// over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - the stock lists the products the branch sells (Mes produits), each with its numbers or « pas encore
//   compté », which opens its count; one is added in Mes produits, nothing else is searched here;
// - a count sends the line's version (0 for a product not counted yet), and a count against a line that
//   moved is shown again with the number typed (T22);
// - a discrepancy takes units below stock on hand, with what happened; the server's refusals said;
// - a person without `adjust_stock` sees F11 and no action; offline, the lines read from the phone
//   with their time, and nothing is sent (T52);
// - after ADR-052, a line is a variant in one condition: each named, read, moved and keyed by both.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AccessibilityInfo } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { CATALOG_TASKS } from "../src/pro/words.ts";
import { readToTheEnd } from "./body.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  HISENSE,
  installFakeApi,
  json,
  pissy,
  POLO_M,
  POLO_S,
  refusal,
  registered,
  removeFakeApi,
  reply,
  RIZ,
  sent,
  SERVER_TIME,
  session,
  stockAt,
  TCL,
  TV,
  type Movement,
  world,
} from "./fake-api.ts";
import { proBranch } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each new command its own key, as on a phone (tests/setup.ts gives every one the same).
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  forgetDrafts();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const MOVES = `/v1/branches/${BRANCH}/stock-movements`;
const NNBSP = "\u202F";
const NBSP = "\u00A0";
// The testing library folds every white space, no-break ones included, into a space before it
// matches: read a text as it is where its no-break spaces are what the test checks.
const AS_IS = { normalizer: (text: string) => text };
// M11's stock line, count by count: each count held whole (no-break spaces inside it), and the dot
// after it kept at the end of a line (a no-break space before it), so a line breaks only after a dot.
const stockLine = (...counts: string[]) => counts.map((count) => count.replace(/ /g, NBSP)).join(`${NBSP}· `);
/** The numbers a count starts from, as its form says them, with nothing held. */
const recorded = (n: number) =>
  `Enregistré : ${String(n)} en boutique · 0 réservé · ${String(n)} ${n < 2 ? "libre" : "libres"}`;
/** A line's words, free stock alone or with what's held: « Neuf · 10 en boutique · 0 réservé · 10 libres ». */
const freeLine = (condition: string, n: number) =>
  stockLine(condition, `${String(n)} en boutique`, "0 réservé", `${String(n)} ${n < 2 ? "libre" : "libres"}`);

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin. */
async function openAs(url: string, status = "approved") {
  addMerchant("Maison Awa", [gounghin], status);
  signIn();
  return renderRouter(app, { initialUrl: url });
}

/** Ben works at Maison Awa's branch with a role that may not move stock. */
function staff(capabilities = ["answer_requests"], roles = ["sales_clerk"]) {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles,
        capabilities,
      },
    ],
    invitations: [],
  };
  signIn();
}

/** The television and the rice as catalog v2 publishes them (an entry's id and title are its variant's id
 * and label, ADR-044). */
const TV_ENTRY = { ...HISENSE, id: TV.id, title: TV.label };
const RIZ_ENTRY = { ...HISENSE, id: RIZ.id, title: RIZ.label };

/** What the stock's list says, top to bottom: each product's whole label. */
const listed = () => screen.getAllByTestId(/^stock-line-/u).map((one) => one.props.accessibilityLabel as string);
const notCounted = (label: string, condition: string) => `${label}. ${condition}${NBSP}· pas encore compté`;
/** The television published new and used: the catalog takes a move in either (ADR-052). */
const tvBothWays = () => world.entries.push({ ...TV_ENTRY, conditions: ["new", "used"] });

const writesSent = () => world.calls.filter((call) => call.method !== "GET");

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

/** What the cache's next save writes to the phone (src/api/cache.ts `persistOptions`). */
const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

test("M06 / Aucune offre leads to the requests alone: what a shop sells is Mes produits' (docs/plans/simple-count.md)", async () => {
  await openAs("/pro/offres");
  expect(await screen.findByTestId("pro-see-requests")).toBeTruthy();
  expect(screen.queryByTestId("pro-catalog")).toBeNull();
});

test("a product of Mes produits not counted yet stands in the stock, saying so; it opens its first count, sent at version 0, then its history", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TV_ENTRY);
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${TV.id}-new`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/comptage");
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "new" });
  expect(screen.getByText(TV.label)).toBeTruthy();
  expect(screen.getByTestId("stock-count-new")).toBeTruthy();
  // Mes produits named it: neither the catalog's variant nor its entry is read.
  expect(world.calls.filter((call) => call.path.startsWith("/v1/catalog/"))).toEqual([]);

  // The branch whose stock it counts, right above the save (T20).
  expect(screen.getByTestId("dock-place")).toHaveTextContent("Maison Awa · Gounghin");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(screen.getByText(tp("stock.errors.counted"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "1 200");
  await fireEvent.changeText(screen.getByTestId("stock-count-note"), " Inventaire de contrôle ");
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  const [count] = sent("POST", MOVES);
  expect(count?.body).toEqual({
    reason: "count",
    variant_id: TV.id,
    condition: "new",
    counted_on_hand: 1200,
    expected_version: 0,
    note: "Inventaire de contrôle",
  });
  expect(count?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(screen.getByText(tp("stock.reason.countFirst"))).toBeTruthy();
  expect(screen.getByText(`1${NNBSP}200${NBSP}unités`)).toBeTruthy();
  expect(screen.getByText("Inventaire de contrôle")).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.free")}, 1${NNBSP}200${NBSP}unités`)).toBeTruthy();
  // The line and its history are kept for offline reading.
  const saved = savedCache();
  expect(saved).toContain('"stock"');
  expect(saved).toContain('"movements"');
  // Counted, it stands in the list with its numbers, once.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(listed()).toEqual([
    `${RIZ.label}. ${freeLine("Neuf", 3)}`,
    `${TV.label}. ${stockLine("Neuf", `1${NNBSP}200 en boutique`, "0 réservé", `1${NNBSP}200 libres`)}`,
  ]);
});

test("the stock lists what Mes produits sells: paused and unavailable too, not what was removed there or left the catalog, unless it still has a line", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, HISENSE, { state: "paused" });
  registered(BRANCH, POLO_M, { availability: "unavailable" });
  registered(BRANCH, POLO_S, { state: "removed" });
  registered(BRANCH, TCL, { variant_status: "archived" });
  registered(BRANCH, RIZ_ENTRY, { state: "removed" });
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  stockAt(BRANCH, TV, { on_hand: 1, free: 0, reserved: 2, uncovered: 1 });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  // What's to settle first, then what's counted, then the rest, each by name.
  expect(listed()).toEqual([
    expect.stringContaining(`${TV.label}. ${tp("stock.short", { units: `1${NBSP}unité` })}`),
    `${RIZ.label}. ${freeLine("Neuf", 3)}`,
    notCounted(HISENSE.title, "Neuf"),
    notCounted(POLO_M.title, "Neuf"),
  ]);
});

test("a product sold new and used is there twice, each counted in its own condition, nothing asked", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  registered(BRANCH, TV_ENTRY);
  registered(BRANCH, TV_ENTRY, { condition: "used" });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(listed()).toEqual([notCounted(TV.label, "Neuf"), notCounted(TV.label, "D’occasion")]);
  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-used`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.queryAllByRole("radio")).toEqual([]);
  expect(screen.getByTestId("stock-article-condition")).toHaveTextContent("D’occasion");
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "5");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "used", counted_on_hand: 5, expected_version: 0 },
  ]);
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(listed()).toEqual([`${TV.label}. ${freeLine("D’occasion", 5)}`, notCounted(TV.label, "Neuf")]);
});

test("a count has the product, its price and Accueil's counts read again: it can take a product out of what buyers see (T4; ADR-090)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  registered(BRANCH, TV_ENTRY);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  const others = ["product", "prices", "dashboard"].map((what) => keys.branch(BRANCH, what));
  for (const key of others) queryClient.setQueryData(key, { data: {}, at: SERVER_TIME });
  const again = () => others.map((key) => queryClient.getQueryState(key)?.isInvalidated);
  const reads = () => sent("GET", `/v1/branches/${BRANCH}/products`).length;
  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-new`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "0");
  expect(again()).toEqual([false, false, false]);
  const before = reads();
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(again()).toEqual([true, true, true]);
  expect(reads()).toBeGreaterThan(before);
});

test("a product counted past the first hundred lines isn't said to be uncounted: every page of the stock is read", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  for (let n = 1; n <= 100; n += 1) {
    const name = `Article ${String(n).padStart(3, "0")}`;
    stockAt(BRANCH, { ...TV, id: `var_${String(n)}`, label: name }, { on_hand: n });
  }
  stockAt(BRANCH, TV, { on_hand: 7 });
  registered(BRANCH, TV_ENTRY);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  await readToTheEnd("stock-list");
  expect(listed()).toHaveLength(101);
  expect(listed().at(-1)).toBe(`${TV.label}. ${freeLine("Neuf", 7)}`);
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf)).toEqual([
    { limit: "100" },
    { limit: "100", cursor: "100" },
  ]);
});

test("a product removed from Mes produits leaves the stock with its last unit; one still sold stays at zero", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, RIZ_ENTRY, { state: "removed" });
  registered(BRANCH, TV_ENTRY);
  stockAt(BRANCH, RIZ, { on_hand: 1 });
  stockAt(BRANCH, TV, { on_hand: 0 });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(listed()).toEqual([`${RIZ.label}. ${freeLine("Neuf", 1)}`, `${TV.label}. ${freeLine("Neuf", 0)}`]);
  world.stock.set(BRANCH, []);
  stockAt(BRANCH, RIZ, { on_hand: 0 });
  stockAt(BRANCH, TV, { on_hand: 0 });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  expect(listed()).toEqual([`${TV.label}. ${freeLine("Neuf", 0)}`]);
});

test("the numbers show while Mes produits is still being read, and nothing above moves once it is; coming back reads both again", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, HISENSE);
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  signIn();
  const products = held();
  reply(`GET /v1/branches/${BRANCH}/products`, products.reply);
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${RIZ.id}-new`)).toBeTruthy();
  expect(listed()).toEqual([`${RIZ.label}. ${freeLine("Neuf", 3)}`]);
  expect(screen.getByText(tp("loading"))).toBeTruthy();
  await products.release();
  expect(await screen.findByTestId(`stock-line-${HISENSE.id}-new`)).toBeTruthy();
  expect(listed()).toEqual([`${RIZ.label}. ${freeLine("Neuf", 3)}`, notCounted(HISENSE.title, "Neuf")]);
  expect(screen.queryByText(tp("loading"))).toBeNull();

  // A product added meanwhile, on this phone or another, is there on the way back.
  await fireEvent.press(screen.getByTestId(`stock-line-${RIZ.id}-new`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  registered(BRANCH, TV_ENTRY);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId(`stock-line-${TV.id}-new`)).toBeTruthy();
});

test("products that can't be read never hide the stock; with no line either, the page waits with Réessayer, never says there's none", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TV_ENTRY);
  const failed = refusal(500, "INTERNAL");
  reply(`GET /v1/branches/${BRANCH}/products`, failed, failed, failed);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId("pro-retry", {}, { timeout: 5000 }));
  expect(await screen.findByTestId(`stock-line-${TV.id}-new`)).toBeTruthy();

  await screen.unmount();
  queryClient.clear();
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  reply(`GET /v1/branches/${BRANCH}/products`, failed, failed, failed);
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  // The phone is online and the numbers fresh: under them, what's missing and Réessayer.
  expect(await screen.findByTestId("stock-retry", {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText(tp("stopped.unavailableTitle"))).toBeTruthy();
  expect(screen.getByText(tp("stopped.unavailableBody"))).toBeTruthy();
  expect(screen.queryByTestId("stock-stale")).toBeNull();
  expect(listed()).toEqual([`${RIZ.label}. ${freeLine("Neuf", 3)}`]);
  await fireEvent.press(screen.getByTestId("stock-retry"));
  expect(await screen.findByTestId(`stock-line-${TV.id}-new`)).toBeTruthy();
  expect(screen.queryByText(tp("stopped.unavailableTitle"))).toBeNull();
});

test("a count against a line that moved since it started is refused, shown again with the new counts and the number typed, then confirmed (T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const line = stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-count-counts")).toBeTruthy();
  expect(screen.getByText(recorded(10))).toBeTruthy();
  // Meanwhile, at the counter: two sold; and the line is read again behind the count's back.
  Object.assign(line, { counts: { on_hand: 8, free: 8, reserved: 0, pooled: 0 }, version: 2 });
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "stock") });
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "stock", TV.id) });
  });
  // The count still shows, and sends, the line it started from: the person hasn't seen the sale.
  expect(screen.getByText(recorded(10))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByText(recorded(8))).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [refused, confirmed] = sent("POST", MOVES);
  expect(refused?.body).toMatchObject({ counted_on_hand: 9, expected_version: 1 });
  expect(confirmed?.body).toMatchObject({ counted_on_hand: 9, expected_version: 2 });
  expect(confirmed?.key).not.toBe(refused?.key);
});

test("a count reads its line afresh when it opens, never from the copy kept on the phone (T52, T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 8 });
  Object.assign(world.stock.get(BRANCH)?.[0] ?? {}, { version: 2 });
  signIn();
  // The phone kept an older copy of the line.
  queryClient.setQueryData(keys.branch(BRANCH, "stock", TV.id), {
    data: {
      variant: { id: TV.id, label: TV.label },
      counts: { on_hand: 10, free: 10, reserved: 0, pooled: 0 },
      version: 1,
      updated_at: SERVER_TIME,
    },
    at: SERVER_TIME,
  });
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByText(recorded(8))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "8");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES)[0]?.body).toMatchObject({ expected_version: 2 });
});

test("a count whose answer is lost is sent again as it was, with the same key, and recorded once (T54)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-count-retry"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [first, second] = sent("POST", MOVES);
  expect(second?.body).toEqual(first?.body);
  expect(second?.key).toBe(first?.key);
  expect(world.movements).toHaveLength(1);
});

test("a number changed after a lost answer is sent as the screen shows it: a new move, which the line's version keeps from doubling (T54, T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "5");
  await fireEvent.press(screen.getByTestId("stock-count-retry"));

  // The first count was recorded: the second, from the version it started at, is refused, and the
  // line shows as it is now with the number typed, for the person to confirm.
  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByText(recorded(9))).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("5");
  const [first, second] = sent("POST", MOVES);
  expect(second?.body).toMatchObject({ counted_on_hand: 5, expected_version: 1 });
  expect(second?.key).not.toBe(first?.key);
  expect(world.movements).toHaveLength(1);
});

test("a count belongs to the branch it opened for: another branch chosen closes it, and nothing typed goes to the other (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt("brn_mer_1_2", TV, { on_hand: 40 });
  signIn();
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByText(recorded(10))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("role")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  // Pissy's stock list stands where Gounghin's count was.
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(screen.getByText(freeLine("Neuf", 40), AS_IS)).toBeTruthy();
  expect(screen.queryByTestId("stock-counted")).toBeNull();
  expect(writesSent()).toEqual([]);
});

test("a count started from an article's history goes back to that history, not a second one", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${TV.id}-new`));
  await fireEvent.press(await screen.findByTestId("stock-count"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 9${NBSP}unités`)).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
});

test("a discrepancy takes the units below stock on hand, with what happened, and its history says so", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  await fireEvent.press(await screen.findByTestId("stock-gap"));
  expect(await screen.findByTestId("stock-gap-form")).toBeTruthy();
  // Nothing is reserved or in a Plan d'offre: F38's warning would be untrue.
  expect(screen.queryByTestId("stock-gap-check")).toBeNull();

  await fireEvent.changeText(screen.getByTestId("stock-present"), "10");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(screen.getByText(tp("stock.errors.notBelow", { n: "10" }))).toBeTruthy();
  expect(screen.getByText(tp("stock.errors.motive"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-present"), "7");
  expect(screen.getByText(tp("stock.gapPreview", { units: `3${NBSP}unités` }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(writesSent()).toEqual([]);

  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse au déchargement");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [gap] = sent("POST", MOVES);
  expect(gap?.body).toEqual({
    reason: "discrepancy",
    variant_id: TV.id,
    condition: "new",
    quantity: 3,
    expected_version: 1,
    note: "Casse au déchargement",
  });
  expect(screen.getByText(tp("stock.reason.discrepancy"))).toBeTruthy();
  expect(screen.getByText(`−3${NBSP}unités`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 7${NBSP}unités`)).toBeTruthy();
});

test("a reservation's hold and release read in the history by their own words, naming no one (FQ48)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10, free: 10 });
  const at = (minute: string, reason: "reserve" | "release", free: number, reserved: number) => ({
    id: `mvt_${reason}`,
    branch_id: BRANCH,
    variant: { id: TV.id, label: TV.label },
    condition: "new" as const,
    reason,
    on_hand_delta: 0,
    free_delta: reason === "reserve" ? -2 : 2,
    reserved_delta: reason === "reserve" ? 2 : -2,
    pooled_delta: 0,
    counts_after: { on_hand: 10, free, reserved, pooled: 0 },
    version_after: reason === "reserve" ? 2 : 3,
    // Planted: a name the app must never keep or show beside a reservation's movement (FQ48).
    recorded_by: { source: "reservation" as const, display_name: "SENTINEL_BUYER_NAME" },
    recorded_at: `2026-12-09T07:${minute}:00.000Z`,
  });
  world.movements.unshift(at("10", "reserve", 8, 2));
  world.movements.unshift(at("40", "release", 10, 0));
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByText(tp("stock.reason.reserve"))).toBeTruthy();
  expect(screen.getByText(tp("stock.reason.release"))).toBeTruthy();
  // What was held and released, none of it off the shelf: never « +0 unités ».
  expect(screen.getByText(`2${NBSP}unités réservées`)).toBeTruthy();
  expect(screen.getByText(`2${NBSP}unités libérées`)).toBeTruthy();
  expect(screen.queryByText(`+0${NBSP}unités`)).toBeNull();
  expect(screen.getAllByText(new RegExp(`^${tp("stock.byReservation")} · `))).toHaveLength(2);
  expect(screen.queryByText(new RegExp(tp("stock.byBranch")))).toBeNull();
  expect(screen.queryByText(/SENTINEL_BUYER_NAME/)).toBeNull();
  expect(savedCache()).not.toContain("SENTINEL_BUYER_NAME");
});

test("a reservation handed over at the counter reads in the history by its own words, its units handed over, by the person who confirmed it (the api lane's slice 6)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 8, free: 8 });
  world.movements.unshift({
    id: "mvt_handover",
    branch_id: BRANCH,
    variant: { id: TV.id, label: TV.label },
    condition: "new",
    reason: "handover",
    on_hand_delta: -2,
    free_delta: 0,
    reserved_delta: -2,
    pooled_delta: 0,
    counts_after: { on_hand: 8, free: 8, reserved: 0, pooled: 0 },
    version_after: 3,
    recorded_by: { source: "branch", display_name: "Awa" },
    recorded_at: "2026-12-09T07:10:00.000Z",
    // Planted: a buyer and a pickup code the whitelist must drop, never shown or kept (T9, FQ48).
    buyer: { display_name: "SENTINEL_BUYER_NAME" },
    pickup_code: "SENTINEL_PICKUP_CODE",
  } as Movement);
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByText(tp("stock.reason.handover"))).toBeTruthy();
  // The units left the shelf with their buyer: said in words (part 6's R02), not signed.
  expect(screen.getByText(`2${NBSP}unités remises`)).toBeTruthy();
  expect(screen.getByText(new RegExp("^Awa · "))).toBeTruthy();
  expect(screen.queryByText(new RegExp(tp("stock.byReservation")))).toBeNull();
  expect(screen.queryByText(/SENTINEL_/)).toBeNull();
  expect(savedCache()).not.toContain("SENTINEL_");
});

test("a Plan d'offre's units read in the history by their own words: set aside, reserved for its buyers, given back, by Mon Bro and no one else (Stage 6)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 40, free: 39, reserved: 1 });
  const planned = (
    minute: string,
    reason: "pool" | "allot" | "unpool",
    [free, reserved, pooled]: [number, number, number],
    after: [number, number, number],
  ) =>
    ({
      id: `mvt_${reason}`,
      branch_id: BRANCH,
      variant: { id: TV.id, label: TV.label },
      condition: "new",
      reason,
      on_hand_delta: 0,
      free_delta: free,
      reserved_delta: reserved,
      pooled_delta: pooled,
      counts_after: { on_hand: 40, free: after[0], reserved: after[1], pooled: after[2] },
      version_after: 3,
      // Planted: a buyer the whitelist must drop, never shown or kept (T9, FQ48).
      recorded_by: { source: "campaign", display_name: "SENTINEL_BUYER_NAME" },
      recorded_at: `2026-12-09T07:${minute}:00.000Z`,
    }) as unknown as Movement;
  world.movements.unshift(planned("10", "pool", [-30, 0, 30], [10, 0, 30]));
  world.movements.unshift(planned("20", "allot", [0, 1, -1], [10, 1, 29]));
  world.movements.unshift(planned("30", "unpool", [29, 0, -29], [39, 1, 0]));
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  for (const reason of ["pool", "allot", "unpool"] as const)
    expect(await screen.findByText(tp(`stock.reason.${reason}`))).toBeTruthy();
  // What became of the units, none of them off the shelf: never signed, never « +0 unité ».
  expect(screen.getByText(`30${NBSP}unités mises de côté`)).toBeTruthy();
  expect(screen.getByText(`1${NBSP}unité réservée`)).toBeTruthy();
  expect(screen.getByText(`29${NBSP}unités libérées`)).toBeTruthy();
  expect(screen.getAllByText(new RegExp(`^${tp("stock.byReservation")} · `))).toHaveLength(3);
  expect(screen.queryByText(/SENTINEL_/)).toBeNull();
  expect(savedCache()).not.toContain("SENTINEL_");
});

/** One movement of a Plan d'offre, or of a buyer's reservation, as the ledger has it: `n` from the newest. */
const movedBy = (n: number, reason: "pool" | "allot" | "unpool" | "reserve", campaign: string | null, units = 1) =>
  ({
    id: `mvt_${String(n)}`,
    branch_id: BRANCH,
    variant: { id: TV.id, label: TV.label },
    condition: "new",
    reason,
    on_hand_delta: 0,
    free_delta: reason === "pool" || reason === "reserve" ? -units : reason === "unpool" ? units : 0,
    reserved_delta: reason === "allot" || reason === "reserve" ? units : 0,
    pooled_delta: reason === "pool" ? units : reason === "reserve" ? 0 : -units,
    counts_after: { on_hand: 200, free: 50, reserved: 100, pooled: 50 },
    version_after: 200 - n,
    recorded_by: { source: campaign ? "campaign" : "reservation" },
    ...(campaign ? { campaign_id: campaign } : {}),
    recorded_at: new Date(Date.parse("2026-12-09T08:00:00.000Z") - n * 1_000).toISOString(),
  }) as Movement;
const historyLines = () =>
  screen
    .getAllByTestId(/^stock-movement-/u)
    .map((row) => String(row.props.accessibilityLabel).split(". ")[0]?.replace(/\s/gu, " "));

test("a plan's buyers are one line of the history with all their units, whatever was recorded among them; another plan's are another line (Stage 6)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 200, free: 50, reserved: 100, pooled: 50 });
  // Each buyer's is recorded by itself: two plans that succeed at the same time, a buyer's reservation and what one of
  // them gives back come among them.
  world.movements.unshift(
    movedBy(1, "allot", "plan_a", 2),
    movedBy(2, "allot", "plan_b"),
    movedBy(3, "allot", "plan_a"),
    movedBy(4, "reserve", null),
    movedBy(5, "unpool", "plan_a", 6),
    movedBy(6, "allot", "plan_b"),
    movedBy(7, "allot", "plan_a"),
    movedBy(8, "allot", "plan_c"),
    movedBy(9, "pool", "plan_a", 10),
  );
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-movement-buyers-plan_a")).toBeTruthy();
  expect(historyLines().slice(0, 6)).toEqual([
    "Réservé aux acheteurs d’un Plan d’offre, 4 unités réservées",
    "Réservé aux acheteurs d’un Plan d’offre, 2 unités réservées",
    "Réservation d’un acheteur, 1 unité réservée",
    "Retour d’un Plan d’offre, 6 unités libérées",
    "Réservé à un acheteur d’un Plan d’offre, 1 unité réservée",
    "Mis de côté pour un Plan d’offre, 10 unités mises de côté",
  ]);
});

test("a plan's buyers say « Au moins » until what was set aside for them is read, then their whole number (Stage 6)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 200, free: 50, reserved: 100, pooled: 50 });
  // Sixty buyers and a reservation among them, over the fifty of a page: it ends on that reservation. Another plan was
  // read whole.
  world.movements.unshift(
    movedBy(1, "allot", "plan_b"),
    movedBy(2, "allot", "plan_b"),
    movedBy(3, "pool", "plan_b", 2),
    ...Array.from({ length: 46 }, (_, at) => movedBy(at + 4, "allot", "plan_a")),
    movedBy(50, "reserve", null),
    ...Array.from({ length: 14 }, (_, at) => movedBy(at + 51, "allot", "plan_a")),
    movedBy(65, "pool", "plan_a", 60),
  );
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-movement-buyers-plan_a")).toBeTruthy();
  const planB = "Réservé aux acheteurs d’un Plan d’offre, 2 unités réservées";
  expect(historyLines()).toEqual([
    planB,
    "Mis de côté pour un Plan d’offre, 2 unités mises de côté",
    "Réservé aux acheteurs d’un Plan d’offre, Au moins 46 unités réservées",
    "Réservation d’un acheteur, 1 unité réservée",
  ]);
  await fireEvent.press(screen.getByTestId("stock-older"));
  expect(await screen.findByText(`60${NBSP}unités réservées`)).toBeTruthy();
  expect(historyLines().slice(0, 5)).toEqual([
    planB,
    "Mis de côté pour un Plan d’offre, 2 unités mises de côté",
    "Réservé aux acheteurs d’un Plan d’offre, 60 unités réservées",
    "Réservation d’un acheteur, 1 unité réservée",
    "Mis de côté pour un Plan d’offre, 60 unités mises de côté",
  ]);
  // The phone keeps the last fifty alone, as before (T9).
  expect(savedCache()).not.toContain("mvt_51");
});

test("reserved units a discrepancy didn't find: the line and its history say how many are missing, free stock 0 (the api lane's slice 5 part 2)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const short = { on_hand: 3, free: 0, reserved: 5, pooled: 0, uncovered: 2 };
  stockAt(BRANCH, TV, short);
  world.movements.unshift({
    id: "mvt_gap",
    branch_id: BRANCH,
    variant: { id: TV.id, label: TV.label },
    condition: "new",
    reason: "discrepancy",
    on_hand_delta: -4,
    free_delta: -2,
    reserved_delta: 0,
    pooled_delta: 0,
    uncovered_delta: 2,
    counts_after: short,
    version_after: 1,
    note: "Casse",
    recorded_by: { source: "branch", display_name: "Awa" },
    recorded_at: "2026-12-09T07:10:00.000Z",
  });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  // Each count whole, never a figure above its word; what's missing said first, in its own sentence.
  expect(await screen.findByText(stockLine("Neuf", "3 en boutique", "5 réservés", "0 libre"), AS_IS)).toBeTruthy();
  const missing = tp("stock.checkTitle", { units: `2${NBSP}unités` });
  expect(screen.getByText(tp("stock.short", { units: `2${NBSP}unités` }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-new`));
  expect(await screen.findByText(missing)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.reserved")}, 5${NBSP}unités`)).toBeTruthy();
  expect(screen.getByText(tp("stock.removed", { units: `4${NBSP}unités` }))).toBeTruthy();
  // New reservations of the line pause until a count settles it (spec §9): F38's words, here too.
  expect(screen.getByTestId("stock-history-check")).toBeTruthy();
});

test("a discrepancy past free stock, recorded with reserved units missing (the api lane's slice 5 part 2): the answer's counts in the history and the list, its uncovered_delta never kept", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const line = stockAt(BRANCH, TV, { on_hand: 7, free: 2, reserved: 5 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  // Nothing typed yet: nothing said of what's reserved but the number recorded.
  expect(await screen.findByTestId("stock-gap-counts")).toBeTruthy();
  expect(screen.queryByTestId("stock-gap-check")).toBeNull();
  // Within free stock the écart leaves every reservation its units: no warning.
  await fireEvent.changeText(screen.getByTestId("stock-present"), "6");
  expect(screen.queryByTestId("stock-gap-check")).toBeNull();
  // Past free stock it leaves 2 reserved units missing: the warning says how many.
  await fireEvent.changeText(screen.getByTestId("stock-present"), "3");
  expect(screen.getByTestId("stock-gap-check")).toBeTruthy();
  expect(screen.getByText(tp("stock.willTitle", { units: `2${NBSP}unités` }))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  const short = { on_hand: 3, free: 0, reserved: 5, pooled: 0, uncovered: 2 };
  // The server as the api lane's slice 5 part 2 answers: the line recorded, then its movement.
  const recorded = () => {
    line.counts = short;
    line.version = 2;
    return Promise.resolve(
      json(201, {
        id: "mvt_gap",
        branch_id: BRANCH,
        variant: { id: TV.id, label: TV.label },
        condition: "new",
        reason: "discrepancy",
        on_hand_delta: -4,
        free_delta: -2,
        reserved_delta: 0,
        pooled_delta: 0,
        uncovered_delta: 2,
        counts_after: short,
        version_after: 2,
        note: "Casse",
        recorded_by: { source: "branch", display_name: "Awa" },
        recorded_at: "2026-12-09T07:10:00.000Z",
      }),
    );
  };
  reply(`POST ${MOVES}`, recorded);
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES)[0]?.body).toMatchObject({ reason: "discrepancy", quantity: 4 });
  expect(screen.getByText(tp("stock.checkTitle", { units: `2${NBSP}unités` }))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.free")}, 0${NBSP}unité`)).toBeTruthy();
  expect(screen.getByTestId("stock-history-check")).toBeTruthy();
  expect(savedCache()).toContain('"uncovered":2');
  expect(savedCache()).not.toContain("uncovered_delta");
});

test("a count below what's reserved warns that reservations would lack their units; at or above it, nothing", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 7, free: 2, reserved: 5 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "5");
  expect(screen.queryByTestId("stock-count-check")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "4");
  expect(screen.getByTestId("stock-count-check")).toBeTruthy();
  expect(screen.getByText(tp("stock.willTitle", { units: `1${NBSP}unité` }))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "");
  expect(screen.queryByTestId("stock-count-check")).toBeNull();
});

test("a line already short: counting or removing units says every promised unit that will be missing, those missing before included", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 3, free: 0, reserved: 4, pooled: 1, uncovered: 2 });
  signIn();
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  const missing = tp("stock.willTitle", { units: `4${NBSP}unités` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "1");
  expect(screen.getByText(missing)).toBeTruthy();
  await act(() => {
    navigation.push(`/pro/boutique/comptage?variant=${TV.id}`);
  });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "1");
  expect(router.getPathname()).toBe("/pro/boutique/comptage");
  expect(screen.getByText(missing)).toBeTruthy();
});

test("the stock list keeps each count whole, its dot at the end of a line: a line breaks only between counts", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10, free: 5, reserved: 5 });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByText(stockLine("Neuf", "10 en boutique", "5 réservés", "5 libres"), AS_IS)).toBeTruthy();
});

test("a line with no reserved unit missing says nothing of it", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10, free: 5, reserved: 5 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-counts-reserved")).toBeTruthy();
  expect(screen.queryByTestId("stock-history-check")).toBeNull();
});

test("the server's refusals are said: not enough stock for the discrepancy, with what it can take, and a reference no longer active", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "2");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Vol");
  reply(`POST ${MOVES}`, refusal(409, "STOCK_CONFLICT", { available: 4 }));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.shortTitle"))).toBeTruthy();
  // What the answer says this discrepancy can take: free stock, then, once the api lane's slice 5 part
  // 2 lets a discrepancy uncover reservations, stock on hand; never called free stock.
  expect(screen.getByText(tp("stock.errors.shortGapBody", { units: `4${NBSP}unités` }))).toBeTruthy();
  expect(screen.queryByText(tp("stock.errors.shortBody", { units: `4${NBSP}unités` }))).toBeNull();

  reply(`POST ${MOVES}`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
});

const variantReads = () => world.calls.filter((call) => call.path.startsWith("/v1/catalog/variants/")).length;

/** Studio merges the rice into `steps` references in a row (the last active), moving its units to the
 * last one's line, as the api lane's merges do (services/api/src/studio-merge.ts). */
function mergeRice(steps: number) {
  const chain = Array.from({ length: steps }, (_, at) => ({
    ...RIZ,
    id: `var_riz_parfume_${String(at + 1)}`,
    label: `Riz parfumé · sac de 25 kg · réf. ${String(at + 1)}`,
  }));
  const all = [RIZ, ...chain].map((one) => world.variants.find((each) => each.id === one.id) ?? one);
  all.forEach((variant, at) => {
    const into = all[at + 1];
    if (into) Object.assign(variant, { status: "merged", merged_into: { id: into.id, label: into.label } });
  });
  for (const variant of chain) if (!world.variants.includes(variant)) world.variants.push(variant);
  const last = chain[chain.length - 1] ?? RIZ;
  world.stock.set(BRANCH, []);
  stockAt(BRANCH, last, { on_hand: 10 });
  return last;
}

test("a count on a reference Studio merged meanwhile names the reference it became, through every merge, and opens it", async () => {
  // The api lane's note of 2026-12-10: a movement on a merged variant answers STATE_CONFLICT; the
  // reference it became is `getVariant`'s `merged_into`, which can chain. Its stock moved with the merge.
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${RIZ.id}-new`));
  await fireEvent.press(await screen.findByTestId("stock-count"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");

  const survivor = mergeRice(2);
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  // The page is drawn again from its top with the panel (F31): said once, whatever is in view.
  expect(said.mock.calls).toEqual([
    [`${tp("stock.errors.mergedTitle")}. ${tp("stock.errors.merged", { label: survivor.label })}`],
  ]);
  expect(screen.getByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  expect(sent("GET", `/v1/catalog/variants/${RIZ.id}`)).toHaveLength(1);
  expect(sent("GET", "/v1/catalog/variants/var_riz_parfume_1")).toHaveLength(1);
  expect(sent("POST", MOVES)).toHaveLength(1);
  // Nothing more to send on this reference: no save, the number typed held, one way on (F31).
  expect(screen.queryByTestId("stock-count-save")).toBeNull();
  expect(screen.getByTestId("stock-counted").props).toMatchObject({ value: "8", editable: false });

  await fireEvent.press(screen.getByTestId("stock-open-next"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  expect(router.getSearchParams()).toEqual({ variant: survivor.id, condition: "new" });
  expect(screen.getByText(survivor.label)).toBeTruthy();
  // Back goes to the list read again, the merged reference gone from it, never to its dead history.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId(`stock-line-${survivor.id}-new`)).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(screen.queryByTestId(`stock-line-${RIZ.id}-new`)).toBeNull();
  // Nothing was sent again: the person counts under the reference it became, from its own line.
  expect(sent("POST", MOVES)).toHaveLength(1);
});

test("merges are followed five deep, no further; an article new to the branch isn't said to have moved stock", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  // Opened by a link: the rice isn't in this branch's stock, nor in Mes produits.
  const survivor = mergeRice(5);
  world.stock.set(BRANCH, []);
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "3");
  // The count read the rice once to name it (no line here); the look-up then reads each of the six.
  const before = variantReads();
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.mergedNew", { label: survivor.label }))).toBeTruthy();
  expect(variantReads() - before).toBe(6);
});

test("six merges deep, the reference reads as no longer active, with nowhere to go", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  mergeRice(6);
  const before = variantReads();
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.queryByTestId("stock-open-next")).toBeNull();
  expect(variantReads() - before).toBe(6);
});

test("a discrepancy on a merged reference: a failed or offline look-up says so with Réessayer, then the reference it became", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "8");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  const survivor = mergeRice(1);

  reply(`GET /v1/catalog/variants/${RIZ.id}`, refusal(500, "INTERNAL"));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-gap-stopped")).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
  expect(screen.queryByTestId("stock-gap-waiting")).toBeNull();

  // Offline: the look-up fails at once instead of waiting for the network (never paused).
  await act(() => {
    onlineManager.setOnline(false);
  });
  reply(`GET /v1/catalog/variants/${RIZ.id}`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("stock-gap-retry"));
  expect(await screen.findByText(tp("stopped.offlineTitle"))).toBeTruthy();
  expect(sent("GET", `/v1/catalog/variants/${RIZ.id}`)).toHaveLength(2);
  await act(() => {
    onlineManager.setOnline(true);
  });

  await fireEvent.press(screen.getByTestId("stock-gap-retry"));
  expect(await screen.findByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
  expect(screen.queryByTestId("stock-gap-save")).toBeNull();
  expect(screen.queryByTestId("stock-gap-counts")).toBeNull();
  expect(screen.getByTestId("stock-present").props).toMatchObject({ value: "8", editable: false });
  expect(screen.getByTestId("stock-motive").props).toMatchObject({ value: "Casse", editable: false });
  expect(screen.getByTestId("stock-open-next")).toBeTruthy();
  expect(sent("POST", MOVES)).toHaveLength(3);
});

/** The phone loses the network, then has it back: every read on the screen is tried again. */
async function backOnline() {
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(1000);
  });
}

test("a merged reference's page stands once the phone is back online, though its line reads as gone: what was typed and the way on (F31)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "8");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  mergeRice(1);
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-open-next")).toBeTruthy();
  const reads = sent("GET", `/v1/branches/${BRANCH}/stock`).length;
  await backOnline();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).length).toBeGreaterThan(reads);
  expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByText(RIZ.label)).toBeTruthy();
  expect(screen.getByTestId("stock-present").props.value).toBe("8");
  expect(screen.getByTestId("stock-open-next")).toBeTruthy();
  expect(screen.queryByTestId("stock-gap-save")).toBeNull();
});

test("the same for a count, though its line reads as gone (F31)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  mergeRice(1);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-open-next")).toBeTruthy();
  const reads = sent("GET", `/v1/branches/${BRANCH}/stock`).length;
  await backOnline();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).length).toBeGreaterThan(reads);
  expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByText(RIZ.label)).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props).toMatchObject({ value: "8", editable: false });
  expect(screen.queryByTestId("stock-count-save")).toBeNull();
});

test("a first count whose reference was merged meanwhile, its product gone from Mes produits with it: the page names both and stands (F31)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, RIZ_ENTRY, { condition: "used" });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}&condition=used` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "3");
  mergeRice(1);
  world.stock.set(BRANCH, []);
  world.products.set(BRANCH, []);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-open-next")).toBeTruthy();
  const reads = sent("GET", `/v1/branches/${BRANCH}/products`).length;
  // Past the products' half minute, so they're read again.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await backOnline();
  expect(sent("GET", `/v1/branches/${BRANCH}/products`).length).toBeGreaterThan(reads);
  expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByText(RIZ.label)).toBeTruthy();
  expect(screen.getByText(occasion)).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props).toMatchObject({ value: "3", editable: false });
});

test("a discrepancy on a reference Studio archived meanwhile says it's no longer active, with nowhere to go", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "8");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  const tv = world.variants.find((one) => one.id === TV.id);
  if (tv) tv.status = "archived";
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.queryByTestId("stock-open-next")).toBeNull();
  expect(sent("GET", `/v1/catalog/variants/${TV.id}`)).toHaveLength(1);
  // Nothing can land on it any more: the save and what was typed are held.
  expect(screen.getByTestId("stock-gap-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("stock-present").props).toMatchObject({ value: "8", editable: false });
});

test("Boutique's Stock de la boutique with nothing sold yet says to add products first, as Mes produits does, which stands beneath; Back leads there, then to the stock", async () => {
  const router = await openAs("/pro/boutique");
  await fireEvent.press(await screen.findByTestId("verification-stock"));
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(screen.getByText(tp("stock.emptyTitle"))).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
  const add = screen.getByTestId("stock-add");
  expect(add).toHaveTextContent(tp("products.add"));
  await fireEvent.press(add);
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/recherche");
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits");
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
});

test("a role without the right to manage stock sees F11 at the stock, and neither it nor its products are read", async () => {
  staff();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("role-stock"));
  expect(await screen.findByTestId("denied-stock")).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.stockTitle"))).toBeTruthy();
  expect(world.calls.filter((call) => /\/(stock|products)/u.test(call.path))).toEqual([]);
  await fireEvent.press(screen.getByTestId("denied-back"));
  expect(router.getPathname()).toBe("/pro/boutique");
});

test.each([
  ["a cashier", "cashier", "confirm_pickups"],
  ["finance staff", "finance", "view_settlements"],
])(
  "%s may propose no product: a typed link goes back to Mes produits (the api lane's catalog.propose)",
  async (_who, role, task) => {
    staff([task], [role]);
    const router = await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
    expect(await screen.findByTestId("products-none")).toBeTruthy();
    expect(router.getPathname()).toBe("/pro/boutique/produits");
    expect(screen.queryByTestId("products-add")).toBeNull();
    expect(sent("POST", "/v1/catalog/proposals")).toEqual([]);
  },
);

test("the active branch decides: a cashier there is offered no proposal, though a sales clerk at another branch", async () => {
  staff(["confirm_pickups"], ["cashier"]);
  world.pro.branches.push({
    branch: { id: "brn_awa_2", merchant_id: "mer_awa", name: "Maison Awa", zone: pissy },
    roles: ["sales_clerk"],
    capabilities: ["answer_requests", "confirm_prices"],
  });
  await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(screen.queryByTestId("products-add")).toBeNull();
});

test("the app's tasks that may propose are the server's (services/api/src/authz/decide.ts CATALOG_TASKS)", () => {
  const server = readFileSync(join(__dirname, "../../../services/api/src/authz/decide.ts"), "utf8");
  const list = /export const CATALOG_TASKS[^=]*=\s*\[([^\]]*)\]/.exec(server)?.[1] ?? "";
  const tasks = [...list.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  expect(tasks.length).toBeGreaterThan(0);
  expect([...CATALOG_TASKS].sort()).toEqual(tasks.sort());
});

test("a stock read refused NOT_FOUND (the grant gone, as the server answers) reads Espace Pro again; with no branch left, back to Boutique", async () => {
  staff(["adjust_stock"]);
  reply("GET /v1/branches/brn_awa/stock", () => {
    world.pro.branches = [];
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await screen.findByTestId("pro-no-shop").catch(() => null);
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(sent("GET", "/v1/me/pro").length).toBe(2);
});

test("a stock read refused NOT_FOUND with another branch still listed: that branch's stock", async () => {
  staff(["adjust_stock"]);
  world.pro.branches.push({
    branch: { id: "brn_awa_2", merchant_id: "mer_awa", name: "Maison Awa", zone: pissy },
    roles: ["manager"],
    capabilities: ["adjust_stock"],
  });
  reply("GET /v1/branches/brn_awa/stock", () => {
    world.pro.branches = world.pro.branches.filter((one) => one.branch.id !== "brn_awa");
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(sent("GET", "/v1/branches/brn_awa_2/stock").length).toBeGreaterThan(0);
});

test("an article's history refused NOT_FOUND reads Espace Pro once, though its reads were refused together", async () => {
  staff(["adjust_stock"]);
  stockAt("brn_awa", TV, { on_hand: 10 });
  reply(`GET /v1/branches/brn_awa/stock-movements`, () => {
    world.pro.branches = [];
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(sent("GET", "/v1/me/pro").length).toBe(2);
});

test("a stock read refused because the right is gone reads Espace Pro again, then shows F11 (403: defensive, the server answers NOT_FOUND)", async () => {
  staff(["adjust_stock"]);
  reply("GET /v1/branches/brn_awa/stock", () => {
    const access = world.pro.branches[0];
    if (access) access.capabilities = ["answer_requests"];
    return Promise.resolve(refusal(403, "FORBIDDEN"));
  });
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("denied-stock")).toBeTruthy();
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(1);
});

test("a sales clerk may propose a product", async () => {
  staff(["answer_requests", "confirm_prices"]);
  await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
  expect(await screen.findByTestId("propose")).toBeTruthy();
});

test("offline, the stock shows what was read with the older of its two reads' times, and its moves wait", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  registered(BRANCH, HISENSE);
  signIn();
  // Mes produits was answered three hours before the numbers.
  reply(`GET /v1/branches/${BRANCH}/products`, async (next) => {
    const body = (await next().json()) as object;
    return json(200, { ...body, server_time: new Date(Date.parse(SERVER_TIME) - 3 * 3_600_000).toISOString() });
  });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${RIZ.id}-new`)).toBeTruthy();
  expect(screen.getByText(freeLine("Neuf", 3), AS_IS)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("stock-stale")).toHaveTextContent(
    /Dernière actualisation\s·\s9\sdécembre\sà\s5\sh/u,
  );
  // A product not counted yet still says so; its first count needs its line read afresh: it waits.
  expect(listed()).toContain(notCounted(HISENSE.title, "Neuf"));
  expect(screen.getByTestId("stock-add").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId(`stock-line-${HISENSE.id}-new`));
  expect(await screen.findByTestId("stock-count-waiting")).toBeTruthy();
  expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-new`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  expect(screen.getByTestId("stock-history-stale")).toBeTruthy();
  expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("stock-count").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("stock-gap").props.accessibilityState).toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

// After ADR-052 (docs/plans/stage-2-app-mes-produits.md, "the stock line's condition"): a branch may
// hold a variant new and used, each its own line.

const queryOf = (call: { query: string } | undefined) => Object.fromEntries(new URLSearchParams(call?.query ?? ""));
const neuf = tp("products.condition.new");
const occasion = tp("products.condition.used");

test("a variant held new and used: two lines, each named, each opening its own history, read by variant and condition", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${TV.id}-new`)).toBeTruthy();
  expect(screen.getByText(freeLine(neuf, 10), AS_IS)).toBeTruthy();
  expect(screen.getByText(freeLine(occasion, 2), AS_IS)).toBeTruthy();

  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-used`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  expect(screen.getByText(occasion)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 2${NBSP}unités`)).toBeTruthy();
  const stockReads = sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf);
  expect(stockReads).toContainEqual({ variant_id: TV.id, condition: "used", limit: "1" });
  expect(queryOf(sent("GET", MOVES).at(-1))).toEqual({ variant_id: TV.id, condition: "used", limit: "50" });
});

test("a count and a discrepancy on the used line send its condition and move that line alone", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  await screen.findByTestId("stock-history");
  await fireEvent.press(await screen.findByTestId("stock-count"));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.getByText(occasion)).toBeTruthy();
  // The condition is known: nothing asked, and the catalog isn't read.
  expect(screen.queryAllByRole("radio")).toEqual([]);
  expect(world.calls.filter((call) => call.path.startsWith("/v1/catalog/"))).toEqual([]);
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "4");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("stock-gap"));
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "3");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Écran fêlé");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();

  const [count, gap] = sent("POST", MOVES).map((call) => call.body);
  expect(count).toMatchObject({ reason: "count", variant_id: TV.id, condition: "used", expected_version: 1 });
  expect(gap).toMatchObject({ reason: "discrepancy", variant_id: TV.id, condition: "used", quantity: 1 });
  const lines = world.stock.get(BRANCH) ?? [];
  expect(lines.find((one) => one.condition === "used")?.counts.on_hand).toBe(3);
  expect(lines.find((one) => one.condition === "new")).toMatchObject({ version: 1, counts: { on_hand: 10 } });
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 3${NBSP}unités`)).toBeTruthy();
});

test("a condition the catalog no longer allows is refused in words, nothing moved", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  // Studio's latest version allows used alone; Mes produits still holds it new.
  world.entries.push({ ...TV_ENTRY, conditions: ["used"] });
  registered(BRANCH, TV_ENTRY);
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${TV.id}-new`));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "1");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.condition"))).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "new", counted_on_hand: 1, expected_version: 0 },
  ]);
  expect(world.movements).toEqual([]);
  expect((world.stock.get(BRANCH) ?? [])[0]).toMatchObject({ condition: "used", version: 1, counts: { on_hand: 2 } });
});

test("a count on the used line that moved meanwhile reads the used line again and confirms at its version (T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  const used = stockAt(BRANCH, TV, { on_hand: 5 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}&condition=used` });
  expect(await screen.findByText(recorded(5))).toBeTruthy();
  Object.assign(used, { counts: { on_hand: 4, free: 4, reserved: 0, pooled: 0 }, version: 2 });
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "3");
  const reads = sent("GET", `/v1/branches/${BRANCH}/stock`).length;
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByText(recorded(4))).toBeTruthy();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).slice(reads).map(queryOf)).toContainEqual({
    variant_id: TV.id,
    condition: "used",
    limit: "1",
  });
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [refused, confirmed] = sent("POST", MOVES).map((call) => call.body);
  expect(refused).toMatchObject({ condition: "used", expected_version: 1 });
  expect(confirmed).toMatchObject({ condition: "used", expected_version: 2, counted_on_hand: 3 });
  expect((world.stock.get(BRANCH) ?? []).find((one) => one.condition === "new")).toMatchObject({ version: 1 });
});

test("a count on a used line Studio merged meanwhile opens the reference it became in the same condition", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}&condition=used` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  const survivor = mergeRice(1);
  world.stock.set(BRANCH, []);
  stockAt(BRANCH, survivor, { on_hand: 10 }, "used");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-open-next"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: survivor.id, condition: "used" });
  expect(screen.getByText(occasion)).toBeTruthy();
});

test("a Stage 1 link without a condition opens the new line, read as new", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(screen.getByText(neuf)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 10${NBSP}unités`)).toBeTruthy();
  expect(queryOf(sent("GET", MOVES).at(-1))).toEqual({ variant_id: TV.id, condition: "new", limit: "50" });
});

test("what's to settle comes first in the stock's list, the rest in the server's order", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 1, free: 0, reserved: 1 });
  stockAt(BRANCH, TV, { on_hand: 1, free: 0, reserved: 2, uncovered: 1 });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(screen.getAllByTestId(/^stock-line-/u).map((one) => one.props.testID as string)).toEqual([
    `stock-line-${TV.id}-new`,
    `stock-line-${RIZ.id}-new`,
  ]);
  // One alone reads in the singular.
  expect(screen.getByText(stockLine("Neuf", "1 en boutique", "1 réservé", "0 libre"), AS_IS)).toBeTruthy();
  expect(screen.getByText(tp("stock.short", { units: `1${NBSP}unité` }))).toBeTruthy();
});
