// Le Prix du Jour as a person uses it (Stage 3, slice 4a; B10, B11; docs/plans/stage-3-app-compare.md), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - a guest reads all of it (T19), in the zones kept on the phone; a buyer in Mes zones;
// - a price counts for 24 hours and not one instant more, page open, offline and from the phone's copy too,
//   and its shop leaves the count and the range with it (T2, A06);
// - an exact pack only (T64, CAT-07): no other pack's price, none for one no longer followed, and one
//   merged opens the one it became;
// - what's typed to find a pack goes nowhere, and what the server adds later stays out (T9);
// - zones added here are for this visit alone (T17).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Dimensions, StyleSheet } from "react-native";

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
  json,
  LEAD_SENTINELS,
  ouaga,
  ouaga2000,
  patteDoie,
  pissy,
  refusal,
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

const LIST = "/prix-du-jour";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const RIZ_50 = pack("var_riz_50", "Riz parfumé · Marque du Marché · sac de 50 kg");
const HUILE = pack("var_huile", "Huile végétale · bidon de 5 L");
const LAIT = { ...RIZ, id: "var_lait", title: "Lait en poudre · boîte de 400 g" };
const page = (entry: Entry) => `${LIST}/${entry.id}`;
const READ = `GET /v1/daily-prices/${RIZ.id}`;

/** The server reads at 08:00 on 9 December 2026. */
const TODAY = "2026-12-09T07:40:00.000Z";
const at = (shop: string, zone: typeof gounghin, amount: number, confirmedAt = TODAY) => ({
  shop,
  zone,
  amount,
  confirmedAt,
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The time that passes with the page open, by steps shorter than the clock's own (30 seconds). */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  const router = await renderRouter(app, { initialUrl: url });
  await settle();
  return router;
}
async function openAsGuest(url: string, zones = [gounghin]) {
  if (zones.length > 0) await saveGuestChoices({ locality: ouaga, zones });
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const shops = () =>
  screen
    .queryAllByTestId(/^day-price-.*-words$/u)
    .map((one) => plain(String(one.props.accessibilityLabel)).split(".")[0]);
const summary = () => plain(String(screen.getByTestId("day-summary").props.children));
const packs = () =>
  screen.queryAllByTestId(/^day-pack-[^.]*(?<!-prices)$/u).map((one) => String(one.props.testID).slice(9));
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));

/** Three shops of Gounghin and Pissy, one of a zone not asked. */
function rice() {
  follow(RIZ, [
    at("Boutique A", gounghin, 15_000),
    at("Alimentation Wend", pissy, 14_000),
    at("Maison Awa", gounghin, 14_500),
    at("Chez Paul", ouaga2000, 12_000),
  ]);
}

test("the list shows every pack followed with its lowest price in Mes zones, and opens one's prices (B10)", async () => {
  rice();
  follow(HUILE);
  await open(LIST);
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin et Pissy");
  expect(packs()).toEqual([RIZ.id, HUILE.id]);
  // As on Accueil's card: the lowest price, when it was confirmed (T4), and how many shops have one (ADR-088).
  expect(screen.getByTestId(`day-pack-${RIZ.id}-prices`)).toHaveTextContent(
    /^Dès 14 000 F ?Confirmé aujourd’hui à 07:403 boutiques$/u,
  );
  expect(screen.getByTestId(`day-pack-${HUILE.id}-prices`)).toHaveTextContent(tb("daily.none"));
  // Each with its photo, or its place: quiet, since the card is heard as one.
  expect(screen.getAllByTestId(/^find-photo-/u, { includeHiddenElements: true })).toHaveLength(2);
  const card = plain(String(screen.getByTestId(`day-pack-${RIZ.id}`).props.accessibilityLabel));
  expect(card).toContain("3 boutiques · dès 14000 francs CFA");
  expect(card).toContain("confirmé le mercredi 9 décembre 2026 à 07:40");
  const asked = new URLSearchParams(sent("GET", "/v1/daily-prices")[0]?.query);
  expect(asked.getAll("zone_id")).toEqual([gounghin.id, pissy.id]);
  await press(`day-pack-${RIZ.id}`);
  expect(screen).toHavePathname(page(RIZ));
  expect(shops()).toEqual(["Alimentation Wend · Pissy", "Maison Awa · Gounghin", "Boutique A · Gounghin"]);
});

test("two packs to a row, the last alone keeping its half; at large text a line each, without photos (T51)", async () => {
  rice();
  follow(HUILE);
  follow(LAIT);
  await open(LIST);
  expect(packs()).toHaveLength(3);
  for (const id of packs()) expect(screen.getByTestId(`day-pack-${id}`)).toHaveStyle({ flex: 1 });
  expect(screen.getAllByTestId("day-row-rest")).toHaveLength(1);
  const window = Dimensions.get("window");
  await act(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 2 } });
  });
  expect(packs()).toHaveLength(3);
  expect(screen.queryByTestId("day-row-rest")).toBeNull();
  expect(screen.queryAllByTestId(/^find-photo-/u, { includeHiddenElements: true })).toEqual([]);
  expect(screen.getByTestId(`day-pack-${RIZ.id}-prices`)).toHaveTextContent("3 boutiques · dès 14 000 F");
  await act(() => {
    Dimensions.set({ window });
  });
});

test("a pack's shops: cheapest first, how many and from what to what, each with its hour, and the shop's page (B11)", async () => {
  rice();
  await open(page(RIZ));
  expect(summary()).toBe("3 boutiques · 14 000 à 15 000 F CFA");
  expect(screen.getByText(tb("daily.retail"))).toBeTruthy();
  // The product's photo, or its place, leads (ADR-088); every shop's card is the same one.
  expect(screen.getByTestId(`find-photo-${RIZ.id}`)).toBeTruthy();
  const looks = ["alimentation_wend", "maison_awa", "boutique_a"].map((shop) =>
    JSON.stringify(StyleSheet.flatten(screen.getByTestId(`day-price-qte_${shop}_${RIZ.id}`).props.style)),
  );
  expect(new Set(looks).size).toBe(1);
  expect(screen.getAllByText("En stock · confirmé aujourd’hui à 07:40")).toHaveLength(3);
  // Nobody is recommended, and what later slices bring isn't promised.
  expect(screen.queryByText("Réserver")).toBeNull();
  expect(screen.queryByTestId("day-widen")).toBeNull();
  await press(`day-shop-qte_maison_awa_${RIZ.id}`);
  expect(screen).toHavePathname("/boutique/maison_awa");
});

test("one shop shows its amount and « 1 boutique » (ux §08)", async () => {
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)]);
  await open(page(RIZ));
  expect(summary()).toBe("1 boutique · 14 500 F CFA");
});

test("a guest reads the same page in the zones kept on the phone, and no account is asked (T19)", async () => {
  rice();
  await openAsGuest(LIST);
  expect(screen.getByTestId(`day-pack-${RIZ.id}-prices`)).toHaveTextContent(/^Dès 14 500 F.*2 boutiques$/u);
  await press(`day-pack-${RIZ.id}`);
  expect(shops()).toEqual(["Maison Awa · Gounghin", "Boutique A · Gounghin"]);
  expect(world.calls.every((call) => !("authorization" in call.headers))).toBe(true);
});

test("a guest with no zone chosen is asked for zones, and nothing is read", async () => {
  rice();
  await openAsGuest(LIST, []);
  expect(screen.getByTestId("day-no-zones")).toHaveTextContent(tb("daily.noZones"));
  expect(sent("GET", "/v1/daily-prices")).toEqual([]);
  await press("day-choose-zones");
  expect(screen).toHavePathname("/mes-zones");
});

test("a price leaves at its last instant with the page open, its shop out of the count and the range, and the server is read again (A06, T2)", async () => {
  follow(RIZ, [
    at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:02:00.000Z"),
    at("Maison Awa", gounghin, 14_500),
    at("Boutique A", gounghin, 15_000),
  ]);
  await open(page(RIZ));
  await pass(119_000 - 400);
  expect(summary()).toBe("3 boutiques · 14 000 à 15 000 F CFA");
  const before = sent("GET", `/v1/daily-prices/${RIZ.id}`).length;
  world.priceTime = "2026-12-09T08:02:00.000Z";
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await pass(1_000);
  await settle();
  expect(announced.mock.calls.map(([text]) => plain(text))).toEqual([
    "2 boutiques, de 14500 francs CFA à 15000 francs CFA",
  ]);
  expect(summary()).toBe("2 boutiques · 14 500 à 15 000 F CFA");
  expect(shops()).toEqual(["Maison Awa · Gounghin", "Boutique A · Gounghin"]);
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toHaveLength(before + 1);
});

test("the last price past its hour leaves « Aucun prix récent », even when the server can't be read again (T2); ten minutes on, only the server can say so", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z")]);
  await open(page(RIZ));
  expect(summary()).toBe("1 boutique · 14 000 F CFA");
  reply(READ, ...Array<typeof noAnswer>(3).fill(noAnswer));
  await pass(60_000);
  await settle();
  expect(screen.queryByText("14 000 F CFA")).toBeNull();
  expect(screen.getByTestId("day-none")).toHaveTextContent(tb("daily.noneHere"));
  // Another shop may have confirmed since: the prices couldn't be read, and the page says no more.
  await pass(10 * 60_000);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  expect(screen.queryByTestId("day-none")).toBeNull();
  world.priceTime = "2026-12-09T08:12:00.000Z";
  await press("day-stale-retry");
  expect(screen.getByTestId("day-none")).toHaveTextContent(tb("daily.noneHere"));
});

test("opened again on a day-old copy without a price, « Aucun prix récent » waits for the server's answer", async () => {
  follow(RIZ);
  await open(page(RIZ));
  expect(screen.getByTestId("day-none")).toBeTruthy();
  const copy = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, copy);
  world.packs = [];
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)]);
  const slow = held();
  reply(READ, slow.reply);
  jest.setSystemTime(Date.now() + 3_600_000);
  await renderRouter(app, { initialUrl: page(RIZ) });
  await settle();
  expect(screen.queryByTestId("day-none")).toBeNull();
  expect(screen.getByTestId("day-loading")).toBeTruthy();
  await slow.release();
  await settle();
  expect(shops()).toEqual(["Maison Awa · Gounghin"]);
});

test("on the list, a lowest price past its hour is no longer said, until the list is read again", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z"), at("Maison Awa", gounghin, 14_500)]);
  await open(LIST);
  reply("GET /v1/daily-prices", ...Array<typeof noAnswer>(3).fill(noAnswer));
  await pass(60_000);
  expect(screen.getByTestId(`day-pack-${RIZ.id}-prices`)).toHaveTextContent(tb("daily.outdated"));
});

test("the phone's clock set back changes nothing: a price still leaves at its last instant (T1, T2)", async () => {
  // The phone's steady clock, which no setting moves.
  let steady = 0;
  const clock = jest.spyOn(performance, "now").mockImplementation(() => steady);
  const both = async (ms: number) => {
    for (let left = ms; left > 0; left -= 10_000) {
      steady += Math.min(left, 10_000);
      await settle(Math.min(left, 10_000));
    }
  };
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:05:00.000Z"), at("Maison Awa", gounghin, 14_500)]);
  await open(page(RIZ));
  await both(60_000);
  jest.setSystemTime(Date.now() - 10 * 60_000);
  const before = sent("GET", `/v1/daily-prices/${RIZ.id}`).length;
  await both(3 * 60_000);
  expect(shops()).toHaveLength(2);
  world.priceTime = "2026-12-09T08:05:00.000Z";
  await both(70_000);
  expect(shops()).toEqual(["Maison Awa · Gounghin"]);
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toHaveLength(before + 1);
  clock.mockRestore();
});

/** The app closed and opened again on what the phone kept, `later` by its clock, the server out of reach. */
async function reopen(url: string, later: number) {
  const kept = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, kept);
  reply(READ, ...Array<typeof noAnswer>(12).fill(noAnswer));
  jest.setSystemTime(Date.now() + later);
  await renderRouter(app, { initialUrl: url });
  await settle();
}

test("opened again on the phone's copy, a price past its hour since is gone, and the others stay with when (T2, T52)", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:05:00.000Z"), at("Maison Awa", gounghin, 14_500)]);
  await open(page(RIZ));
  await reopen(page(RIZ), 30 * 60_000);
  await pass(30_000);
  expect(shops()).toEqual(["Maison Awa · Gounghin"]);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
});

test("a copy kept from later than the phone's clock says has no known age: no price of it is shown (T2)", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:05:00.000Z")]);
  await open(page(RIZ));
  expect(shops()).toHaveLength(1);
  await reopen(page(RIZ), -3_600_000);
  expect(shops()).toEqual([]);
  await pass(30_000);
  expect(screen.queryByText("14 000 F CFA")).toBeNull();
  expect(screen.getByTestId("day-offline")).toBeTruthy();
});

test("another format of the same product never lends its price (CAT-07, T64)", async () => {
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)]);
  follow(RIZ_50);
  await open(page(RIZ_50));
  expect(screen.getByTestId("day-none")).toBeTruthy();
  expect(screen.queryByText("14 500 F CFA")).toBeNull();
});

test("an answer for another pack is no answer: its prices are never shown as this one's (T64)", async () => {
  rice();
  follow(HUILE, [at("Maison Awa", gounghin, 5_500)]);
  await open(LIST);
  let answer: { variant: object } = { variant: {} };
  reply(`GET /v1/daily-prices/${HUILE.id}`, async (next) => {
    const response = next();
    answer = (await response.clone().json()) as typeof answer;
    return response;
  });
  await press(`day-pack-${HUILE.id}`);
  expect(summary()).toBe("1 boutique · 5 500 F CFA");
  await act(() => {
    void testRouter.back();
  });
  const asOil = () => Promise.resolve(json(200, answer));
  reply(READ, asOil, asOil, asOil, asOil);
  await press(`day-pack-${RIZ.id}`);
  await settle(30_000);
  expect(screen.queryByText("5 500 F CFA")).toBeNull();
  expect(screen.getByTestId("day-failed")).toBeTruthy();
});

test("a pack no longer followed shows no price and the way to the others, and so does one that isn't there (T7)", async () => {
  follow(RIZ, [at("Maison Awa", gounghin, 14_500)], { followed: false });
  await open(page(RIZ));
  expect(screen.getByTestId("day-not-followed")).toHaveTextContent(tb("daily.notFollowed"));
  expect(screen.queryByText("14 500 F CFA")).toBeNull();
  await press("day-others");
  expect(screen).toHavePathname(LIST);
  await act(() => {
    void testRouter.push(`${LIST}/var_nowhere`);
  });
  await settle();
  expect(screen.getByTestId("day-not-followed")).toHaveTextContent(tb("daily.notFollowed"));
});

test("a pack merged into another opens that one, with its prices (T64)", async () => {
  follow(RIZ, [], { followed: false, mergedInto: HUILE.id });
  follow(HUILE, [at("Maison Awa", gounghin, 5_500)]);
  await open(page(RIZ));
  await settle();
  expect(screen).toHavePathname(page(HUILE));
  expect(summary()).toBe("1 boutique · 5 500 F CFA");
});

test("« Élargir mes zones » adds zones to this visit's comparison and leaves Mes zones as they are (T17)", async () => {
  follow(RIZ, [at("Chez Paul", ouaga2000, 14_250)]);
  await open(page(RIZ));
  expect(screen.getByTestId("day-none")).toBeTruthy();
  await press("day-widen");
  expect(screen).toHavePathname(`${LIST}/zones`);
  await press(`publish-zone-${ouaga2000.id}`);
  expect(screen.getByText(tb("daily.addedNote"))).toBeTruthy();
  await press("zones-done");
  expect(summary()).toBe("1 boutique · 14 250 F CFA");
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin, Pissy et Ouaga 2000");
  // The way to take it off stays.
  expect(screen.getByTestId("day-widen")).toBeTruthy();
  // Nothing is written: how many shops could be asked is a read, sent as a POST (tests/ask.test.tsx).
  const written = world.calls.filter((call) => call.method !== "GET" && call.path !== "/v1/price-inquiry-counts");
  expect(written).toEqual([]);
  // Leaving Le Prix du Jour forgets it.
  await act(() => {
    void testRouter.replace("/accueil");
  });
  await settle();
  await act(() => {
    void testRouter.push(page(RIZ));
  });
  await settle();
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin et Pissy");
});

test("each zone ticked reads nothing; only the comparison opened again does, for all of them at once", async () => {
  world.profile = { ...ben(), zones: [gounghin] };
  follow(RIZ, []);
  await open(LIST);
  await press(`day-pack-${RIZ.id}`);
  await press("day-widen");
  const reads = () => world.calls.filter((call) => call.path.startsWith("/v1/daily-prices")).length;
  const before = reads();
  await press(`publish-zone-${ouaga2000.id}`);
  await press(`publish-zone-${patteDoie.id}`);
  expect(reads()).toBe(before);
  await press("zones-done");
  expect(reads()).toBe(before + 1);
});

test("zones added whose prices can't be read can still be taken off, on both pages", async () => {
  follow(RIZ, []);
  await open(LIST);
  await press(`day-pack-${RIZ.id}`);
  await press("day-widen");
  await press(`publish-zone-${ouaga2000.id}`);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("zones-done");
  expect(screen.getByTestId("day-offline")).toBeTruthy();
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin, Pissy et Ouaga 2000");
  await press("day-widen");
  await press(`publish-extra-${ouaga2000.id}`);
  await press("zones-done");
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin et Pissy");
  expect(screen.getByTestId("day-none")).toBeTruthy();
});

test("typing shortens the list on the phone and sends nothing (T14)", async () => {
  rice();
  follow(RIZ_50);
  follow(HUILE);
  await open(LIST);
  const calls = world.calls.length;
  await fireEvent.changeText(screen.getByTestId("day-search"), "riz 50kg");
  await settle();
  expect(packs()).toEqual([RIZ_50.id]);
  expect(world.calls).toHaveLength(calls);
});

test("the search's question wraps instead of being cut, and its box never takes a new line (T51)", async () => {
  rice();
  follow(RIZ_50);
  follow(HUILE);
  await open(LIST);
  const box = screen.getByTestId("day-search");
  expect(box.props.multiline).toBe(true);
  expect(box.props.submitBehavior).toBe("blurAndSubmit");
  await fireEvent.changeText(box, "riz \n50kg");
  await settle();
  expect(screen.getByTestId("day-search").props.value).toBe("riz 50kg");
  expect(packs()).toEqual([RIZ_50.id]);
});

test("nothing found says so; another format of the product shows the others, said as such", async () => {
  rice();
  follow(HUILE);
  await open(LIST);
  await fireEvent.changeText(screen.getByTestId("day-search"), "Attiéké frais");
  await settle();
  expect(screen.getByTestId("day-no-match")).toHaveTextContent(tb("daily.noMatch"));
  expect(packs()).toEqual([]);
  await fireEvent.changeText(screen.getByTestId("day-search"), "riz 5 kg");
  await settle();
  expect(screen.getByTestId("day-other-formats")).toHaveTextContent(tb("daily.otherFormats"));
  expect(packs()).toEqual([RIZ.id]);
});

test("offline, the prices as last read with when, and a price past its hour gone all the same (T52, A06)", async () => {
  follow(RIZ, [at("Alimentation Wend", pissy, 14_000, "2026-12-08T08:01:00.000Z"), at("Maison Awa", gounghin, 14_500)]);
  await open(page(RIZ));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("day-stale")).toHaveTextContent(new RegExp(tb("daily.stale")));
  expect(screen.getByTestId("day-stale")).toHaveTextContent(/9 décembre à 8 h/u);
  expect(shops()).toHaveLength(2);
  await pass(60_000);
  expect(shops()).toEqual(["Maison Awa · Gounghin"]);
  expect(summary()).toBe("1 boutique · 14 500 F CFA");
});

test("while it's first read, the page says so", async () => {
  rice();
  const waiting = held();
  reply(READ, waiting.reply);
  await open(page(RIZ));
  expect(screen.getByTestId("day-loading")).toBeTruthy();
  await waiting.release();
  await settle();
  expect(summary()).toBe("3 boutiques · 14 000 à 15 000 F CFA");
});

test("a first read that fails says so, and « Réessayer » reads it", async () => {
  rice();
  const broken = () => Promise.resolve(refusal(500, "INTERNAL_ERROR"));
  reply("GET /v1/daily-prices", broken, broken, broken, broken, broken);
  await open(LIST);
  await pass(30_000);
  expect(screen.getByTestId("day-failed")).toBeTruthy();
  world.replies.clear();
  await press("day-retry");
  expect(packs()).toEqual([RIZ.id]);
});

test("what the server adds later stays out of the app and of the phone's copy (T9)", async () => {
  rice();
  await open(LIST);
  await press(`day-pack-${RIZ.id}`);
  const kept = persisted();
  expect(kept).toContain("Maison Awa");
  expect(kept).not.toContain(String(LEAD_SENTINELS.budget));
  expect(kept).not.toContain(LEAD_SENTINELS.phone);
  expect(kept).not.toContain(LEAD_SENTINELS.name);
  expect(JSON.stringify(screen.toJSON())).not.toContain(LEAD_SENTINELS.name);
  // A zone nobody asked for is on no page.
  expect(kept).not.toContain("Chez Paul");
});
