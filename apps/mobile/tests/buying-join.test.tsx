// Joining a Plan d'achat, its zones, leaving it, and Accueil's line for a shop's answer (Stage 7, slice 3; B04, B33; ux §09;
// spec §8, §29; docs/plans/stage-7-app-join.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - the zones ticked count for this plan alone, and never change Mes zones (T18);
// - nothing is sent before the button, nor without a connection (T52), and a guest signs in first (T19);
// - each change names the version it read: theirs changed elsewhere, they choose again (T18); a lost answer joins once (T54).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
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
  type FakeWanted,
} from "./fake-api.ts";
import { phoneCopy, phoneText } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const page = (plan: { id: string }) => `/plans-d-achat/${plan.id}`;
const zonesPage = (plan: { id: string }) => `${page(plan)}/zones`;
const membership = (plan: { id: string }) => `/v1/buying-plans/${plan.id}/membership`;
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string, zones = [gounghin, pissy]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const ticked = (plan: FakeWanted) =>
  plan.zones.filter(
    ({ id }) => (screen.getByTestId(`join-plan-zone-${id}`).props.accessibilityState as { checked: boolean }).checked,
  );
const tap = (zone: { id: string }) => press(`join-plan-zone-${zone.id}`);
const label = () => plain(screen.getByTestId("join-plan-send").props.accessibilityLabel);
const isHeld = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean }).disabled === true;
const puts = (plan: FakeWanted) =>
  sent("PUT", membership(plan)).map(({ ifMatch, body }) => [ifMatch, (body as { zone_ids: string[] }).zone_ids]);
const lost = () => Promise.reject<Response>(new TypeError("Network request failed"));
/** The server does it, and its answer never comes. */
const doneThenLost = (act: () => void) => () => {
  act();
  return lost();
};
const listen = () => {
  const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  return () => spy.mock.calls.map(([text]) => plain(text));
};

test("joining: the zones that are also theirs, ticked; then in the plan, with those alone (T18, T29)", async () => {
  const near = offered();
  const far = offered({ zone: ouaga2000 });
  const tv = wanted({ zones: [gounghin, ouaga2000, pissy], offers: [far, near] });
  await open(page(tv));
  expect(screen.getByTestId("buying-plan-free")).toHaveTextContent("Aucun paiement pour rejoindre ce plan.");
  expect(screen.queryByTestId("buying-plan-change")).toBeNull();
  expect(screen.queryByTestId("buying-plan-leave")).toBeNull();
  await press("buying-plan-join");
  expect(screen).toHavePathname(zonesPage(tv));
  expect(screen.getByText(/Où peux-tu retirer le produit \?/u)).toBeTruthy();
  expect(ticked(tv)).toEqual([gounghin, pissy]);
  expect(label()).toBe("Rejoindre avec ces 2 zones");
  await tap(pissy);
  expect(label()).toBe("Rejoindre avec cette zone");
  expect(puts(tv)).toEqual([]);
  const heard = listen();
  await press("join-plan-send");
  expect(puts(tv)).toEqual([['"1"', [gounghin.id]]]);
  expect(screen).toHavePathname(page(tv));
  expect(screen.getByTestId("buying-plan-role")).toHaveTextContent(/Plan rejoint/u);
  expect(screen.getByTestId("buying-plan-zones")).toHaveTextContent(/Tes zones pour ce plan : Gounghin/u);
  expect(screen.getByTestId("buying-plan-interested")).toHaveTextContent(/47 acheteurs intéressés/u);
  expect(screen.getByTestId("buying-plan-in")).toBeTruthy();
  expect(screen.getByTestId("buying-plan-out")).toBeTruthy();
  expect(screen.queryByTestId("buying-plan-join")).toBeNull();
  expect(heard()).toEqual(["Plan rejoint. Tes zones pour ce plan : Gounghin"]);
  // Mes zones are as they were, and nothing else was written.
  expect(world.profile.zones).toEqual([gounghin, pissy]);
  expect(world.calls.filter(({ method }) => method !== "GET").map(({ method }) => method)).toEqual(["PUT"]);
  // The zones' page is gone from under it.
  expect(testRouter.canGoBack()).toBe(false);
});

test("no zone in common: nothing is ticked, it says so, and the button waits for one", async () => {
  const tv = wanted({ zones: [ouaga2000, pissy] });
  await open(zonesPage(tv), [gounghin]);
  expect(ticked(tv)).toEqual([]);
  expect(screen.getByTestId("join-plan-none-common")).toBeTruthy();
  expect(isHeld("join-plan-send")).toBe(true);
  expect(screen.getByTestId("join-plan-waits")).toHaveTextContent(tb("prefs.zonesNone"));
  await press("join-plan-zones-all");
  expect(ticked(tv)).toEqual([ouaga2000, pissy]);
  await press("join-plan-zones-all");
  expect(ticked(tv)).toEqual([]);
  await tap(ouaga2000);
  await press("join-plan-send");
  expect(puts(tv)).toEqual([['"1"', [ouaga2000.id]]]);
});

test("in it: their zones for this plan are ticked, and changed with the version read, once it has ended too (T18)", async () => {
  const tv = wanted({ state: "closed", role: "member", mine: [pissy], version: 4 });
  await open(page(tv));
  await press("buying-plan-change");
  expect(ticked(tv)).toEqual([pissy]);
  expect(label()).toBe("Enregistrer ces zones");
  await tap(gounghin);
  await press("join-plan-send");
  expect(puts(tv)).toEqual([['"4"', [gounghin.id, pissy.id]]]);
  expect(screen).toHavePathname(page(tv));
  expect(screen.getByTestId("buying-plan-zones")).toHaveTextContent(/Gounghin/u);
});

test("theirs changed on another phone: the new ones are ticked, it's said, and they choose again (T18)", async () => {
  const tv = wanted({ zones: [gounghin, pissy, ouaga2000], role: "member", mine: [gounghin], version: 2 });
  await open(zonesPage(tv));
  await tap(pissy);
  Object.assign(tv, { mine: [ouaga2000], version: 3 });
  await press("join-plan-send");
  expect(screen).toHavePathname(zonesPage(tv));
  expect(ticked(tv)).toEqual([ouaga2000]);
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(tb("buying.join.changed"));
  expect(tv.mine).toEqual([ouaga2000]);
  await tap(gounghin);
  expect(screen.queryByTestId("join-plan-notice")).toBeNull();
  await press("join-plan-send");
  expect(puts(tv).at(-1)).toEqual(['"3"', [gounghin.id, ouaga2000.id]]);
  expect(screen).toHavePathname(page(tv));
});

test("left since that read, here or elsewhere: what they chose stands, and goes with the version read again", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  await tap(gounghin);
  tv.version = 3;
  await press("join-plan-send");
  expect(puts(tv)).toEqual([
    ['"1"', [pissy.id]],
    ['"3"', [pissy.id]],
  ]);
  expect(screen).toHavePathname(page(tv));
});

test("joined on another phone meanwhile, with other zones: never written over without their choice (T18)", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  Object.assign(tv, { role: "member", mine: [pissy], version: 2 });
  await press("join-plan-send");
  expect(puts(tv)).toHaveLength(1);
  expect(tv.mine).toEqual([pissy]);
  expect(ticked(tv)).toEqual([pissy]);
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(tb("buying.join.changed"));
});

test("an answer that's lost after the server joined them: read again, they're in, once (T54)", async () => {
  const tv = wanted();
  await open(page(tv));
  await press("buying-plan-join");
  reply(
    `PUT ${membership(tv)}`,
    doneThenLost(() => Object.assign(tv, { role: "member", mine: [gounghin, pissy], version: 2 })),
  );
  const heard = listen();
  await press("join-plan-send");
  expect(puts(tv)).toHaveLength(1);
  expect(screen).toHavePathname(page(tv));
  expect(heard()).toEqual(["Plan rejoint. Tes zones pour ce plan : Gounghin, Pissy"]);
  expect(screen.getByTestId("buying-plan-role")).toHaveTextContent(/Plan rejoint/u);
});

test("the answer lost, and the read after it too: the next read that says they're in ends it (T54)", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  reply(
    `PUT ${membership(tv)}`,
    doneThenLost(() => Object.assign(tv, { role: "member", mine: [gounghin, pissy], version: 2 })),
  );
  reply(`GET /v1/me${page(tv).replace("plans-d-achat", "buying-plans")}`, lost);
  await press("join-plan-send");
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(tb("buying.join.lost"));
  const heard = listen();
  await settle(31_000);
  expect(screen).toHavePathname(page(tv));
  expect(heard()).not.toContain(plain(tb("buying.join.changed")));
  expect(puts(tv)).toHaveLength(1);
});

test("an answer that comes while another page is over this one moves nothing under them", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  reply(`PUT ${membership(tv)}`, async () => {
    await new Promise((done) => setTimeout(done, 2_000));
    Object.assign(tv, { role: "member", mine: [gounghin, pissy], version: 2 });
    return json(200, (await (await fetch(`https://x.invalid/v1/me/buying-plans/${tv.id}`)).json()) as object);
  });
  await press("join-plan-send");
  await act(() => {
    void testRouter.push("/mes-zones");
  });
  await settle(3_000);
  expect(screen).toHavePathname("/mes-zones");
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname(page(tv));
});

test.each(["PUT", "DELETE"])("signed out while the %s was out: its answer puts nothing back (T14)", async (method) => {
  const tv = wanted(method === "PUT" ? {} : { role: "member", mine: [gounghin], version: 2 });
  await open(method === "PUT" ? zonesPage(tv) : page(tv));
  let answer: () => void = () => undefined;
  reply(`${method} ${membership(tv)}`, async () => {
    const body = (await (await fetch(`https://x.invalid/v1/me/buying-plans/${tv.id}`)).json()) as object;
    await new Promise<void>((done) => {
      answer = done;
    });
    return method === "PUT"
      ? json(200, { ...body, role: "member", zones: [gounghin] })
      : new Response(null, { status: 204 });
  });
  if (method === "DELETE") await press("buying-plan-leave");
  await press(method === "PUT" ? "join-plan-send" : "buying-plan-leave-confirm");
  expect(sent(method, membership(tv))).toHaveLength(1);
  const key = ["buying-plan", tv.id];
  const before = queryClient.getQueryData<{ data: object }>(key);
  await screen.unmount();
  queryClient.clear();
  // What the next account reads of the same plan.
  const next = { ...before, data: { ...before?.data, role: null, myZones: [], version: 9 } };
  queryClient.setQueryData(key, next);
  await act(async () => {
    answer();
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(queryClient.getQueryData(key)).toEqual(next);
  expect(queryClient.getQueryData(["my-buying-plans"])).toBeUndefined();
});

test("Mes zones can't be read: it's said, nothing is ticked, nor ticked by itself later", async () => {
  const tv = wanted();
  reply("GET /v1/me", ...Array.from({ length: 3 }, () => () => Promise.resolve(refusal(503, "UNAVAILABLE"))));
  await open(zonesPage(tv));
  await settle(20_000);
  expect(screen.getByTestId("join-plan-none-common")).toHaveTextContent(tb("buying.join.unread"));
  expect(ticked(tv)).toEqual([]);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: ["me"] });
  });
  await settle();
  expect(ticked(tv)).toEqual([]);
  await tap(pissy);
  await press("join-plan-send");
  expect(tv.mine).toEqual([pissy]);
});

test("none of its zones is open any more: no « Modifier », and the zones' address says why", async () => {
  const tv = wanted({ zones: [], role: "member", mine: [] });
  await open(page(tv));
  expect(screen.queryByTestId("buying-plan-change")).toBeNull();
  await act(() => {
    void testRouter.navigate(zonesPage(tv));
  });
  await settle();
  expect(screen.getByTestId("join-plan-held")).toHaveTextContent(tb("buying.join.noneOpen"));
});

test("one that never arrived isn't said to have: their ticks stay, and pressing again joins", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  await tap(gounghin);
  reply(`PUT ${membership(tv)}`, lost);
  await press("join-plan-send");
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(tb("buying.join.lost"));
  expect(ticked(tv)).toEqual([pissy]);
  await press("join-plan-send");
  expect(tv.mine).toEqual([pissy]);
  expect(screen).toHavePathname(page(tv));
});

test("a zone closed since they ticked it: it goes, it's said, and they check before sending again", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  Object.assign(tv, { zones: [gounghin], closedZones: [pissy] });
  await press("join-plan-send");
  expect(ticked(tv)).toEqual([gounghin]);
  expect(screen.queryByTestId(`join-plan-zone-${pissy.id}`)).toBeNull();
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(tb("prefs.zoneGone"));
  expect(tv.role).toBeUndefined();
  await press("join-plan-send");
  expect(tv.mine).toEqual([gounghin]);
});

test("too many tries: the server's wait, and the button held until it ends", async () => {
  const tv = wanted();
  await open(zonesPage(tv));
  reply(`PUT ${membership(tv)}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 5 })));
  await press("join-plan-send");
  expect(screen.getByTestId("join-plan-notice")).toHaveTextContent(/00:0[45]/u);
  expect(isHeld("join-plan-send")).toBe(true);
  await settle(6_000);
  expect(screen.queryByTestId("join-plan-notice")).toBeNull();
  expect(isHeld("join-plan-send")).toBe(false);
});

test.each([
  ["full for now", { takes: false }, "buying.takesNobody"],
  ["closed", { state: "closed" }, "buying.closed"],
] as const)("%s while they chose: nobody joins, and the page says why it can't be (T1, T9)", async (_, now, why) => {
  const tv = wanted();
  await open(zonesPage(tv));
  Object.assign(tv, now);
  await press("join-plan-send");
  expect(tv.role).toBeUndefined();
  expect(screen.getByTestId("join-plan-held")).toHaveTextContent(new RegExp(tb(why), "u"));
  expect(screen.queryByTestId("join-plan-send")).toBeNull();
  await press("join-plan-see");
  expect(screen).toHavePathname(page(tv));
  expect(screen.queryByTestId("buying-plan-join")).toBeNull();
});

test("its creator has no zones to change, nor a way to leave: they close it (ADR-112)", async () => {
  const own = wanted({ role: "creator" });
  await open(page(own));
  for (const id of ["buying-plan-join", "buying-plan-change"]) expect(screen.queryByTestId(id)).toBeNull();
  expect(screen.queryByText(tb("buying.leave.ask"))).toBeNull();
  // What they have instead: closing it (slice 4).
  expect(screen.getByTestId("buying-plan-leave")).toHaveTextContent(tb("buying.close.ask"));
  await act(() => {
    void testRouter.navigate(zonesPage(own));
  });
  await settle();
  expect(screen.getByTestId("join-plan-held")).toHaveTextContent(tb("buying.join.own"));
  expect(screen.queryByTestId("join-plan-send")).toBeNull();
});

test("one that's gone: its zones' address leads to what the plan's says (T7)", async () => {
  await open("/plans-d-achat/pa_inconnu/zones");
  expect(screen).toHavePathname("/plans-d-achat/pa_inconnu");
  expect(screen.getByText(tb("buying.gone"))).toBeTruthy();
});

test("without a connection nothing is sent, and it's said why (T52)", async () => {
  const tv = wanted();
  const other = wanted({ role: "member" });
  await open(page(tv));
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(0);
  });
  expect(isHeld("buying-plan-join")).toBe(true);
  expect(screen.getByTestId("buying-plan-free")).toHaveTextContent(tb("buying.join.offline"));
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(400);
  });
  await press("buying-plan-join");
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(0);
  });
  expect(isHeld("join-plan-send")).toBe(true);
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(400);
  });
  await act(() => {
    void testRouter.navigate(page(other));
  });
  await settle();
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(0);
  });
  expect(isHeld("buying-plan-leave")).toBe(true);
  expect(world.calls.filter(({ method }) => method !== "GET")).toEqual([]);
});

test("leaving: asked once, with that what was paid doesn't change; then out of it, and of theirs", async () => {
  const offer = offered();
  const tv = wanted({ role: "member", mine: [gounghin], version: 2, interested: 47, offers: [offer] });
  await open(page(tv));
  await press("buying-plan-leave");
  expect(screen.getByTestId("buying-plan-leave-ask")).toHaveTextContent(
    /Quitter ce plan \?.*Ce que tu as payé à une boutique ne change pas\./u,
  );
  expect(sent("DELETE", membership(tv))).toEqual([]);
  await press("buying-plan-leave-keep");
  expect(screen.queryByTestId("buying-plan-leave-ask")).toBeNull();
  await press("buying-plan-leave");
  const heard = listen();
  await press("buying-plan-leave-confirm");
  expect(sent("DELETE", membership(tv)).map(({ ifMatch }) => ifMatch)).toEqual(['"2"']);
  expect(screen.queryByTestId("buying-plan-role")).toBeNull();
  expect(screen.queryByTestId("buying-plan-leave")).toBeNull();
  expect(screen.getByTestId("buying-plan-interested")).toHaveTextContent(/46 acheteurs/u);
  expect(screen.getByTestId("buying-plan-join")).toBeTruthy();
  expect(heard()).toEqual(["Tu as quitté le plan."]);
  // Joining again, from the version read since.
  await press("buying-plan-join");
  await press("join-plan-send");
  expect(puts(tv)).toEqual([['"3"', [gounghin.id, pissy.id]]]);
  expect(screen.queryByTestId("buying-plan-leave-ask")).toBeNull();
});

test("leaving, its answer lost: the plan read again says whether they did", async () => {
  const tv = wanted({ role: "member", mine: [gounghin], version: 2 });
  await open(page(tv));
  reply(
    `DELETE ${membership(tv)}`,
    lost,
    doneThenLost(() => {
      delete tv.role;
      tv.version = 3;
    }),
  );
  await press("buying-plan-leave");
  await press("buying-plan-leave-confirm");
  expect(screen.getByTestId("buying-plan-leave-notice")).toHaveTextContent(tb("buying.leave.lost"));
  expect(screen.getByTestId("buying-plan-role")).toBeTruthy();
  await press("buying-plan-leave");
  await press("buying-plan-leave-confirm");
  expect(screen.queryByTestId("buying-plan-role")).toBeNull();
  expect(screen.queryByTestId("buying-plan-leave-notice")).toBeNull();
});

test("leaving, their zones changed elsewhere: refused, read again, and a second press leaves", async () => {
  const tv = wanted({ role: "member", mine: [gounghin], version: 2 });
  await open(page(tv));
  tv.version = 3;
  await press("buying-plan-leave");
  await press("buying-plan-leave-confirm");
  expect(screen.getByTestId("buying-plan-leave-notice")).toHaveTextContent(tb("buying.leave.refused"));
  await press("buying-plan-leave");
  await press("buying-plan-leave-confirm");
  expect(sent("DELETE", membership(tv)).map(({ ifMatch }) => ifMatch)).toEqual(['"2"', '"3"']);
  expect(tv.role).toBeUndefined();
});

describe("Accueil (B04)", () => {
  const answer = () => screen.queryByTestId("home-answer");

  test("a shop's answer in a zone of theirs is one line, until the plan is opened; then the next one's (T1)", async () => {
    const tv = wanted({ role: "member", mine: [gounghin], answeredAt: "2026-12-09T07:00:00.000Z" });
    const own = wanted({ title: "Congélateur", role: "creator", answeredAt: "2026-12-09T06:00:00.000Z" });
    wanted({ title: "Sans réponse", role: "member" });
    await open("/accueil");
    expect(plain(answer()?.props.accessibilityLabel)).toBe(
      "Une boutique a répondu. Plan d’achat · Téléviseur 43 pouces",
    );
    await press("home-answer");
    expect(screen).toHavePathname(page(tv));
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(plain(answer()?.props.accessibilityLabel)).toContain("Congélateur");
    await press("home-answer");
    expect(screen).toHavePathname(page(own));
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(answer()).toBeNull();
    // Another shop since: said again.
    tv.answeredAt = "2026-12-09T08:00:20.000Z";
    world.priceTime = "2026-12-09T08:00:30.000Z";
    await settle(31_000);
    expect(plain(answer()?.props.accessibilityLabel)).toContain("Téléviseur");
  });

  test("what they've seen is kept on the phone, for this account alone, and nothing private with it (T9, T14)", async () => {
    const tv = wanted({ role: "member", mine: [gounghin], answeredAt: "2026-12-09T07:00:00.000Z" });
    await open(page(tv));
    await settle(2_000);
    const kept = phoneCopy("tag-ben");
    expect(phoneText("tag-ben")).not.toContain(PLAN_SENTINELS.member);
    await screen.unmount();
    queryClient.clear();
    await AsyncStorage.setItem(CACHE_KEY, kept);
    await open("/accueil");
    await settle(1_000);
    expect(answer()).toBeNull();
  });

  test("no answer, a plan removed since, or a server without them: nothing", async () => {
    wanted({ role: "member" });
    wanted({ role: "member", state: "removed", answeredAt: "2026-12-09T07:00:00.000Z" });
    await open("/accueil");
    expect(answer()).toBeNull();
  });
});

test("an answer about another plan, or one that says they aren't in it, joins nobody", async () => {
  const tv = wanted();
  const other = wanted({ role: "member" });
  await open(zonesPage(tv));
  const asOther = async () =>
    json(200, (await (await fetch(`https://x.invalid/v1/me/buying-plans/${other.id}`)).json()) as object);
  reply(`PUT ${membership(tv)}`, asOther);
  await press("join-plan-send");
  expect(screen).toHavePathname(zonesPage(tv));
  expect(screen.getByTestId("join-plan-notice")).toBeTruthy();
});

test("a guest: their own zones ticked, signs in at the button, and comes back to them; nothing joined until they press again (T19)", async () => {
  const tv = wanted({ zones: [gounghin, pissy, ouaga2000] });
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: page(tv) });
  await settle();
  await press("buying-plan-join");
  expect(ticked(tv)).toEqual([gounghin]);
  await tap(ouaga2000);
  await press("join-plan-send");
  expect(screen).toHavePathname("/connexion");
  expect(screen).toHaveSearchParams({ next: zonesPage(tv) });
  expect(world.calls.every((call) => !("authorization" in call.headers))).toBe(true);
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle(1_000);
  expect(screen).toHavePathname(zonesPage(tv));
  // What they ticked, not the account's own zones.
  expect(ticked(tv)).toEqual([gounghin, ouaga2000]);
  expect(puts(tv)).toEqual([]);
  await press("join-plan-send");
  expect(puts(tv)).toEqual([['"1"', [gounghin.id, ouaga2000.id]]]);
  expect(screen).toHavePathname(page(tv));
  // Once: the next plan they open starts from the account's zones.
  const other = wanted({ zones: [gounghin, pissy, ouaga2000] });
  await act(() => {
    void testRouter.navigate(zonesPage(other));
  });
  await settle();
  expect(ticked(other)).not.toContain(ouaga2000);
});

test.each(["member", "creator"] as const)(
  "a guest who signs in to an account that is its %s finds what's theirs, and nothing of it changes",
  async (role) => {
    const tv = wanted({ zones: [gounghin, pissy, ouaga2000], role, mine: [pissy], version: 5 });
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: zonesPage(tv) });
    await settle();
    await press("join-plan-send");
    await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
    await press("signin-number-submit");
    await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
    await press("signin-code-submit");
    await settle(1_000);
    expect(puts(tv)).toEqual([]);
    if (role === "creator") {
      expect(screen.getByTestId("join-plan-held")).toHaveTextContent(tb("buying.join.own"));
      return;
    }
    expect(ticked(tv)).toEqual([pissy]);
    expect(label()).toBe("Enregistrer ces zones");
    expect(tv.mine).toEqual([pissy]);
  },
);
