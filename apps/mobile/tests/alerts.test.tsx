// « Mes alertes » as a buyer uses it (Stage 3, slice 8; B25; docs/plans/stage-3-app-alerts.md), over Expo Router's
// testing library and the fake API:
// - one alert a pack, made once whatever happens to its answer (T54), in the comparison's zones, which holds,
//   asks and reserves nothing (A12);
// - the price that reaches it has its shop and its hour, and leaves at its 24th hour (T2);
// - another target, Mes zones, a pause, 30 days more, a deletion asked first: each ends on the list;
// - its target is its buyer's alone (T8): never on the phone's storage, another's alert reads like none (T7).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  app,
  ben,
  follow,
  gounghin,
  installFakeApi,
  LEAD_SENTINELS,
  monthAfter,
  ouaga,
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  watch,
  world,
  type Entry,
  type FakeDayPrice,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const ALERTS = "/v1/me/price-alerts";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const HUILE = pack("var_huile_5", "Huile végétale · Marque du Marché · bidon de 5 L");
const page = `/prix-du-jour/${RIZ.id}`;
const form = `${page}/alerte`;
const LIST = "/prix-du-jour/alertes";
const RIZ_ALERT = "alr_var_riz_25";
const mine = `${LIST}/${RIZ_ALERT}`;

/** The server reads at 08:00 on 9 December 2026. */
const at = (shop: string, zone: typeof gounghin, amount: number, confirmedAt = "2026-12-09T07:40:00.000Z") => ({
  shop,
  zone,
  amount,
  confirmedAt,
});
const prices = () => [at("Alimentation Wend", pissy, 14_000), at("Maison Awa", gounghin, 14_500)];
const rice = (more: FakeDayPrice[] = prices()) => follow(RIZ, more);

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
/** The server's clock and the phone's, on together. */
async function later(ms: number) {
  world.priceTime = new Date(Date.parse(world.priceTime) + ms).toISOString();
  await pass(ms);
}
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
async function type(text: string) {
  await fireEvent.changeText(screen.getByTestId("alert-target"), text);
}
/** The app's own router: the testing library's also expects the address to stay, and some of these redirect. */
async function go(url: string) {
  await act(() => {
    router.push(url);
  });
  await settle();
}
async function back() {
  await act(() => {
    void testRouter.back();
  });
  await settle();
}
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(String(screen.getByTestId(testID).props.accessibilityLabel));
/** Every word shown, in order. */
const words = (testID: string) => {
  const say = (node: unknown): string =>
    typeof node === "string"
      ? node
      : node && typeof node === "object" && "children" in node
        ? ((node as { children: unknown[] | null }).children ?? []).map(say).join(" ")
        : "";
  const found = screen.getByTestId(testID) as unknown as { toJSON: () => unknown };
  return plain(say(found.toJSON()));
};
const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
const refused = (...told: Parameters<typeof refusal>) => Promise.resolve(refusal(...told));
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
/** The server did it, and its answer never came. */
const lost = (next: () => Response) => {
  next();
  return noAnswer();
};
/** Judged at once, its answer on its way until `arrives`. */
function slowly() {
  let end: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    end = resolve;
  });
  return {
    answer: async (next: () => Response) => {
      const judged = next();
      await gate;
      return judged;
    },
    arrives: async () => {
      end();
      await settle();
    },
  };
}
const heard = () => {
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  return () => announced.mock.calls.map(([text]) => plain(text));
};

test("from the comparison: one amount, one button; the alert is on the list, and the pack's page leads to it (B25 / Créer une alerte)", async () => {
  rice();
  await open(page);
  expect(screen.getByTestId("day-alert")).toHaveTextContent(tb("alerts.new"));
  await press("day-alert");
  expect(screen).toHavePathname(form);
  expect(screen.getByText(RIZ.title)).toBeTruthy();
  // The lowest price, with its hour (D10), then where and for how long.
  expect(words("alert-lowest")).toBe("Prix le plus bas confirmé aujourd’hui à 07:40 · 14 000 F CFA");
  expect(spoken("alert-lowest")).toBe(
    "Prix le plus bas confirmé le mercredi 9 décembre 2026 à 07:40 · 14000 francs CFA",
  );
  expect(words("alert-facts")).toBe("Gounghin et Pissy · pendant 30 jours");
  const said = heard();
  await type("13500");
  expect(plain(String(screen.getByTestId("alert-target").props.value))).toBe("13 500");
  await press("alert-main");
  expect(sent("POST", ALERTS)).toHaveLength(1);
  expect(sent("POST", ALERTS)[0]?.body).toEqual({
    variant_id: RIZ.id,
    target_xof: 13_500,
    zone_ids: [gounghin.id, pissy.id],
  });
  expect(sent("POST", ALERTS)[0]?.key).toBeTruthy();
  expect(screen).toHavePathname(LIST);
  expect(said()).toEqual([tb("alerts.created")]);
  expect(words(`alert-open-${RIZ_ALERT}`)).toBe(
    `${RIZ.title} Prix cible · 13 500 F CFA Gounghin et Pissy · jusqu’au 8 janvier 2027`,
  );
  expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
  // It asked no shop, published nothing and reserved nothing (A12).
  expect(world.calls.filter((call) => call.method !== "GET").map((call) => call.path)).toEqual([ALERTS]);
  await back();
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-alert")).toHaveTextContent(tb("alerts.own"));
  await press("day-alert");
  expect(screen).toHavePathname(mine);
});

test("a price already at the target reaches it at once: its shop, its zone and its hour, apart from the alert's own facts (T4, D9)", async () => {
  rice();
  await open(form);
  await type("14000");
  await press("alert-main");
  expect(words(`alert-reached-${RIZ_ALERT}-words`)).toBe(
    "Ton prix cible est atteint Alimentation Wend · Pissy 14 000 F CFA En stock · confirmé aujourd’hui à 07:40",
  );
  expect(spoken(`alert-reached-${RIZ_ALERT}-words`)).toBe(
    "Ton prix cible est atteint. Alimentation Wend · Pissy. 14000 francs CFA. En stock · confirmé le mercredi 9 décembre 2026 à 07:40",
  );
  expect(spoken(`alert-open-${RIZ_ALERT}`)).toBe(
    `${RIZ.title}. Prix cible · 14000 francs CFA. Gounghin et Pissy · jusqu’au vendredi 8 janvier 2027 à 8 h`,
  );
  await press(`alert-price-${RIZ_ALERT}`);
  expect(screen).toHavePathname(page);
});

test("the price that reached it leaves at its 24th hour, with the page open, and the server is read again (T2)", async () => {
  watch(rice([at("Boutique A", gounghin, 13_500, "2026-12-08T08:01:00.000Z")]), 13_500);
  watch(follow(HUILE), 5_000);
  await open(LIST);
  expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
  const reads = sent("GET", ALERTS).length;
  await later(61_000);
  expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
  expect(screen.getByTestId(`alert-${RIZ_ALERT}`)).toBeTruthy();
  expect(sent("GET", ALERTS).length).toBeGreaterThan(reads);
});

test("a price that reaches a target while the list is open is said once; the same price confirmed again isn't news (T46, T51)", async () => {
  const pack_ = rice();
  watch(pack_, 13_500);
  await open(LIST);
  const said = heard();
  const again = async (price: FakeDayPrice) => {
    pack_.prices = [price];
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["alerts"] });
    });
    await settle();
  };
  await again(at("Boutique A", gounghin, 13_500));
  expect(said()).toEqual([tb("alerts.reachedOne")]);
  await again(at("Boutique A", gounghin, 13_500, "2026-12-09T07:55:00.000Z"));
  expect(said()).toEqual([tb("alerts.reachedOne")]);
  await again(at("Boutique A", gounghin, 13_000, "2026-12-09T07:56:00.000Z"));
  expect(said()).toEqual([tb("alerts.reachedOne"), tb("alerts.reachedOne")]);
  // Back to the price said first: not news either.
  await again(at("Boutique A", gounghin, 13_500, "2026-12-09T07:57:00.000Z"));
  expect(said()).toHaveLength(2);
});

test.each([
  ["", "compose.budgetWhole"],
  ["0", "compose.budgetZero"],
  ["13500,5", "compose.budgetWhole"],
  ["9999999999", "compose.budgetTooBig"],
] as const)(
  "« %s » isn't a price to wait for: said under the field, and nothing is sent (T32)",
  async (typed, word) => {
    rice();
    await open(form);
    await type(typed);
    await press("alert-main");
    const [start = ""] = plain(tb(word, { currency: "francs CFA", amount: "1000000000 francs CFA" })).split("{");
    expect(plain(String(screen.getByTestId("alert-target").props.accessibilityHint))).toBe(start);
    expect(sent("POST", ALERTS)).toEqual([]);
  },
);

test("pressed twice while it goes: one alert (T54)", async () => {
  rice();
  await open(form);
  await type("13500");
  const slow = slowly();
  reply(`POST ${ALERTS}`, slow.answer);
  await press("alert-main");
  await press("alert-main");
  expect(screen.getByTestId("alert-main").props.accessibilityLabel).toBe(tb("alerts.busy"));
  await slow.arrives();
  expect(sent("POST", ALERTS)).toHaveLength(1);
  expect(screen).toHavePathname(LIST);
});

test("the answer lost though the alert was made: the list opens with it, said as made", async () => {
  rice();
  await open(form);
  await type("13500");
  const said = heard();
  reply(`POST ${ALERTS}`, lost);
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
  expect(screen.getByTestId(`alert-${RIZ_ALERT}`)).toBeTruthy();
  expect(said()).toEqual([tb("alerts.created")]);
});

test("made while the list can't be read: the list opens all the same, and nothing is asked twice", async () => {
  rice();
  reply(`GET ${ALERTS}`, ...Array.from({ length: 12 }, () => () => refused(500, "INTERNAL")));
  await open(form);
  await settle(5_000);
  await type("13500");
  const said = heard();
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
  expect(said()).toEqual([tb("alerts.created")]);
  expect(sent("POST", ALERTS)).toHaveLength(1);
});

test("its answer and the list both lost, then another amount typed: the alert made is shown for what it is, never said created at the new amount", async () => {
  rice();
  await open(form);
  await type("13500");
  reply(`POST ${ALERTS}`, lost);
  reply(`GET ${ALERTS}`, noAnswer);
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsureNew"));
  const said = heard();
  await type("13000");
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Prix cible · 13 500 F CFA");
  expect(said()).toEqual([tb("alerts.already")]);
});

test("one made meanwhile on another phone: the list opens with it, said as already there", async () => {
  const pack_ = rice();
  await open(form);
  await type("13500");
  watch(pack_, 9_000);
  const said = heard();
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Prix cible · 9 000 F CFA");
  expect(said()).toEqual([tb("alerts.already")]);
});

test("refused on its merits, the same amount sent again is a new command (T54)", async () => {
  rice();
  await open(form);
  await type("13500");
  reply(`POST ${ALERTS}`, () => refused(422, "INVALID_REQUEST"));
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.failed"));
  await press("alert-main");
  const [first, second] = sent("POST", ALERTS);
  expect(second?.key).not.toBe(first?.key);
  expect(screen).toHavePathname(LIST);
});

test("no answer and nothing made: said, what's typed stays, and the next press sends the same command", async () => {
  rice();
  await open(form);
  await type("13500");
  reply(`POST ${ALERTS}`, noAnswer);
  await press("alert-main");
  expect(screen).toHavePathname(form);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsureNew"));
  await press("alert-main");
  const [first, second] = sent("POST", ALERTS);
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
  expect(screen).toHavePathname(LIST);
});

test("the same failure twice in a row is brought into view and spoken each time (T51)", async () => {
  rice();
  await open(form);
  await type("13500");
  const scrolls = laidOut("alert-page");
  const said = heard();
  for (const nth of [1, 2]) {
    reply(`POST ${ALERTS}`, noAnswer);
    await press("alert-main");
    expect(scrolls()).toHaveLength(nth);
    expect(said()).toEqual(Array.from({ length: nth }, () => plain(tb("alerts.unsureNew"))));
  }
  forgetLayout();
});

test("an amount refused after a lost answer: what that press came to goes, and only the field speaks", async () => {
  rice();
  await open(form);
  await type("13500");
  reply(`POST ${ALERTS}`, noAnswer);
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toBeTruthy();
  await type("");
  await press("alert-main");
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(sent("POST", ALERTS)).toHaveLength(1);
});

test("the list never read, then read again for a press with no answer: the form and its amount stay in place", async () => {
  rice();
  reply(`GET ${ALERTS}`, noAnswer);
  await open(form);
  await type("13500");
  reply(`POST ${ALERTS}`, noAnswer);
  const slow = slowly();
  reply(`GET ${ALERTS}`, slow.answer);
  await press("alert-main");
  expect(screen.getByTestId("alert-target").props.value).toBe("13\u202f500");
  await slow.arrives();
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsureNew"));
});

test("as many alerts as a buyer may keep: said before anything is typed, with the way to them (FQ113)", async () => {
  world.alertLimit = 1;
  watch(follow(HUILE), 5_000);
  rice();
  await open(form);
  expect(screen.queryByTestId("alert-target")).toBeNull();
  expect(screen.getByTestId("alert-over")).toHaveTextContent(tb("alerts.full", { count: 1 }));
  await press("alert-see");
  expect(screen).toHavePathname(LIST);
});

test("the last place taken meanwhile on another phone: refused, and the page then says the list is full", async () => {
  world.alertLimit = 1;
  rice();
  const oil = follow(HUILE);
  await open(form);
  await type("13500");
  watch(oil, 5_000);
  const said = heard();
  await press("alert-main");
  expect(screen.getByTestId("alert-over")).toHaveTextContent(tb("alerts.full", { count: 1 }));
  expect(said()).toEqual([plain(tb("alerts.full", { count: 1 }))]);
  expect(world.alerts).toHaveLength(1);
});

test("a pack that already has one: its form opens the list, and makes no second one", async () => {
  watch(rice(), 13_500);
  const said = heard();
  await open(form);
  expect(screen).toHavePathname(LIST);
  expect(sent("POST", ALERTS)).toEqual([]);
  expect(said()).toEqual([tb("alerts.already")]);
});

test("a guest signs in and lands on the same pack's form, in the zones they were comparing; nothing is made in their place (T19)", async () => {
  rice([...prices(), at("Chez Paul", patteDoie, 13_900)]);
  world.profile = { ...ben(), zones: [pissy] };
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: page });
  await settle();
  expect(sent("GET", ALERTS)).toEqual([]);
  await press("day-alert");
  expect(screen).toHavePathname("/connexion");
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname(form);
  expect(words("alert-facts")).toBe("Pissy et Gounghin · pendant 30 jours");
  expect(sent("POST", ALERTS)).toEqual([]);
});

test("a guest who opens an alert's address reads the pack's prices, or Recherches", async () => {
  rice();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: form });
  await settle();
  expect(screen).toHavePathname(page);
  for (const url of [LIST, mine]) {
    await go(url);
    expect(screen).toHavePathname("/recherches");
  }
  expect(sent("GET", ALERTS)).toEqual([]);
});

test("another target: sent alone, for the version read; the list shows it", async () => {
  watch(rice(), 13_500, { version: 4 });
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  expect(screen).toHavePathname(mine);
  expect(plain(String(screen.getByTestId("alert-target").props.value))).toBe("13 500");
  expect(words("alert-facts")).toBe("Gounghin et Pissy · jusqu’au 8 janvier 2027");
  expect(screen.queryByTestId("alert-my-zones")).toBeNull();
  const said = heard();
  await type("13800");
  await press("alert-main");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`).map(({ ifMatch, body }) => [ifMatch, body])).toEqual([
    ['"4"', { target_xof: 13_800 }],
  ]);
  expect(screen).toHavePathname(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Prix cible · 13 800 F CFA");
  expect(said()).toEqual([tb("alerts.saved")]);
});

test("« Enregistrer » with nothing changed goes back to the list and sends nothing", async () => {
  watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`)).toEqual([]);
});

test("« Mettre en pause » pauses and nothing else: an amount being typed isn't kept, nor judged", async () => {
  const alert = watch(rice(), 13_500);
  for (const typed of ["1", ""]) {
    alert.paused = false;
    await open(mine);
    await type(typed);
    await press("alert-pause");
    expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`).at(-1)?.body).toEqual({ paused: true });
    expect(alert).toMatchObject({ target: 13_500, paused: true });
    await screen.unmount();
    queryClient.clear();
  }
});

test("paused, then taken up again: the list says so, and a paused one is reached by nothing", async () => {
  watch(rice(), 14_000);
  await open(LIST);
  expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
  await press(`alert-open-${RIZ_ALERT}`);
  await press("alert-pause");
  expect(screen).toHavePathname(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toBe(
    `${RIZ.title} En pause Prix cible · 14 000 F CFA Gounghin et Pissy · jusqu’au 8 janvier 2027`,
  );
  expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
  await press(`alert-open-${RIZ_ALERT}`);
  expect(screen.getByTestId("alert-stands")).toHaveTextContent(tb("alerts.paused"));
  expect(screen.queryByTestId("alert-pause")).toBeNull();
  expect(screen.getByTestId("alert-main")).toHaveTextContent(tb("alerts.resume"));
  await press("alert-main");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`).map(({ body }) => body)).toEqual([
    { paused: true },
    { paused: false },
  ]);
  expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
});

test("over at its last instant, in front of the buyer; one press watches 30 days more (T1, FQ113)", async () => {
  watch(rice(), 14_000, { until: "2026-12-09T08:01:00.000Z" });
  await open(LIST);
  expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
  await later(61_000);
  expect(words(`alert-open-${RIZ_ALERT}`)).toBe(
    `${RIZ.title} Terminée le 9 décembre Prix cible · 14 000 F CFA Gounghin et Pissy`,
  );
  expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
  await press(`alert-open-${RIZ_ALERT}`);
  expect(screen.getByTestId("alert-main")).toHaveTextContent(tb("alerts.renew"));
  await press("alert-main");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`)[0]?.body).toEqual({ renew: true });
  expect(world.alerts[0]?.until).toBe(monthAfter(world.priceTime));
  expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Gounghin et Pissy · jusqu’au 8 janvier 2027");
});

test("Mes zones changed since: one press puts them in place of the alert's, kept once saved (T17)", async () => {
  watch(rice(), 13_500);
  await open(mine, [patteDoie, pissy]);
  expect(words("alert-my-zones")).toBe("Utiliser mes zones : Patte d’Oie et Pissy");
  const said = heard();
  await press("alert-my-zones");
  expect(words("alert-facts")).toBe("Patte d’Oie et Pissy · jusqu’au 8 janvier 2027");
  expect(said()).toEqual(["Patte d’Oie et Pissy · jusqu’au vendredi 8 janvier 2027 à 8 h"]);
  expect(screen.queryByTestId("alert-my-zones")).toBeNull();
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`)).toEqual([]);
  await press("alert-main");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`)[0]?.body).toEqual({
    zone_ids: [patteDoie.id, pissy.id].sort(),
  });
});

test("one of Mes zones closed since: said, Mes zones read again, and the alert can still be changed", async () => {
  watch(rice(), 13_500);
  await open(mine, [patteDoie, pissy]);
  await press("alert-my-zones");
  const reads = sent("GET", "/v1/me").length;
  world.profile = { ...ben(), zones: [pissy] };
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, () => refused(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }));
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.zoneClosed"));
  expect(sent("GET", "/v1/me").length).toBeGreaterThan(reads);
  expect(words("alert-facts")).toBe("Gounghin et Pissy · jusqu’au 8 janvier 2027");
  expect(words("alert-my-zones")).toBe("Utiliser mes zones : Pissy");
  await press("alert-pause");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`).at(-1)?.body).toEqual({ paused: true });
  expect(screen).toHavePathname(LIST);
});

test("changed on another phone meanwhile: said, what's typed stays, and the next press is for the alert as it is now (T27)", async () => {
  const alert = watch(rice(), 13_500);
  await open(mine);
  await type("13800");
  alert.paused = true;
  alert.version = 2;
  await press("alert-main");
  expect(screen).toHavePathname(mine);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.changed"));
  expect(screen.getByTestId("alert-stands")).toHaveTextContent(tb("alerts.paused"));
  expect(plain(String(screen.getByTestId("alert-target").props.value))).toBe("13 800");
  expect(alert.target).toBe(13_500);
  await press("alert-main");
  expect(sent("PATCH", `${ALERTS}/${RIZ_ALERT}`).at(-1)).toMatchObject({
    ifMatch: '"2"',
    body: { target_xof: 13_800, paused: false },
  });
  expect(screen).toHavePathname(LIST);
});

test("the answer to a change lost though it was made: the list opens with it; not made, the page says so and sends it again", async () => {
  const alert = watch(rice(), 13_500);
  await open(mine);
  await type("13800");
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, noAnswer);
  await press("alert-main");
  expect(screen).toHavePathname(mine);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsure"));
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, lost);
  await press("alert-main");
  expect(alert).toMatchObject({ target: 13_800, version: 2 });
  expect(screen).toHavePathname(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Prix cible · 13 800 F CFA");
});

test("deleted only once asked; the list then says there's none (B25 / Supprimée)", async () => {
  watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await press("alert-remove");
  expect(screen.getByText(tb("alerts.removeTitle"))).toBeTruthy();
  expect(sent("DELETE", `${ALERTS}/${RIZ_ALERT}`)).toEqual([]);
  await press("alert-keep");
  expect(screen.queryByText(tb("alerts.removeTitle"))).toBeNull();
  const said = heard();
  await press("alert-remove");
  await press("alert-remove-confirm");
  expect(sent("DELETE", `${ALERTS}/${RIZ_ALERT}`)).toHaveLength(1);
  expect(screen).toHavePathname(LIST);
  expect(screen.getByTestId("alerts-empty")).toHaveTextContent(tb("alerts.empty"));
  expect(said()).toEqual([tb("alerts.removed")]);
});

test.each([
  ["its answer lost", lost],
  ["already gone on another phone", () => refusal(404, "NOT_FOUND")],
])("a deletion with %s ends on the list all the same (T7)", async (_, answer) => {
  watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await press("alert-remove");
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, (next) => {
    if (answer === lost) return lost(next);
    world.alerts = [];
    return Promise.resolve(answer(next) as Response);
  });
  await press("alert-remove-confirm");
  expect(screen).toHavePathname(LIST);
  expect(screen.getByTestId("alerts-empty")).toBeTruthy();
});

test("a deletion that didn't go through says so in its question, and can be sent again", async () => {
  watch(rice(), 13_500);
  await open(mine);
  await press("alert-remove");
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, noAnswer);
  await press("alert-remove-confirm");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsure"));
  await press("alert-remove-confirm");
  expect(screen).toHavePathname(LIST);
  expect(world.alerts).toEqual([]);
});

test("what a press came to stands beside its own button: a save's on the page, a deletion's in its question", async () => {
  watch(rice(), 13_500);
  await open(mine);
  await type("13800");
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, noAnswer);
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsure"));
  await press("alert-remove");
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  await press("alert-keep");
  expect(screen.getByTestId("ask-notice")).toBeTruthy();
  await press("alert-remove");
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, noAnswer);
  await press("alert-remove-confirm");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("alerts.unsure"));
  await press("alert-keep");
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  // A wait holds every button: it's said wherever the buyer is.
  await press("alert-remove");
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, () => refused(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("alert-remove-confirm");
  expect(screen.getByTestId("ask-notice")).toBeTruthy();
  await press("alert-keep");
  expect(screen.getByTestId("ask-notice")).toBeTruthy();
});

test("another buyer's alert, and one deleted since, read alike: gone (T7)", async () => {
  watch(rice(), 13_500, { other: true });
  await open(mine);
  expect(screen.getByTestId("alert-over")).toHaveTextContent(tb("alerts.gone"));
  expect(screen.queryByText(RIZ.title)).toBeNull();
  await press("alert-see");
  expect(screen).toHavePathname(LIST);
  expect(screen.getByTestId("alerts-empty")).toBeTruthy();
});

test("a pack Le Prix du Jour follows no more: said, and the alert can only be deleted (CAT-07)", async () => {
  const rice_ = rice();
  watch(rice_, 14_000);
  rice_.followed = false;
  await open(LIST);
  expect(words(`alert-open-${RIZ_ALERT}`)).toBe(
    `${RIZ.title} Le Prix du Jour ne suit plus ce produit. Prix cible · 14 000 F CFA Gounghin et Pissy`,
  );
  await press(`alert-open-${RIZ_ALERT}`);
  for (const id of ["alert-target", "alert-main", "alert-pause", "alert-lowest"])
    expect(screen.queryByTestId(id)).toBeNull();
  expect(screen.getByTestId("alert-remove")).toBeTruthy();
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toEqual([]);
  await go(form);
  expect(screen).toHavePathname(LIST);
});

test("a pack that became another one: its form opens the page of the one it became (T64)", async () => {
  follow(HUILE, [at("Boutique A", gounghin, 5_500)]);
  follow(RIZ, [], { followed: false, mergedInto: HUILE.id });
  await open(form);
  expect(screen).toHavePathname(`/prix-du-jour/${HUILE.id}`);
});

test("the pack followed no more while its form is open: said, and nothing is made", async () => {
  const rice_ = rice();
  await open(form);
  await type("13500");
  rice_.followed = false;
  await press("alert-main");
  expect(screen.getByTestId("day-not-followed")).toBeTruthy();
  expect(world.alerts).toEqual([]);
});

test("a zone closed since: said, with the way to other zones", async () => {
  rice();
  await open(form);
  await type("13500");
  const reads = sent("GET", "/v1/me").length;
  reply(`POST ${ALERTS}`, () => refused(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }));
  await press("alert-main");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.zoneClosed"));
  expect(sent("GET", "/v1/me").length).toBeGreaterThan(reads);
  await press("ask-zones");
  expect(screen).toHavePathname("/prix-du-jour/zones");
});

test("too many tries: the wait is counted down, and the buttons held until it ends", async () => {
  watch(rice(), 13_500);
  await open(mine);
  await type("13800");
  const reads = sent("GET", ALERTS).length;
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, () => refused(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("alert-main");
  expect(words("ask-notice")).toBe(plain(tooManyTitle(30)));
  // Nothing was done, and the server holds every request: the list isn't read again for it.
  expect(sent("GET", ALERTS)).toHaveLength(reads);
  for (const id of ["alert-main", "alert-pause", "alert-remove"]) expect([id, disabled(id)]).toEqual([id, true]);
  await settle(10_000);
  expect(words("ask-notice")).toBe(plain(tooManyTitle(20)));
  await pass(21_000);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  await press("alert-main");
  expect(screen).toHavePathname(LIST);
});

test("offline: the list as last read, with when; nothing can be made or changed, and the page says why (T52)", async () => {
  watch(rice(), 14_000);
  await open(LIST);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("day-stale")).toHaveTextContent(new RegExp(tb("daily.stale"), "u"));
  expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
  await press(`alert-open-${RIZ_ALERT}`);
  expect(screen.getByTestId("alert-offline")).toHaveTextContent(tb("alerts.offline"));
  for (const id of ["alert-main", "alert-pause", "alert-remove"]) expect([id, disabled(id)]).toEqual([id, true]);
});

test("gone back while it was on its way: the alert is on the list all the same", async () => {
  rice();
  await open(page);
  await press("day-alert");
  await type("13500");
  const slow = slowly();
  reply(`POST ${ALERTS}`, slow.answer);
  await press("alert-main");
  await back();
  expect(screen).toHavePathname(page);
  await slow.arrives();
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-alert")).toHaveTextContent(tb("alerts.own"));
});

test.each([
  ["making one", "POST", form, "alert-main"],
  ["changing one", "PATCH", mine, "alert-main"],
  ["changing one, its answer lost", "PATCH", mine, "alert-main"],
  ["deleting one", "DELETE", mine, "alert-remove-confirm"],
] as const)(
  "signed out while %s: nothing is said, no page moves, and nothing is read or put back (T14)",
  async (what, method, url, button) => {
    const pack_ = rice();
    if (method !== "POST") watch(pack_, 13_500);
    await open(url);
    await type("13800");
    if (method === "DELETE") await press("alert-remove");
    const slow = slowly();
    reply(`${method} ${ALERTS}${method === "POST" ? "" : `/${RIZ_ALERT}`}`, (next) =>
      what.endsWith("lost") ? slow.answer(next).then(noAnswer) : slow.answer(next),
    );
    await press(button);
    await go("/moi");
    await press("me-sign-out");
    expect(screen.getByTestId("me-sign-in")).toBeTruthy();
    const said = heard();
    const reads = sent("GET", ALERTS).length;
    await slow.arrives();
    expect(screen).toHavePathname("/moi");
    expect(said()).toEqual([]);
    expect(sent("GET", ALERTS)).toHaveLength(reads);
    expect(queryClient.getQueryData(["alerts"])).toBeUndefined();
  },
);

test.each([
  ["made", "POST"],
  ["changed", "PATCH"],
  ["deleted", "DELETE"],
] as const)("an alert %s shows on the list at once, before the server was read again", async (_, method) => {
  const pack_ = rice();
  if (method !== "POST") watch(pack_, 13_500);
  await open(method === "POST" ? form : mine);
  await type("13800");
  const slow = slowly();
  reply(`GET ${ALERTS}`, slow.answer);
  if (method === "DELETE") await press("alert-remove");
  await press(method === "DELETE" ? "alert-remove-confirm" : "alert-main");
  expect(screen).toHavePathname(LIST);
  if (method === "DELETE") expect(screen.getByTestId("alerts-empty")).toBeTruthy();
  else expect(words(`alert-open-${RIZ_ALERT}`)).toContain("Prix cible · 13 800 F CFA");
  await slow.arrives();
});

test.each(["changing", "deleting"] as const)(
  "a price that has ended stays gone after %s another alert, even if the server can't be read again (T2)",
  async (what) => {
    watch(rice([at("Boutique A", gounghin, 13_500, "2026-12-08T08:01:00.000Z")]), 13_500);
    watch(follow(HUILE), 5_000);
    await open(LIST);
    expect(screen.getByTestId(`alert-reached-${RIZ_ALERT}`)).toBeTruthy();
    reply(`GET ${ALERTS}`, ...Array.from({ length: 40 }, () => noAnswer));
    await later(70_000);
    expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
    await press(`alert-open-alr_${HUILE.id}`);
    await press(what === "changing" ? "alert-pause" : "alert-remove");
    if (what === "deleting") await press("alert-remove-confirm");
    expect(screen).toHavePathname(LIST);
    expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
    await later(20_000);
    expect(screen.queryByTestId(`alert-reached-${RIZ_ALERT}`)).toBeNull();
  },
);

test("another page opened while an alert was being deleted: it stays in front, and the alert's own page then says it's gone", async () => {
  watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await press("alert-remove");
  const slow = slowly();
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, slow.answer);
  await press("alert-remove-confirm");
  await go("/mes-zones");
  await slow.arrives();
  expect(screen).toHavePathname("/mes-zones");
  await back();
  expect(screen.getByTestId("alert-over")).toHaveTextContent(tb("alerts.gone"));
});

test("another page opened while a change was on its way: it stays in front, and the alert is changed", async () => {
  const alert = watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await type("13800");
  const slow = slowly();
  reply(`PATCH ${ALERTS}/${RIZ_ALERT}`, slow.answer);
  await press("alert-main");
  await go("/mes-zones");
  const said = heard();
  await slow.arrives();
  expect(screen).toHavePathname("/mes-zones");
  expect(said()).toEqual([]);
  expect(alert.target).toBe(13_800);
});

test("another page opened while a change was on its way, and its answer lost: said once the alert is back in front, not over that page (T51)", async () => {
  watch(rice(), 13_500);
  await open(LIST);
  await press(`alert-open-${RIZ_ALERT}`);
  await type("13800");
  let lose: () => void = () => undefined;
  reply(
    `PATCH ${ALERTS}/${RIZ_ALERT}`,
    () =>
      new Promise<Response>((_, fail) => {
        lose = () => {
          fail(new TypeError("Network request failed"));
        };
      }),
  );
  await press("alert-main");
  await go("/mes-zones");
  const said = heard();
  lose();
  await settle();
  expect(screen).toHavePathname("/mes-zones");
  expect(said()).toEqual([]);
  await back();
  expect(screen).toHavePathname(mine);
  expect(said()).toEqual([plain(tb("alerts.unsure"))]);
});

test("nothing of the form shows, nor the way to it from the pack, before the alerts are known", async () => {
  rice();
  const slow = slowly();
  reply(`GET ${ALERTS}`, slow.answer);
  await open(page);
  expect(screen.getByText(RIZ.title)).toBeTruthy();
  expect(screen.queryByTestId("day-alert")).toBeNull();
  await slow.arrives();
  expect(screen.getByTestId("day-alert")).toBeTruthy();
  await screen.unmount();
  queryClient.clear();
  const again = slowly();
  reply(`GET ${ALERTS}`, again.answer);
  await open(form);
  expect(screen.queryByTestId("alert-target")).toBeNull();
  expect(screen.getByTestId("alert-page-waiting")).toBeTruthy();
  await again.arrives();
  expect(screen.getByTestId("alert-target")).toBeTruthy();
});

test("the lowest price ends in front of the buyer: the line goes, and « aucun » is never said before a new read (T2)", async () => {
  rice([at("Boutique A", gounghin, 13_900, "2026-12-08T08:01:00.000Z")]);
  await open(form);
  expect(words("alert-lowest")).toContain("13 900 F CFA");
  reply(`GET /v1/daily-prices/${RIZ.id}`, ...Array.from({ length: 12 }, () => noAnswer));
  await later(61_000);
  expect(screen.queryByTestId("alert-lowest")).toBeNull();
  world.replies.delete(`GET /v1/daily-prices/${RIZ.id}`);
});

test("the target, the zones watched and the alert stay off the phone's storage, and nothing planted is shown or kept (T8, T9, T14)", async () => {
  watch(rice(), 14_321, { zones: [patteDoie] });
  watch(follow(HUILE), 5_000, { other: true, id: "alr_other", target: 77_777 });
  await open(LIST, [pissy]);
  await press(`alert-open-${RIZ_ALERT}`);
  const kept = persisted();
  // What an alert watches is known to its list alone: its page asks for no comparison, which the phone keeps.
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toEqual([]);
  for (const secret of ["14321", "alr_", "alerts", "77777", RIZ.id, patteDoie.id, LEAD_SENTINELS.name])
    expect([secret, kept.includes(secret)]).toEqual([secret, false]);
  const memory = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );
  for (const secret of ["77777", LEAD_SENTINELS.name, LEAD_SENTINELS.phone])
    expect([secret, memory.includes(secret)]).toEqual([secret, false]);
});

test("Recherches: nothing before the first alert nor for a guest; then how many, or how many prices reached a target (B08)", async () => {
  const rice_ = rice();
  await open("/recherches");
  expect(screen.queryByTestId("searches-alerts")).toBeNull();
  watch(rice_, 13_500);
  watch(follow(HUILE), 5_000);
  await go("/accueil");
  await settle(31_000);
  await go("/recherches");
  expect(spoken("searches-alerts")).toBe("Mes alertes. 2 alertes");
  rice_.prices = [at("Boutique A", gounghin, 13_500)];
  await go("/accueil");
  await settle(31_000);
  await go("/recherches");
  expect(spoken("searches-alerts")).toBe("Mes alertes. 1 prix cible atteint");
  await press("searches-alerts");
  expect(screen).toHavePathname(LIST);
});

test("« Voir le prix » opens the pack's prices in the alert's zones, those outside Mes zones for this visit alone (T17)", async () => {
  watch(rice([at("Chez Paul", patteDoie, 13_000)]), 13_500, { zones: [patteDoie] });
  await open(LIST, [pissy]);
  await press(`alert-price-${RIZ_ALERT}`);
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Pissy et Patte d’Oie");
  expect(screen.getByText("Chez Paul · Patte d’Oie")).toBeTruthy();
  expect(world.profile.zones).toEqual([pissy]);
});

test("« Voir le prix » pressed before Mes zones are read still opens the prices of the alert's zones", async () => {
  watch(rice([at("Chez Paul", patteDoie, 13_000)]), 13_500, { zones: [patteDoie] });
  const profile = slowly();
  reply("GET /v1/me", profile.answer);
  await open(LIST, [pissy]);
  await press(`alert-price-${RIZ_ALERT}`);
  await profile.arrives();
  expect(screen).toHavePathname(page);
  expect(screen.getByText("Chez Paul · Patte d’Oie")).toBeTruthy();
});

test("a pack without a price keeps « Demander le prix » alone; with an alert already, the way to it", async () => {
  const none = rice([]);
  await open(page);
  expect(screen.queryByTestId("day-alert")).toBeNull();
  watch(none, 13_500);
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["alerts"] });
  });
  await settle();
  expect(screen.getByTestId("day-alert")).toHaveTextContent(tb("alerts.own"));
});

test("the alerts can't be read: the pack's page and the form still work, and the list says so with « Réessayer »", async () => {
  rice();
  const broken = () => refused(500, "INTERNAL");
  reply(`GET ${ALERTS}`, ...Array.from({ length: 12 }, () => broken));
  await open(page);
  await settle(5_000);
  await press("day-alert");
  await settle(5_000);
  expect(screen.getByTestId("alert-target")).toBeTruthy();
  await go(LIST);
  await settle(10_000);
  expect(screen.getByTestId("day-failed")).toBeTruthy();
  world.replies.delete(`GET ${ALERTS}`);
  await press("day-retry");
  expect(screen.getByTestId("alerts-empty")).toBeTruthy();
});

test("Android's Back closes the question, never the page", async () => {
  watch(rice(), 13_500);
  await open(mine);
  await press("alert-remove");
  await fireEvent(screen.getByTestId("alert-remove-ask-window"), "requestClose");
  await settle();
  expect(screen.queryByText(tb("alerts.removeTitle"))).toBeNull();
  expect(screen).toHavePathname(mine);
  // Not while the alert is being deleted.
  await press("alert-remove");
  const slow = slowly();
  reply(`DELETE ${ALERTS}/${RIZ_ALERT}`, slow.answer);
  await press("alert-remove-confirm");
  await fireEvent(screen.getByTestId("alert-remove-ask-window"), "requestClose");
  await settle();
  expect(screen.getByText(tb("alerts.removeTitle"))).toBeTruthy();
  await slow.arrives();
  expect(screen).toHavePathname(LIST);
});
