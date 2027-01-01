// « Bons plans » and a plan's page as a person reads them (Stage 6, slice 2; B15, B16; ux §10, §11; spec §10,
// §11; docs/plans/stage-6-app-offers.md), over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - a guest reads all of it, in the zones kept on the phone (T19); a buyer in Mes zones, with a word when the
//   shop is outside them (T18);
// - a plan takes nobody from its last instant on, page open and from the phone's copy too, and gives no price
//   the server hasn't said (T1, T37); others' payments show within half a minute (T30);
// - no name, no member, no term the shop keeps is read, shown, spoken or kept (T9);
// - nothing of Le Prix du Jour or of a request is asked for here (T66).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { CACHE_KEY } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  offered,
  ouaga,
  ouaga2000,
  pissy,
  PLAN_SENTINELS,
  removeFakeApi,
  refusal,
  reply,
  sent,
  session,
  TCL,
  world,
} from "./fake-api.ts";
import { persisted, phoneCopy, phoneText } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const LIST = "/bons-plans";
const page = (plan: { id: string }) => `/plans-d-offre/${plan.id}`;
const mine = (plan: { id: string }) => `/v1/me/campaigns/${plan.id}`;

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The time that passes with the page open, by steps shorter than the clock's own (30 seconds); the server's
 * goes with it. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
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
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const lines = () => screen.queryAllByTestId(/^plan-pl_/u).map((one) => String(one.props.testID).slice(5));
/** The page's price, how low it can go and all, as a screen reader hears it: the first words of its ground. */
const price = () =>
  plain(within(screen.getByTestId("plan-price")).getAllByLabelText(/^Prix/u)[0]?.props.accessibilityLabel);
/** The fan's, while enough have paid and its price is the first one. */
const FAN_NOW = "Prix de départ, 13500 francs CFA. Peut encore baisser à 10000 francs CFA";
const status = () => screen.getByTestId("plan-status");
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const RICE = { ...TCL, id: "var_riz_25", title: "Riz parfumé · sac de 25 kg", attributes: [] };

test("the list: the plans of Mes zones, the soonest to close first, each opening its page (B15, B16)", async () => {
  const fan = offered();
  const rice = offered({ entry: RICE, shop: "Alimentation Wend", zone: pissy, closesAt: "2026-12-10T18:00:00.000Z" });
  offered({ shop: "Chez Paul", zone: ouaga2000 });
  await open(LIST);
  expect(new URLSearchParams(sent("GET", "/v1/campaigns")[0]?.query).getAll("zone_id")).toEqual([
    gounghin.id,
    pissy.id,
  ]);
  expect(lines()).toEqual([rice.id, fan.id]);
  expect(screen.getByText(tb("payments.simulated"))).toBeTruthy();
  await press(`plan-${fan.id}`);
  expect(screen).toHavePathname(page(fan));
  expect(price()).toBe(FAN_NOW);
  expect(screen.getByText(tb("payments.simulated"))).toBeTruthy();
  expect(plain(screen.getByTestId("plan-count").props.accessibilityLabel)).toBe(
    "17 pièces réservées sur 30. Encore 3 pièces pour passer à 12000 francs CFA.",
  );
  expect(screen.getByTestId("plan-reached")).toHaveTextContent(new RegExp(tb("plan.reached"), "u"));
  expect(screen.getAllByTestId(/^plan-tier-/u)).toHaveLength(3);
  expect(screen.queryByTestId("plan-status")).toBeNull();
  expect(screen.queryByTestId("plan-outside")).toBeNull();
  await act(() => {
    void testRouter.back();
  });
  expect(screen).toHavePathname(LIST);
});

test("a guest reads both in the zones kept on the phone, and no account is asked (T19)", async () => {
  const fan = offered();
  offered({ shop: "Alimentation Wend", zone: pissy });
  await openAsGuest(LIST);
  expect(lines()).toEqual([fan.id]);
  await press(`plan-${fan.id}`);
  expect(price()).toBe(FAN_NOW);
  expect(world.calls.every((call) => !("authorization" in call.headers))).toBe(true);
  expect(sent("GET", mine(fan))).toEqual([]);
});

test("a guest with no zone chosen is asked for zones, in this page's words, and nothing is read", async () => {
  offered();
  await openAsGuest(LIST, []);
  expect(screen.getByTestId("day-no-zones")).toHaveTextContent(tb("plans.noZones"));
  expect(sent("GET", "/v1/campaigns")).toEqual([]);
  await press("day-choose-zones");
  expect(screen).toHavePathname("/mes-zones");
});

test("a plan outside Mes zones says so, by the server's word (T18)", async () => {
  const far = offered({ shop: "Chez Paul", zone: ouaga2000 });
  await open(page(far));
  expect(screen.getByTestId("plan-outside")).toHaveTextContent(tb("reserve.outside", { zone: ouaga2000.name }));
  // Nobody collects from a plan that was cancelled.
  far.ended = "cancelled";
  await pass(31_000);
  expect(screen.queryByTestId("plan-outside")).toBeNull();
});

test("a plan read before a zone was taken out of Mes zones is outside them, with no network (T18, T52)", async () => {
  const far = offered({ shop: "Alimentation Wend", zone: pissy });
  world.profile.zones = [gounghin, pissy];
  await open(page(far));
  expect(screen.queryByTestId("plan-outside")).toBeNull();
  reply(`GET ${mine(far)}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
  world.profile.zones = [gounghin];
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.me() });
  });
  await settle();
  expect(screen.getByTestId("plan-outside")).toHaveTextContent(tb("reserve.outside", { zone: pissy.name }));
});

test("a guest's plan outside the zones kept on the phone says so too, and one inside doesn't (T18, T19)", async () => {
  const near = offered();
  const wend = offered({ shop: "Alimentation Wend", zone: pissy });
  await openAsGuest(page(wend));
  expect(screen.getByTestId("plan-outside")).toHaveTextContent(tb("reserve.outside", { zone: pissy.name }));
  await act(() => {
    void testRouter.navigate(page(near));
  });
  await settle();
  expect(price()).toBe(FAN_NOW);
  expect(screen.queryByTestId("plan-outside")).toBeNull();
});

test("no plan in the zones: said from the server's answer, with what will appear", async () => {
  offered({ zone: ouaga2000 });
  await open(LIST);
  expect(screen.getByText(tb("plans.noOffers"))).toBeTruthy();
  expect(screen.getByText(tb("plans.noOffersBody"))).toBeTruthy();
});

test("a server that has no Plans d'offre yet has none: nothing failed, and nothing is to be tried again", async () => {
  reply("GET /v1/campaigns", () => Promise.resolve(refusal(404, "NOT_FOUND")));
  await open(LIST);
  expect(screen.getByText(tb("plans.noOffers"))).toBeTruthy();
  expect(screen.queryByTestId("day-failed")).toBeNull();
});

test("others pay meanwhile: the page is read again every half minute, until the plan is decided (T30)", async () => {
  const fan = offered();
  await open(page(fan));
  const first = sent("GET", mine(fan)).length;
  fan.confirmed = 20;
  await pass(31_000);
  expect(sent("GET", mine(fan)).length).toBe(first + 1);
  expect(price()).toBe(
    "Prix de départ, 13500 francs CFA. Prix provisoire, 12000 francs CFA. Peut encore baisser à 10000 francs CFA",
  );
  expect(screen.getByTestId("plan-price")).toHaveTextContent(
    /Prix de départ : 13 500 F.*12 000 F prix provisoire.*Peut encore baisser à 10 000 F/u,
  );
  expect(plain(screen.getByTestId("plan-count").props.accessibilityLabel)).toBe(
    "20 pièces réservées sur 30. Encore 10 pièces pour passer à 10000 francs CFA.",
  );
  Object.assign(fan, { ended: "successful", closesAt: world.priceTime });
  await pass(31_000);
  expect(price()).toBe("Prix final, 12000 francs CFA");
  expect(plain(screen.getByTestId("plan-fixed").props.children)).toContain("Prix fixé le 9 décembre à 08:0");
  expect(status()).toHaveTextContent(tb("plan.ended"));
  const decided = sent("GET", mine(fan)).length;
  await pass(120_000);
  expect(sent("GET", mine(fan)).length).toBe(decided);
});

test("at its last instant a plan takes nobody more, whatever comes of the read again (T1)", async () => {
  const fan = offered({ closesAt: "2026-12-09T08:01:00.000Z" });
  await open(page(fan));
  await pass(59_000);
  expect(screen.getByTestId("plan-upfront")).toBeTruthy();
  reply(`GET ${mine(fan)}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await pass(1_000);
  await settle();
  expect(status()).toHaveTextContent(tb("plan.ended"));
  expect(screen.queryByTestId("plan-price")).toBeNull();
  expect(screen.queryByTestId("plan-tiers")).toBeNull();
  expect(screen.queryByTestId("plan-terms")).toBeNull();
});

test("the server's word on it follows: the last payments being checked, then the result (T36, T37)", async () => {
  const fan = offered({ closesAt: "2026-12-09T08:01:00.000Z" });
  await open(page(fan));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await pass(61_000);
  expect(status()).toHaveTextContent(new RegExp(tb("plan.verifying.title"), "u"));
  // Nothing promises a lower price any more: the one of those who have paid so far is still the first.
  expect(price()).toBe("Prix de départ, 13500 francs CFA");
  fan.ended = "unsuccessful";
  fan.confirmed = 7;
  await pass(31_000);
  // Each change is said once by ear, and nothing at the reads that change nothing.
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "Vérification des derniers paiements. Plus personne ne peut participer. Le prix est fixé vers 08:11, une fois les derniers paiements vérifiés.",
    "Minimum non atteint. 7 pièces réservées sur les 10 nécessaires. Le plan est terminé.",
  ]);
  expect(status()).toHaveTextContent(new RegExp(tb("plan.unsuccessful.title"), "u"));
  expect(screen.queryByTestId("plan-price")).toBeNull();
});

test("a place taken, one free again, then a plan that goes are each said by ear, once (T51)", async () => {
  const fan = offered();
  await open(page(fan));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  fan.full = true;
  await pass(62_000);
  expect(status()).toHaveTextContent(new RegExp(tb("plan.full.title"), "u"));
  fan.full = false;
  await pass(31_000);
  world.plans = [];
  await pass(31_000);
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "Toutes les places sont prises pour le moment. Une place peut se libérer avant la fin.",
    "Ce plan prend de nouveaux acheteurs",
    "Ce Plan d’offre n’est plus disponible.",
  ]);
  expect(screen.getByTestId("plan-gone")).toBeTruthy();
});

test("a plan its shop suspended says it takes nobody new, never why, and one cancelled says so (T9, A14)", async () => {
  const fan = offered({ suspended: true });
  await open(page(fan));
  expect(status()).toHaveTextContent(tb("plan.suspended"));
  fan.ended = "cancelled";
  await pass(31_000);
  expect(status()).toHaveTextContent(tb("plan.cancelled"));
  expect(screen.queryByTestId("plan-price")).toBeNull();
});

test("the last instant to leave the plan redraws its conditions (T1)", async () => {
  const fan = offered({ cancelBefore: "2026-12-09T08:00:20.000Z" });
  await open(`${page(fan)}/conditions`);
  const cancel = () => screen.getByTestId("plan-term-cancel");
  expect(cancel()).toHaveTextContent(/Tu peux annuler jusqu’au mercredi 9 décembre/u);
  reply(`GET ${mine(fan)}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await pass(20_000);
  expect(cancel()).toHaveTextContent(/On ne peut plus annuler depuis le mercredi 9 décembre/u);
});

test("one about to open opens at its instant, page open (T1)", async () => {
  const fan = offered({ opensAt: "2026-12-09T08:01:00.000Z", confirmed: 0 });
  await open(page(fan));
  expect(status()).toHaveTextContent("Ouvre le mercredi 9 décembre à 08:01");
  await pass(61_000);
  expect(screen.queryByTestId("plan-status")).toBeNull();
});

test("past its opening, a plan takes someone only once the server says so (T1)", async () => {
  const fan = offered({ opensAt: "2026-12-09T08:01:00.000Z", confirmed: 0 });
  await open(page(fan));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  reply(`GET ${mine(fan)}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
  await pass(61_000);
  expect(status()).toHaveTextContent("Ouvre le mercredi 9 décembre à 08:01");
  expect(said.mock.calls.map(([text]) => text)).not.toContain(tb("plan.takes"));
});

test("on the list, a plan leaves at its last instant, and the server is read again (T1)", async () => {
  const fan = offered({ closesAt: "2026-12-09T08:01:00.000Z" });
  const rice = offered({ entry: RICE });
  await open(LIST);
  expect(lines()).toEqual([fan.id, rice.id]);
  const before = sent("GET", "/v1/campaigns").length;
  await pass(60_000);
  await settle();
  expect(lines()).toEqual([rice.id]);
  expect(sent("GET", "/v1/campaigns").length).toBeGreaterThan(before);
});

test("others pay meanwhile: the list in front is read again every half minute (T30)", async () => {
  const fan = offered();
  await open(LIST);
  const before = sent("GET", "/v1/campaigns").length;
  fan.confirmed = 20;
  await pass(31_000);
  expect(sent("GET", "/v1/campaigns")).toHaveLength(before + 1);
  expect(plain(screen.getByTestId(`plan-${fan.id}`).props.accessibilityLabel)).toContain(
    "Prix de départ, 13500 francs CFA. Prix provisoire, 12000 francs CFA. Peut encore baisser à 10000 francs CFA. 20 pièces",
  );
  expect(screen.getByTestId(`plan-${fan.id}`)).toHaveTextContent(
    /Prix de départ : 13 500 F.*12 000 F prix provisoire.*Peut encore baisser à 10 000 F/u,
  );
});

test("a list that can't be read again says when it was, and keeps saying it at each try (T52)", async () => {
  offered();
  await open(LIST);
  expect(screen.queryByTestId("day-stale")).toBeNull();
  const broken = () => Promise.resolve(json(500, {}));
  reply("GET /v1/campaigns", ...Array<typeof broken>(20).fill(broken));
  await pass(40_000);
  for (let second = 0; second < 35; second += 1) {
    await pass(1_000);
    expect(screen.getByTestId("day-stale")).toBeTruthy();
  }
  expect(lines()).toHaveLength(1);
});

test("an old copy says when it was read while the server is slow to answer (T52)", async () => {
  const fan = offered();
  await open(page(fan));
  const kept = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, kept);
  const slow = held();
  reply(`GET ${mine(fan)}`, slow.reply);
  jest.setSystemTime(Date.now() + 3_600_000);
  world.priceTime = "2026-12-09T09:00:00.000Z";
  await renderRouter(app, { initialUrl: page(fan) });
  await settle();
  expect(price()).toBe(FAN_NOW);
  expect(plain(screen.getByTestId("day-read-at").props.children)).toBe("Dernière actualisation · 9 décembre à 8 h");
  await slow.release();
  await settle();
  expect(screen.queryByTestId("day-read-at")).toBeNull();
});

test("the last plan past its end leaves « aucun » only from an answer: an old copy can't say it", async () => {
  offered({ closesAt: "2026-12-09T08:30:00.000Z" });
  await open(LIST);
  const kept = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, kept);
  const slow = held();
  world.priceTime = "2026-12-09T09:00:00.000Z";
  reply("GET /v1/campaigns", slow.reply);
  jest.setSystemTime(Date.now() + 3_600_000);
  await renderRouter(app, { initialUrl: LIST });
  await settle();
  expect(lines()).toEqual([]);
  expect(screen.queryByText(tb("plans.noOffers"))).toBeNull();
  expect(screen.getByText(tb("plans.loading"))).toBeTruthy();
  await slow.release();
  await settle();
  expect(screen.getByText(tb("plans.noOffers"))).toBeTruthy();
});

test("offline, the phone's copy says when it was read; past the plan's end it gives no price (T1, T52)", async () => {
  const fan = offered({ closesAt: "2026-12-09T09:00:00.000Z" });
  await open(page(fan));
  const kept = phoneCopy("tag-ben");
  const again = async (later: number) => {
    await screen.unmount();
    queryClient.clear();
    await AsyncStorage.setItem(CACHE_KEY, kept);
    reply(`GET ${mine(fan)}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
    jest.setSystemTime(Date.now() + later);
    await renderRouter(app, { initialUrl: page(fan) });
    await settle();
  };
  await again(1_800_000);
  await pass(30_000);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  expect(price()).toBe(FAN_NOW);
  await press("plan-terms");
  expect(screen.getAllByTestId(/^plan-term-/u)).toHaveLength(7);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  await again(3_600_000);
  await pass(30_000);
  expect(status()).toHaveTextContent(tb("plan.ended"));
  expect(screen.queryByTestId("plan-price")).toBeNull();
});

test("a plan that isn't there says so, with the way to the others (T7)", async () => {
  const fan = offered();
  await open("/plans-d-offre/pl_inconnu");
  expect(screen.getByText(tb("plan.gone"))).toBeTruthy();
  await press("plan-others");
  expect(screen).toHavePathname(LIST);
  expect(lines()).toEqual([fan.id]);
});

test("a link copied with its full stop is a plan that isn't there, not one to try again (T7)", async () => {
  offered({ id: "pl_1" });
  await open("/plans-d-offre/pl_1.");
  expect(screen.getByTestId("plan-gone")).toBeTruthy();
  expect(screen.getByText(tb("plan.gone"))).toBeTruthy();
});

test("a plan that goes leaves the list the phone keeps too (T7, T52)", async () => {
  const fan = offered();
  const rice = offered({ entry: RICE });
  await open(LIST);
  expect(lines()).toEqual([fan.id, rice.id]);
  world.plans = [rice];
  reply("GET /v1/campaigns", ...Array<typeof noAnswer>(12).fill(noAnswer));
  await press(`plan-${fan.id}`);
  await press("plan-others");
  expect(lines()).toEqual([rice.id]);
});

test("an answer about another plan is no answer: it's never shown as this one", async () => {
  const fan = offered();
  const rice = offered({ entry: RICE });
  let other: { campaign: object } = { campaign: {} };
  reply(`GET ${mine(rice)}`, async (next) => {
    const response = next();
    other = (await response.clone().json()) as typeof other;
    return response;
  });
  await open(page(rice));
  await act(() => {
    void testRouter.navigate(LIST);
  });
  const asRice = () => Promise.resolve(json(200, other));
  reply(`GET ${mine(fan)}`, asRice, asRice, asRice, asRice);
  await press(`plan-${fan.id}`);
  await settle(30_000);
  expect(screen.queryByTestId("plan")).toBeNull();
  expect(screen.getByTestId("day-failed")).toBeTruthy();
});

test("« Les conditions du plan »: seven answers, and back to the plan (T73)", async () => {
  const fan = offered();
  await open(page(fan));
  await press("plan-terms");
  expect(screen).toHavePathname(`${page(fan)}/conditions`);
  expect(screen.getAllByTestId(/^plan-term-/u)).toHaveLength(7);
  // Whose they are, and that no money is real, wherever amounts stand (T44).
  expect(screen.getByText(fan.entry.title)).toBeTruthy();
  expect(screen.getByTestId("simulated")).toBeTruthy();
  await act(() => {
    void testRouter.back();
  });
  expect(screen).toHavePathname(page(fan));
});

test("the conditions of a plan that ends go back to its page, which says so, and Back leaves it (T1)", async () => {
  const fan = offered({ closesAt: "2026-12-09T08:01:00.000Z" });
  await open(LIST);
  await press(`plan-${fan.id}`);
  await press("plan-terms");
  await pass(61_000);
  await settle();
  expect(screen).toHavePathname(page(fan));
  expect(status()).toHaveTextContent(new RegExp(tb("plan.verifying.title"), "u"));
  await act(() => {
    void testRouter.back();
  });
  expect(screen).toHavePathname(LIST);
});

test("who's in, what the shop keeps and what the server adds later are neither shown, spoken nor kept (T9)", async () => {
  const fan = offered();
  await open(LIST);
  const seen = () => JSON.stringify(screen.toJSON());
  const texts = [seen()];
  await press(`plan-${fan.id}`);
  texts.push(seen());
  await press("plan-terms");
  texts.push(seen(), persisted(), phoneText("tag-ben"));
  for (const text of texts)
    for (const secret of [
      PLAN_SENTINELS.member,
      "zone_sentinelle",
      String(PLAN_SENTINELS.floor),
      LEAD_SENTINELS.name,
      LEAD_SENTINELS.phone,
      String(LEAD_SENTINELS.budget),
    ])
      expect(text).not.toContain(secret);
});

test("nothing of Le Prix du Jour or of a request is asked for by « Bons plans » (T66)", async () => {
  const fan = offered();
  await open(LIST);
  await press(`plan-${fan.id}`);
  await press("plan-terms");
  const read = world.calls.map((call) => call.path);
  expect(read.filter((path) => /daily|price|intent|guidance/u.test(path))).toEqual([]);
});
