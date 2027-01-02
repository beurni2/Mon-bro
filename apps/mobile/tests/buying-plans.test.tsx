// Plans d'achat as a person reads them (Stage 7, slice 2; B15, B33, B34; ux §09, §10; spec §7, §29;
// docs/plans/stage-7-app.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - a guest reads all of it, in the zones kept on the phone (T19); someone signed in reads what's theirs first;
// - what people want is never said as what a shop sells (T29), and « Tu participes » only once confirmed (T34);
// - a plan is closed from its last instant on, page open and from the phone's copy too (T1, T52);
// - no member and no zone choice but the reader's own is shown, spoken or kept (T9, T12).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { CACHE_KEY } from "../src/api/cache.ts";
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
  ouaga2000,
  pissy,
  PLAN_SENTINELS,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  wanted,
  world,
} from "./fake-api.ts";
import { persisted, phoneCopy, phoneText } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const LIST = "/bons-plans?kind=buying";
const page = (plan: { id: string }) => `/plans-d-achat/${plan.id}`;
const mine = (plan: { id: string }) => `/v1/me/buying-plans/${plan.id}`;
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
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
const spoken = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const cards = (of: RegExp) => screen.queryAllByTestId(of).map((one) => String(one.props.testID));
const offersIn = (part: "all" | "in" | "out") =>
  within(screen.getByTestId(`buying-plan-${part}`))
    .queryAllByTestId(/^proposal-/u)
    .map((one) => String(one.props.testID).slice("proposal-".length));
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const down = (path: string) => {
  reply(`GET ${path}`, ...Array<typeof noAnswer>(12).fill(noAnswer));
};
const back = () =>
  act(() => {
    void testRouter.back();
  });

test("the list: theirs first, whatever their zones, then the others of their zones, the newest first (B15, T18, T73)", async () => {
  const tv = wanted({ offers: [offered(), offered({ zone: pissy })] });
  const rice = wanted({
    title: "Riz parfumé 25 kg",
    creator: "Karim",
    interested: 1,
    condition: "either",
    details: [],
  });
  const far = wanted({ title: "Congélateur", zones: [ouaga2000], role: "member" });
  const own = wanted({ title: "Groupe électrogène", creator: "Debby", role: "creator" });
  wanted({ title: "Ailleurs", zones: [ouaga2000] });
  await open(LIST);
  expect(new URLSearchParams(sent("GET", "/v1/buying-plans")[0]?.query).getAll("zone_id")).toEqual([
    gounghin.id,
    pissy.id,
  ]);
  // Each once: theirs aren't repeated among the others.
  expect(cards(/^(my-)?buying-pa_/u)).toEqual([
    `my-buying-${far.id}`,
    `my-buying-${own.id}`,
    `buying-${tv.id}`,
    `buying-${rice.id}`,
  ]);
  expect(spoken(`my-buying-${own.id}`)).toContain("Plan lancé par Debby. Mon plan. Prix souhaité, 110000 francs CFA");
  expect(spoken(`my-buying-${far.id}`)).toContain(tb("buying.joined"));
  expect(spoken(`buying-${tv.id}`)).toBe(
    "Téléviseur 43 pouces. Neuf · Wi-Fi. Plan lancé par Ben. Prix souhaité, 110000 francs CFA. 46 acheteurs intéressés. 2 propositions de boutiques",
  );
  expect(spoken(`buying-${rice.id}`)).toBe(
    "Riz parfumé 25 kg. Neuf ou d’occasion. Plan lancé par Karim. Prix souhaité, 110000 francs CFA. 1 acheteur intéressé. Aucune proposition de boutique pour le moment",
  );
  // The other side isn't read meanwhile, and no wanted price stands under « Simulation ».
  expect(sent("GET", "/v1/campaigns")).toEqual([]);
  expect(screen.queryByTestId("simulated")).toBeNull();
  await press(`buying-${tv.id}`);
  expect(screen).toHavePathname(page(tv));
  await back();
  expect(screen).toHavePathname("/bons-plans");
});

test("the page before joining: what's wanted, how many, where, until when, and the shops' offers (B33, B34)", async () => {
  const awa = offered({ shop: "Maison Awa", confirmed: 20 });
  const issa = offered({ shop: "Boutique Issa", zone: ouaga2000, full: true });
  const tv = wanted({ offers: [issa, awa], zones: [gounghin, pissy, ouaga2000] });
  await open(page(tv));
  expect(spoken("buying-plan-desired")).toBe("Prix souhaité, 110000 francs CFA");
  expect(screen.getByTestId("buying-plan-interested")).toHaveTextContent(/46 acheteurs intéressés/u);
  expect(screen.getByTestId("buying-plan-zones")).toHaveTextContent(/Retrait à Gounghin, Pissy et Ouaga 2000/u);
  expect(screen.getByTestId("buying-plan-until")).toHaveTextContent(/Jusqu’au 31 décembre/u);
  expect(screen.queryByTestId("buying-plan-role")).toBeNull();
  // In the order the shops answered, one part for who isn't in it.
  expect(offersIn("all")).toEqual([issa.id, awa.id]);
  expect(screen.getByText(/2 propositions de boutiques/u)).toBeTruthy();
  expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  expect(spoken(`proposal-${awa.id}`)).toBe(
    "Maison Awa · Gounghin. Ventilateur sur pied 16 pouces · TCL · Neuf. Prix de départ, 13500 francs CFA. Prix provisoire, 12000 francs CFA. Peut encore baisser à 10000 francs CFA. 20 pièces réservées sur 30. Fin le vendredi 11 décembre 2026 à 18 h",
  );
  expect(spoken(`proposal-${issa.id}`)).toContain(tb("plan.fullShort"));
  await press(`proposal-${awa.id}`);
  expect(screen).toHavePathname(`/plans-d-offre/${awa.id}`);
});

test("joined: their zones for this plan, the offers there first, and where their own place stands (T18, T34)", async () => {
  const paid = offered({ shop: "Maison Awa" });
  const paying = offered({ shop: "Wend Électronique", zone: pissy });
  const far = offered({ shop: "Boutique Issa", zone: ouaga2000 });
  const pay = (id: string, state: "confirmed" | "pending") => {
    world.payments.push({
      id,
      reference: "P7QM-4TXD",
      kind: "deposit",
      state,
      simulated: true,
      entry: paid.entry,
      shop: paid.shop,
      zone: paid.zone,
      amount: 3_000,
      startedAt: world.priceTime,
    });
    return id;
  };
  paid.place = { state: "confirmed", payment: pay("pay_1", "confirmed") };
  paying.place = { state: "paying", payment: pay("pay_2", "pending") };
  const tv = wanted({
    offers: [far, paying, paid],
    zones: [gounghin, pissy, ouaga2000],
    role: "member",
    mine: [gounghin, pissy],
  });
  await open(page(tv));
  expect(screen.getByTestId("buying-plan-role")).toHaveTextContent(new RegExp(tb("buying.joined"), "u"));
  expect(screen.getByTestId("buying-plan-zones")).toHaveTextContent(/Tes zones pour ce plan : Gounghin et Pissy/u);
  expect(offersIn("in")).toEqual([paying.id, paid.id]);
  expect(offersIn("out")).toEqual([far.id]);
  expect(spoken(`proposal-${paid.id}`)).toContain("Tu participes");
  expect(spoken(`proposal-${paying.id}`)).not.toContain("Tu participes");
  expect(spoken(`proposal-${paying.id}`)).toContain(tb("payments.states.checking"));
  expect(spoken(`proposal-${far.id}`)).not.toContain(tb("payments.states.checking"));
});

test("joined with no offer in their zones: it says so, then the others", async () => {
  const far = offered({ zone: ouaga2000 });
  await open(page(wanted({ offers: [far], zones: [gounghin, ouaga2000], role: "member", mine: [gounghin] })));
  expect(screen.getByTestId("buying-plan-in")).toHaveTextContent(tb("buying.noneInZones"));
  expect(within(screen.getByTestId("buying-plan-out")).getByTestId("simulated")).toBeTruthy();
  expect(offersIn("out")).toEqual([far.id]);
});

test("no shop answered yet: one line says it, and no amount is said to be simulated", async () => {
  await open(page(wanted({ role: "creator" })));
  expect(screen.getByTestId("buying-plan-role")).toHaveTextContent(new RegExp(tb("buying.mine"), "u"));
  expect(screen.getByText(tb("buying.noProposals"))).toBeTruthy();
  expect(screen.queryByTestId("simulated")).toBeNull();
});

test("a guest reads the list and a page in the phone's zones, and no account is asked (T19, T9)", async () => {
  const offer = offered();
  const tv = wanted({ offers: [offer], role: "member" });
  wanted({ title: "À Pissy", zones: [pissy] });
  await openAsGuest(LIST);
  expect(cards(/buying-pa_/u)).toEqual([`buying-${tv.id}`]);
  await press(`buying-${tv.id}`);
  expect(offersIn("all")).toEqual([offer.id]);
  expect(screen.queryByTestId("buying-plan-role")).toBeNull();
  expect(world.calls.every((call) => !("authorization" in call.headers))).toBe(true);
  expect(world.calls.filter(({ path }) => path.startsWith("/v1/me"))).toEqual([]);
});

test("a guest with no zone is asked for zones in this side's words, and nothing is read", async () => {
  await openAsGuest(LIST, []);
  expect(screen.getByTestId("day-no-zones")).toHaveTextContent(tb("buying.noZones"));
  expect(sent("GET", "/v1/buying-plans")).toEqual([]);
});

test("none in the zones: it says so", async () => {
  wanted({ zones: [ouaga2000] });
  await open(LIST);
  expect(screen.getByText(tb("buying.none"))).toBeTruthy();
});
test("a server without them: none, said steadily, and nobody is made to wait nor asks again and again", async () => {
  const missing = () =>
    new Promise<Response>((resolve) => {
      setTimeout(() => {
        resolve(refusal(404, "NOT_FOUND"));
      }, 3_000);
    });
  reply("GET /v1/buying-plans", ...Array.from({ length: 12 }, () => missing));
  reply("GET /v1/me/buying-plans", ...Array.from({ length: 12 }, () => missing));
  await open(LIST);
  await settle(4_000);
  const asked = sent("GET", "/v1/buying-plans").length;
  for (let second = 0; second < 70; second += 1) {
    await pass(1_000);
    expect(screen.getByText(tb("buying.none"))).toBeTruthy();
  }
  expect(sent("GET", "/v1/buying-plans")).toHaveLength(asked);
  expect(screen.queryByTestId("day-failed")).toBeNull();
});

test("who's in none is asked about theirs once, as the page opens (T53)", async () => {
  wanted();
  await open(LIST);
  await pass(70_000);
  expect(sent("GET", "/v1/me/buying-plans")).toHaveLength(1);
});

test("theirs can't be read: it's said, and nobody is told that there's none", async () => {
  reply("GET /v1/me/buying-plans", ...Array.from({ length: 12 }, () => Promise.resolve(refusal(500, "INTERNAL"))));
  await open(LIST);
  await settle(20_000);
  expect(screen.getByText(tb("buying.mineFailed"))).toBeTruthy();
  expect(screen.queryByText(tb("buying.none"))).toBeNull();
});

test("the list can't be read: it's said, and « Réessayer » reads it", async () => {
  const tv = wanted();
  reply("GET /v1/buying-plans", ...Array.from({ length: 3 }, () => Promise.resolve(refusal(500, "INTERNAL"))));
  await open(LIST);
  await settle(10_000);
  expect(screen.getByText(tb("buying.failed"))).toBeTruthy();
  await press("day-retry");
  expect(cards(/buying-pa_/u)).toEqual([`buying-${tv.id}`]);
});

test("at its last instant a plan is closed, page open, whatever comes of the read again; its offers go on (T1, P06)", async () => {
  const running = offered();
  const tv = wanted({ endsAt: "2026-12-09T08:01:00.000Z", offers: [running, offered({ full: true })] });
  await open(page(tv));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await pass(59_000);
  expect(screen.queryByTestId("buying-plan-status")).toBeNull();
  down(mine(tv));
  await pass(1_000);
  await settle();
  expect(screen.getByTestId("buying-plan-status")).toHaveTextContent(
    /Plan fermé.*On ne peut plus le rejoindre\. Une offre de boutique reste ouverte\./u,
  );
  expect(screen.queryByTestId("buying-plan-until")).toBeNull();
  expect(offersIn("all")).toContain(running.id);
  expect(said.mock.calls.map(([text]) => plain(text))).toEqual([
    "Plan fermé. On ne peut plus le rejoindre. Une offre de boutique reste ouverte",
  ]);
});

test("a closed plan leaves the others' list and stays in theirs, said closed", async () => {
  const over = wanted({ endsAt: "2026-12-09T08:01:00.000Z" });
  const own = wanted({ endsAt: "2026-12-09T08:01:00.000Z", role: "creator" });
  await open(LIST);
  expect(cards(/buying-pa_/u)).toEqual([`my-buying-${own.id}`, `buying-${over.id}`]);
  await pass(61_000);
  expect(cards(/buying-pa_/u)).toEqual([`my-buying-${own.id}`]);
  expect(spoken(`my-buying-${own.id}`)).toContain(tb("buying.closed"));
});

test("one Mon Bro removed: « Plan retiré » to who's in it, gone for anyone else (T7)", async () => {
  const removed = wanted({ state: "removed", role: "member" });
  delete removed.creator;
  await open(page(removed));
  expect(screen.getByTestId("buying-plan-status")).toHaveTextContent(/Plan retiré.*Mon Bro a retiré ce plan\./u);
  expect(screen.getByText(tb("buying.byBuyer"))).toBeTruthy();
});

test.each(["pa_inconnu", "pa_1."])(
  "%s: gone, unknown and malformed read alike, and lead to the others (T7)",
  async (id) => {
    wanted({ state: "removed" });
    await open(`/plans-d-achat/${id}`);
    expect(screen.getByText(tb("buying.gone"))).toBeTruthy();
    await press("buying-plan-others");
    expect(screen).toHavePathname("/bons-plans");
    expect(screen.getByText(tb("buying.none"))).toBeTruthy();
  },
);

test("one removed while it's on the list leaves the phone's copy too (T7, T52)", async () => {
  const tv = wanted({ title: "Vélo cargo" });
  const other = wanted();
  await open(LIST);
  world.wanted = [other];
  down("/v1/buying-plans");
  await press(`buying-${tv.id}`);
  await press("buying-plan-others");
  expect(cards(/buying-pa_/u)).toEqual([`buying-${other.id}`]);
  expect(persisted()).not.toContain("Vélo cargo");
});

test("one they were in, left elsewhere then removed, leaves theirs and the phone's copy too (T7)", async () => {
  const tv = wanted({ title: "Vélo cargo", role: "member" });
  const other = wanted({ role: "creator" });
  await open(LIST);
  world.wanted = [other];
  down("/v1/me/buying-plans");
  await press(`my-buying-${tv.id}`);
  expect(screen.getByText(tb("buying.gone"))).toBeTruthy();
  await press("buying-plan-others");
  expect(cards(/buying-pa_/u)).toEqual([`my-buying-${other.id}`]);
  expect(phoneText("tag-ben")).not.toContain("Vélo cargo");
});

test("one that takes nobody for now says so, never why (T9), and nothing of it to who's in it", async () => {
  const tv = wanted({ takes: false });
  await open(page(tv));
  expect(screen.getByTestId("buying-plan-status")).toHaveTextContent(tb("buying.takesNobody"));
  tv.role = "member";
  await pass(31_000);
  expect(screen.queryByTestId("buying-plan-status")).toBeNull();
});

test("others join and answer meanwhile: read again every half minute while it's open, then no more", async () => {
  const tv = wanted();
  await open(page(tv));
  const first = sent("GET", mine(tv)).length;
  tv.interested = 47;
  tv.offers = [offered()];
  await pass(31_000);
  expect(sent("GET", mine(tv)).length).toBe(first + 1);
  expect(screen.getByTestId("buying-plan-interested")).toHaveTextContent(/47 acheteurs intéressés/u);
  expect(offersIn("all")).toHaveLength(1);
  Object.assign(tv, { state: "closed", offers: [] });
  await pass(31_000);
  const closed = sent("GET", mine(tv)).length;
  await pass(120_000);
  expect(sent("GET", mine(tv)).length).toBe(closed);
});

test("without a connection: the list and an opened plan as last read, with the hour (T52)", async () => {
  const tv = wanted({ role: "member", mine: [gounghin], offers: [offered()] });
  await open(LIST);
  await press(`my-buying-${tv.id}`);
  const kept = phoneCopy("tag-ben");
  await screen.unmount();
  queryClient.clear();
  await AsyncStorage.setItem(CACHE_KEY, kept);
  for (const path of ["/v1/buying-plans", "/v1/me/buying-plans", mine(tv), `${mine(tv)}/proposals`]) down(path);
  jest.setSystemTime(Date.now() + 3_600_000);
  world.priceTime = "2026-12-09T09:00:00.000Z";
  await open(LIST);
  await settle(10_000);
  expect(cards(/buying-pa_/u)).toEqual([`my-buying-${tv.id}`]);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  await press(`my-buying-${tv.id}`);
  await settle(10_000);
  expect(screen.getByTestId("buying-plan-desired")).toBeTruthy();
  expect(offersIn("in")).toHaveLength(1);
  expect(screen.getByTestId("day-stale")).toHaveTextContent(/9 décembre à 8 h/u);
});

test("an answer about another plan is never shown as this one", async () => {
  const tv = wanted();
  const other = wanted();
  const asOther = async () => {
    const line = { ...(await (await fetch(`https://x.invalid${mine(other)}`)).json()) } as object;
    return json(200, line);
  };
  reply(`GET ${mine(tv)}`, asOther, asOther, asOther, asOther);
  await open(page(tv));
  await settle(20_000);
  expect(screen.queryByTestId("buying-plan")).toBeNull();
});

test("who's in, where they collect and what the server adds later are neither shown, spoken nor kept (T9, T12)", async () => {
  const tv = wanted({ offers: [offered()], role: "member" });
  await open(LIST);
  const seen = () => JSON.stringify(screen.toJSON());
  const texts = [seen()];
  await press(`my-buying-${tv.id}`);
  texts.push(seen(), persisted(), phoneText("tag-ben"));
  expect(texts[3]).toContain(tv.id);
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

test("nothing of a request or of Le Prix du Jour is asked for here (T66)", async () => {
  const tv = wanted({ offers: [offered()] });
  await open(LIST);
  await press(`buying-${tv.id}`);
  expect(world.calls.map((call) => call.path).filter((path) => /daily|price|intent|guidance/u.test(path))).toEqual([]);
});
