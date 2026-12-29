// Accueil's « Le Prix du Jour » as a person meets it (Stage 3, slice 4b; B04 / Prix du Jour; T53;
// docs/plans/stage-3-elsewhere.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - three packs at most, those with a price in Mes zones or in a guest's (T19), and the way to them all;
// - no price past its 24 hours, with the page open or without a connection (T2, T52);
// - no price, no zone and no answer each say so in their place, and the rest of Accueil stands (T53).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { Dimensions } from "react-native";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";

import { CACHE_KEY } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  follow,
  gounghin,
  held,
  installFakeApi,
  LEAD_SENTINELS,
  ouaga,
  ouaga2000,
  pissy,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  type Entry,
  world,
} from "./fake-api.ts";
import { persisted, phoneCopy } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const READ = "GET /v1/daily-prices";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const FARINE = pack("var_farine", "Farine de blé · sac de 50 kg");
const HUILE = pack("var_huile", "Huile végétale · bidon de 5 L");
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");

/** The server reads at 08:00 on 9 December 2026. */
const at = (shop: string, zone: typeof gounghin, amount: number, confirmedAt = "2026-12-09T07:40:00.000Z") => ({
  shop,
  zone,
  amount,
  confirmedAt,
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
async function open() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  const router = await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
  return router;
}
async function openAsGuest(zones = [gounghin]) {
  if (zones.length > 0) await saveGuestChoices({ locality: ouaga, zones });
  await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const packs = () =>
  screen.queryAllByTestId(/^day-pack-[^.]*(?<!-prices)$/u).map((one) => String(one.props.testID).slice(9));
const section = () => screen.getByTestId("home-prices");
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));

function market() {
  follow(FARINE);
  follow(HUILE, [at("Alimentation Wend", pissy, 5_500)]);
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000), at("Maison Awa", gounghin, 14_500)]);
}

test("the packs with a price in Mes zones, side by side, each with its lowest price, its count and when it was confirmed; a card opens its prices, « Comparer » them all (B04)", async () => {
  market();
  follow(pack("var_sucre", "Sucre · sac de 1 kg"), [at("Maison Awa", gounghin, 700)]);
  follow(pack("var_the", "Thé vert · boîte de 25 g"), [at("Maison Awa", gounghin, 300)]);
  const router = await open();
  expect(packs()).toEqual([HUILE.id, RIZ.id, "var_sucre"]);
  const said = (id: string) => screen.getByTestId(`day-pack-${id}-prices`);
  expect(said(RIZ.id)).toHaveTextContent(/^Dès 14 000 F ?Confirmé aujourd’hui à 07:402 boutiques$/u);
  // One shop's price is the lowest of nobody.
  expect(said(HUILE.id)).toHaveTextContent(/^5 500 F ?Confirmé aujourd’hui à 07:401 boutique$/u);
  // Heard as one: the price in full, and the whole date (T4, T49).
  const heard = String(screen.getByTestId(`day-pack-${RIZ.id}`).props.accessibilityLabel).replace(/\s+/gu, " ");
  expect(heard).toContain(
    "2 boutiques · dès 14000 francs CFA. Prix le plus bas confirmé le mercredi 9 décembre 2026 à 07:40",
  );
  // Little is asked for: three packs, in Mes zones.
  const [read] = sent("GET", "/v1/daily-prices");
  const asked = new URLSearchParams(read?.query);
  expect(asked.getAll("zone_id").sort()).toEqual([gounghin.id, pissy.id].sort());
  expect(asked.get("limit")).toBe("3");
  await press(`day-pack-${RIZ.id}`);
  expect(router.getPathname()).toBe(`/prix-du-jour/${RIZ.id}`);
  await act(async () => {
    void testRouter.back();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(router.getPathname()).toBe("/accueil");
  await press("home-prices-compare");
  expect(router.getPathname()).toBe("/prix-du-jour");
});

test("at large text each pack is a line, its words whole (T51)", async () => {
  const window = Dimensions.get("window");
  Dimensions.set({ window: { ...window, width: 390, fontScale: 2 } });
  market();
  await open();
  expect(screen.queryByTestId("home-prices-packs")).toBeNull();
  expect(packs()).toEqual([HUILE.id, RIZ.id]);
  expect(section()).toHaveTextContent(/2 boutiques · dès 14 000 F/u);
  expect(section()).toHaveTextContent(/Prix le plus bas confirmé aujourd’hui à 07:40/u);
  await act(() => {
    Dimensions.set({ window });
  });
});

test("a pack with no price isn't shown, and with none at all Accueil says so and keeps « Comparer » (T53)", async () => {
  follow(FARINE);
  follow(RIZ, [at("Chez Paul", ouaga2000, 12_000)]);
  await open();
  expect(packs()).toEqual([]);
  expect(section()).toHaveTextContent(tb("daily.noneHere"), { exact: false });
  expect(screen.getByTestId("home-prices-compare")).toBeTruthy();
});

test("a guest sees those of the zones kept on the phone, with no account (T19)", async () => {
  market();
  await openAsGuest();
  expect(packs()).toEqual([RIZ.id]);
  expect(section()).toHaveTextContent(/14 500 F ?Confirmé aujourd’hui à 07:401 boutique/u);
});

test("a guest with no zone is asked for zones, and nothing is read", async () => {
  market();
  await openAsGuest([]);
  expect(section()).toHaveTextContent(tb("daily.noZones"), { exact: false });
  expect(screen.queryByTestId("home-prices-compare")).toBeNull();
  expect(sent("GET", "/v1/daily-prices")).toEqual([]);
});

test("a price leaves at its last instant with Accueil open, and they are read again (T2)", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z"), at("Maison Awa", gounghin, 14_500)]);
  await open();
  expect(section()).toHaveTextContent(/Dès 14 000 F ?Confirmé.*2 boutiques/u);
  world.priceTime = "2026-12-09T08:01:00.000Z";
  await pass(60_000);
  expect(section()).not.toHaveTextContent(/14 000/u);
  expect(section()).toHaveTextContent(/14 500 F ?Confirmé.*1 boutique/u);
  expect(sent("GET", "/v1/daily-prices")).toHaveLength(2);
});

/** The app closed and opened again on what the phone kept, `later` by its clock. */
async function reopen(later: number) {
  const kept = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, kept);
  jest.setSystemTime(Date.now() + later);
  await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
}

test("opened again on the phone's copy, the prices still in their hours stay, said to be older (T2, T52)", async () => {
  follow(HUILE, [at("Alimentation Wend", pissy, 5_500, "2026-12-08T08:05:00.000Z")]);
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)]);
  await open();
  reply(READ, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await reopen(30 * 60_000);
  await pass(20_000);
  expect(section()).not.toHaveTextContent(/5 500/u);
  expect(section()).toHaveTextContent(/14 500 F/u);
  expect(screen.getByTestId("home-prices-older")).toBeTruthy();
});

test("a copy kept from later than the phone's clock says has no known age: no price of it is shown (T2)", async () => {
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)]);
  await open();
  reply(READ, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await reopen(-3_600_000);
  expect(section()).not.toHaveTextContent(/14 500/u);
  await pass(20_000);
  expect(section()).toHaveTextContent(tb("daily.failed"), { exact: false });
});

test("« Aucun prix récent » is said from an answer, never from an old copy, read again or not (T53)", async () => {
  follow(RIZ);
  await open();
  expect(section()).toHaveTextContent(tb("daily.noneHere"), { exact: false });
  world.packs = [];
  market();
  const slow = held();
  reply(READ, slow.reply);
  await reopen(3_600_000);
  expect(section()).not.toHaveTextContent(tb("daily.noneHere"), { exact: false });
  expect(section()).toHaveTextContent(tb("daily.loading"), { exact: false });
  await slow.release();
  await settle();
  expect(packs()).toEqual([HUILE.id, RIZ.id]);
});

test("offline, an old copy without a price says the prices couldn't be read, not that there's none", async () => {
  follow(RIZ);
  await open();
  reply(READ, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await reopen(3_600_000);
  await pass(20_000);
  expect(section()).not.toHaveTextContent(tb("daily.noneHere"), { exact: false });
  expect(section()).toHaveTextContent(tb("daily.failed"), { exact: false });
});

test("a price past its hour is no longer said, even when the server can't be read again (T2, T52)", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z")]);
  await open();
  reply(READ, ...Array<typeof noAnswer>(3).fill(noAnswer));
  await pass(60_000);
  expect(section()).toHaveTextContent(tb("daily.outdated"), { exact: false });
  expect(section()).not.toHaveTextContent(/14 000|confirmé/u);
  // « Prix à actualiser » says it once.
  expect(screen.queryByTestId("home-prices-older")).toBeNull();
});

test("without a connection, the prices as last read say they may have expired, and Accueil's one « Réessayer » reads them too (T52)", async () => {
  market();
  await open();
  expect(screen.queryByTestId("home-prices-older")).toBeNull();
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(packs()).toEqual([HUILE.id, RIZ.id]);
  expect(screen.getByTestId("home-prices-older")).toHaveTextContent(tb("daily.stale"));
  // The banner's own « Réessayer » is the page's.
  expect(screen.queryByTestId("home-prices-retry")).toBeNull();
  const before = sent("GET", "/v1/daily-prices").length;
  await press("home-retry");
  expect(sent("GET", "/v1/daily-prices")).toHaveLength(before + 1);
});

test("a first read that fails says so in its place alone, Accueil stands, and « Réessayer » reads it", async () => {
  market();
  reply(READ, ...Array<typeof noAnswer>(3).fill(noAnswer));
  await open();
  await pass(10_000);
  expect(section()).toHaveTextContent(tb("daily.failed"), { exact: false });
  expect(screen.getByTestId("home-find")).toBeTruthy();
  expect(screen.getByTestId("home-prices-compare")).toBeTruthy();
  await press("home-prices-retry");
  expect(packs()).toEqual([HUILE.id, RIZ.id]);
});

test("Accueil doesn't wait for the prices, and says they're coming", async () => {
  market();
  const slow = held();
  reply(READ, slow.reply);
  await open();
  expect(screen.getByTestId("home-find")).toBeTruthy();
  expect(section()).toHaveTextContent(tb("daily.loading"), { exact: false });
  await slow.release();
  await settle();
  await settle();
  expect(packs()).toEqual([HUILE.id, RIZ.id]);
});

test("nothing is read while another page is over Accueil", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z")]);
  await open();
  await press("home-prices-compare");
  const homeReads = () =>
    sent("GET", "/v1/daily-prices").filter((one) => new URLSearchParams(one.query).get("limit") === "3");
  expect(homeReads()).toHaveLength(1);
  await pass(90_000);
  expect(homeReads()).toHaveLength(1);
});

test("what the server adds later stays out of Accueil and of the phone's copy (T9)", async () => {
  market();
  await open();
  const kept = persisted();
  expect(kept).toContain("Riz parfumé");
  for (const planted of Object.values(LEAD_SENTINELS)) expect(kept).not.toContain(String(planted));
});
