// M07 · how a shop lists what it sells (ADR-089, ADR-090; docs/plans/stage-6-app-listing.md), over Expo Router's
// testing library and the fake API in tests/fake-api.ts:
// - Mes produits: each product with its price while buyers see it, by the server's time (T2), and how many are left;
//   nothing of a price for whoever gives none; offline, as last read;
// - the search: the catalog's variants, page after page, those the shop sells already said so, nothing ticked;
// - a product's page: nothing chosen for the shop with two conditions (cat §5.2), price and count left out when they're
//   not said (cat §5.1), one save with every version read, one key for each retry (T54), and what keeps a price from
//   being given said in its place;
// - what a pause or a removal does is said before it's sent (cat §5.3);
// - a role without a catalog task changes nothing (T20, FQ41); an answer about another branch or product is no answer;
// - only whitelisted fields reach the phone's storage, and a price kept there goes with the right to give one.
import { AccessibilityInfo } from "react-native";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { asAnswered, persistOptions, purgeLostAccess } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { isPersistedPriceKey, keys } from "../src/api/keys.ts";
import type { OwnProduct, OwnProducts } from "../src/api/products.ts";
import type { Fetched } from "../src/api/query.ts";
import { spokenAmount } from "@monbro/domain/format";
import { tp } from "../src/copy/index.ts";
import { applyProduct } from "../src/pro/ProductsFlow.tsx";
import { clearAccount } from "../src/session/storage.ts";
import { ROOM } from "../src/ui/Txt.tsx";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  HISENSE,
  installFakeApi,
  pissy,
  POLO_M,
  POLO_S,
  priceAt,
  registered,
  removeFakeApi,
  refusal,
  reply,
  sent,
  session,
  stockAt,
  TCL,
  TV,
  world,
  fillCatalog,
  type Entry,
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
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const HOME = "/pro/produits";
const SEARCH = "/pro/produits/recherche";
const PRODUCTS = `/v1/branches/${BRANCH}/products`;
const SAVES = `/v1/branches/${BRANCH}/product-saves`;
const CHANGES = `/v1/branches/${BRANCH}/product-changes`;
const sheetOf = (entry: Entry) => `${PRODUCTS}/${entry.id}`;
const pageOf = (entry: Entry, etat?: "new" | "used") => `${HOME}/produit?id=${entry.id}${etat ? `&etat=${etat}` : ""}`;

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin; `before` sets what it sells. */
async function openAs(url: string, before: () => void = () => undefined, zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
  before();
  signIn();
  return renderRouter(app, { initialUrl: url });
}
/** Someone working at the branch without owning it. */
function staff(role: string, capabilities: string[]) {
  world.pro = {
    merchants: [{ id: "mer_1", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: BRANCH, merchant_id: "mer_1", name: "Maison Awa", zone: gounghin },
        roles: [role],
        capabilities,
      },
    ],
    invitations: [],
  };
}
const CLERK = ["answer_requests", "confirm_prices"];

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The fake server's clock, moved from where it stands. */
const later = (hours: number, from = world.priceTime) =>
  new Date(Date.parse(from) + hours * 60 * 60 * 1000).toISOString();

/** The writes that change what the branch sells: the guided search opens a session of its own (refused here, where the
 * fake's guidance is off), which registers nothing; tests/pro-guide.test.tsx checks it. */
const writesSent = () =>
  world.calls.filter(
    (call) =>
      call.method !== "GET" &&
      !(call.method === "POST" && /^\/v1\/branches\/[^/]+\/product-guidance$/u.test(call.path)),
  );
const saves = () => sent("POST", SAVES);

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};
const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

const items = () => screen.queryAllByTestId(/^products-item-/u).map((one) => one.props.testID as string);
const heard = (line: string) =>
  String(screen.getByTestId(`products-item-${line}`).props.accessibilityLabel).replaceAll(ROOM, "");
const box = (id: "price" | "count") => screen.getByTestId(`products-${id}`).props.value as string;
const plain = (text: string) => text.replace(/[\u00a0\u202f]/gu, " ");
const type = (id: "price" | "count", text: string) => fireEvent.changeText(screen.getByTestId(`products-${id}`), text);
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const checked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked?: boolean }).checked ?? false;
const pageReady = () => screen.findByTestId("products-page-title");

// Mes produits

test("Produits, with nothing sold yet it says so, and « Ajouter un produit » opens the catalog, which registers nothing", async () => {
  const router = await openAs("/pro/accueil");
  await fireEvent.press(await screen.findByTestId("tab-produits"));
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(router.getPathname()).toBe(HOME);
  expect(screen.getByText(tp("products.emptyTitle"))).toBeTruthy();
  // The branch, once, in the header.
  expect(proBranch()).toBe("Gounghin");

  await press("products-add");
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  await settle();
  // Every variant by name, never a family (FQ53), and nothing to tick.
  expect(sent("GET", "/v1/catalog/entries")[0]?.query).toBe("?kind=variant&limit=10");
  expect(items()).toHaveLength(4);
  expect(screen.queryAllByRole("checkbox")).toEqual([]);
  expect(writesSent()).toEqual([]);
});

test("added: the search, its page, then Produits with the product, and nothing left over it", async () => {
  const router = await openAs("/pro/produits");
  await fireEvent.press(await screen.findByTestId("products-add"));
  await fireEvent.changeText(await screen.findByTestId("products-search-field"), "hisense");
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-item-${HISENSE.id}`));
  await pageReady();
  await press("products-condition-new");
  await type("price", "99000");
  await type("count", "4");
  await press("products-save");
  await settle();
  expect(saves()).toHaveLength(1);
  expect(router.getPathname()).toBe(HOME);
  expect(screen.getByTestId("products-notice")).toBeTruthy();
  expect(items()).toEqual([`products-item-bpr_1_${HISENSE.id}`]);
  await act(() => {
    navigation.back();
  });
  expect(router.getPathname()).toBe("/pro/accueil");
  expect(screen.getByTestId("pro-home")).toBeTruthy();
});

test("each product says its price while buyers see it, what's to do once they don't, and how many are left", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { availability: "available" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-2) });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 80, free: 75, reserved: 5 });
    registered(BRANCH, HISENSE, { availability: "available" });
    priceAt(BRANCH, HISENSE, { amount: 99_000, confirmedAt: later(-25) });
    registered(BRANCH, POLO_M, { availability: "unavailable" });
    priceAt(BRANCH, POLO_M, { amount: 4_500, confirmedAt: later(-3) });
    registered(BRANCH, POLO_S);
    registered(BRANCH, TCL, { condition: "used", state: "paused", availability: "available" });
  });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(heard("bpr_1_var_tcl_43")).toBe(
    `TCL 43″ Smart TV Wi-Fi. 43 pouces · Smart TV · Wi-Fi · Neuf. ${spokenAmount(125_000)}. 80 en stock · 5 réservés`,
  );
  // Past its 24 hours, the amount goes and what's to do takes its place (T2).
  expect(heard("bpr_2_var_hisense_43")).toMatch(/Neuf\. Prix à confirmer\. En stock$/u);
  // None left: the price the shop gave, while its 24 hours run, beside what keeps buyers from it.
  expect(heard("bpr_3_var_polo_m")).toContain(`Neuf. ${spokenAmount(4_500)}. Stock épuisé`);
  expect(heard("bpr_4_var_polo_s")).toMatch(/Neuf\. Ajoutez votre prix$/u);
  // Paused, that alone.
  expect(heard("bpr_5_var_tcl_43")).toMatch(/D’occasion\. En pause$/u);
});

test("a price stops being shown at its last instant, on a page left open (T2)", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: new Date(Date.parse(later(-24)) + 60_000).toISOString() });
  });
  expect(await screen.findByText(/^125\s000\sF\sCFA/u)).toBeTruthy();
  // The page looks at the time again after half a minute, then at the price's last instant.
  await settle(31_000);
  expect(screen.getByText(/^125\s000\sF\sCFA/u)).toBeTruthy();
  await settle(30_000);
  expect(screen.queryByText(/^125\s000\sF\sCFA/u)).toBeNull();
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Prix à confirmer$/u);
});

test("out of stock asks for no price; one said unavailable on the price list alone asks for its price again", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, POLO_M, { availability: "unavailable" });
    registered(BRANCH, POLO_S, { availability: "unavailable" });
    priceAt(BRANCH, POLO_S, { amount: 4_500, confirmedAt: later(-30) });
    registered(BRANCH, TCL, { availability: "available" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) }, { availability: "unavailable" });
  });
  expect(await screen.findByTestId("products-item-bpr_1_var_polo_m")).toBeTruthy();
  expect(heard("bpr_1_var_polo_m")).toMatch(/Neuf\. Stock épuisé$/u);
  expect(heard("bpr_2_var_polo_s")).toMatch(/Neuf\. Stock épuisé$/u);
  expect(heard("bpr_3_var_tcl_43")).toMatch(/Neuf\. Prix à confirmer\. En stock$/u);
});

test("a product saved changes its own line and leaves the others at their own time: a price past its end stays so (T1, T2)", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
    registered(BRANCH, POLO_M);
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: new Date(Date.parse(later(-24)) + 60_000).toISOString() });
  });
  expect(await screen.findByText(/^125\s000\sF\sCFA/u)).toBeTruthy();
  await settle(31_000);
  await settle(31_000);
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Prix à confirmer$/u);
  // The list can't be read again after the save.
  await fireEvent.press(screen.getByTestId("products-item-bpr_2_var_polo_m"));
  await pageReady();
  await type("price", "4500");
  const failed = () => refusal(500, "INTERNAL");
  reply(`GET ${PRODUCTS}`, ...Array.from({ length: 6 }, failed));
  await press("products-save");
  await settle();
  expect(heard("bpr_2_var_polo_m")).toContain(spokenAmount(4_500));
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Prix à confirmer$/u);
});

test("a receipt replayed after a later change doesn't undo it, nor its price nor its count", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { version: 3 });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) }, { version: 4 });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 6 });
  });
  await screen.findByTestId("products-item-bpr_1_var_tcl_43");
  const key = keys.branch(BRANCH, "products");
  const kept = () => queryClient.getQueryData<Fetched<OwnProducts>>(key)?.data.items[0];
  const held = kept();
  if (!held?.price || !held.stock) throw new Error("no price or no count read");
  const older = { ...held.price, version: 2 };
  await act(() => {
    applyProduct(queryClient, BRANCH, {
      ...held,
      price: older,
      stock: { ...held.stock, version: 0, onHand: 99 },
    } as OwnProduct);
  });
  expect(kept()).toMatchObject({ price: { version: 4 }, stock: { onHand: 6 } });
  await act(() => {
    applyProduct(queryClient, BRANCH, { ...held, version: 2, state: "paused" });
  });
  expect(kept()?.state).toBe("active");
});

test("a catalog photo is heard with its kind, in the line it's in (T71)", async () => {
  const image = {
    id: "img_tcl",
    kind: "representative" as const,
    alt_text: "Téléviseur allumé",
    sizes: [{ width: 320, url: "https://photos.example/tcl.webp" }],
  };
  await openAs(HOME, () => {
    registered(BRANCH, { ...TCL, image });
  });
  await screen.findByTestId("products-item-bpr_1_var_tcl_43");
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Téléviseur allumé\. Photo du catalogue, représentative$/u);
});

test("buyers see none of the shop's prices: no line gives one, nor asks for it", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
    world.hiddenPrices.set(BRANCH, "not_permitted");
  });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Wi-Fi · Neuf$/u);
});

test("a product taken away is gone from the list; when it was the only one, the shop sells nothing yet", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { state: "removed" });
  });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(items()).toEqual([]);
});

test("up to ten products there's nothing to look through them with; past ten, by the words of their names", async () => {
  await openAs(HOME, () => {
    for (let index = 0; index < 10; index += 1)
      registered(BRANCH, { ...TCL, id: `var_${String(index)}`, title: `Télé ${String(index)}` });
  });
  await screen.findByTestId("products-item-bpr_1_var_0");
  expect(screen.queryByTestId("products-find")).toBeNull();
  registered(BRANCH, HISENSE);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "products") });
  });
  await fireEvent.changeText(await screen.findByTestId("products-find"), "hisénse");
  expect(items()).toEqual(["products-item-bpr_11_var_hisense_43"]);
  await fireEvent.changeText(screen.getByTestId("products-find"), "ciment");
  expect(items()).toEqual([]);
  expect(screen.getByText(tp("products.noneMatch"))).toBeTruthy();
});

test("a role without a catalog task reads the list with no price, and changes nothing", async () => {
  staff("cashier", ["confirm_pickups"]);
  registered(BRANCH, TCL, { availability: "available" });
  priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
  signIn();
  await renderRouter(app, { initialUrl: HOME });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(heard("bpr_1_var_tcl_43")).toMatch(/Neuf\. En stock$/u);
  // Heard whole, and no button.
  expect(screen.getByTestId("products-item-bpr_1_var_tcl_43").props.accessibilityRole).toBeUndefined();
  expect(screen.queryByTestId("products-add")).toBeNull();
  // Typed by hand, the search and a product's page go back to Mes produits.
  for (const url of [SEARCH, pageOf(TCL), `${HOME}/gerer?id=bpr_1_var_tcl_43`]) {
    await act(() => {
      navigation.push(url);
    });
    expect(await screen.findByTestId("products")).toBeTruthy();
  }
  expect(sent("GET", sheetOf(TCL))).toEqual([]);
  expect(writesSent()).toEqual([]);
});

test("offline, Mes produits reads from the phone with the time of its last answer, and nothing can be sent", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
  });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("products-stale")).toBeTruthy();
  expect(screen.getByTestId("products-add").props.accessibilityState).toMatchObject({ disabled: true });
  await press("products-item-bpr_1_var_tcl_43");
  expect(await screen.findByTestId("products-page-stopped")).toBeTruthy();
  expect(screen.queryByTestId("products-save")).toBeNull();
});

test("only whitelisted fields reach the phone's storage; a price kept there has an age, and goes with the right to give one", async () => {
  await openAs(HOME, () => {
    const row = registered(BRANCH, TCL);
    (row as unknown as Record<string, unknown>).planted = "sentinel-registration-5c1e";
    row.variant.planted = "sentinel-variant-9d02";
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 6 });
  });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  const stored = savedCache();
  expect(stored).toContain(TCL.title);
  expect(stored).toContain('"price":{"version":1,"last":{"availability":"in_stock","amount":125000');
  expect(stored).toContain('"stock":{"version":1,"onHand":6,"reserved":0}');
  expect(stored).not.toContain("sentinel-");
  expect(isPersistedPriceKey(keys.branch(BRANCH, "products"))).toBe(true);

  // A clerk made cashier: the copy that holds prices goes, and is read again without them.
  const kept = () => queryClient.getQueryData(keys.branch(BRANCH, "products"));
  const access = (capabilities: string[]) => ({
    merchants: [{ id: "mer_1" }],
    branches: [{ branch: { id: BRANCH }, capabilities }],
  });
  await act(() => {
    purgeLostAccess(queryClient, access(CLERK));
  });
  expect(kept()).toBeTruthy();
  await act(() => {
    purgeLostAccess(queryClient, access(["confirm_pickups"]));
  });
  expect(kept()).toBeUndefined();
});

test("sign-out deletes the products an older app kept ticked", async () => {
  await AsyncStorage.setItem("mb.pro.selection.v1", "{}");
  await clearAccount();
  expect(await AsyncStorage.getItem("mb.pro.selection.v1")).toBeNull();
});

// « Quel produit vendez-vous ? »

test("the catalog comes page after page, by the words typed; a product sold already says so", async () => {
  fillCatalog();
  await openAs(SEARCH, () => {
    registered(BRANCH, TCL, { condition: "used" });
    registered(BRANCH, HISENSE, { state: "removed" });
  });
  await settle();
  expect(await screen.findByTestId(`products-item-${TCL.id}`)).toBeTruthy();
  expect(items()).toHaveLength(10);
  expect(within(screen.getByTestId(`products-item-${TCL.id}`)).getByText(tp("products.find.have"))).toBeTruthy();
  expect(heard(TCL.id)).toMatch(/Ce produit est déjà dans votre boutique$/u);
  expect(heard(HISENSE.id)).not.toContain(tp("products.find.have"));
  await press("products-more");
  await settle();
  expect(items()).toHaveLength(16);
  expect(screen.queryByTestId("products-more")).toBeNull();
  expect(sent("GET", "/v1/catalog/entries").at(-1)?.query).toBe("?kind=variant&limit=10&cursor=10");

  await fireEvent.changeText(screen.getByTestId("products-search-field"), "Hisense");
  await settle();
  expect(sent("GET", "/v1/catalog/entries").at(-1)?.query).toBe("?kind=variant&limit=10&q=Hisense");
  expect(items()).toEqual([`products-item-${HISENSE.id}`]);
});

test("nothing found says so, with the way to propose the product, its words carried in", async () => {
  const router = await openAs(SEARCH);
  await settle();
  await fireEvent.changeText(await screen.findByTestId("products-search-field"), "ciment");
  await settle();
  expect(await screen.findByTestId("products-search-empty")).toBeTruthy();
  await press("products-not-listed");
  expect(router.getPathname()).toBe(`${HOME}/proposer`);
  expect((await screen.findByTestId("propose-product")).props.value).toBe("ciment");
});

test("results that can't be read say that what's typed stays, and it does", async () => {
  await openAs(SEARCH);
  await settle();
  expect(await screen.findByTestId(`products-item-${TCL.id}`)).toBeTruthy();
  // The read for the new words and its two retries fail.
  const failed = () => refusal(500, "INTERNAL");
  reply("GET /v1/catalog/entries", failed(), failed(), failed());
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "Hisense");
  await settle();
  await settle(10_000);
  expect(within(screen.getByTestId("products-search-stopped")).getByText(tp("stopped.keptUnavailable"))).toBeTruthy();
  expect(screen.getByTestId("products-search-field").props.value).toBe("Hisense");
  await press("products-search-retry");
  await settle();
  expect(items()).toEqual([`products-item-${HISENSE.id}`]);
});

test("a next page that can't be read leaves those already there, with the way to try again", async () => {
  fillCatalog();
  await openAs(SEARCH);
  await settle();
  await screen.findByTestId("products-more");
  const failed = () => refusal(500, "INTERNAL");
  reply("GET /v1/catalog/entries", failed(), failed(), failed());
  await press("products-more");
  await settle(10_000);
  expect(items()).toHaveLength(10);
  await press("products-search-retry");
  await settle();
  expect(items()).toHaveLength(16);
});

// A product's own page: to add it

test("a product is added on its page in one save: its condition asked, its price and its count with it, then Mes produits says it", async () => {
  const router = await openAs(SEARCH);
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-item-${TCL.id}`));
  await pageReady();
  expect(router.getPathname()).toBe(`${HOME}/produit`);
  expect(screen.getByText(/^Écran 43 pouces · Smart TV · Wi-Fi/u)).toBeTruthy();
  // Two conditions, none chosen for the shop (cat §5.2); one filled button.
  expect([checked("products-condition-new"), checked("products-condition-used")]).toEqual([false, false]);
  expect(screen.getByRole("button", { name: tp("products.page.add") })).toBeTruthy();
  await type("price", "125000");
  await type("count", "6");
  await press("products-save");
  expect(screen.getByTestId("products-condition-error")).toHaveTextContent(tp("products.page.conditionError"));
  expect(writesSent()).toEqual([]);

  // What was typed stays for the condition chosen after it.
  await press("products-condition-new");
  expect([box("price"), box("count")]).toEqual(["125000", "6"]);
  expect(screen.getByText(tp("products.page.priceShown"))).toBeTruthy();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.key).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "new",
    expected_version: 0,
    price: { amount_xof: 125_000, expected_version: 0 },
    count: { counted_on_hand: 6, expected_version: 0 },
  });
  expect(screen.getByTestId("products-notice")).toHaveTextContent(`${TCL.title} est dans votre boutique.`);
  expect(heard("bpr_1_var_tcl_43")).toContain(`Neuf. ${spokenAmount(125_000)}. 6 en stock`);
});

test("sold in one condition only, a product asks nothing; its price and its count may be left out (cat §5.1)", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  expect(screen.getByTestId("products-page-only")).toHaveTextContent("Neuf");
  expect(screen.queryByTestId("products-condition-new")).toBeNull();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({ variant_id: POLO_M.id, condition: "new", expected_version: 0 });
});

test("a price or a count that can't be one is said at its box, and nothing is sent", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  await type("price", "0");
  await type("count", "douze");
  await press("products-save");
  expect(screen.getByText(tp("prices.errors.amount", { currency: "F\u00a0CFA" }))).toBeTruthy();
  expect(screen.getByText(tp("stock.errors.counted"))).toBeTruthy();
  expect(writesSent()).toEqual([]);
  // Typing again takes its own error away, not the other's.
  await type("count", "12");
  expect(screen.queryByText(tp("stock.errors.counted"))).toBeNull();
  await press("products-save");
  expect(writesSent()).toEqual([]);
  await type("price", "4 500");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toMatchObject({ price: { amount_xof: 4_500 }, count: { counted_on_hand: 12 } });
});

test("counted at none, there's no price to type, and the page says why; what was typed comes back with a count", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  await type("price", "4500");
  await type("count", "0");
  expect(screen.queryByTestId("products-price")).toBeNull();
  expect(screen.getByTestId("products-price-said")).toHaveTextContent(tp("products.page.priceOut"));
  await type("count", "3");
  expect(box("price")).toBe("4500");
  await type("count", "0");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: POLO_M.id,
    condition: "new",
    expected_version: 0,
    count: { counted_on_hand: 0, expected_version: 0 },
  });
  expect(heard("bpr_1_var_polo_m")).toMatch(/Stock épuisé$/u);
});

test("used, not comparable or stopped by Mon Bro: no price to type, and why in its place; the count stays", async () => {
  await openAs(pageOf(TCL));
  await pageReady();
  await type("price", "90000");
  await press("products-condition-used");
  expect(screen.queryByTestId("products-price")).toBeNull();
  expect(screen.getByTestId("products-price-said")).toHaveTextContent(tp("products.page.priceAsked"));
  await type("count", "2");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "used",
    expected_version: 0,
    count: { counted_on_hand: 2, expected_version: 0 },
  });

  for (const reason of ["not_exact", "stopped"] as const) {
    world.unpriced.set(POLO_M.id, reason);
    await act(() => {
      navigation.push(pageOf(POLO_M));
    });
    await pageReady();
    await settle();
    expect(screen.getByTestId("products-price-said")).toHaveTextContent(tp("products.page.priceNotShown"));
    await act(() => {
      navigation.dismissTo(HOME);
    });
  }
});

test("none of the shop's prices reaches buyers: the page says why, and asks for none", async () => {
  await openAs(pageOf(POLO_M), () => {
    world.hiddenPrices.set(BRANCH, "not_permitted");
  });
  await pageReady();
  expect(screen.queryByTestId("products-price")).toBeNull();
  expect(screen.getByTestId("products-price-said")).toHaveTextContent(
    "Cette boutique n’est pas encore autorisée à publier ses prix. Vous donnez votre prix à chaque demande.",
  );
});

// To change it

test("a product sold already opens as it stands; the same price saved again counts 24 hours more, a count unchanged isn't sent", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { version: 4, availability: "available" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-20) }, { version: 7 });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 1_200, free: 1_199, reserved: 1 });
  });
  await fireEvent.press(await screen.findByTestId("products-item-bpr_1_var_tcl_43"));
  await pageReady();
  expect(checked("products-condition-new")).toBe(true);
  expect([plain(box("price")), plain(box("count"))]).toEqual(["125 000", "1 200"]);
  expect(screen.getByText("Dont 1 déjà réservé.")).toBeTruthy();
  // Saving gives it 24 hours more, and the page says so before the press.
  expect(screen.getByText(/^Prix visible jusqu’à .*Enregistrer le montre encore 24 heures\.$/u)).toBeTruthy();
  // The same number typed another way isn't another count.
  await type("count", "1200");
  expect(screen.getByRole("button", { name: tp("products.page.save") })).toBeTruthy();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "new",
    expected_version: 4,
    price: { amount_xof: 125_000, expected_version: 7 },
  });
  expect(screen.getByTestId("products-notice")).toHaveTextContent(`${TCL.title} est à jour.`);
});

test("the price and the stock first, side by side; the photos and details a line until it's asked for, then its title is read (T51)", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
  });
  await pageReady();
  expect(screen.getByTestId("products-price")).toBeTruthy();
  expect(screen.getByTestId("products-count")).toBeTruthy();
  for (const id of ["products-own-photos", "products-details"]) expect(screen.queryByTestId(id)).toBeNull();
  const line = screen.getByTestId("products-told-open");
  expect(line.props).toMatchObject({ accessibilityRole: "button", accessibilityLabel: tp("products.page.told") });
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  await press("products-told-open");
  for (const id of ["products-own-photos", "products-details"]) expect(screen.getByTestId(id)).toBeTruthy();
  expect(screen.queryByTestId("products-told-open")).toBeNull();
  expect(focus.mock.calls.filter(([, event]) => event === "focus")).toHaveLength(1);
});

test("a price past its 24 hours is offered again, and says it's no longer shown; emptied, the one buyers see stays until its end", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-30) });
  });
  await pageReady();
  expect(plain(box("price"))).toBe("125 000");
  expect(screen.getByText(tp("products.page.priceAgain"))).toBeTruthy();
  world.prices.clear();
  priceAt(BRANCH, TCL, { amount: 130_000, confirmedAt: later(-1) }, { version: 2 });
  await act(() => {
    navigation.dismissTo(HOME);
  });
  await act(() => {
    navigation.push(pageOf(TCL, "new"));
  });
  await pageReady();
  await settle();
  await type("price", "");
  expect(screen.getByText(/^130\s000\sF\sCFA reste visible jusqu’à/u)).toBeTruthy();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({ variant_id: TCL.id, condition: "new", expected_version: 1 });
});

test("a price said unavailable on the price list isn't given again unseen: its box is empty, and says why", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL, { availability: "available" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) }, { availability: "unavailable" });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 8 });
  });
  await pageReady();
  expect(box("price")).toBe("");
  expect(screen.getByText(plain(tp("products.page.priceOff")))).toBeTruthy();
  await type("count", "7");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "new",
    expected_version: 1,
    count: { counted_on_hand: 7, expected_version: 1 },
  });
});

test("one taken away and added again finds its price as it was, and says so when the box is emptied", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL, { state: "removed" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
  });
  await pageReady();
  expect(screen.getByRole("button", { name: tp("products.page.add") })).toBeTruthy();
  expect(plain(box("price"))).toBe("125 000");
  await type("price", "");
  expect(screen.getByText(/^125\s000\sF\sCFA reste visible jusqu’à/u)).toBeTruthy();
});

test("a count nobody said was for sale is said so by saving it: offers wait for that word", async () => {
  await openAs(pageOf(TCL, "used"), () => {
    registered(BRANCH, TCL, { condition: "used" });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 5 }, "used");
  });
  await pageReady();
  expect(box("count")).toBe("5");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "used",
    expected_version: 1,
    availability: "available",
  });
});

test("a condition the catalog no longer lists takes nothing: the page says so, and it can be taken away", async () => {
  await openAs(pageOf(POLO_M, "used"), () => {
    registered(BRANCH, POLO_M, { condition: "used", availability: "available" });
  });
  await pageReady();
  expect(screen.getByTestId("products-page-state")).toHaveTextContent(tp("products.page.goneUsed"));
  for (const one of ["products-price", "products-count", "products-save"]) expect(screen.queryByTestId(one)).toBeNull();
  await press("products-manage");
  expect(await screen.findByTestId("products-action-remove")).toBeTruthy();
});

test("a price Mon Bro withdrew is said, and never typed again for the shop", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    priceAt(
      BRANCH,
      TCL,
      { amount: 125_000, confirmedAt: later(-1) },
      { withdrawal: { reason: "different_amount", withdrawn_at: later(-0.5) } },
    );
  });
  await pageReady();
  expect(box("price")).toBe("");
  expect(screen.getByText(tp("prices.withdrawn.different_amount"))).toBeTruthy();
});

test("a product said out of stock opens with none left, whatever was counted; counting some again brings its price back", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL, { availability: "unavailable" });
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 8 });
  });
  await pageReady();
  expect(box("count")).toBe("0");
  expect(screen.queryByTestId("products-price")).toBeNull();
  expect(screen.getByText(tp("products.page.priceOut"))).toBeTruthy();
  await type("count", "8");
  expect(plain(box("price"))).toBe("125 000");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toMatchObject({
    price: { amount_xof: 125_000, expected_version: 1 },
    count: { counted_on_hand: 8, expected_version: 1 },
  });
  expect(heard("bpr_1_var_tcl_43")).toContain(`${spokenAmount(125_000)}. 8 en stock`);
});

test("fewer than buyers reserved is said before it's sent, and can be sent (T23)", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 9, free: 4, reserved: 5 });
  });
  await pageReady();
  expect(screen.queryByTestId("products-count-check")).toBeNull();
  await type("count", "3");
  expect(screen.getByTestId("products-count-check")).toBeTruthy();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toMatchObject({ count: { counted_on_hand: 3, expected_version: 1 } });
});

test("a clerk gives the price and says whether there's any, never a count (FQ35)", async () => {
  staff("sales_clerk", CLERK);
  registered(BRANCH, TCL);
  signIn();
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  expect(screen.queryByTestId("products-count")).toBeNull();
  expect([checked("products-stands-available"), checked("products-stands-unavailable")]).toEqual([false, false]);
  await type("price", "125000");
  await press("products-stands-unavailable");
  expect(screen.getByText(tp("products.page.priceOut"))).toBeTruthy();
  await press("products-stands-available");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[0]?.body).toEqual({
    variant_id: TCL.id,
    condition: "new",
    expected_version: 1,
    price: { amount_xof: 125_000, expected_version: 0 },
    availability: "available",
  });
  // Said already, it isn't sent again.
  await fireEvent.press(screen.getByTestId("products-item-bpr_1_var_tcl_43"));
  await pageReady();
  await settle();
  expect(checked("products-stands-available")).toBe(true);
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(saves()[1]?.body).not.toHaveProperty("availability");
});

test("counted at none, a clerk can't say otherwise: the page says who can", async () => {
  staff("sales_clerk", CLERK);
  registered(BRANCH, TCL, { availability: "unavailable" });
  stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 0 });
  signIn();
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  expect(screen.getByTestId("products-count-said")).toHaveTextContent(plain(tp("products.page.countAsk")));
  expect(screen.queryByTestId("products-stands-available")).toBeNull();
  expect(screen.queryByTestId("products-price")).toBeNull();
});

test("« En stock » said by a clerk before the product is counted at none is never sent after", async () => {
  staff("sales_clerk", CLERK);
  registered(BRANCH, TCL, { availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  await press("products-stands-unavailable");
  await press("products-stands-available");
  // A manager counts none meanwhile.
  stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 0 });
  Object.assign(world.products.get(BRANCH)?.[0] ?? {}, { version: 2, availability: "unavailable" });
  await press("products-save");
  expect(await screen.findByText(plain(tp("products.page.changed")))).toBeTruthy();
  await settle();
  expect(screen.getByTestId("products-count-said")).toBeTruthy();
  await press("products-save");
  await settle();
  expect(saves().at(-1)?.body).not.toHaveProperty("availability", "available");
});

test("every unit reserved: a clerk is told buyers don't see the price, as the owner is", async () => {
  staff("sales_clerk", CLERK);
  registered(BRANCH, TCL, { availability: "available" });
  priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
  stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 5, free: 0, reserved: 5 });
  signIn();
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  expect(screen.getByText(plain(tp("prices.noUnit")))).toBeTruthy();
});

test("each condition has its own price and count: what was typed for one never goes with the other", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    registered(BRANCH, TCL, { condition: "used" });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 3 }, "used");
  });
  await pageReady();
  await type("count", "40");
  await press("products-condition-used");
  expect(box("count")).toBe("3");
  await press("products-condition-new");
  expect(box("count")).toBe("");
});

test("paused, or out of the catalog: nothing to type, what's so said, and the way to what can be done", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { state: "paused" });
    registered(BRANCH, POLO_S, { variant_status: "archived" });
    const polo = world.entries.find((one) => one.id === POLO_S.id);
    if (polo) polo.status = "archived";
  });
  await fireEvent.press(await screen.findByTestId("products-item-bpr_1_var_tcl_43"));
  await pageReady();
  expect(screen.getByTestId("products-page-state")).toHaveTextContent(plain(tp("products.page.paused")));
  for (const one of ["products-price", "products-count", "products-save", "products-plan"])
    expect(screen.queryByTestId(one)).toBeNull();
  expect(screen.getByText(tp("products.page.manageAgain"))).toBeTruthy();
  await press("products-manage");
  expect(await screen.findByTestId("products-change")).toBeTruthy();
  expect(screen.getByTestId("products-action-resume")).toBeTruthy();
  expect(screen.queryByTestId("products-action-pause")).toBeNull();

  await act(() => {
    navigation.dismissTo(HOME);
  });
  await fireEvent.press(await screen.findByTestId("products-item-bpr_2_var_polo_s"));
  await pageReady();
  await settle();
  expect(screen.getByTestId("products-page-state")).toHaveTextContent(tp("products.page.gone"));
  expect(screen.queryByTestId("products-save")).toBeNull();
  await press("products-manage");
  expect(await screen.findByTestId("products-action-remove")).toBeTruthy();
  expect(screen.queryByTestId("products-action-pause")).toBeNull();
});

test("a Plan d'offre starts from the page of a product on sale, for whoever may publish one", async () => {
  const router = await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
  });
  await pageReady();
  await press("products-plan");
  expect(router.getPathname()).toBe(`${HOME}/creer/pieces`);
  expect(router.getSearchParams()).toMatchObject({ produit: "bpr_1_var_tcl_43" });
});

test("a product the catalog doesn't have opens nothing: Mes produits instead", async () => {
  const router = await openAs(`${HOME}/produit?id=var_nothing`);
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(router.getPathname()).toBe(HOME);
});

// What a save can come to (T54, T20)

test("a product changed meanwhile is read again and says so; what was typed stays, and the next save sends the versions read then", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    priceAt(BRANCH, TCL, { amount: 125_000, confirmedAt: later(-1) });
  });
  await pageReady();
  await type("price", "119000");
  const [line] = world.prices.get(BRANCH) ?? [];
  if (line) Object.assign(line, { version: 6, amount_xof: 130_000 });
  await press("products-save");
  expect(await screen.findByText(plain(tp("products.page.changed")))).toBeTruthy();
  await settle();
  expect(box("price")).toBe("119000");
  // Beside what was typed, what it has become.
  expect(screen.getByText(/^Entre-temps, le prix est passé à 130\s000\sF\sCFA\.$/u)).toBeTruthy();
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
  const [first, second] = saves();
  expect(first?.body).toMatchObject({ price: { amount_xof: 119_000, expected_version: 1 } });
  expect(second?.body).toMatchObject({ price: { amount_xof: 119_000, expected_version: 6 } });
  expect(second?.key).not.toBe(first?.key);
});

test("units left while a count was being typed: the page says how many there are now, before it's sent again (T22)", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL, { availability: "available" });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 10 });
  });
  await pageReady();
  await type("count", "12");
  const [line] = world.stock.get(BRANCH) ?? [];
  if (line) Object.assign(line, { version: 9, counts: { ...line.counts, on_hand: 7, free: 7 } });
  await press("products-save");
  expect(await screen.findByText(plain(tp("products.page.changed")))).toBeTruthy();
  await settle();
  expect(box("count")).toBe("12");
  expect(screen.getByText(tp("products.page.countMoved", { n: "7" }))).toBeTruthy();
});

test("a product found by the search and sold already says so on its page; opened from Mes produits, it doesn't", async () => {
  await openAs(pageOf(TCL), () => {
    registered(BRANCH, TCL);
  });
  await pageReady();
  expect(screen.getByTestId("products-have")).toHaveTextContent("Ce produit est déjà dans votre boutique");
  expect(screen.getByTestId("products-save")).toHaveTextContent(tp("products.page.save"));
  // Sold new, it opens so; its other condition can still be added.
  expect(checked("products-condition-new")).toBe(true);
  await press("products-condition-used");
  expect(screen.queryByTestId("products-have")).toBeNull();
  expect(screen.getByTestId("products-save")).toHaveTextContent(tp("products.page.add"));
  // A product the shop doesn't sell yet says nothing of it, nor one opened from its own list.
  await act(() => {
    navigation.push(pageOf(HISENSE));
  });
  expect(await screen.findByText(HISENSE.title)).toBeTruthy();
  expect(screen.queryByTestId("products-have")).toBeNull();
  await act(() => {
    navigation.push(pageOf(TCL, "new"));
  });
  expect(await screen.findByText(TCL.title)).toBeTruthy();
  expect(screen.queryByTestId("products-have")).toBeNull();
});

test("a product's page leads to its stock's history, once it's counted and for whoever counts it (ADR-096)", async () => {
  const router = await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
  });
  await pageReady();
  expect(screen.queryByTestId("products-history")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 10 });
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  await press("products-history");
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/produits/article");
  await screen.unmount();
  queryClient.clear();
  staff("sales_clerk", CLERK);
  await renderRouter(app, { initialUrl: pageOf(TCL, "new") });
  await pageReady();
  expect(screen.queryByTestId("products-history")).toBeNull();
});

test.each([
  ["from Mes produits", pageOf(TCL, "new")],
  ["from the search for one to add", pageOf(TCL)],
])(
  "units taken out from its history, its page opened %s: back there, the count is what's left, the price typed stays, and a save sends the versions just read (T22, T54)",
  async (_from, url) => {
    await openAs(url, () => {
      const stocked = { ...TV, id: TCL.id, label: TCL.title };
      world.variants.push(stocked);
      registered(BRANCH, TCL);
      stockAt(BRANCH, stocked, { on_hand: 10 });
    });
    await pageReady();
    expect(box("count")).toBe("10");
    await type("price", "118000");
    await press("products-history");
    await fireEvent.press(await screen.findByTestId("stock-gap"));
    await fireEvent.changeText(await screen.findByTestId("stock-present"), "7");
    await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
    await press("stock-gap-save");
    expect(await screen.findByTestId("stock-history")).toBeTruthy();
    // « Compter le stock » is its page, as it was left.
    await press("stock-count");
    await pageReady();
    await settle();
    expect(box("count")).toBe("7");
    expect(box("price")).toBe("118000");
    await type("count", "6");
    // Typed once the shop had read what's left: nothing moved beside it.
    expect(screen.queryByText(tp("products.page.countMoved", { n: "7" }))).toBeNull();
    await press("products-save");
    await settle();
    expect(saves()).toHaveLength(1);
    expect(saves()[0]?.body).toMatchObject({
      price: { amount_xof: 118_000 },
      count: { counted_on_hand: 6, expected_version: 2 },
    });
    expect(await screen.findByTestId("products")).toBeTruthy();
  },
);

test("back from its history with no answer: what was typed stays, and the page is read again the next time it's in view", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 10 });
  });
  await pageReady();
  await type("count", "12");
  await press("products-history");
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const line = (world.stock.get(BRANCH) ?? [])[0];
  if (line) Object.assign(line, { version: 2, counts: { ...line.counts, on_hand: 7, free: 7 } });
  reply(`GET ${sheetOf(TCL)}`, ...Array.from({ length: 4 }, () => refusal(503, "UNAVAILABLE")));
  const away = async () => {
    await act(() => {
      navigation.back();
    });
    await settle(20_000);
  };
  await away();
  expect(box("count")).toBe("12");
  expect(screen.queryByText(tp("products.page.countMoved", { n: "7" }))).toBeNull();
  await press("products-history");
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await away();
  expect(box("count")).toBe("12");
  expect(screen.getByText(tp("products.page.countMoved", { n: "7" }))).toBeTruthy();
});

test("a paused product is counted from its history, whose count comes back there; one out of the catalog with none left has no history to open", async () => {
  const router = await openAs(pageOf(TCL), () => {
    registered(BRANCH, TCL, { state: "paused" });
    world.variants.push({ ...TV, id: TCL.id, label: TCL.title });
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 10 });
  });
  await pageReady();
  // Found by the search, paused: there already, and what's so.
  expect(screen.getByTestId("products-have")).toBeTruthy();
  expect(screen.getByTestId("products-page-state")).toHaveTextContent(plain(tp("products.page.paused")));
  expect(screen.queryByTestId("products-count")).toBeNull();
  await press("products-history");
  await fireEvent.press(await screen.findByTestId("stock-count"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "4");
  expect(router.getPathname()).toBe("/pro/produits/comptage");
  await press("stock-count-save");
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await screen.unmount();
  queryClient.clear();
  registered(BRANCH, POLO_S, { variant_status: "archived" });
  const polo = world.entries.find((one) => one.id === POLO_S.id);
  if (polo) polo.status = "archived";
  const line = stockAt(BRANCH, { ...POLO_S, label: POLO_S.title } as never, { on_hand: 0 });
  await renderRouter(app, { initialUrl: pageOf(POLO_S, "new") });
  await pageReady();
  expect(screen.queryByTestId("products-history")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  line.counts = { on_hand: 1, free: 1, reserved: 0, pooled: 0 };
  await renderRouter(app, { initialUrl: pageOf(POLO_S, "new") });
  await pageReady();
  expect(screen.getByTestId("products-history")).toBeTruthy();
});

test("sold new and used, found by the search: it's there already, and neither is chosen for the shop (cat §5.2)", async () => {
  await openAs(pageOf(TCL), () => {
    registered(BRANCH, TCL);
    registered(BRANCH, TCL, { condition: "used" });
  });
  await pageReady();
  expect(screen.getByTestId("products-have")).toBeTruthy();
  for (const one of ["new", "used"] as const) expect(checked(`products-condition-${one}`)).toBe(false);
  await press("products-condition-used");
  expect(screen.getByTestId("products-have")).toBeTruthy();
});

test("a count typed before its history was opened stands beside what's left now (T22)", async () => {
  await openAs(pageOf(TCL, "new"), () => {
    registered(BRANCH, TCL);
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 10 });
  });
  await pageReady();
  await type("count", "12");
  await press("products-history");
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const line = (world.stock.get(BRANCH) ?? [])[0];
  if (line) Object.assign(line, { version: 2, counts: { ...line.counts, on_hand: 7, free: 7 } });
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(box("count")).toBe("12");
  expect(screen.getByText(tp("products.page.countMoved", { n: "7" }))).toBeTruthy();
});

test("units promised and missing are said in Mes produits and on the product's page, before anything is typed (T23, ADR-096)", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 1, free: 0, reserved: 3, uncovered: 2 });
  });
  const [line] = await screen.findAllByTestId(/^products-item-/u);
  expect(line).toHaveTextContent(/À régler\s: il manque 2\sunités/u);
  await fireEvent.press(line as never);
  await pageReady();
  expect(screen.getByTestId("products-count-check")).toHaveTextContent(/2\sunités/u);
});

test("what's to settle is said beside what the product is, and only to whoever may count it (T20, T23)", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL, { state: "paused" });
    registered(BRANCH, HISENSE);
    stockAt(BRANCH, { ...TCL, label: TCL.title } as never, { on_hand: 1, free: 0, reserved: 3, uncovered: 2 });
    stockAt(BRANCH, { ...HISENSE, label: HISENSE.title } as never, { on_hand: 0, free: 0, reserved: 1, uncovered: 1 });
  });
  const texts = async () =>
    (await screen.findAllByTestId(/^products-item-/u)).map((one) => String(one.props.accessibilityLabel)).join(" | ");
  const counting = await texts();
  expect(counting).toMatch(/En pause\. À régler\s: il manque 2\sunités/u);
  expect(counting).toMatch(/Stock épuisé\. À régler\s: il manque 1\sunité/u);
  await screen.unmount();
  queryClient.clear();
  staff("sales_clerk", CLERK);
  await renderRouter(app, { initialUrl: HOME });
  const selling = await texts();
  expect(selling).not.toMatch(/À régler/u);
  expect(selling).toMatch(/En pause/u);
  expect(selling).toMatch(/Stock épuisé/u);
});

test("an answer that comes once the page is left takes nobody away from another product's page", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  const slow = held("answer");
  reply(`POST ${SAVES}`, slow.reply);
  await press("products-save");
  await act(() => {
    navigation.dismissTo(HOME);
  });
  await act(() => {
    navigation.push(pageOf(POLO_S));
  });
  await pageReady();
  await settle();
  await type("price", "3900");
  await act(slow.release);
  await settle();
  expect(screen.getByTestId("products-page-title")).toHaveTextContent(POLO_S.title);
  expect(box("price")).toBe("3900");
});

test("the connection lost with something typed keeps it, and nothing can be sent until it's back (T52)", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  await type("price", "4500");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(box("price")).toBe("4500");
  expect(screen.getByTestId("products-save").props.accessibilityState).toMatchObject({ disabled: true });
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(box("price")).toBe("4500");
  await press("products-save");
  expect(await screen.findByTestId("products")).toBeTruthy();
});

test("a save whose answer was lost goes again as it was, under the same key; changed, it's another one", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  await type("price", "4500");
  reply(`POST ${SAVES}`, lostAfterDone, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save");
  expect(await screen.findByTestId("products-save-stopped")).toBeTruthy();
  // Nothing says it was done.
  expect(screen.queryByTestId("products-notice")).toBeNull();
  await press("products-save-retry");
  await settle();
  const [first, second] = saves();
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
  await type("price", "4600");
  await press("products-save");
  await settle();
  expect(saves()[2]?.key).not.toBe(first?.key);
});

test("too many tries say the server's wait and keep the key; a right lost says so, and the shops are read again", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  reply(
    `POST ${SAVES}`,
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }),
    refusal(403, "FORBIDDEN"),
    refusal(422, "INVALID_REQUEST", { param: "price" }),
  );
  await press("products-save");
  expect(await screen.findByText(/^Trop d’essais\. Réessayez dans/u)).toBeTruthy();
  const reads = sent("GET", "/v1/me/pro").length;
  await press("products-save");
  expect(await screen.findByText(tp("products.errors.forbidden"))).toBeTruthy();
  expect(saves()[1]?.key).toBe(saves()[0]?.key);
  await settle();
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(reads);
  await press("products-save");
  expect(await screen.findByText(tp("products.errors.invalid"))).toBeTruthy();
  expect(saves()[2]?.key).not.toBe(saves()[1]?.key);
});

test("two presses before the page redraws send one save", async () => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  const slow = held();
  reply(`POST ${SAVES}`, slow.reply);
  await press("products-save");
  await press("products-save");
  expect(saves()).toHaveLength(1);
  await slow.release();
  expect(await screen.findByTestId("products")).toBeTruthy();
});

test.each([
  [
    "another branch",
    (product: { branch: { id: string } }) => ({ ...product, branch: { ...product.branch, id: "brn_x" } }),
  ],
  [
    "another product",
    (product: { variant: { id: string } }) => ({ ...product, variant: { ...product.variant, id: "v" } }),
  ],
  ["another condition", (product: object) => ({ ...product, condition: "used" })],
])("a save answered about %s is taken as no answer", async (_, wrong) => {
  await openAs(pageOf(POLO_M));
  await pageReady();
  reply(`POST ${SAVES}`, (next: () => Response) =>
    next()
      .json()
      .then((body: { product: never }) => Response.json({ ...body, product: wrong(body.product) }, { status: 201 })),
  );
  await press("products-save");
  expect(await screen.findByTestId("products-save-stopped")).toBeTruthy();
});

test("a page read about another branch is taken as no answer", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  const wrong = (next: () => Response) =>
    next()
      .json()
      .then((body: { branch: object }) => Response.json({ ...body, branch: { ...body.branch, id: "brn_x" } }));
  reply(`GET ${sheetOf(POLO_M)}`, wrong, wrong, wrong);
  await renderRouter(app, { initialUrl: pageOf(POLO_M) });
  await settle(10_000);
  expect(await screen.findByTestId("products-page-stopped")).toBeTruthy();
  expect(screen.queryByTestId("products-save")).toBeNull();
});

test("another branch chosen closes the page: what was typed was for the first one (T20)", async () => {
  await openAs(pageOf(POLO_M), undefined, [gounghin, pissy]);
  await pageReady();
  await type("price", "4500");
  await act(() => {
    navigation.push("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  if (screen.queryByTestId("switch-open")) await press("switch-open");
  await settle();
  // Back in the tab, the page left there has closed.
  await press("tab-produits");
  await settle();
  expect(screen).toHavePathname(HOME);
  await act(() => {
    navigation.push(pageOf(POLO_M));
  });
  await pageReady();
  await settle();
  expect(box("price")).toBe("");
  expect(proBranch()).toBe("Pissy");
});

// Pause, resume, take away (F10)

test("a pause says what stops and what goes on before it's sent, asks for the choice, then says it's done", async () => {
  await openAs(`${HOME}/gerer?id=bpr_1_var_tcl_43`, () => {
    registered(BRANCH, TCL, { version: 2 });
  });
  expect(await screen.findByTestId("products-chosen")).toHaveTextContent(`${TCL.title} · Neuf`);
  // Nothing is chosen for the person, and nothing said of what a choice does until it is.
  expect(screen.queryByTestId("products-change-effect")).toBeNull();
  expect(screen.getByText(tp("products.change.go.none"))).toBeTruthy();
  await press("products-change-go");
  expect(screen.getByTestId("products-action-error")).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await press("products-action-pause");
  expect(screen.getByTestId("products-change-effect")).toHaveTextContent(tp("products.change.effect.pause"));
  await press("products-change-go");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(sent("POST", CHANGES)[0]?.body).toEqual({
    changes: [{ action: "pause", registration_id: "bpr_1_var_tcl_43", expected_version: 2 }],
    confirmed: true,
  });
  expect(screen.getByTestId("products-notice")).toHaveTextContent(`${TCL.title} est en pause.`);
  expect(heard("bpr_1_var_tcl_43")).toMatch(/En pause$/u);
});

test("a product taken away from its page leaves the list, which says so", async () => {
  await openAs(HOME, () => {
    registered(BRANCH, TCL);
  });
  await fireEvent.press(await screen.findByTestId("products-item-bpr_1_var_tcl_43"));
  await pageReady();
  await press("products-manage");
  await fireEvent.press(await screen.findByTestId("products-action-remove"));
  await press("products-change-go");
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(screen.getByTestId("products-notice")).toHaveTextContent(`${TCL.title} n’est plus dans votre boutique.`);
});

test("« Reprendre » promises demands only for a product that isn't unavailable (T65)", () => {
  expect(tp("products.change.effect.resume")).toContain("sauf s’il est indisponible");
});

test("a product changed elsewhere since it was read is said, and the list is read again", async () => {
  await openAs(`${HOME}/gerer?id=bpr_1_var_tcl_43`, () => {
    registered(BRANCH, TCL);
  });
  await screen.findByTestId("products-chosen");
  for (const row of world.products.get(BRANCH) ?? []) row.version = 5;
  await press("products-action-remove");
  const reads = sent("GET", PRODUCTS).length;
  await press("products-change-go");
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(screen.getByTestId("products-notice")).toHaveTextContent(plain(tp("products.change.conflict")));
  expect(sent("GET", PRODUCTS).length).toBeGreaterThan(reads);
  expect(items()).toHaveLength(1);
});

test("a pause whose answer was lost is sent again as it was, under the same key, even once the list shows it done", async () => {
  await openAs(`${HOME}/gerer?id=bpr_1_var_tcl_43`, () => {
    registered(BRANCH, TCL);
  });
  await fireEvent.press(await screen.findByTestId("products-action-pause"));
  reply(`POST ${CHANGES}`, lostAfterDone);
  await press("products-change-go");
  expect(await screen.findByTestId("products-change-stopped")).toBeTruthy();
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "products") });
  });
  await press("products-change-retry");
  await settle();
  const [first, second] = sent("POST", CHANGES);
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
});
