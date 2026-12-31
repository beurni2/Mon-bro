// « Les boutiques », « Mes boutiques » and following a shop, as a buyer uses them (ADR-100;
// docs/plans/stage-6-app-mes-boutiques.md), over Expo Router's testing library and the fake API:
// - Accueil has one entry: « Les boutiques » for who follows none, then the shops they follow;
// - the shops of Mes zones, and of those added for that visit alone, which never change Mes zones (T17);
// - one press follows, once (T54); « Suivie » asks first; a guest signs in and nothing is followed in their place (T19);
// - what changed at the shops followed, each opening the page it's about, a price only while it counts (T2);
// - all of it is its buyer's alone: never on the phone's storage, another's reads like none (T7, T14).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { Dimensions, StyleSheet } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  cardOfEntry,
  follow,
  gounghin,
  held,
  installFakeApi,
  keepIn,
  offered,
  ouaga,
  patteDoie,
  pissy,
  planCardBody,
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
} from "./fake-api.ts";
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
const NEWS = "/v1/me/shop-news";
const SHOPS = "/v1/storefronts";
const food = { id: "cat_alimentation", name: "Alimentation" };
const tech = { id: "cat_electronique", name: "Électronique" };
const DEBBY = { id: "bq_debby", name: "Debby Shop", zone: gounghin, categories: [food, tech] };
const WEND = { id: "bq_wend", name: "Maison Wend", zone: pissy, categories: [tech] };
const ELEGANCE = { id: "bq_elegance", name: "Élégance Faso", zone: gounghin, categories: [] };
const LOIN = { id: "bq_loin", name: "Loin Market", zone: patteDoie, categories: [food] };

type Shop = { id: string; name: string; zone: typeof gounghin; categories: { id: string; name: string }[] };
const published = (...shops: Shop[]) => {
  for (const { id, name, zone, categories } of shops)
    world.shops.set(id, {
      storefront: {
        categories,
        public_id: id,
        business_name: name,
        name,
        locality: { id: ouaga.id, name: ouaga.name },
        zone,
        address: WEND_PICKUP.address,
        landmark: WEND_PICKUP.landmark,
        hours: WEND_PICKUP.hours,
        photos: [],
        category_ids: [],
        standing: "verified",
      },
      other_branches: [],
    });
};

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
async function openAsGuest(url: string, zones = [gounghin]) {
  if (zones.length > 0) await saveGuestChoices({ locality: ouaga, zones });
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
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
const listed = () => screen.queryAllByTestId(/^shop-bq_/u).map((one) => plain(String(one.props.accessibilityLabel)));
const kept = () => world.favourites.flatMap((one) => ("shop" in one && !one.other ? [one.shop.id] : []));
const RIZ: Entry = { ...TCL, id: "var_riz_25", title: "Riz parfumé · sac de 25 kg", attributes: [] };
delete RIZ.brand;

/** One change at a shop, as the contract's `ShopNews` has it. */
const change = (id: string, shop: Shop, more: Record<string, unknown>) => ({
  id,
  at: "2026-12-09T07:00:00.000Z",
  shop: { public_id: shop.id, name: shop.name, zone: shop.zone },
  ...more,
});
const price = (amount: number, confirmedAt = "2026-12-09T07:00:00.000Z") => ({
  id: `prq_${String(amount)}`,
  amount_xof: amount,
  confirmed_at: confirmedAt,
  expires_at: new Date(Date.parse(confirmedAt) + 86_400_000).toISOString(),
});
const drop = (id: string, shop: Shop, more: Record<string, unknown> = {}) =>
  change(id, shop, {
    type: "price_drop",
    variant: cardOfEntry(RIZ),
    before_xof: 16_000,
    price: price(15_000),
    ...more,
  });

test("Accueil: one way to the shops for who follows none; then the shops they follow, by the last first (B04)", async () => {
  published(DEBBY, WEND);
  await open("/accueil");
  expect(spoken("home-shops")).toBe("Les boutiques. Découvre celles de tes zones");
  expect(screen.queryByTestId("home-my-shops")).toBeNull();
  await press("home-shops");
  expect(screen).toHavePathname("/boutiques");
  await press("follow-bq_wend");
  await press("follow-bq_debby");
  await back();
  expect(screen).toHavePathname("/accueil");
  expect(screen.queryByTestId("home-shops")).toBeNull();
  expect(screen.getAllByTestId(/^home-shop-bq_/u).map((one) => String(one.props.accessibilityLabel))).toEqual([
    "Debby Shop",
    "Maison Wend",
  ]);
  await press("home-shop-bq_wend");
  expect(screen).toHavePathname("/boutique/bq_wend");
  await back();
  await press("home-my-shops-all");
  expect(screen).toHavePathname("/mes-boutiques");
  await back();
  await press("home-shops-discover");
  expect(screen).toHavePathname("/boutiques");
});

test("Accueil: a guest has the way to the shops too, and nothing of an account is asked for", async () => {
  published(DEBBY);
  await openAsGuest("/accueil");
  await press("home-shops");
  expect(listed()).toEqual(["Debby Shop. Alimentation, Électronique · Gounghin"]);
  expect(sent("GET", FAVOURITES)).toEqual([]);
});

test("the shops of Mes zones, by name and by what they sell, all on the phone (T17, T52)", async () => {
  published(DEBBY, WEND, ELEGANCE, LOIN);
  await open("/boutiques");
  expect(listed()).toEqual([
    "Debby Shop. Alimentation, Électronique · Gounghin",
    "Maison Wend. Électronique · Pissy",
    "Élégance Faso. Gounghin",
  ]);
  expect(new URLSearchParams(sent("GET", SHOPS)[0]?.query).getAll("zone_id")).toEqual([gounghin.id, pissy.id]);
  // Accents and case aside, any word of it.
  await type("shops-search", "elegance");
  expect(listed()).toEqual(["Élégance Faso. Gounghin"]);
  await type("shops-search", "shop debby");
  expect(listed()).toEqual(["Debby Shop. Alimentation, Électronique · Gounghin"]);
  await type("shops-search", "quincaillerie");
  expect(screen.getByTestId("shops-none")).toHaveTextContent(/Aucune boutique trouvée/u);
  await type("shops-search", "");
  // The kind most of them sell first; the one chosen is the one each line says first.
  expect(screen.getAllByTestId(/^shops-category-/u).map((one) => one.props.testID as string)).toEqual([
    "shops-category-all",
    "shops-category-cat_electronique",
    "shops-category-cat_alimentation",
  ]);
  await press("shops-category-cat_electronique");
  expect(listed()).toEqual(["Debby Shop. Électronique, Alimentation · Gounghin", "Maison Wend. Électronique · Pissy"]);
  expect(sent("GET", SHOPS)).toHaveLength(1);
});

test("a zone added is for this visit: its shops join, Mes zones don't change, and the next visit starts without it (T17)", async () => {
  published(DEBBY, LOIN);
  world.openZones = [gounghin, pissy, patteDoie];
  await open("/accueil", [gounghin]);
  await press("home-shops");
  expect(listed()).toHaveLength(1);
  await press("shops-zones");
  await press(`publish-zone-${patteDoie.id}`);
  expect(screen.getByText(tb("shops.added"))).toBeTruthy();
  await press("zones-done");
  expect(listed()).toEqual([
    "Debby Shop. Alimentation, Électronique · Gounghin",
    "Loin Market. Alimentation · Patte d’Oie",
  ]);
  await back();
  await press("home-shops");
  expect(listed()).toHaveLength(1);
  expect(world.calls.filter((call) => call.method !== "GET")).toEqual([]);
});

test("no shop in these zones: the way to add one, and nothing to search", async () => {
  await open("/boutiques");
  expect(screen.getByTestId("shops-none")).toHaveTextContent(/Aucune boutique dans ces zones/u);
  expect(screen.queryByTestId("shops-search")).toBeNull();
  await press("shops-add-zones");
  expect(screen).toHavePathname("/boutiques/zones");
});

test("a guest with no zone yet is asked for them, and no shop is read", async () => {
  published(DEBBY);
  await openAsGuest("/boutiques", []);
  expect(screen.getByText(tb("shops.noZones"))).toBeTruthy();
  expect(screen.queryByTestId("shops-zones")).toBeNull();
  expect(sent("GET", SHOPS)).toEqual([]);
});

test("thirty lines at first, then the others when asked: a photo loads only for a line drawn (T52)", async () => {
  published(
    ...Array.from({ length: 45 }, (_, n) => ({ ...DEBBY, id: `bq_${String(n)}`, name: `Boutique ${String(n)}` })),
  );
  await open("/boutiques");
  expect(listed()).toHaveLength(30);
  await press("shops-more");
  expect(listed()).toHaveLength(45);
  expect(screen.queryByTestId("shops-more")).toBeNull();
  // A search starts again from its first ones.
  await type("shops-search", "boutique");
  expect(listed()).toHaveLength(30);
});

test("« Suivre » follows once; « Suivie » asks first, and « Continuer à suivre » changes nothing (T54)", async () => {
  published(DEBBY);
  await open("/boutiques");
  expect(spoken("follow-bq_debby")).toBe("Suivre Debby Shop");
  await press("follow-bq_debby");
  expect(sent("POST", FAVOURITES).map(({ body }) => body)).toEqual([{ type: "shop", public_id: "bq_debby" }]);
  expect(spoken("follow-bq_debby")).toBe("Suivie. Ne plus suivre Debby Shop");
  await press("follow-bq_debby");
  expect(screen.getByText(/Ne plus suivre Debby Shop/u)).toBeTruthy();
  expect(sent("DELETE", `${FAVOURITES}/fav_1`)).toEqual([]);
  await press("follow-stop-no");
  expect(kept()).toEqual(["bq_debby"]);
  await press("follow-bq_debby");
  await press("follow-stop-yes");
  expect(kept()).toEqual([]);
  expect(spoken("follow-bq_debby")).toBe("Suivre Debby Shop");
});

test("« Suivre la boutique » on its own page, then « Boutique suivie », which asks first; its line in Favoris is none", async () => {
  published(DEBBY);
  await open("/boutique/bq_debby");
  await press("shop-follow");
  expect(kept()).toEqual(["bq_debby"]);
  expect(spoken("shop-follow")).toBe("Boutique suivie. Ne plus suivre");
  expect(screen.getByText(tb("follow.added"))).toBeTruthy();
  await press("shop-follow");
  await press("follow-stop-yes");
  expect(kept()).toEqual([]);
  await press("shop-follow");
  await go("/favoris");
  expect(screen.getByTestId("favourites-empty")).toBeTruthy();
});

test("a guest who presses « Suivre » signs in and lands on that shop's page; nothing is followed in their place (T19)", async () => {
  published(DEBBY);
  world.profile = ben();
  await openAsGuest("/boutiques");
  await press("follow-bq_debby");
  expect(screen).toHavePathname("/connexion");
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname("/boutique/bq_debby");
  expect(sent("POST", FAVOURITES)).toEqual([]);
  await press("shop-follow");
  expect(kept()).toEqual(["bq_debby"]);
});

test("a new account signed in from « Suivre » is asked its preferences, as from a pack's page", async () => {
  published(DEBBY);
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), profile_complete: false, zones: [] };
  await renderRouter(app, { initialUrl: "/boutique/bq_debby" });
  await settle();
  expect(screen).toHavePathname("/preferences");
});

test("offline, « Suivre » sends nothing and says why under its line; the shops read before stay, with their hour (T49, T52)", async () => {
  published(DEBBY, WEND);
  await open("/boutiques");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("day-stale")).toHaveTextContent(/Dernière actualisation/u);
  await press("follow-bq_wend");
  expect(screen.getByText(tb("follow.offline"))).toBeTruthy();
  expect(sent("POST", FAVOURITES)).toEqual([]);
  // Searching goes on: it's all on the phone.
  await type("shops-search", "debby");
  expect(listed()).toHaveLength(1);
});

test("Actualités: each change says its shop, when, what and the price of now, and opens what it's about (T4, T28)", async () => {
  published(DEBBY, WEND);
  keepIn({ shop: DEBBY });
  keepIn({ shop: WEND });
  follow(RIZ, [{ shop: DEBBY.id, zone: gounghin, amount: 15_000, confirmedAt: "2026-12-09T07:00:00.000Z" }]);
  const plan = offered({ shop: WEND.id, zone: pissy });
  world.shopNews = [
    drop("n1", DEBBY, { more: 3 }),
    change("n2", WEND, { type: "new_plan", campaign: planCardBody(plan) }),
    change("n3", DEBBY, {
      type: "back_in_stock",
      variant: cardOfEntry({ ...RIZ, id: "var_sucre", title: "Sucre en poudre · 1 kg" }),
      available: true,
      price: price(900, "2026-12-09T07:40:00.000Z"),
    }),
    change("n4", DEBBY, {
      type: "new_product",
      variant: cardOfEntry({ ...RIZ, id: "var_farine", title: "Farine · 50 kg" }),
      available: true,
    }),
  ];
  await open("/mes-boutiques");
  expect(spoken("news-n1")).toBe(
    "Baisse de prix. Debby Shop. Riz parfumé · sac de 25 kg. 15000 francs CFA. au lieu de 16000 francs CFA. Confirmé aujourd’hui à 7 h. Et 3 autres dans la boutique",
  );
  // Put down at the instant it was confirmed: that time is said once, as its price's (T4).
  expect(screen.getByTestId("news-n1")).toHaveTextContent(/15\s000\sF.*16\s000\sF.*Confirmé aujourd’hui à 7\sh/u);
  expect(screen.getByTestId("news-n1")).not.toHaveTextContent(/Aujourd’hui/u);
  expect(screen.getByTestId("news-n2")).toHaveTextContent(
    /Nouveau bon plan.*13\s500\sF.*Peut encore baisser à 10\s000\sF/u,
  );
  // Its price was confirmed since it came back: that hour is said too.
  expect(screen.getByTestId("news-n3")).toHaveTextContent(/De retour.*900\sF.*Confirmé aujourd’hui à 07:40/u);
  expect(screen.getByTestId("news-n4")).toHaveTextContent(
    /Aujourd’hui à 7\sh.*Nouveau produit.*Prix à voir en boutique/u,
  );
  await press("news-n1");
  expect(screen).toHavePathname("/boutique/bq_debby/produit/var_riz_25");
  await back();
  await press("news-n2");
  expect(screen).toHavePathname(`/plans-d-offre/${plan.id}`);
  await back();
  await press("news-n4");
  expect(screen).toHavePathname("/prix-du-jour/var_farine");
});

test("a price put down leaves at its last instant; a plan that ended says how, with its final price (T2, T36)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  const over = offered({ shop: DEBBY.id, ended: "successful", confirmed: 20 });
  world.shopNews = [
    drop("n1", DEBBY, { at: "2026-12-08T08:00:20.000Z", price: price(15_000, "2026-12-08T08:00:20.000Z") }),
    change("n2", DEBBY, { type: "new_plan", at: "2026-12-08T08:00:00.000Z", campaign: planCardBody(over) }),
    change("n3", DEBBY, { type: "new_product", variant: cardOfEntry(RIZ), available: false }),
  ];
  await open("/mes-boutiques");
  expect(screen.getByTestId("news-n1")).toBeTruthy();
  expect(screen.getByTestId("news-n2")).toHaveTextContent(/12\s000\sF.*Prix final · Ce plan est terminé/u);
  expect(screen.getByTestId("news-n3")).toHaveTextContent(/Plus en stock/u);
  // Nothing to buy there: its shop.
  await press("news-n3");
  expect(screen).toHavePathname("/boutique/bq_debby");
  await back();
  await settle(10_000);
  // Read again as it ends, by a server whose clock has gone on too.
  world.priceTime = "2026-12-09T08:00:21.000Z";
  await settle(11_000);
  await settle();
  expect(screen.queryByTestId("news-n1")).toBeNull();
  expect(screen.getByTestId("news-n2")).toBeTruthy();
});

test("Boutiques: those followed, one closed said so; one no longer followed leaves with its news", async () => {
  published(DEBBY, WEND);
  keepIn({ shop: { ...WEND, standing: "closed" } });
  keepIn({ shop: DEBBY });
  world.shopNews = [drop("n1", DEBBY), drop("n2", WEND)];
  await open("/mes-boutiques");
  expect(screen.getAllByTestId(/^news-/u)).toHaveLength(2);
  await press("my-shops-shops");
  expect(listed()).toEqual(["Debby Shop. Alimentation, Électronique · Gounghin", "Maison Wend. Boutique indisponible"]);
  await press("follow-bq_wend");
  await press("follow-stop-yes");
  expect(listed()).toHaveLength(1);
  await press("my-shops-news");
  expect(screen.getAllByTestId(/^news-/u).map((one) => one.props.testID as string)).toEqual(["news-n1"]);
  await press("my-shops-shops");
  await press("my-shops-discover");
  expect(screen).toHavePathname("/boutiques");
});

test("following none: one thing to do; following one with nothing new: said, and nothing sold instead", async () => {
  published(DEBBY);
  await open("/mes-boutiques");
  expect(screen.getByTestId("my-shops-none")).toBeTruthy();
  expect(sent("GET", NEWS)).toEqual([]);
  await press("my-shops-discover");
  await press("follow-bq_debby");
  world.shopNews = [];
  await back();
  expect(screen).toHavePathname("/mes-boutiques");
  expect(screen.getByTestId("my-shops-no-news")).toHaveTextContent(/Pas de nouveauté pour le moment/u);
  // A shop followed meanwhile brings its own as soon as the page is back.
  world.shopNews = [drop("n1", DEBBY)];
  await go("/boutique/bq_debby");
  await back();
  expect(screen.getByTestId("news-n1")).toBeTruthy();
});

test("the news of the days before, when asked for (T52)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.shopNews = Array.from({ length: 25 }, (_, n) => drop(`n${String(n)}`, DEBBY));
  await open("/mes-boutiques");
  expect(screen.getAllByTestId(/^news-/u)).toHaveLength(20);
  await press("my-shops-more");
  expect(screen.getAllByTestId(/^news-/u)).toHaveLength(25);
  expect(screen.queryByTestId("my-shops-more")).toBeNull();
});

test("what changed can't be read: said, with « Réessayer »; read once, then offline, it stays with its hour (T49, T52)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.shopNews = [drop("n1", DEBBY)];
  reply(`GET ${NEWS}`, ...Array.from({ length: 12 }, () => () => Promise.resolve(refusal(500, "INTERNAL"))));
  await open("/mes-boutiques");
  await settle(10_000);
  expect(screen.getByTestId("day-failed")).toBeTruthy();
  world.replies.delete(`GET ${NEWS}`);
  await press("day-retry");
  expect(screen.getByTestId("news-n1")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  expect(screen.getByTestId("news-n1")).toBeTruthy();
});

test("a guest who opens « Mes boutiques » finds the shops, and nothing of an account is read (T19)", async () => {
  published(DEBBY);
  await openAsGuest("/mes-boutiques");
  expect(screen).toHavePathname("/boutiques");
  expect(sent("GET", FAVOURITES)).toEqual([]);
  expect(sent("GET", NEWS)).toEqual([]);
});

test("whom they follow stays off the phone's storage; another's, and nothing planted, is ever read (T7, T9, T14)", async () => {
  published(DEBBY, WEND);
  keepIn({ shop: DEBBY });
  keepIn({ shop: WEND }, { other: true });
  world.shopNews = [{ ...drop("n1", DEBBY), ...SAVED_SENTINELS, followers: 428 }];
  await open("/mes-boutiques");
  await press("my-shops-shops");
  expect(listed()).toHaveLength(1);
  await go("/boutiques");
  await go("/accueil");
  const phone = persisted();
  for (const secret of ["bq_debby", "Debby Shop", "favourites", "shop-news"])
    expect([secret, phone.includes(secret)]).toEqual([secret, false]);
  const memory = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );
  for (const secret of [SAVED_SENTINELS.kept_by, String(SAVED_SENTINELS.budget_xof), "followers"])
    expect([secret, memory.includes(secret)]).toEqual([secret, false]);
});

// What the independent review of 31 December 2026 found, each kept from coming back.

/** Every read of what the buyer follows fails. */
const failing = (route: string, status = 503, times = 12) => {
  reply(route, ...Array.from({ length: times }, () => () => Promise.resolve(refusal(status, "INTERNAL"))));
};

test("a second tap of « Suivre » asks nothing: one follow, and no « Ne plus suivre ? » (T54)", async () => {
  published(DEBBY);
  await open("/boutiques");
  const first = held("answer");
  reply(`POST ${FAVOURITES}`, first.reply);
  await fireEvent.press(screen.getByTestId("follow-bq_debby"));
  await fireEvent.press(screen.getByTestId("follow-bq_debby"));
  await settle();
  expect(screen.queryByTestId("follow-stop")).toBeNull();
  await first.release();
  await settle();
  expect(spoken("follow-bq_debby")).toBe("Suivie. Ne plus suivre Debby Shop");
  expect(sent("POST", FAVOURITES)).toHaveLength(1);
  expect(kept()).toEqual(["bq_debby"]);
  await go("/boutique/bq_debby");
  await press("shop-follow");
  await press("follow-stop-yes");
  const second = held("answer");
  reply(`POST ${FAVOURITES}`, second.reply);
  await fireEvent.press(screen.getByTestId("shop-follow"));
  await fireEvent.press(screen.getByTestId("shop-follow"));
  await settle();
  expect(screen.queryByTestId("follow-stop")).toBeNull();
  await second.release();
  await settle();
  expect(kept()).toEqual(["bq_debby"]);
});

test("« Ne plus suivre » never follows: taken off on another phone meanwhile, it sends nothing", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  await open("/boutiques");
  await press("follow-bq_debby");
  world.favourites = [];
  await act(async () => {
    await queryClient.refetchQueries();
  });
  await settle();
  await press("follow-stop-yes");
  expect(sent("POST", FAVOURITES)).toEqual([]);
  expect(spoken("follow-bq_debby")).toBe("Suivre Debby Shop");
});

test("what they follow can't be read: « Suivre » stays, on the list and on the shop's page, and works", async () => {
  published(DEBBY, WEND);
  failing(`GET ${FAVOURITES}`, 503, 40);
  await open("/boutiques");
  await settle(30_000);
  expect(spoken("follow-bq_debby")).toBe("Suivre Debby Shop");
  await go("/boutique/bq_wend");
  await settle(30_000);
  world.replies.delete(`GET ${FAVOURITES}`);
  await press("shop-follow");
  expect(kept()).toEqual(["bq_wend"]);
  expect(spoken("shop-follow")).toBe("Boutique suivie. Ne plus suivre");
});

test("following a shop that has gone since says so, and the list is read again (T7, T16)", async () => {
  published(DEBBY, WEND);
  await open("/boutiques");
  world.shops.delete("bq_debby");
  await press("follow-bq_debby");
  expect(sent("GET", SHOPS)).toHaveLength(2);
  expect(listed()).toEqual(["Maison Wend. Électronique · Pissy"]);
  // Its line has left: the page still says why.
  expect(screen.getByText(tb("follow.gone"))).toBeTruthy();
  await press("follow-bq_wend");
  expect(screen.queryByText(tb("follow.gone"))).toBeNull();
  expect(kept()).toEqual(["bq_wend"]);
});

test("Accueil says nothing of the shops until it's known, then never that they follow none when it can't be read", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  // Accueil reads them once, and Moi's line another time.
  const reads = [held("answer"), held("answer"), held("answer")];
  reply(`GET ${FAVOURITES}`, ...reads.map((one) => one.reply));
  await open("/accueil");
  for (const id of ["home-shops", "home-my-shops", "home-my-shops-way"]) expect(screen.queryByTestId(id)).toBeNull();
  for (const one of reads) await one.release();
  await settle();
  expect(screen.getByTestId("home-my-shops")).toBeTruthy();
});

test("at large text a shop followed keeps a column as wide as its letters, so a name breaks between its words (T51)", async () => {
  const window = Dimensions.get("window");
  const wide = () =>
    (StyleSheet.flatten(screen.getByTestId("home-shop-bq_debby").props.style) as { width: number }).width;
  published(DEBBY);
  keepIn({ shop: DEBBY });
  Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  await open("/accueil");
  const narrow = wide();
  await act(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 2 } });
  });
  expect(wide()).toBe(narrow * 2);
  await act(() => {
    Dimensions.set({ window });
  });
});

test("Accueil, when what they follow can't be read: the way to « Mes boutiques », which says so and tries again", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  failing(`GET ${FAVOURITES}`, 503, 40);
  await open("/accueil");
  await settle(30_000);
  expect(screen.queryByTestId("home-shops")).toBeNull();
  await press("home-my-shops-way");
  expect(screen).toHavePathname("/mes-boutiques");
  await settle(30_000);
  world.replies.delete(`GET ${FAVOURITES}`);
  await press("day-retry");
  expect(screen.getByTestId("my-shops")).toBeTruthy();
});

test("Moi has no « Favoris » for who only follows shops (B26)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  await open("/moi");
  expect(screen.queryByTestId("me-favourites")).toBeNull();
});

test("a product nobody knows at that shop is said to be gone, never read for ever (T7)", async () => {
  published(DEBBY);
  await open(`/boutique/bq_debby/produit/var_inconnu?zone=${gounghin.id}`);
  expect(screen.getByTestId("listed-gone")).toBeTruthy();
  await press("listed-back-results");
  expect(screen).toHavePathname("/boutique/bq_debby");
});

test("a price that moved between the news and the product's page is pointed out (F40, T27)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  follow(RIZ, [{ shop: DEBBY.id, zone: gounghin, amount: 17_000, confirmedAt: "2026-12-09T07:30:00.000Z" }]);
  world.shopNews = [drop("n1", DEBBY)];
  await open("/mes-boutiques");
  await press("news-n1");
  expect(plain(String(screen.getByTestId("listed-moved").props.accessibilityLabel))).toMatch(/15000 francs CFA/u);
});

test("a kind of news a later server tells, or a price raised back, takes none of the others away", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.shopNews = [
    change("n1", DEBBY, { type: "message", text: "Bonjour" }),
    drop("n2", DEBBY, { before_xof: 15_000 }),
    drop("n3", DEBBY),
  ];
  await open("/mes-boutiques");
  expect(screen.getAllByTestId(/^news-/u).map((one) => one.props.testID as string)).toEqual(["news-n3"]);
});

test("a server that doesn't tell the news yet has nothing new", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  reply(`GET ${NEWS}`, ...Array.from({ length: 4 }, () => () => Promise.resolve(refusal(404, "NOT_FOUND"))));
  await open("/mes-boutiques");
  expect(screen.getByTestId("my-shops-no-news")).toBeTruthy();
  expect(screen.queryByTestId("day-failed")).toBeNull();
});

test("« Voir plus » that brings nothing says so in its place, and « Réessayer » brings the next ones", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.shopNews = Array.from({ length: 25 }, (_, n) => drop(`n${String(n)}`, DEBBY));
  await open("/mes-boutiques");
  failing(`GET ${NEWS}`);
  await press("my-shops-more");
  await settle(20_000);
  expect(screen.queryByTestId("day-stale")).toBeNull();
  expect(screen.queryByTestId("my-shops-more")).toBeNull();
  expect(screen.getByTestId("day-failed")).toBeTruthy();
  world.replies.delete(`GET ${NEWS}`);
  // On its way, it says so.
  const next = held("answer");
  reply(`GET ${NEWS}`, next.reply);
  await press("day-retry");
  expect(screen.queryByTestId("day-failed")).toBeNull();
  expect(screen.getByTestId("my-shops-more")).toHaveTextContent(tb("myShops.newsLoading"));
  await next.release();
  await settle();
  expect(screen.getAllByTestId(/^news-/u)).toHaveLength(25);
});

test("« Voir plus » without a connection says so in its place, and what's shown when it was read (T49, T52)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.shopNews = Array.from({ length: 25 }, (_, n) => drop(`n${String(n)}`, DEBBY));
  await open("/mes-boutiques");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("my-shops-more")).toBeTruthy();
  expect(screen.queryByTestId("day-offline")).toBeNull();
  await press("my-shops-more");
  expect(screen.queryByTestId("my-shops-more")).toBeNull();
  expect(screen.getByTestId("day-offline")).toBeTruthy();
  expect(screen.getByTestId("day-stale")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle(20_000);
  expect(screen.queryByTestId("day-offline")).toBeNull();
  expect(screen.getAllByTestId(/^news-/u)).toHaveLength(25);
});

test("« Voir plus » never brings back a price that ended since the page was read (T1, T2)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  world.priceTime = "2026-12-09T08:00:00.000Z";
  world.shopNews = [
    drop("ends", DEBBY, { price: price(15_000, "2026-12-08T08:05:00.000Z") }),
    ...Array.from({ length: 24 }, (_, n) => drop(`n${String(n)}`, DEBBY)),
  ];
  await open("/mes-boutiques");
  expect(screen.getByTestId("news-ends")).toBeTruthy();
  // The news can't be read again when it ends: the first page stays as it was.
  failing(`GET ${NEWS}`, 503, 40);
  // One reading of the clock sets the next.
  for (const ms of [6 * 60_000, 400, 30_000]) await settle(ms);
  expect(screen.queryByTestId("news-ends")).toBeNull();
  world.replies.delete(`GET ${NEWS}`);
  world.priceTime = "2026-12-09T08:07:00.000Z";
  await press("my-shops-more");
  expect(screen.getAllByTestId(/^news-n/u)).toHaveLength(24);
  expect(screen.queryByTestId("news-ends")).toBeNull();
});

test("a product back in stock whose price has ended is read again: the shop may have confirmed another (T2)", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  const back = (now: ReturnType<typeof price>) =>
    change("n1", DEBBY, { type: "back_in_stock", variant: cardOfEntry(RIZ), available: true, price: now });
  world.shopNews = [back(price(900, "2026-12-08T08:00:20.000Z"))];
  await open("/mes-boutiques");
  expect(screen.getByTestId("news-n1")).toHaveTextContent(/900\sF/u);
  world.shopNews = [back(price(950, "2026-12-09T08:00:00.000Z"))];
  await settle(10_000);
  await settle(11_000);
  expect(screen.getByTestId("news-n1")).toHaveTextContent(/950\sF/u);
  expect(sent("GET", NEWS)).toHaveLength(2);
});

test("« Suivre » while the shops followed can't be read: once followed, its line says so", async () => {
  published(DEBBY);
  failing(`GET ${FAVOURITES}`, 503, 40);
  await open("/boutiques");
  await settle(30_000);
  await press("follow-bq_debby");
  await settle(30_000);
  expect(kept()).toEqual(["bq_debby"]);
  expect(spoken("follow-bq_debby")).toBe(tb("follow.oneFollowed", { name: "Debby Shop" }));
});

test("only a page or a product opened is counted, never which product nor who", async () => {
  published(DEBBY);
  keepIn({ shop: DEBBY });
  follow(RIZ, [{ shop: DEBBY.id, zone: gounghin, amount: 15_000, confirmedAt: "2026-12-09T07:00:00.000Z" }]);
  world.shopNews = [
    drop("n1", DEBBY),
    change("n2", DEBBY, { type: "new_product", variant: cardOfEntry(RIZ), available: true }),
  ];
  await open("/boutique/bq_debby");
  await go("/mes-boutiques");
  await press("news-n1");
  await back();
  // One without a price opens Le Prix du Jour's page, and was still looked at.
  await press("news-n2");
  expect(sent("POST", `${SHOPS}/bq_debby/visits`).map(({ body }) => body)).toEqual([
    { opened: "page" },
    { opened: "product" },
    { opened: "product" },
  ]);
});
