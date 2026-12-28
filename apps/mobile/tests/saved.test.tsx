// Favoris and « Mes économies » as a buyer uses them (Stage 3, slice 9; B26, B27;
// docs/plans/stage-3-favourites-savings.md), over Expo Router's testing library and the fake API:
// - the heart keeps a pack or a shop once, whatever happens to its answer (T54), and holds, asks and reserves
//   nothing (A12);
// - the list says what each is now: its prices by the server's clock (T2), a shop that closed;
// - a saving is the server's, against a dated price at another shop, never a budget (T45, A13);
// - all of it is its buyer's alone: never on the phone's storage, another's reads like none (T7, T14).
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
  keepIn,
  LEAD_SENTINELS,
  ouaga,
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  SAVED_SENTINELS,
  sent,
  session,
  TCL,
  WEND_PICKUP,
  world,
  type Entry,
  type FakeDayPrice,
  type FakeSaving,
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

const FAVOURITES = "/v1/me/favourites";
const SAVINGS = "/v1/me/savings";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const FARINE = pack("var_farine_50", "Farine de blé · Marque du Marché · sac de 50 kg");
const page = `/prix-du-jour/${RIZ.id}`;
const AWA = { id: "sto_awa", name: "Maison Awa", zone: gounghin };
const shopPage = `/boutique/${AWA.id}`;

/** The server reads at 08:00 on 9 December 2026. */
const at = (shop: string, zone: typeof gounghin, amount: number, confirmedAt = "2026-12-09T07:40:00.000Z") => ({
  shop,
  zone,
  amount,
  confirmedAt,
});
const rice = (prices: FakeDayPrice[] = [at("Alimentation Wend", pissy, 14_000), at("Maison Awa", gounghin, 14_500)]) =>
  follow(RIZ, prices);
const shop = (standing = "verified") =>
  world.shops.set(AWA.id, {
    storefront: {
      public_id: AWA.id,
      business_name: AWA.name,
      name: AWA.name,
      locality: { id: ouaga.id, name: ouaga.name },
      zone: { id: gounghin.id, name: gounghin.name },
      address: WEND_PICKUP.address,
      landmark: WEND_PICKUP.landmark,
      hours: WEND_PICKUP.hours,
      photos: [],
      category_ids: [],
      standing,
    },
    other_branches: [],
  });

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
const heartSays = () => String(screen.getByTestId("heart").props.accessibilityLabel);
const [ADD, REMOVE] = [tb("favourites.add"), tb("favourites.remove")];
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
const writes = () => world.calls.filter((call) => call.method !== "GET");
const kept = () =>
  world.favourites.filter((one) => !one.other).map((one) => ("pack" in one ? one.pack.entry.id : one.shop.id));

test("the heart of a pack's page fills at once, keeps the pack once, and says where to find it (B26, A12)", async () => {
  rice();
  await open(page);
  expect(heartSays()).toBe(ADD);
  const said = heard();
  const slow = slowly();
  reply(`POST ${FAVOURITES}`, slow.answer);
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
  expect(screen.queryByTestId("heart-added")).toBeNull();
  await slow.arrives();
  expect(heartSays()).toBe(REMOVE);
  expect(screen.getByTestId("heart-added")).toHaveTextContent(tb("favourites.added"));
  expect(said()).toEqual([tb("favourites.added")]);
  expect(sent("POST", FAVOURITES)).toHaveLength(1);
  expect(sent("POST", FAVOURITES)[0]?.body).toEqual({ type: "pack", variant_id: RIZ.id });
  expect(sent("POST", FAVOURITES)[0]?.key).toBeTruthy();
  // It asked no shop, published nothing and reserved nothing.
  expect(writes().map((call) => call.path)).toEqual([FAVOURITES]);
  await press("heart");
  expect(heartSays()).toBe(ADD);
  expect(screen.queryByTestId("heart-added")).toBeNull();
  expect(said()).toEqual([tb("favourites.added"), tb("favourites.removed")]);
  expect(sent("DELETE", `${FAVOURITES}/fav_1`)).toHaveLength(1);
  expect(kept()).toEqual([]);
});

test("pressed again while it goes: the heart turns back at once, and the server follows (ux §15)", async () => {
  rice();
  await open(page);
  const said = heard();
  const slow = slowly();
  reply(`POST ${FAVOURITES}`, slow.answer);
  await press("heart");
  await press("heart");
  expect(heartSays()).toBe(ADD);
  expect(sent("DELETE", `${FAVOURITES}/fav_1`)).toEqual([]);
  await slow.arrives();
  expect(heartSays()).toBe(ADD);
  expect(kept()).toEqual([]);
  expect(said()).toEqual([tb("favourites.removed")]);
  expect(screen.queryByTestId("heart-added")).toBeNull();
  // Three times: kept, by one command.
  const again = slowly();
  reply(`POST ${FAVOURITES}`, again.answer);
  for (const nth of [1, 2, 3]) {
    await press("heart");
    expect(heartSays()).toBe(nth === 2 ? ADD : REMOVE);
  }
  await again.arrives();
  expect(heartSays()).toBe(REMOVE);
  expect(kept()).toEqual([RIZ.id]);
  expect(sent("POST", FAVOURITES)).toHaveLength(2);
  expect(sent("DELETE", `${FAVOURITES}/fav_1`)).toHaveLength(1);
});

test("turned back while it went, and the first press was never done: nothing is kept, and nothing is asked of the buyer", async () => {
  rice();
  await open(page);
  let lose: () => void = () => undefined;
  reply(
    `POST ${FAVOURITES}`,
    () =>
      new Promise<Response>((_, fail) => {
        lose = () => {
          fail(new TypeError("Network request failed"));
        };
      }),
  );
  await press("heart");
  await press("heart");
  lose();
  await settle(5_000);
  expect(heartSays()).toBe(ADD);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(writes()).toHaveLength(1);
});

test("« Ajouté à tes favoris, dans Moi. » leaves after a moment, and the page stays where the buyer was (ux §03)", async () => {
  rice();
  await open(page);
  const scrolls = laidOut("day-prices");
  await press("heart");
  expect(screen.getByTestId("heart-added")).toBeTruthy();
  await settle(6_000);
  expect(screen.queryByTestId("heart-added")).toBeNull();
  expect(scrolls()).toEqual([]);
  // What changed nothing is brought into view, each time.
  for (const nth of [1, 2]) {
    reply(`DELETE ${FAVOURITES}/fav_1`, noAnswer);
    await press("heart");
    await settle(5_000);
    expect(scrolls()).toHaveLength(nth);
  }
  forgetLayout();
});

test("the heart of a shop's page keeps the shop by its public id", async () => {
  shop();
  await open(shopPage);
  expect(heartSays()).toBe(ADD);
  await press("heart");
  expect(sent("POST", FAVOURITES)[0]?.body).toEqual({ type: "shop", public_id: AWA.id });
  expect(heartSays()).toBe(REMOVE);
  expect(screen.getByTestId("heart-added")).toHaveTextContent(tb("favourites.added"));
  await go("/favoris");
  expect(words("favourite-shop-sto_awa")).toBe("Maison Awa · Gounghin");
});

test("kept, taken off, then kept again, even after an answer lost: the server holds what the heart shows (T54)", async () => {
  rice();
  await open(page);
  reply(`POST ${FAVOURITES}`, lost);
  await press("heart");
  await settle(5_000);
  await press("heart");
  expect(kept()).toEqual([]);
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
  expect(kept()).toEqual([RIZ.id]);
  const keysSent = sent("POST", FAVOURITES).map((call) => call.key);
  expect(new Set(keysSent).size).toBe(2);
});

test("kept with its answer lost, taken off on another phone, then kept again: it's kept, whatever the first key answered (T54)", async () => {
  rice();
  await open(page);
  reply(`POST ${FAVOURITES}`, lost);
  await press("heart");
  await settle(5_000);
  world.favourites = [];
  await go("/favoris");
  await back();
  expect(heartSays()).toBe(ADD);
  await press("heart");
  expect(kept()).toEqual([RIZ.id]);
});

test("a removal that was not done, its answer lost: the heart stays filled, and « Retiré » is never said", async () => {
  keepIn({ pack: rice() });
  await open(page);
  const said = heard();
  reply(`DELETE ${FAVOURITES}/fav_1`, noAnswer);
  await press("heart");
  await settle(5_000);
  expect(heartSays()).toBe(REMOVE);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("favourites.unsure"));
  expect(said()).toEqual([tb("favourites.unsure")]);
});

test("a check sent before the press doesn't answer for it", async () => {
  rice();
  await open(page);
  const early = slowly();
  reply(`GET ${FAVOURITES}`, early.answer);
  await act(() => {
    void queryClient.refetchQueries({ queryKey: ["favourites", "of"] });
  });
  reply(`POST ${FAVOURITES}`, lost);
  await press("heart");
  await early.arrives();
  await settle(5_000);
  expect(heartSays()).toBe(REMOVE);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
});

test("no heart until it's known whether it's kept, nor on a page that isn't there", async () => {
  rice();
  const slow = slowly();
  reply(`GET ${FAVOURITES}`, slow.answer);
  await open(page);
  expect(screen.getByTestId("day-prices")).toBeTruthy();
  expect(screen.queryByTestId("heart")).toBeNull();
  await slow.arrives();
  expect(heartSays()).toBe(ADD);
  await go("/boutique/sto_unknown");
  expect(screen.getByTestId("shop-gone")).toBeTruthy();
  expect(screen.queryByTestId("heart")).toBeNull();
});

test("a guest signs in from the heart and comes back to the zones they were comparing, whatever the account's own (T17, T19)", async () => {
  rice([at("Alimentation Wend", pissy, 14_000)]);
  world.profile = { ...ben(), zones: [patteDoie] };
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: page });
  await settle();
  await press("day-widen");
  await press(`publish-zone-${pissy.id}`);
  await press("zones-done");
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin et Pissy");
  await press("heart");
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Patte d’Oie, Pissy et Gounghin");
});

test.each([
  ["a pack", page, { type: "pack", variant_id: RIZ.id }],
  ["a shop", shopPage, { type: "shop", public_id: AWA.id }],
])("a guest signs in and lands on the same page of %s; nothing is kept in their place (T19)", async (_, url, body) => {
  rice();
  shop();
  world.profile = ben();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: url });
  await settle();
  expect(heartSays()).toBe(ADD);
  expect(sent("GET", FAVOURITES)).toEqual([]);
  await press("heart");
  expect(screen).toHavePathname("/connexion");
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname(url);
  expect(heartSays()).toBe(ADD);
  expect(sent("POST", FAVOURITES)).toEqual([]);
  await press("heart");
  expect(sent("POST", FAVOURITES)[0]?.body).toEqual(body);
});

test("a new account signed in from a shop's heart is asked its preferences, as from a pack's", async () => {
  shop();
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), profile_complete: false, zones: [] };
  await renderRouter(app, { initialUrl: shopPage });
  await settle();
  expect(screen).toHavePathname("/preferences");
});

test("the answer lost though it was kept: it stays filled, said as kept, and nothing is sent twice", async () => {
  rice();
  await open(page);
  const said = heard();
  reply(`POST ${FAVOURITES}`, lost);
  await press("heart");
  await settle(5_000);
  expect(heartSays()).toBe(REMOVE);
  expect(said()).toEqual([tb("favourites.added")]);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(sent("POST", FAVOURITES)).toHaveLength(1);
  expect(kept()).toEqual([RIZ.id]);
});

test("nothing kept and no answer: the heart empties again and says so; the next press sends the same key (T54)", async () => {
  rice();
  await open(page);
  reply(`POST ${FAVOURITES}`, noAnswer);
  await press("heart");
  await settle(5_000);
  expect(heartSays()).toBe(ADD);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("favourites.unsure"));
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  const keysSent = sent("POST", FAVOURITES).map((call) => call.key);
  expect(keysSent).toHaveLength(2);
  expect(new Set(keysSent).size).toBe(1);
  expect(kept()).toEqual([RIZ.id]);
});

test("a removal whose answer is lost, and one already done on another phone, both end removed (T7)", async () => {
  const one = rice();
  keepIn({ pack: one });
  await open(page);
  expect(heartSays()).toBe(REMOVE);
  reply(`DELETE ${FAVOURITES}/fav_1`, lost);
  await press("heart");
  await settle(5_000);
  expect(heartSays()).toBe(ADD);
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
  world.favourites = [];
  await press("heart");
  expect(heartSays()).toBe(ADD);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
});

test("taken off then kept again on another phone: one press takes it off all the same (T7)", async () => {
  const one = rice();
  keepIn({ pack: one });
  await open(page);
  world.favourites = [];
  keepIn({ pack: one }).id = "fav_9";
  const said = heard();
  await press("heart");
  await settle();
  expect(heartSays()).toBe(ADD);
  expect(kept()).toEqual([]);
  expect(said()).toEqual([tb("favourites.removed")]);
  expect(writes().map((call) => call.path)).toEqual([`${FAVOURITES}/fav_1`, `${FAVOURITES}/fav_9`]);
});

test("said to be gone and still there: the heart stays filled, the page says so, and nothing more goes on its own", async () => {
  keepIn({ pack: rice() });
  await open(page);
  reply(`DELETE ${FAVOURITES}/fav_1`, () => refused(404, "NOT_FOUND"));
  await press("heart");
  await settle(5_000);
  expect(heartSays()).toBe(REMOVE);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("favourites.failed"));
  expect(writes()).toHaveLength(1);
});

test("too many tries: the wait is counted down, held until it ends, and the list isn't read again", async () => {
  rice();
  await open(page);
  const reads = sent("GET", FAVOURITES).length;
  reply(`POST ${FAVOURITES}`, () => refused(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("heart");
  expect(heartSays()).toBe(ADD);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tooManyTitle(30));
  await pass(10_000);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tooManyTitle(20));
  expect(sent("GET", FAVOURITES)).toHaveLength(reads);
  await press("heart");
  expect(sent("POST", FAVOURITES)).toHaveLength(1);
  await pass(21_000);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
});

test("a pack no longer followed isn't kept, and the page says why (CAT-07)", async () => {
  const one = rice();
  await open(page);
  one.followed = false;
  await press("heart");
  expect(heartSays()).toBe(ADD);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.notFollowed"));
});

test("offline, nothing is sent, and the page says so (T52)", async () => {
  rice();
  await open(page);
  await act(() => {
    onlineManager.setOnline(false);
  });
  const said = heard();
  for (const nth of [1, 2]) {
    await press("heart");
    expect(heartSays()).toBe(ADD);
    expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("favourites.offline"));
    expect(said()).toEqual(Array.from({ length: nth }, () => plain(tb("favourites.offline"))));
  }
  expect(writes()).toEqual([]);
  // The connection is back: the words go, and the heart works.
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  await press("heart");
  expect(heartSays()).toBe(REMOVE);
});

test("Favoris: each as it is now, its line opening its page (B26 / Enregistré)", async () => {
  shop();
  keepIn({ shop: AWA });
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/favoris");
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} 2 boutiques · dès 14 000 F`);
  expect(spoken("favourite-pack-var_riz_25")).toBe(`${RIZ.title}. 2 boutiques · dès 14000 francs CFA`);
  expect(words("favourite-pack-var_farine_50")).toBe(`${FARINE.title} Aucun prix récent`);
  expect(words("favourite-shop-sto_awa")).toBe("Maison Awa · Gounghin");
  expect(spoken("favourite-heart-shop-sto_awa")).toBe("Retirer des favoris · Maison Awa · Gounghin");
  await press("favourite-pack-var_riz_25");
  expect(screen).toHavePathname(page);
  expect(heartSays()).toBe(REMOVE);
  await back();
  await press("favourite-shop-sto_awa");
  expect(screen).toHavePathname(shopPage);
  expect(heartSays()).toBe(REMOVE);
  expect(writes()).toEqual([]);
});

test("one removed keeps its place with an empty heart, one press puts it back, and it's gone when the list opens again (B26 / Retiré)", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/favoris");
  const said = heard();
  await press("favourite-heart-pack-var_riz_25");
  expect(kept()).toEqual([FARINE.id]);
  expect(spoken("favourite-heart-pack-var_riz_25")).toBe(plain(`Ajouter aux favoris · ${RIZ.title}`));
  await press("favourite-heart-pack-var_riz_25");
  expect(kept()).toEqual([RIZ.id, FARINE.id]);
  expect(spoken("favourite-heart-pack-var_riz_25")).toBe(plain(`Retirer des favoris · ${RIZ.title}`));
  await press("favourite-heart-pack-var_riz_25");
  expect(said()).toEqual([tb("favourites.removed"), tb("favourites.added"), tb("favourites.removed")]);
  await press("favourite-pack-var_farine_50");
  expect(screen).toHavePathname(`/prix-du-jour/${FARINE.id}`);
  await back();
  expect(screen.queryByTestId("favourite-pack-var_riz_25")).toBeNull();
  expect(screen.getByTestId("favourite-pack-var_farine_50")).toBeTruthy();
});

test("a heart pressed doesn't bring back a price that has ended, nor make an old list look fresh (T2, T49)", async () => {
  const one = rice([at("Boutique A", gounghin, 13_500, "2026-12-08T08:01:00.000Z")]);
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: one });
  await open("/favoris");
  // The price ends, and the server can't be read again.
  reply(`GET ${FAVOURITES}`, ...Array.from({ length: 12 }, () => () => refused(500, "INTERNAL")));
  await later(11 * 60_000);
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} Prix à actualiser`);
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  // A shop confirmed another since; the read that follows the press brings it.
  one.prices = [at("Boutique B", gounghin, 13_900, "2026-12-09T08:05:00.000Z")];
  await press("favourite-heart-pack-var_farine_50");
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} Prix à actualiser`);
  world.replies.delete(`GET ${FAVOURITES}`);
  await settle(10_000);
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} 1 boutique · 13 900 F`);
  expect(screen.queryByTestId("day-stale")).toBeNull();
});

test("the list read a moment ago keeps its own hour through a press: its price still ends on time (T1, T2)", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice([at("Boutique A", gounghin, 13_500, "2026-12-08T08:01:00.000Z")]) });
  await open("/favoris");
  await later(50_000);
  await press("favourite-heart-pack-var_farine_50");
  const slow = slowly();
  reply(`GET ${FAVOURITES}`, slow.answer);
  await later(11_000);
  expect(words("favourite-pack-var_riz_25")).not.toContain("13 500 F");
  await slow.arrives();
});

test("a heart that changes nothing says why under its own line, in view, and said aloud each time (T51)", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/favoris");
  const scrolls = laidOut("favourites");
  const said = heard();
  for (const nth of [1, 2]) {
    reply(`DELETE ${FAVOURITES}/fav_2`, noAnswer);
    await press("favourite-heart-pack-var_riz_25");
    await settle(5_000);
    expect(scrolls()).toHaveLength(nth);
    expect(said()).toEqual(Array.from({ length: nth }, () => plain(tb("favourites.unsure"))));
  }
  // Too many tries: any other heart says it too, under its own line, and nothing is sent.
  reply(`DELETE ${FAVOURITES}/fav_2`, () => refused(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("favourite-heart-pack-var_riz_25");
  const before = writes().length;
  await pass(10_000);
  await press("favourite-heart-pack-var_farine_50");
  expect(writes()).toHaveLength(before);
  expect(screen.getAllByTestId("ask-notice")).toHaveLength(1);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tooManyTitle(20));
  expect(said().at(-1)).toBe(plain(tooManyTitle(20)));
  expect(scrolls()).toHaveLength(4);
  await pass(21_000);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  forgetLayout();
});

test("two packs of one name: each heart says which (T51)", async () => {
  keepIn({ pack: follow(pack("var_ventilo", "Ventilateur")) });
  await open("/favoris");
  expect(spoken("favourite-heart-pack-var_ventilo")).toBe("Retirer des favoris · Ventilateur, Marque du Marché");
});

test("two hearts at once: each ends as the server has it", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/favoris");
  const [first, second] = [slowly(), slowly()];
  reply(`DELETE ${FAVOURITES}/fav_1`, (next) => first.answer(next).then(noAnswer));
  reply(`DELETE ${FAVOURITES}/fav_2`, second.answer);
  await press("favourite-heart-pack-var_farine_50");
  await press("favourite-heart-pack-var_riz_25");
  await first.arrives();
  await second.arrives();
  await settle(5_000);
  expect(kept()).toEqual([]);
  expect(spoken("favourite-heart-pack-var_farine_50")).toBe(plain(`Ajouter aux favoris · ${FARINE.title}`));
  expect(spoken("favourite-heart-pack-var_riz_25")).toBe(plain(`Ajouter aux favoris · ${RIZ.title}`));
  expect(screen.queryByTestId("ask-notice")).toBeNull();
});

test("one heart's answer lost, another's coming meanwhile: the check of the first goes on, and both end as the server has them", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/favoris");
  const [second, check] = [slowly(), slowly()];
  reply(`DELETE ${FAVOURITES}/fav_1`, lost);
  reply(`DELETE ${FAVOURITES}/fav_2`, second.answer);
  reply(`GET ${FAVOURITES}`, check.answer);
  await press("favourite-heart-pack-var_farine_50");
  await press("favourite-heart-pack-var_riz_25");
  await second.arrives();
  await check.arrives();
  expect(spoken("favourite-heart-pack-var_farine_50")).toBe(plain(`Ajouter aux favoris · ${FARINE.title}`));
  expect(screen.queryByTestId("ask-notice")).toBeNull();
});

test("more than a page of them: all are read", async () => {
  shop();
  keepIn({ shop: AWA });
  for (let more = 0; more < 120; more += 1) keepIn({ shop: { ...AWA, id: `sto_${String(more)}` } });
  await open("/favoris");
  expect(screen.getByTestId("favourite-shop-sto_awa")).toBeTruthy();
  expect(sent("GET", FAVOURITES)).toHaveLength(2);
});

test("removed, then the list left and opened with no connection: it isn't there (T52)", async () => {
  keepIn({ pack: follow(FARINE) });
  keepIn({ pack: rice() });
  await open("/moi");
  await press("me-favourites");
  await press("favourite-heart-pack-var_riz_25");
  await back();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("me-favourites");
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  expect(screen.queryByTestId("favourite-pack-var_riz_25")).toBeNull();
  expect(screen.getByTestId("favourite-pack-var_farine_50")).toBeTruthy();
});

test("its price ends in front of the buyer at the 24th hour: the line goes, and the server is read again (T2, B26 / Expiré)", async () => {
  keepIn({ pack: rice([at("Boutique A", gounghin, 13_500, "2026-12-08T08:01:00.000Z")]) });
  await open("/favoris");
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} 1 boutique · 13 500 F`);
  const reads = sent("GET", FAVOURITES).length;
  await later(61_000);
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} Aucun prix récent`);
  expect(sent("GET", FAVOURITES).length).toBeGreaterThan(reads);
});

test("« Aucun prix récent » isn't said from an old copy: with no connection, ten minutes on, its prices are to be read again (T2, T49)", async () => {
  keepIn({ pack: follow(FARINE) });
  await open("/favoris");
  expect(words("favourite-pack-var_farine_50")).toBe(`${FARINE.title} ${tb("daily.none")}`);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await later(11 * 60_000);
  expect(words("favourite-pack-var_farine_50")).toBe(`${FARINE.title} ${tb("daily.outdated")}`);
});

test("a pack no longer followed and a shop that closed say so, and can be removed (CAT-07, FQ42)", async () => {
  const one = rice();
  one.followed = false;
  keepIn({ pack: one });
  keepIn({ shop: { ...AWA, standing: "closed" } });
  await open("/favoris");
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} ${tb("ask.notFollowed")}`);
  expect(words("favourite-shop-sto_awa")).toBe("Maison Awa · Gounghin Boutique indisponible");
  await press("favourite-heart-pack-var_riz_25");
  expect(kept()).toEqual([AWA.id]);
  // Put back, it can't be: the server says why, and the heart stays empty.
  await press("favourite-heart-pack-var_riz_25");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.notFollowed"));
  expect(spoken("favourite-heart-pack-var_riz_25")).toBe(plain(`Ajouter aux favoris · ${RIZ.title}`));
});

test("Moi: neither line before there's something in it; then Favoris, and the total saved (B29, T45)", async () => {
  await open("/moi");
  expect(screen.queryByTestId("me-favourites")).toBeNull();
  expect(screen.queryByTestId("me-savings")).toBeNull();
  rice();
  world.savings = [bought()];
  await go(page);
  await press("heart");
  await settle(31_000);
  await go("/moi");
  await press("me-favourites");
  expect(screen).toHavePathname("/favoris");
  await back();
  expect(screen).toHavePathname("/moi");
  expect(words("me-savings-total")).toBe("500 F CFA");
  await press("me-savings");
  expect(screen).toHavePathname("/economies");
  await back();
  expect(screen).toHavePathname("/moi");
});

test("the first one kept: Moi has its line at once, and none once it's taken off", async () => {
  rice();
  await open("/moi");
  await go(page);
  await press("heart");
  await back();
  expect(screen.getByTestId("me-favourites")).toBeTruthy();
  await go(page);
  await press("heart");
  await back();
  expect(screen.queryByTestId("me-favourites")).toBeNull();
});

test("kept, then Moi with no connection: its line is there, as the heart said (T52)", async () => {
  rice();
  await open("/moi");
  expect(screen.queryByTestId("me-favourites")).toBeNull();
  await go(page);
  await press("heart");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await back();
  expect(screen.getByTestId("me-favourites")).toBeTruthy();
});

const reference = { shop: "Alimentation Wend", zone: pissy, amount: 14_300, confirmedAt: "2026-12-03T09:20:00.000Z" };
const bought = (more: Partial<FakeSaving> = {}): FakeSaving => ({
  id: "pur_riz",
  entry: RIZ,
  shop: "Maison Awa",
  paid: 13_800,
  collectedAt: "2026-12-03T14:10:00.000Z",
  reference,
  ...more,
});

test("Mes économies: the total proved, each purchase against a dated price at another shop, and one without (B27, T45, A13)", async () => {
  world.savings = [
    bought(),
    bought({
      id: "pur_ventilo",
      entry: pack("var_ventilo", "Ventilateur"),
      shop: "Wend Électronique",
      paid: 22_000,
      reference: null,
    }),
  ];
  await open("/economies");
  expect(words("savings-total")).toBe("500 F CFA");
  expect(spoken("savings-total")).toBe("500 francs CFA");
  expect(words("saving-pur_riz")).toBe(
    `${RIZ.title} Payé 13 800 F CFA · Maison Awa · Gounghin 3 décembre ` +
      "Prix le plus bas chez un autre commerçant de tes zones quand tu as réservé 14 300 F CFA · Alimentation Wend · Pissy " +
      "Confirmé le 3 décembre à 09:20 500 F CFA économisés",
  );
  expect(spoken("saving-pur_riz")).toContain(
    "Payé 13800 francs CFA · Maison Awa · Gounghin. jeudi 3 décembre 2026 à 14:10",
  );
  expect(words("saving-pur_ventilo")).toBe(
    "Ventilateur Marque du Marché Payé 22 000 F CFA · Wend Électronique · Gounghin 3 décembre Pas de prix de référence quand tu as réservé.",
  );
});

test("several units say how many, measured against the same number; what saved nothing claims nothing (T45)", async () => {
  world.savings = [bought({ quantity: 2, paid: 28_000 }), bought({ id: "pur_cher", paid: 15_000 })];
  await open("/economies");
  expect(words("savings-total")).toBe("600 F CFA");
  expect(words("saving-pur_riz")).toContain("Payé 28 000 F CFA pour 2 · Maison Awa · Gounghin");
  // The shop confirmed one unit's price, and the line says so.
  expect(words("saving-pur_riz")).toContain(
    "28 600 F CFA pour 2 · Alimentation Wend · Pissy 14 300 F CFA l’unité, confirmé le 3 décembre à 09:20",
  );
  expect(spoken("saving-pur_riz")).toContain("14300 francs CFA l’unité, confirmé le jeudi 3 décembre 2026 à 09:20");
  expect(words("saving-pur_riz")).toContain("600 F CFA économisés");
  expect(words("saving-pur_cher")).toContain("14 300 F CFA · Alimentation Wend · Pissy Confirmé le 3 décembre");
  expect(words("saving-pur_cher")).not.toContain("économis");
});

test("« Simulation » stands on the purchase paid with the simulated partner's money, and on no other (T44)", async () => {
  // One bought in a plan with it, one bought in a plan with real money, one paid at the shop.
  world.savings = [
    bought({ id: "pur_plan", simulated: true }),
    bought({ id: "pur_vrai", simulated: false }),
    bought({ id: "pur_comptoir" }),
  ];
  await open("/economies");
  const said = tb("payments.simulated");
  expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  expect(words("saving-pur_plan").startsWith(said)).toBe(true);
  expect(spoken("saving-pur_plan").startsWith(`${said}. `)).toBe(true);
  for (const id of ["pur_vrai", "pur_comptoir"]) expect(words(`saving-${id}`)).not.toContain(said);
});

test("« Simulation » is said once over the total when every purchase was paid with the simulated partner's money (T44)", async () => {
  const said = tb("payments.simulated");
  world.savings = [bought({ id: "pur_plan", simulated: true }), bought({ id: "pur_plan_2", simulated: true })];
  await open("/economies");
  expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  for (const id of ["pur_plan", "pur_plan_2"]) {
    expect(words(`saving-${id}`)).not.toContain(said);
    expect(spoken(`saving-${id}`)).not.toContain(said);
  }
});

test("money given back since is said once, in a refund's own words, and never as a saving (A13, T34, T45)", async () => {
  const at = "2026-12-03T18:00:00.000Z";
  world.savings = [
    bought({ quantity: 2, paid: 28_000, givenBack: { amount: 1_000, at } }),
    bought({ id: "pur_rendu", paid: 13_000, givenBack: { amount: 13_000, at } }),
    bought({ id: "pur_sans", reference: null, givenBack: { amount: 2_000, at } }),
  ];
  await open("/economies");
  // A part: what was paid stays as it was, and it saved nothing.
  expect(words("saving-pur_riz")).toMatch(/Payé 28 000 F CFA pour 2 .* 1 000 F CFA remboursés$/u);
  expect(spoken("saving-pur_riz")).toMatch(/\. 1000 francs CFA remboursés$/u);
  expect([words("saving-pur_riz"), spoken("saving-pur_riz")].join(" ")).not.toContain("économis");
  // All of it: still there, and it saved nothing.
  expect(words("saving-pur_rendu")).toMatch(/Payé 13 000 F CFA .* 13 000 F CFA remboursés$/u);
  expect(words("saving-pur_rendu")).not.toContain("économis");
  // Without a price to compare with, it's said all the same.
  expect(words("saving-pur_sans")).toMatch(/quand tu as réservé\. 2 000 F CFA remboursés$/u);
  expect(spoken("saving-pur_sans")).toMatch(/quand tu as réservé\. 2000 francs CFA remboursés$/u);
});

test("the total is the server's own, whatever the purchases under it add up to (T45)", async () => {
  world.savings = [bought()];
  world.savingsTotal = 1_200;
  await open("/economies");
  expect(words("saving-pur_riz")).toContain("500 F CFA économisés");
  expect(words("savings-total")).toBe("1 200 F CFA");
});

test("left open past midnight, « aujourd'hui » becomes the day (T1)", async () => {
  world.priceTime = "2026-12-03T23:55:00.000Z";
  world.savings = [bought()];
  await open("/economies");
  expect(words("saving-pur_riz")).toContain("Confirmé aujourd’hui à 09:20");
  await later(6 * 60_000);
  expect(words("saving-pur_riz")).toContain("Confirmé le 3 décembre à 09:20");
});

test("nothing proved: no total, on the page nor in Moi; each purchase says why (T45)", async () => {
  world.savings = [bought({ reference: null })];
  await open("/moi");
  expect(screen.getByTestId("me-savings")).toBeTruthy();
  expect(screen.queryByTestId("me-savings-total")).toBeNull();
  await press("me-savings");
  expect(screen.getByTestId("saving-pur_riz")).toBeTruthy();
  expect(screen.queryByTestId("savings-total")).toBeNull();
});

test("nothing collected, nothing kept: one line each", async () => {
  await open("/economies");
  expect(screen.getByTestId("savings-empty")).toBeTruthy();
  expect(screen.queryByTestId("savings-total")).toBeNull();
  await go("/favoris");
  expect(screen.getByTestId("favourites-empty")).toBeTruthy();
});

test.each([
  ["/favoris", FAVOURITES, "favourites"],
  ["/economies", SAVINGS, "savings"],
])(
  "%s can't be read: said, with « Réessayer »; read once, then offline, it stays with its hour (T49, T52)",
  async (url, path, testID) => {
    keepIn({ pack: rice() });
    world.savings = [bought()];
    reply(`GET ${path}`, ...Array.from({ length: 12 }, () => () => refused(500, "INTERNAL")));
    await open(url);
    await settle(10_000);
    expect(screen.getByTestId("day-failed")).toBeTruthy();
    world.replies.delete(`GET ${path}`);
    await press("day-retry");
    expect(screen.getByTestId(testID)).toBeTruthy();
    expect(screen.queryByTestId("day-stale")).toBeNull();
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(screen.getByTestId("day-stale")).toBeTruthy();
    expect(screen.getByTestId(testID)).toBeTruthy();
  },
);

test.each(["/favoris", "/economies"])("a guest who opens %s goes to Moi, and nothing is read", async (url) => {
  await renderRouter(app, { initialUrl: url });
  await settle();
  expect(screen).toHavePathname("/moi");
  expect(sent("GET", FAVOURITES)).toEqual([]);
  expect(sent("GET", SAVINGS)).toEqual([]);
});

test("what's kept, bought and saved stays off the phone's storage; another's, and nothing planted, is ever read (T7, T9, T14)", async () => {
  shop();
  keepIn({ pack: rice() });
  keepIn({ pack: follow(FARINE) }, { other: true });
  world.savings = [bought({ paid: 13_821 })];
  await open("/moi");
  await press("me-favourites");
  expect(screen.queryByTestId("favourite-pack-var_farine_50")).toBeNull();
  await go("/economies");
  await go(shopPage);
  const phone = persisted();
  for (const secret of ["fav_", "favourites", "savings", "13821", "pur_riz", RIZ.id, AWA.id])
    expect([secret, phone.includes(secret)]).toEqual([secret, false]);
  const memory = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );
  const planted = [
    SAVED_SENTINELS.kept_by,
    String(SAVED_SENTINELS.budget_xof),
    LEAD_SENTINELS.name,
    LEAD_SENTINELS.phone,
  ];
  for (const secret of planted) expect([secret, memory.includes(secret)]).toEqual([secret, false]);
});

test.each([
  ["it's kept", "POST"],
  ["its answer is lost", "POST"],
  ["it's removed", "DELETE"],
] as const)("signed out while %s: nothing is said, and nothing is read or put back (T14)", async (what, method) => {
  const one = rice();
  if (method === "DELETE") keepIn({ pack: one });
  await open(page);
  const slow = slowly();
  reply(`${method} ${FAVOURITES}${method === "POST" ? "" : "/fav_1"}`, (next) =>
    what.endsWith("lost") ? slow.answer(next).then(noAnswer) : slow.answer(next),
  );
  await press("heart");
  await go("/moi");
  await press("me-sign-out");
  expect(screen.getByTestId("me-sign-in")).toBeTruthy();
  const said = heard();
  const reads = sent("GET", FAVOURITES).length;
  await slow.arrives();
  await settle(5_000);
  expect(said()).toEqual([]);
  expect(sent("GET", FAVOURITES)).toHaveLength(reads);
  expect(queryClient.getQueriesData({ queryKey: ["favourites"] }).every(([, data]) => data === undefined)).toBe(true);
});

test("kept, then another page opened before the answer: nothing is said over it", async () => {
  rice();
  shop();
  await open(page);
  const slow = slowly();
  reply(`POST ${FAVOURITES}`, slow.answer);
  await press("heart");
  await go(shopPage);
  const said = heard();
  await slow.arrives();
  expect(said()).toEqual([]);
  await back();
  expect(heartSays()).toBe(REMOVE);
});

test("another page opened before the answer, which never comes: said once the heart is back in front (T51)", async () => {
  rice();
  shop();
  await open(page);
  let lose: () => void = () => undefined;
  reply(
    `POST ${FAVOURITES}`,
    () =>
      new Promise<Response>((_, fail) => {
        lose = () => {
          fail(new TypeError("Network request failed"));
        };
      }),
  );
  await press("heart");
  await go(shopPage);
  const said = heard();
  lose();
  await settle(5_000);
  expect(said()).toEqual([]);
  await back();
  expect(said()).toEqual([plain(tb("favourites.unsure"))]);
});

test("the pack's page left before the answer: the next page that opens reads what the server kept", async () => {
  rice();
  await open("/moi");
  await go(page);
  const slow = slowly();
  reply(`POST ${FAVOURITES}`, slow.answer);
  await press("heart");
  await back();
  await slow.arrives();
  expect(screen).toHavePathname("/moi");
  await go(page);
  expect(heartSays()).toBe(REMOVE);
});

test("zones out of Mes zones don't count in Favoris: its prices are Mes zones' (T17)", async () => {
  keepIn({ pack: rice([at("Chez Paul", patteDoie, 13_000)]) });
  await open("/favoris", [pissy]);
  expect(words("favourite-pack-var_riz_25")).toBe(`${RIZ.title} Aucun prix récent`);
});
