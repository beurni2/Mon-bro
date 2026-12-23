// M07 and M11 as a person uses them (docs/plans/stage-1-app-pro-catalog-stock.md), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the search sends 2 characters or more once the typing settles; each result names its pack; no
//   result offers the proposal; "Je ne trouve pas mon produit" only for a role that may propose (the
//   proposal itself, Mes produits' F12 since slice 3b, is tests/proposals.test.tsx);
// - choosing a reference opens its count; a count sends the line's version (0 for a new article),
//   and a count against a line that moved is shown again with the number typed (T22);
// - a discrepancy takes units below stock on hand, with what happened; the server's refusals said;
// - a person without `adjust_stock` sees F11 and no action; offline, the lines read from the phone
//   with their time, and nothing is sent (T52);
// - after ADR-052, a line is a variant in one condition: each named, read, moved and keyed by both;
//   a count of an article held in neither asks the condition when the catalog allows two.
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
import { CATALOG_TASKS } from "../src/pro/CatalogFlow.tsx";
import { forgetDrafts } from "../src/pro/drafts.ts";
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
  refusal,
  removeFakeApi,
  reply,
  RIZ,
  sent,
  SERVER_TIME,
  session,
  stockAt,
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

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function search(words: string) {
  await fireEvent.changeText(await screen.findByTestId("catalog-search"), words);
  await settle();
}

const searches = () => sent("GET", "/v1/catalog/variants");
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

test("M06's Catalogue partagé opens M07; the search waits for 2 characters and for the typing to settle, and each result names its pack", async () => {
  const router = await openAs("/pro/offres");
  await fireEvent.press(await screen.findByTestId("pro-catalog"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/offres/catalogue");

  await search("r");
  expect(screen.getByTestId("catalog-short")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("catalog-search"), "riz");
  await fireEvent.changeText(screen.getByTestId("catalog-search"), "riz 25 ");
  expect(screen.getByTestId("catalog-loading")).toBeTruthy();
  expect(searches()).toEqual([]);
  await settle();

  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(searches()).toHaveLength(1);
  expect(searches()[0]?.query).toBe("?q=riz%2025&limit=20");
  // F23: the product with its brand, its pack under them, said once, « Pas de photo ».
  expect(screen.getByText("Riz parfumé · Marque du Marché")).toBeTruthy();
  expect(screen.getAllByText(`Sac de 25${NBSP}kg`)).toHaveLength(1);
  expect(screen.getByText(tp("products.photoNone"))).toBeTruthy();
  expect(screen.getByText(tp("catalog.check"))).toBeTruthy();
  expect(screen.queryByTestId(`catalog-result-${TV.id}`)).toBeNull();
  // A search is read, never saved on the phone.
  expect(savedCache()).not.toContain('"catalog"');
});

test("offline, the search says so at once instead of waiting, and sends nothing (T52)", async () => {
  await openAs("/pro/offres/catalogue");
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await search("riz");
  expect(await screen.findAllByTestId("catalog-stopped")).not.toHaveLength(0);
  expect(screen.queryByTestId("catalog-loading")).toBeNull();
  expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
  expect(searches()).toEqual([]);
});

test("choosing a reference opens its count in Boutique; the first count sends version 0, then its history shows the initial count", async () => {
  const router = await openAs("/pro/offres/catalogue");
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/comptage");
  expect(screen.getByText(TV.label)).toBeTruthy();
  expect(screen.getByTestId("stock-count-new")).toBeTruthy();
  // No read of the variant: the search's answer named it.
  expect(sent("GET", `/v1/catalog/variants/${TV.id}`)).toEqual([]);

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
  // From M07: the rice isn't in this branch's stock yet.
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

test("the same for a count opened on an article the catalog doesn't publish, whose entry is read again too (F31)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  mergeRice(1);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-open-next")).toBeTruthy();
  const again = held();
  reply(`GET /v1/catalog/entries/${RIZ.id}`, again.reply);
  const reads = sent("GET", `/v1/catalog/entries/${RIZ.id}`).length;
  await backOnline();
  expect(sent("GET", `/v1/catalog/entries/${RIZ.id}`).length).toBeGreaterThan(reads);
  // The entry's read is on its way: the page stays, never the wait in its place.
  expect(screen.getByTestId("stock-open-next")).toBeTruthy();
  await again.release();
  expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props).toMatchObject({ value: "8", editable: false });
  expect(screen.queryByTestId("stock-count-save")).toBeNull();
});

test("a count whose condition was chosen, its reference merged and its entry archived with it: the page names the condition and stands (F31)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.entries.push({ ...HISENSE, id: RIZ.id, title: RIZ.label, conditions: ["new", "used"] });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.press(await screen.findByTestId("stock-condition-used"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "3");
  await screen.findByTestId("stock-count-new");
  mergeRice(1);
  world.stock.set(BRANCH, []);
  const entry = world.entries.find((one) => one.id === RIZ.id);
  if (entry) entry.status = "archived";
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-open-next")).toBeTruthy();
  // Past the entry's half minute, so it's read again.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  const reads = sent("GET", `/v1/catalog/entries/${RIZ.id}`).length;
  await backOnline();
  expect(sent("GET", `/v1/catalog/entries/${RIZ.id}`).length).toBeGreaterThan(reads);
  expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByText(occasion)).toBeTruthy();
  expect(screen.queryByTestId("stock-condition-used")).toBeNull();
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

test("Boutique's Stock de la boutique opens F16 with no article, and Ouvrir le catalogue opens M07 inside Boutique, whose Back returns to the stock", async () => {
  const router = await openAs("/pro/boutique");
  await fireEvent.press(await screen.findByTestId("verification-stock"));
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(screen.getByText(tp("stock.emptyTitle"))).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
  await fireEvent.press(screen.getByTestId("stock-catalog"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/catalogue");
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
});

test("a role without the right to manage stock sees F11 at the stock, no read of it, and results it can't choose", async () => {
  staff();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("role-stock"));
  expect(await screen.findByTestId("denied-stock")).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.stockTitle"))).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/stock"))).toEqual([]);
  await fireEvent.press(screen.getByTestId("denied-back"));
  expect(router.getPathname()).toBe("/pro/boutique");

  await act(() => {
    navigation.push("/pro/offres/catalogue");
  });
  await search("riz");
  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`catalog-choose-${RIZ.id}`)).toBeNull();
  expect(screen.queryByText(tp("catalog.check"))).toBeNull();
});

test("a cashier searches the catalog but is offered no proposal, and a typed link goes back to Mes produits (the api lane's catalog.propose)", async () => {
  staff(["confirm_pickups"], ["cashier"]);
  const router = await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("riz");
  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
  await act(() => {
    navigation.push("/pro/offres/proposer");
  });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits");
  expect(sent("POST", "/v1/catalog/proposals")).toEqual([]);
});

test("finance staff search the catalog and are offered no proposal either", async () => {
  staff(["view_settlements"], ["finance"]);
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
});

test("the active branch decides: a cashier there is offered no proposal, though a sales clerk at another branch", async () => {
  staff(["confirm_pickups"], ["cashier"]);
  world.pro.branches.push({
    branch: { id: "brn_awa_2", merchant_id: "mer_awa", name: "Maison Awa", zone: pissy },
    roles: ["sales_clerk"],
    capabilities: ["answer_requests", "confirm_prices"],
  });
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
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

test("a sales clerk is offered the proposal", async () => {
  staff(["answer_requests", "confirm_prices"]);
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-not-found")).toBeTruthy();
});

test("offline, the stock shows what was read with the time of its last answer, and its moves wait", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${RIZ.id}-new`)).toBeTruthy();
  expect(screen.getByText(freeLine("Neuf", 3), AS_IS)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("stock-stale")).toBeTruthy();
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

/** The TV published in catalog v2, new and used (its entry's id is its Stage 1 id, ADR-044). */
function tvBothWays() {
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new", "used"] });
}

const queryOf = (call: { query: string } | undefined) => Object.fromEntries(new URLSearchParams(call?.query ?? ""));
const neuf = tp("products.condition.new");
const occasion = tp("products.condition.used");

test("a variant held new and used: two lines, each named, each opening its own history, read by variant and condition", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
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
  // Both held: the other condition opens from the list, not from here.
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
});

test("a count and a discrepancy on the used line send its condition and move that line alone", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  const entryReads = () => sent("GET", `/v1/catalog/entries/${TV.id}`).length;
  await screen.findByTestId("stock-history");
  const readsBefore = entryReads();
  await fireEvent.press(await screen.findByTestId("stock-count"));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.getByText(occasion)).toBeTruthy();
  // The condition is known: nothing asked, no catalog read for the count.
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
  expect(entryReads()).toBe(readsBefore);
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

test("a count of an article held in neither condition asks it when the catalog allows two, and sends the one chosen", async () => {
  tvBothWays();
  const router = await openAs("/pro/offres/catalogue");
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id });
  expect(screen.getByText(tp("stock.conditionLabel"))).toBeTruthy();
  // None chosen (F32): no line read yet, the save held with its reason, the count's fields after.
  // The branch holds the article in no condition: said already.
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf)).not.toContainEqual(
    expect.objectContaining({ variant_id: TV.id }),
  );
  expect(screen.queryByTestId("stock-counted")).toBeNull();
  expect(screen.getByTestId("stock-count-save").props.accessibilityHint).toBe(tp("stock.errors.chooseCondition"));
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("stock-condition-used"));
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.getByTestId("stock-count-save").props.accessibilityHint).toBeUndefined();
  // The chosen line is read afresh.
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "5");
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf)).toContainEqual({
    variant_id: TV.id,
    condition: "used",
    limit: "1",
  });
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "used", counted_on_hand: 5, expected_version: 0 },
  ]);
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  // The new condition isn't held: F37 offers its count.
  expect(screen.getByTestId("stock-count-other")).toBeTruthy();
  expect(screen.getByText(tp("stock.countNew"))).toBeTruthy();
});

test("F37 offers the other condition's count while the branch holds none, and Catalogue partagé opens a held line", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  await fireEvent.press(await screen.findByTestId("stock-count-other"));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "new" });
  expect(screen.getByText(neuf)).toBeTruthy();
  expect(screen.getByTestId("stock-count-new")).toBeTruthy();
});

test("a variant the catalog allows new alone asks nothing, and its history offers no other count", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new"] });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "6");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES)[0]?.body).toMatchObject({ condition: "new" });
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
});

test("a condition the catalog no longer allows is refused in words, the catalog read again so F37 stops offering it, nothing moved", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  await fireEvent.press(await screen.findByTestId("stock-count-other"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "1");
  // Studio's new version allows used alone.
  world.entries[world.entries.length - 1] = { ...HISENSE, id: TV.id, title: TV.label, conditions: ["used"] };
  const entryReads = sent("GET", `/v1/catalog/entries/${TV.id}`).length;
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.condition"))).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "new", counted_on_hand: 1, expected_version: 0 },
  ]);
  expect(world.movements).toEqual([]);
  expect((world.stock.get(BRANCH) ?? [])[0]).toMatchObject({ condition: "used", version: 1, counts: { on_hand: 2 } });
  // The history beneath reads the catalog again and no longer offers the refused condition.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("GET", `/v1/catalog/entries/${TV.id}`).length).toBeGreaterThan(entryReads);
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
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

test("a condition asked of an article the branch holds in the other: « pas encore dans votre stock » only once the one it doesn't hold is chosen (F32)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-condition-new")).toBeTruthy();
  expect(await screen.findByTestId(`products-head-${TV.id}`)).toBeTruthy();
  // The catalog's card names it: the reference isn't read for its name alone.
  expect(sent("GET", `/v1/catalog/variants/${TV.id}`)).toHaveLength(0);
  expect(screen.queryByTestId("stock-count-new")).toBeNull();
  await fireEvent.press(screen.getByTestId("stock-condition-new"));
  expect(await screen.findByTestId("stock-count-counts")).toBeTruthy();
  expect(screen.queryByTestId("stock-count-new")).toBeNull();
  await fireEvent.press(screen.getByTestId("stock-condition-used"));
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.queryByTestId("stock-count-counts")).toBeNull();
});

test("changing the condition keeps the form, its options and what was typed while that line is read; the save waits", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.press(await screen.findByTestId("stock-condition-new"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "5");
  await screen.findByTestId("stock-count-new");
  const line = held();
  reply(`GET /v1/branches/${BRANCH}/stock`, line.reply);
  await fireEvent.press(screen.getByTestId("stock-condition-used"));
  expect(screen.getByTestId("stock-count-form")).toBeTruthy();
  expect(screen.getByTestId("stock-condition-used").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("stock-count-reading")).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("5");
  expect(screen.getByTestId("stock-count-save").props.accessibilityState).toMatchObject({ disabled: true });
  await line.release();
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.getByTestId("stock-count-save").props.accessibilityState).not.toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

test("after a count whose answer was lost, the options hold until it's settled, so the retry goes as the same move (T54)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.press(await screen.findByTestId("stock-condition-used"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "5");
  await screen.findByTestId("stock-count-new");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  expect(screen.getByTestId("stock-condition-new").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("stock-count-retry"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [first, again] = sent("POST", MOVES);
  expect(again?.key).toBe(first?.key);
  expect(again?.body).toEqual(first?.body);
  expect(world.movements).toHaveLength(1);
});

test("an archived catalog entry asks no condition and offers no other count; its save says it's no longer active", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new", "used"], status: "archived" });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await screen.findByTestId("stock-movements");
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
  await act(() => {
    navigation.navigate({ pathname: "/pro/boutique/comptage", params: { variant: TV.id } });
  });
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
});

test("a catalog entry that can't be read: the count waits with Réessayer and sends nothing; the history offers no other count", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const fail = refusal(500, "INTERNAL");
  reply(`GET /v1/catalog/entries/${TV.id}`, fail, fail, fail, fail, fail, fail);
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await screen.findByTestId("stock-movements");
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
  await act(() => {
    navigation.navigate({ pathname: "/pro/boutique/comptage", params: { variant: TV.id } });
  });
  expect(await screen.findByTestId("stock-count-waiting")).toBeTruthy();
  // After the read's own retries (2, a weak network's), Réessayer.
  expect(await screen.findByTestId("pro-retry", {}, { timeout: 5000 })).toBeTruthy();
  expect(writesSent()).toEqual([]);
});

test("offline, F37's other count is held like the others, and nothing is sent (T52)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-count-other")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByTestId("stock-count-other").props.accessibilityState).toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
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
