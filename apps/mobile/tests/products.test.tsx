// M07 · Mes produits as a person uses it (docs/plans/stage-2-app-mes-produits.md), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - nothing is registered without "Enregistrer mes produits", and a shop type preselects nothing
//   (cat §5.2, T65);
// - the selection is kept on the phone for its branch, across pages and a restart (T52); a retry
//   after a lost answer reuses its key and body (T54), a changed selection gets a new key; a row is
//   said registered only once the server says so;
// - a rejected row never reads as registered, and stays in the selection (cat §12.1);
// - F06's availability is « Disponibilité à préciser » unless said, and goes with the registration (cat §5.1); F05's
//   "Marque" lists the brands the search's other filters leave, and its page line counts the pages;
// - each change says what it does once chosen, before it's sent; a version conflict is said; an
//   availability shows only as the server answers it;
// - a short list has no filter, a long one has one (docs/plans/simple-products.md);
// - a role without a catalog task reads the list and changes nothing (T20, FQ41);
// - only the registrations' whitelisted fields reach the phone's storage; sign-out deletes the
//   selection.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router as navigation } from "expo-router";
import { AccessibilityInfo } from "react-native";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { pagesOf } from "../src/api/products.ts";
import { forgetSelections, restoreSelections, selectionAt } from "../src/pro/selection.ts";
import { clearAccount, PRO_SELECTION } from "../src/session/storage.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  HISENSE,
  installFakeApi,
  POLO_M,
  POLO_S,
  registered,
  removeFakeApi,
  refusal,
  reply,
  sent,
  session,
  TCL,
  world,
  fillCatalog,
} from "./fake-api.ts";
import { proBranch, proMode } from "./header.ts";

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
  forgetSelections();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const PRODUCTS = `/v1/branches/${BRANCH}/products`;
const CHANGES = `/v1/branches/${BRANCH}/product-changes`;

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin. */
async function openAs(url: string) {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  return renderRouter(app, { initialUrl: url });
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

/** The writes that change the branch's products: M07's guided search opens a session of its own
 * since Stage 2A (refused here, where the fake's guidance is off), which registers nothing, and
 * tests/pro-guide.test.tsx checks its writes. */
const writesSent = () =>
  world.calls.filter(
    (call) =>
      call.method !== "GET" &&
      !(call.method === "POST" && /^\/v1\/branches\/[^/]+\/product-guidance$/u.test(call.path)),
  );

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

/** Ticks a search result, chooses its condition on F06 and comes back to F05. */
async function choose(id: string, condition?: "new" | "used") {
  await fireEvent.press(await screen.findByTestId(`products-sell-${id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  if (condition) await fireEvent.press(await screen.findByTestId(`products-condition-${condition}`));
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
}

test("Boutique opens Mes produits; with nothing registered, F03; Ajouter des produits opens the shop types, which register nothing", async () => {
  const router = await openAs("/pro/boutique");
  await fireEvent.press(await screen.findByTestId("verification-products"));
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits");
  expect(screen.getByText(tp("products.emptyTitle"))).toBeTruthy();
  // The branch and the person's role there, once, in the header.
  expect(proBranch()).toBe("Gounghin");
  expect(proMode()).toBe("Espace Pro · Propriétaire");
  expect(screen.queryByText("Maison Awa · Gounghin")).toBeNull();

  await fireEvent.press(screen.getByTestId("products-add"));
  expect(await screen.findByTestId("products-types")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("products-type-sht_electronique"));
  expect(screen.getByTestId("products-type-sht_electronique").props.accessibilityState).toMatchObject({
    checked: true,
  });
  await fireEvent.press(screen.getByTestId("products-types-go"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  await settle();
  // One shop type: the search shows what it browses, variants only, and nothing is ticked.
  const [search] = sent("GET", "/v1/catalog/entries");
  expect(search?.query).toBe("?kind=variant&limit=10&shop_type_id=sht_electronique");
  expect(await screen.findByTestId(`products-result-${TCL.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`products-result-${POLO_M.id}`)).toBeNull();
  expect(screen.getByTestId(`products-sell-${TCL.id}`).props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("products-selected").props.children).toBe("0 produit sélectionné");
  expect(writesSent()).toEqual([]);
});

test("a product chosen with its condition is kept, and nothing is registered before Enregistrer mes produits; then F09 with the server's answer", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  // A product sold in two conditions has none chosen: F06 asks.
  await fireEvent.press(await screen.findByTestId(`products-sell-${TCL.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  // F06's "Variante exacte": the title, then the exact line under it.
  expect(screen.getByText("Écran 43 pouces · Smart TV · Wi-Fi")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(screen.getByTestId("products-condition-error")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-condition-new"));
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  // A product sold in one condition only has it chosen already.
  await choose(POLO_M.id);
  expect(screen.getByTestId("products-selected").props.children).toBe("2 produits sélectionnés");
  expect(selectionAt(BRANCH).items.map((one) => [one.card.id, one.condition])).toEqual([
    [TCL.id, "new"],
    [POLO_M.id, "new"],
  ]);

  await fireEvent.press(screen.getByTestId("products-review"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  expect(screen.getByText("2 produits à enregistrer")).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const [registration] = sent("POST", PRODUCTS);
  expect(sent("POST", PRODUCTS)).toHaveLength(1);
  expect(registration?.body).toEqual({
    selections: [
      { variant_id: TCL.id, condition: "new" },
      { variant_id: POLO_M.id, condition: "new" },
    ],
    confirmed: true,
  });
  expect(registration?.key).toBeTruthy();
  expect(screen.getByText(tp("products.done.title"))).toBeTruthy();
  expect(screen.getByText("2 produits actifs dans cette boutique")).toBeTruthy();
  // Every one registered: the title says so, and no row repeats it.
  expect(screen.queryByTestId(/^products-row-.*-outcome$/u)).toBeNull();
  // The settled rows leave the selection.
  expect(selectionAt(BRANCH).items).toEqual([]);
  expect(selectionAt(BRANCH).inFlight).toBeNull();

  await fireEvent.press(screen.getByTestId("products-see"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(screen.getByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(screen.getByText("43 pouces · Smart TV · Wi-Fi · Neuf")).toBeTruthy();
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toBe(
    "Disponibilité de TCL 43″ Smart TV Wi-Fi, 43 pouces · Smart TV · Wi-Fi, Neuf, Disponibilité à préciser",
  );
});

test("F06 says Inconnue unless told; the availability chosen is kept, shown on F07 and sent with the registration (cat §5.1)", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-sell-${TCL.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  const checked = (value: string) =>
    (screen.getByTestId(`products-variant-availability-${value}`).props.accessibilityState as { checked: boolean })
      .checked;
  expect([checked("available"), checked("unknown"), checked("unavailable")]).toEqual([false, true, false]);
  await fireEvent.press(screen.getByTestId("products-condition-new"));
  await fireEvent.press(screen.getByTestId("products-variant-availability-available"));
  expect([checked("available"), checked("unknown")]).toEqual([true, false]);
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId(`products-sell-${POLO_M.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-variant-availability-unavailable"));
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  expect(selectionAt(BRANCH).items.map((one) => [one.card.id, one.availability])).toEqual([
    [TCL.id, "available"],
    [POLO_M.id, "unavailable"],
  ]);

  await fireEvent.press(screen.getByTestId("products-review"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  expect(screen.getByText("Disponible")).toBeTruthy();
  expect(screen.getByText("Indisponible")).toBeTruthy();
  expect(writesSent()).toEqual([]);
  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  expect(sent("POST", PRODUCTS)[0]?.body).toEqual({
    selections: [
      { variant_id: TCL.id, condition: "new", availability: "available" },
      { variant_id: POLO_M.id, condition: "new", availability: "unavailable" },
    ],
    confirmed: true,
  });
  await fireEvent.press(screen.getByTestId("products-see"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toMatch(/Disponible$/u);
});

test("a condition already in Mes produits has nothing to confirm (R06): the rows say which, its availability gives way to the notice and the way to Mes produits; the other condition brings F06's back", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/produits/recherche" });
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-sell-${TCL.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  const row = (condition: "new" | "used") => screen.getByTestId(`products-condition-${condition}`).props;
  expect(row("new").accessibilityLabel).toBe("Neuf · Déjà dans Mes produits");
  expect(row("used").accessibilityLabel).toBe("D’occasion");
  // Nothing chosen yet: F06's availability, and a confirmation that asks for the condition.
  expect(screen.queryByTestId("products-variant-held")).toBeNull();
  expect(screen.getByTestId("products-variant-availability-unknown")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("products-condition-new"));
  expect(screen.getByTestId("products-variant-held")).toHaveTextContent(tp("products.variant.availabilityHeld"));
  expect(screen.queryByTestId("products-variant-availability-unknown")).toBeNull();
  expect(screen.getByTestId("products-variant-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("products-condition-used"));
  expect(screen.queryByTestId("products-variant-held")).toBeNull();
  expect(screen.getByTestId("products-variant-availability-unknown")).toBeTruthy();
  expect(screen.getByTestId("products-variant-confirm").props.accessibilityState).toMatchObject({ disabled: false });

  await fireEvent.press(screen.getByTestId("products-condition-new"));
  await fireEvent.press(screen.getByTestId("products-variant-products"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits");
  expect(selectionAt(BRANCH).items).toEqual([]);
});

test("a selection registered meanwhile (another phone): F07 shows the availability the branch holds, and the registration says none", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  await fireEvent.press(screen.getByTestId("products-review"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  expect(screen.getByText("Disponible")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  expect(sent("POST", PRODUCTS)[0]?.body).toEqual({
    selections: [{ variant_id: TCL.id, condition: "new" }],
    confirmed: true,
  });
  expect(screen.getByText(tp("products.done.unchanged"))).toBeTruthy();
});

test("a selection kept before F06 asked for availability reads Inconnue, and its registration in flight keeps its key", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  const note = JSON.parse((await AsyncStorage.getItem(PRO_SELECTION)) ?? "null") as {
    branches: Record<string, { items: Record<string, unknown>[] }>;
  };
  const [row] = note.branches[BRANCH]?.items ?? [];
  expect(row?.availability).toBe("unknown");
  // As slice 3a wrote it: no availability, and a registration in flight with its body.
  const body = JSON.stringify([{ variant_id: TCL.id, condition: "new" }]);
  const inFlight = { key: "key-from-3a", body, triedAt: "2026-12-02T09:05:00.000Z" };
  const older = {
    ...note,
    branches: { [BRANCH]: { items: [{ ...row, availability: undefined, extra: "x" }], types: [], inFlight } },
  };
  await AsyncStorage.setItem(PRO_SELECTION, JSON.stringify(older));
  forgetSelections();
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).items.map((one) => one.availability)).toEqual(["unknown"]);
  expect(selectionAt(BRANCH).inFlight).toEqual(inFlight);
  // Only the card's own fields come back from the note.
  expect(Object.keys(selectionAt(BRANCH).items[0]?.card ?? {}).sort()).toEqual(["attributes", "id", "title"]);
  await act(() => {
    navigation.replace("/pro/boutique/produits/verifier");
  });
  // The same body as in flight: F08, and its retry under the same key.
  await fireEvent.press(await screen.findByTestId("products-retry"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const [first] = sent("POST", PRODUCTS);
  expect(first?.key).toBe("key-from-3a");
  expect(first?.body).toEqual({ selections: [{ variant_id: TCL.id, condition: "new" }], confirmed: true });
  // An availability the app never wrote isn't trusted: that product is left out.
  await AsyncStorage.setItem(
    PRO_SELECTION,
    JSON.stringify({
      ...older,
      branches: { [BRANCH]: { items: [{ ...row, availability: "in_stock" }], types: [], inFlight: null } },
    }),
  );
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).items).toEqual([]);
});

test("an availability changed after a lost answer is another registration, with a new key", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  await act(() => {
    navigation.push({ pathname: "/pro/boutique/produits/variante", params: { id: TCL.id } });
  });
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-variant-availability-available"));
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const [first, second] = sent("POST", PRODUCTS);
  expect(second?.key).not.toBe(first?.key);
  expect(second?.body).toEqual({
    selections: [{ variant_id: TCL.id, condition: "new", availability: "available" }],
    confirmed: true,
  });
});

const brandCalls = () =>
  world.calls.filter((call) => call.path === "/v1/catalog/brands").map((call) => new URLSearchParams(call.query));
const lastSearch = () =>
  new URLSearchParams(world.calls.filter((call) => call.path === "/v1/catalog/entries").at(-1)?.query);
const brandLabels = () =>
  screen.getAllByTestId(/^products-brand-brand-\d+$/u).map((row) => row.props.accessibilityLabel as string);

test("F05's Marque lists the brands the other filters leave, read when it opens, and the search sends the one chosen; the page line counts the pages", async () => {
  // Twelve televisions of one more brand: two pages of ten. One spells a brand in capitals, one
  // names a brand too long for the search's filter.
  for (let index = 0; index < 12; index += 1)
    world.entries.push({
      ...TCL,
      id: `var_sony_${String(index)}`,
      title: `Sony 50″ Smart TV ${String(index)}`,
      brand: index === 0 ? "SONY" : "Sony",
    });
  world.entries.push({ ...TCL, id: "var_long", title: "Écran long", brand: "B".repeat(61) });
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  expect(screen.getByTestId("products-page").props.children).toBe("Page 1 sur 2");
  // Nothing asks for the brands before "Marque" opens.
  expect(brandCalls()).toEqual([]);
  await fireEvent.press(screen.getByTestId("products-next"));
  await settle();
  expect(screen.getByTestId("products-page").props.children).toBe("Page 2 sur 2");

  await fireEvent.press(screen.getByTestId("products-brand"));
  await settle();
  expect(screen.getByTestId("products-brand-all").props.accessibilityState).toMatchObject({ checked: true });
  expect(brandLabels()).toEqual(["Hisense", "SONY", "TCL"]);
  // Brands are read with the search's words and filters, never its brand.
  expect(brandCalls().map((query) => query.get("brand"))).toEqual([null]);
  await fireEvent.press(screen.getByTestId("products-brand-brand-2"));
  await settle();
  expect(lastSearch().get("brand")).toBe("TCL");
  // A new filter starts again from the first page, with its own count.
  // One page left: no page line, and the brand stays to be changed.
  expect(screen.queryByTestId("products-page")).toBeNull();
  expect(screen.getByTestId("products-brand").props.accessibilityLabel).toBe("Marque, TCL");
  expect(screen.getByTestId(`products-result-${TCL.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`products-result-${HISENSE.id}`)).toBeNull();

  // Words that leave no TCL: the brands are read again for them, TCL is dropped, and the search
  // finds Hisense instead of saying nothing matches.
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "Hisense");
  await settle();
  await settle();
  expect(brandCalls().at(-1)?.get("q")).toBe("Hisense");
  expect(await screen.findByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
  expect(screen.queryByTestId("products-search-none")).toBeNull();
  expect(lastSearch().get("brand")).toBeNull();
  expect(lastSearch().get("q")).toBe("Hisense");
  // One product found and no brand kept: nothing to narrow.
  expect(screen.queryByTestId("products-brand")).toBeNull();

  // Back to no words: page 1 again, not the page reached before.
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "");
  await settle();
  expect(screen.getByTestId("products-page").props.children).toBe("Page 1 sur 2");
});

test("results that can't be read say that what's typed stays, and it does", async () => {
  fillCatalog();
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  expect(await screen.findByTestId(`products-result-${TCL.id}`)).toBeTruthy();
  // The read for the new words and its two retries fail.
  const failed = () => refusal(500, "INTERNAL");
  reply("GET /v1/catalog/entries", failed(), failed(), failed());
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "Hisense");
  await settle();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(within(screen.getByTestId("products-search-stopped")).getByText(tp("stopped.keptUnavailable"))).toBeTruthy();
  expect(screen.getByTestId("products-search-field").props.value).toBe("Hisense");
});

test("a brand list that can't be read says so under the open field, with Réessayer; offline, it says so too", async () => {
  // The first read and its two retries fail.
  const failed = () => refusal(500, "INTERNAL");
  reply("GET /v1/catalog/brands", failed(), failed(), failed());
  fillCatalog();
  const wait = () =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-brand"));
  expect(screen.getByTestId("products-brand-note").props.children).toBe(tp("loading"));
  expect(screen.getByTestId("products-brand-note").props.accessibilityLiveRegion).toBe("polite");
  // No lone "Toutes" to choose from while there's no list.
  expect(screen.queryByTestId("products-brand-options")).toBeNull();
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await wait();
  expect(screen.getByTestId("products-brand-note").props.children).toBe(tp("products.search.brandsFailed"));
  // Said to a screen reader as it appears, once.
  expect(said.mock.calls).toEqual([[tp("products.search.brandsFailed")]]);
  expect(screen.queryByTestId("products-brand-options")).toBeNull();
  // The search itself still works, with "Toutes".
  expect(screen.getByTestId(`products-result-${TCL.id}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-brand-retry"));
  await wait();
  expect(screen.queryByTestId("products-brand-note")).toBeNull();
  expect(screen.getByTestId("products-brand-all").props.accessibilityState).toMatchObject({ checked: true });
  expect(brandLabels()).toEqual(["Hisense", "Sony", "TCL"]);

  // Offline, with words not read yet: the field says so, not "Chargement…".
  await fireEvent.press(screen.getByTestId("products-brand"));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "Polo");
  await settle();
  await fireEvent.press(screen.getByTestId("products-brand"));
  expect(screen.getByTestId("products-brand-note").props.children).toBe(tp("stopped.offlineBody"));
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("the page count never reads under the page reached, nor under one more while there's a next page", () => {
  expect(pagesOf(14, 1, true)).toBe(2);
  expect(pagesOf(0, 1, false)).toBe(1);
  expect(pagesOf(8, 1, true)).toBe(2);
  expect(pagesOf(8, 3, false)).toBe(3);
  expect(pagesOf(31, 2, true)).toBe(4);
});

test("a lost answer keeps the selection and its key: F08 says what the server confirmed, and the retry sends the same body under the same key", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, lostAfterDone);
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  // The server did it, and a fresh list says so: that row reads confirmed.
  expect(await screen.findByText(tp("products.resume.received"))).toBeTruthy();
  expect(selectionAt(BRANCH).inFlight?.key).toBe(sent("POST", PRODUCTS)[0]?.key);

  await fireEvent.press(screen.getByTestId("products-retry"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const [first, second] = sent("POST", PRODUCTS);
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
  expect(world.products.get(BRANCH)).toHaveLength(1);
  // The server replays its first answer for the same key: registered, not "already there".
  expect(screen.getByText(tp("products.done.title"))).toBeTruthy();
  expect(screen.queryByText(tp("products.done.unchanged"))).toBeNull();
});

test("too many tries after a lost answer judge nothing: the registration stays in flight under its key, the wait said", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, lostAfterDone, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  const triedAt = selectionAt(BRANCH).inFlight?.triedAt;
  await fireEvent.press(screen.getByTestId("products-retry"));
  await settle();
  // Still F08, with the server's wait: the lost try may have registered, its key and time kept.
  expect(screen.getByTestId("products-resume")).toBeTruthy();
  expect(screen.getByTestId("products-resume-refusal").props.children).toBe(
    tp("products.review.rateLimited", { time: "00:30" }),
  );
  expect(selectionAt(BRANCH).inFlight).toMatchObject({ key: sent("POST", PRODUCTS)[0]?.key, triedAt });

  await fireEvent.press(screen.getByTestId("products-retry"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const keysSent = sent("POST", PRODUCTS).map((one) => one.key);
  expect(keysSent).toEqual([keysSent[0], keysSent[0], keysSent[0]]);
  expect(world.products.get(BRANCH)).toHaveLength(1);
  // The server replays its first answer for the same key: registered, not "already there".
  expect(screen.getByText(tp("products.done.title"))).toBeTruthy();
  expect(screen.queryByText(tp("products.done.unchanged"))).toBeNull();
});

test("a first registration refused for too many tries keeps nothing in flight: the wait said, the next send another command", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, refusal(429, "RATE_LIMITED", {}));
  await fireEvent.press(await screen.findByTestId("products-send"));
  await settle();
  expect(screen.getByTestId("products-review-refusal").props.children).toBe(tp("products.review.rateLimitedLater"));
  expect(screen.queryByTestId("products-resume")).toBeNull();
  expect(selectionAt(BRANCH).inFlight).toBeNull();
  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const [first, second] = sent("POST", PRODUCTS);
  expect(second?.key).not.toBe(first?.key);
  expect(world.products.get(BRANCH)).toHaveLength(1);
});

test("a registration in flight keeps its key across a restart, and the retry sends it", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  const key = sent("POST", PRODUCTS)[0]?.key;
  // The app starts again in the same session.
  forgetSelections();
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).inFlight?.key).toBe(key);
  await act(() => {
    navigation.replace("/pro/boutique/produits/verifier");
  });
  await fireEvent.press(await screen.findByTestId("products-retry"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  expect(sent("POST", PRODUCTS)[1]?.key).toBe(key);
});

test("a receipt replayed after a later change doesn't undo it in Mes produits", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, lostAfterDone);
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  // Paused meanwhile, from another phone (version 2), and read by this one.
  const row = world.products.get(BRANCH)?.[0];
  if (row) Object.assign(row, { state: "paused", version: 2 });
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["branch", BRANCH, "products"] });
  });
  await settle();
  await fireEvent.press(await screen.findByTestId("products-retry"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  // The replayed answer holds version 1, active: the list keeps version 2, paused.
  expect(screen.queryByText("1 produit actif dans cette boutique")).toBeNull();
  await fireEvent.press(screen.getByTestId("products-see"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(screen.getByTestId("products-said-bpr_1_var_tcl_43")).toHaveTextContent(tp("products.state.paused"));
});

test("a row whose answer didn't come never reads as registered", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  expect(screen.getByText(tp("products.resume.notReceived"))).toBeTruthy();
  expect(screen.queryByText(tp("products.resume.received"))).toBeNull();
  expect(screen.getByText(tp("products.resume.waitingOne"))).toBeTruthy();
});

test("a selection changed after a failure is another registration, with a new key", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  const first = sent("POST", PRODUCTS)[0];

  // Back to the search, where another product joins the selection.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  await choose(HISENSE.id, "used");
  await fireEvent.press(screen.getByTestId("products-review"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  const second = sent("POST", PRODUCTS)[1];
  expect(second?.key).not.toBe(first?.key);
  expect(second?.body).toEqual({
    selections: [
      { variant_id: TCL.id, condition: "new" },
      { variant_id: HISENSE.id, condition: "used" },
    ],
    confirmed: true,
  });
});

test("a rejected row reads Non enregistré with its reason, and stays in the selection", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await choose(POLO_M.id);
  // Studio archives the polo before the send.
  const polo = world.entries.find((one) => one.id === POLO_M.id);
  if (polo) polo.status = "archived";
  await fireEvent.press(screen.getByTestId("products-review"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  expect(screen.getByText(tp("products.done.partTitle"))).toBeTruthy();
  expect(screen.getByText(tp("products.done.rejected"))).toBeTruthy();
  expect(screen.getByText(tp("products.done.reasons.archived"))).toBeTruthy();
  expect(screen.getByText("1 produit actif dans cette boutique")).toBeTruthy();
  expect(screen.getByText(tp("products.done.keptRejected"))).toBeTruthy();
  expect(selectionAt(BRANCH).items.map((one) => one.card.id)).toEqual([POLO_M.id]);
});

test("F09 counts the branch's active products after the answer, not only the ones just sent; a paused one isn't active", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, HISENSE);
  registered(BRANCH, POLO_S, { state: "paused" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits/recherche" });
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-done")).toBeTruthy();
  expect(screen.getByText("2 produits actifs dans cette boutique")).toBeTruthy();
  expect(screen.getByText(tp("products.done.notice"))).toBeTruthy();
});

test("an availability shows only once the server answers it, with the version read", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { availability: "available", version: 3 });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  const field = await screen.findByTestId("products-availability-bpr_1_var_tcl_43");
  await fireEvent.press(field);
  const gate = held();
  reply(`POST ${CHANGES}`, gate.reply);
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-unavailable"));
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toBe(
    `Disponibilité de TCL 43″ Smart TV Wi-Fi, 43 pouces · Smart TV · Wi-Fi, Neuf, ${tp("products.availabilityBusy")}`,
  );
  await gate.release();
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toBe(
    "Disponibilité de TCL 43″ Smart TV Wi-Fi, 43 pouces · Smart TV · Wi-Fi, Neuf, Indisponible",
  );
  expect(sent("POST", CHANGES)[0]?.body).toEqual({
    changes: [
      {
        action: "set_availability",
        registration_id: "bpr_1_var_tcl_43",
        expected_version: 3,
        availability: "unavailable",
      },
    ],
    confirmed: true,
  });
});

test("an availability change refused keeps the value the server holds, and says so", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-availability-bpr_1_var_tcl_43"));
  reply(`POST ${CHANGES}`, refusal(422, "INVALID_REQUEST", { param: "changes" }));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-unavailable"));
  expect(await screen.findByTestId("products-error-bpr_1_var_tcl_43")).toBeTruthy();
  // Under the product, while the focus is back on its button: said too, once (ux §22).
  expect(said.mock.calls).toEqual([[tp("products.availabilityFailed")]]);
  expect(screen.getByText(tp("products.availabilityFailed"))).toBeTruthy();
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toBe(
    "Disponibilité de TCL 43″ Smart TV Wi-Fi, 43 pouces · Smart TV · Wi-Fi, Neuf, Disponible",
  );
});

test("an availability change whose answer was lost says nobody knows yet and reads the list again; the value the server holds then needs no send", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-availability-bpr_1_var_tcl_43"));
  const reads = sent("GET", PRODUCTS).length;
  reply(`POST ${CHANGES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-unavailable"));
  expect(await screen.findByText(tp("products.availabilityUnknown"))).toBeTruthy();
  expect(screen.queryByText(tp("products.availabilityFailed"))).toBeNull();
  await settle();
  expect(sent("GET", PRODUCTS).length).toBeGreaterThan(reads);
  // The server did it: the list read again shows it, and choosing it again sends nothing.
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityLabel).toBe(
    "Disponibilité de TCL 43″ Smart TV Wi-Fi, 43 pouces · Smart TV · Wi-Fi, Neuf, Indisponible",
  );
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43"));
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-unavailable"));
  expect(sent("POST", CHANGES)).toHaveLength(1);
  expect(screen.queryByText(tp("products.availabilityUnknown"))).toBeNull();
});

test("an availability refused for too many tries says the server's wait, and changes nothing", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-availability-bpr_1_var_tcl_43"));
  reply(`POST ${CHANGES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-unavailable"));
  expect(await screen.findByText(tp("products.review.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(world.products.get(BRANCH)?.[0]?.availability).toBe("available");
});

test("while one availability is on its way, the other cards' choices wait", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL);
  registered(BRANCH, POLO_M);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-availability-bpr_1_var_tcl_43"));
  const gate = held();
  reply(`POST ${CHANGES}`, gate.reply);
  await fireEvent.press(screen.getByTestId("products-availability-bpr_1_var_tcl_43-available"));
  expect(screen.getByTestId("products-availability-bpr_2_var_polo_m").props.accessibilityState).toMatchObject({
    disabled: true,
  });
  await gate.release();
  expect(screen.getByTestId("products-availability-bpr_2_var_polo_m").props.accessibilityState).toMatchObject({
    disabled: false,
  });
});

test("pausing several says what stops and what goes on before it's sent, asks for the action, then sends each with its version", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { version: 2 });
  registered(BRANCH, POLO_M);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-select"));
  await fireEvent.press(screen.getByTestId("products-select-bpr_1_var_tcl_43"));
  await fireEvent.press(screen.getByTestId("products-select-bpr_2_var_polo_m"));
  await fireEvent.press(screen.getByTestId("products-manage-selected"));
  expect(await screen.findByTestId("products-change")).toBeTruthy();
  // Nothing is chosen for the person, and nothing said of what a choice does until it is.
  expect(screen.queryByTestId("products-change-effect")).toBeNull();
  expect(screen.getByText(tp("products.change.go.none"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-change-go"));
  expect(screen.getByTestId("products-action-error")).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("products-action-pause"));
  expect(screen.getByTestId("products-change-effect")).toHaveTextContent(tp("products.change.effect.pauseMany"));
  expect(screen.getByText("Mettre en pause les 2 produits")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-change-go"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(sent("POST", CHANGES)[0]?.body).toEqual({
    changes: [
      { action: "pause", registration_id: "bpr_2_var_polo_m", expected_version: 1 },
      { action: "pause", registration_id: "bpr_1_var_tcl_43", expected_version: 2 },
    ],
    confirmed: true,
  });
  expect(screen.getByTestId("products-notice").props.children).toBe("2 produits mis à jour.");
  expect(screen.getAllByText(tp("products.state.paused"))).toHaveLength(2);
});

test("a registration changed elsewhere since it was read is said, and the list is read again", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const row = registered(BRANCH, TCL);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-manage-bpr_1_var_tcl_43"));
  expect(await screen.findByTestId("products-change")).toBeTruthy();
  row.version = 5;
  await fireEvent.press(screen.getByTestId("products-action-remove"));
  expect(screen.getByTestId("products-change-effect")).toHaveTextContent(tp("products.change.effect.removeOne"));
  const reads = sent("GET", PRODUCTS).length;
  await fireEvent.press(screen.getByTestId("products-change-go"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(screen.getByTestId("products-notice").props.children).toBe(tp("products.conflictOne"));
  expect(sent("GET", PRODUCTS).length).toBeGreaterThan(reads);
});

test("a pause whose answer was lost is sent again as it was, under the same key, even once the list shows it done", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL);
  registered(BRANCH, POLO_M, { state: "paused" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId("products-select"));
  await fireEvent.press(screen.getByTestId("products-select-bpr_1_var_tcl_43"));
  await fireEvent.press(screen.getByTestId("products-select-bpr_2_var_polo_m"));
  await fireEvent.press(screen.getByTestId("products-manage-selected"));
  await fireEvent.press(await screen.findByTestId("products-action-pause"));
  // Only the active one pauses: the button says one, not two.
  expect(screen.getByText(tp("products.change.go.pauseOne"))).toBeTruthy();
  reply(`POST ${CHANGES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("products-change-go"));
  expect(await screen.findByTestId("products-change-stopped")).toBeTruthy();
  await settle();
  await fireEvent.press(screen.getByTestId("products-change-retry"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  const [first, second] = sent("POST", CHANGES);
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
  expect(screen.getByTestId("products-notice").props.children).toBe("1 produit mis à jour.");
});

test("a branch whose products were all removed shows F03, not an empty filter", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { state: "removed" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
});

test("an answer naming another branch is taken as no answer", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  await fireEvent.press(screen.getByTestId("products-review"));
  reply(`POST ${PRODUCTS}`, (next: () => Response) => {
    const answer = next();
    return answer
      .json()
      .then((body: { branch: { id: string } }) =>
        Response.json({ ...body, branch: { ...body.branch, id: "brn_other" } }, { status: 201 }),
      );
  });
  await fireEvent.press(await screen.findByTestId("products-send"));
  expect(await screen.findByTestId("products-resume")).toBeTruthy();
  expect(selectionAt(BRANCH).inFlight).not.toBeNull();
});

test("a role without a catalog task reads Mes produits and changes nothing", async () => {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: ["cashier"],
        capabilities: ["confirm_pickups"],
      },
    ],
    invitations: [],
  };
  registered("brn_awa", TCL, { availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(screen.queryByTestId("products-add")).toBeNull();
  expect(screen.queryByTestId("products-select")).toBeNull();
  expect(screen.queryByTestId("products-manage-bpr_1_var_tcl_43")).toBeNull();
  expect(screen.queryByTestId("products-availability-bpr_1_var_tcl_43")).toBeNull();
  expect(screen.getByTestId("products-said-bpr_1_var_tcl_43")).toHaveTextContent(tp("products.availability.available"));
  // Typed by hand, the search goes back to Mes produits.
  await act(() => {
    navigation.push("/pro/boutique/produits/recherche");
  });
  expect(await screen.findByTestId("products")).toBeTruthy();
  expect(writesSent()).toEqual([]);
});

test("offline, Mes produits reads from the phone with the time of its last answer, and offers no change", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("products-stale")).toBeTruthy();
  expect(screen.getByTestId("products-add").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("products-availability-bpr_1_var_tcl_43").props.accessibilityState).toMatchObject({
    disabled: true,
  });
});

test("only the registrations' whitelisted fields reach the phone's storage", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const row = registered(BRANCH, TCL);
  (row as unknown as Record<string, unknown>).planted = "sentinel-registration-5c1e";
  row.variant.planted = "sentinel-variant-9d02";
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  const stored = savedCache();
  expect(stored).toContain('"products"');
  expect(stored).toContain(TCL.title);
  expect(stored).not.toContain("sentinel-registration-5c1e");
  expect(stored).not.toContain("sentinel-variant-9d02");
  // A catalog search is read, never saved.
  expect(stored).not.toContain('"entries"');
});

test("the selection is kept for its session across a restart, and sign-out deletes it", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await choose(TCL.id, "new");
  const note = JSON.parse((await AsyncStorage.getItem(PRO_SELECTION)) ?? "null") as {
    tag: string;
    branches: Record<string, { items: { card: { id: string }; condition: string }[] }>;
  };
  expect(note.tag).toBe("tag-ben");
  expect(note.branches[BRANCH]?.items.map((one) => [one.card.id, one.condition])).toEqual([[TCL.id, "new"]]);

  // The app starts again: the same session reads it back; another session doesn't.
  forgetSelections();
  await restoreSelections("tag-other");
  expect(selectionAt(BRANCH).items).toEqual([]);
  expect(await AsyncStorage.getItem(PRO_SELECTION)).toBeNull();
  await AsyncStorage.setItem(PRO_SELECTION, JSON.stringify(note));
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).items.map((one) => one.card.id)).toEqual([TCL.id]);
  // What doesn't read back is left out, never trusted; a note left with nothing is deleted.
  await AsyncStorage.setItem(PRO_SELECTION, JSON.stringify({ ...note, branches: { [BRANCH]: { items: "x" } } }));
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).items).toEqual([]);
  expect(await AsyncStorage.getItem(PRO_SELECTION)).toBeNull();
  // A product that doesn't read back goes alone: the registration in flight keeps its key, and a
  // long catalog text (no length in the contract) reads back.
  const card = note.branches[BRANCH]?.items[0]?.card;
  const inFlight = { key: "key-in-flight", body: "[]", triedAt: "2026-12-02T09:05:00.000Z" };
  await AsyncStorage.setItem(
    PRO_SELECTION,
    JSON.stringify({
      tag: "tag-ben",
      branches: {
        [BRANCH]: {
          items: [{ card: { ...card, title: "T".repeat(500) }, condition: "new" }, { card: { id: "bad id" } }],
          types: [],
          inFlight,
        },
      },
    }),
  );
  await restoreSelections("tag-ben");
  expect(selectionAt(BRANCH).inFlight).toEqual(inFlight);
  expect(selectionAt(BRANCH).items).toHaveLength(1);
  const kept = JSON.parse((await AsyncStorage.getItem(PRO_SELECTION)) ?? "null") as typeof note;
  expect(kept.branches[BRANCH]?.items).toHaveLength(1);

  await AsyncStorage.setItem(PRO_SELECTION, JSON.stringify(note));
  await clearAccount();
  expect(await AsyncStorage.getItem(PRO_SELECTION)).toBeNull();
});

// The plain list (docs/plans/simple-products.md): one filter, for a long list only.

const names = () => screen.queryAllByTestId(/^products-item-/u).map((one) => one.props.testID as string);

test("up to ten products, no filter: each with what stands in its way or its availability, a removed one left out", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { availability: "available" });
  registered(BRANCH, HISENSE, { state: "paused", availability: "available" });
  registered(BRANCH, POLO_S, { variant_status: "archived" });
  registered(BRANCH, POLO_M, { state: "removed" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-item-bpr_1_var_tcl_43")).toBeTruthy();
  expect(names()).toHaveLength(3);
  expect(screen.queryByTestId("products-filter")).toBeNull();
  // Paused, that alone: its availability is for when it's resumed.
  expect(screen.getByTestId("products-said-bpr_2_var_hisense_43")).toHaveTextContent(tp("products.state.paused"));
  expect(screen.queryByTestId("products-availability-bpr_2_var_hisense_43")).toBeNull();
  expect(screen.getByTestId("products-said-bpr_3_var_polo_s")).toHaveTextContent(tp("products.archived"));
  // What brings no request is said once, for the whole list.
  expect(screen.getAllByText(tp("products.notice"))).toHaveLength(1);
});

test("more than ten products: one filter, by availability among the active, then paused, then removed; the list short again shows them all", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  fillCatalog();
  const sony = world.entries.filter((one) => one.brand === "Sony");
  sony.slice(0, 9).forEach((one) => registered(BRANCH, one, { availability: "available" }));
  const last = registered(BRANCH, TCL, { availability: "unavailable" });
  registered(BRANCH, HISENSE, { state: "paused", availability: "available" });
  registered(BRANCH, POLO_S, { state: "removed", availability: "available" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  const field = await screen.findByTestId("products-filter");
  expect(field.props.accessibilityLabel).toBe(`${tp("products.filter")}, ${tp("products.filters.all")}`);
  expect(names()).toHaveLength(11);
  const choose = async (value: string) => {
    await fireEvent.press(screen.getByTestId("products-filter"));
    await fireEvent.press(screen.getByTestId(`products-filter-${value}`));
  };
  await choose("available");
  expect(names()).toHaveLength(9);
  await choose("unavailable");
  expect(names()).toEqual([`products-item-${last.id}`]);
  // What the list brings is said of the whole list alone: these bring none.
  expect(screen.queryByText(tp("products.notice"))).toBeNull();
  await choose("unknown");
  expect(names()).toEqual([]);
  expect(screen.getByText(tp("products.noneMatch"))).toBeTruthy();
  await choose("removed");
  expect(screen.getByTestId("products-said-bpr_12_var_polo_s")).toHaveTextContent(tp("products.state.removed"));
  expect(screen.queryByTestId("products-manage-bpr_12_var_polo_s")).toBeNull();
  await choose("paused");
  expect(names()).toEqual(["products-item-bpr_11_var_hisense_43"]);

  // One removed elsewhere: ten left, read at a glance, none of them hidden by a filter no longer shown.
  Object.assign(last, { state: "removed", version: 2 });
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["branch", BRANCH, "products"] });
  });
  await settle();
  expect(screen.queryByTestId("products-filter")).toBeNull();
  expect(names()).toHaveLength(10);

  // Long again: the whole list, not the filter of before.
  Object.assign(last, { state: "active", version: 3 });
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["branch", BRANCH, "products"] });
  });
  await settle();
  expect(screen.getByTestId("products-filter").props.accessibilityLabel).toBe(
    `${tp("products.filter")}, ${tp("products.filters.all")}`,
  );
  expect(names()).toHaveLength(11);
});

/** Which comes first on the screen, read top to bottom. */
const before = (first: string, second: string) => {
  const tree = JSON.stringify(screen.toJSON());
  const [a, b] = [tree.indexOf(`"${first}"`), tree.indexOf(`"${second}"`)];
  expect([a, b]).not.toContain(-1);
  return a < b;
};

test("« Sélectionner des produits »: none with one product, under a short list, above a long one", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  fillCatalog();
  registered(BRANCH, TCL);
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  const first = "products-item-bpr_1_var_tcl_43";
  expect(await screen.findByTestId(first)).toBeTruthy();
  expect(screen.queryByTestId("products-select")).toBeNull();
  const readAgain = async () => {
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["branch", BRANCH, "products"] });
    });
    await settle();
  };
  registered(BRANCH, HISENSE);
  await readAgain();
  expect(before(first, "products-select")).toBe(true);
  world.entries.filter((one) => one.brand === "Sony").forEach((one) => registered(BRANCH, one));
  await readAgain();
  expect(before("products-select", first)).toBe(true);
});

test("« Reprendre » promises demands only for a product that isn't unavailable (T65)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const row = registered(BRANCH, TCL, { state: "paused", availability: "unavailable" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await fireEvent.press(await screen.findByTestId(`products-manage-${row.id}`));
  await fireEvent.press(await screen.findByTestId("products-action-resume"));
  expect(screen.getByTestId("products-change-effect")).toHaveTextContent(
    "Vous recevrez de nouveau les demandes pour ce produit, sauf s’il est indisponible.",
  );
});

test("a product sold in one condition only asks nothing: its condition is said under it", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-sell-${POLO_M.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  expect(screen.queryByText(tp("products.variant.condition"))).toBeNull();
  expect(screen.getByTestId("products-variant-only")).toHaveTextContent("Neuf uniquement");
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  expect(selectionAt(BRANCH).items.map((one) => one.condition)).toEqual(["new"]);
});

test("a condition chosen before the catalog stopped taking it: the one left is said and kept, never the old one", async () => {
  await openAs("/pro/boutique/produits/recherche");
  await settle();
  await fireEvent.press(await screen.findByTestId(`products-sell-${TCL.id}`));
  await fireEvent.press(await screen.findByTestId("products-condition-used"));
  world.entries = world.entries.map((one) => (one.id === TCL.id ? { ...one, conditions: ["new"] } : one));
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.entry(TCL.id) });
  });
  await settle();
  expect(screen.getByTestId("products-variant-only")).toHaveTextContent("Neuf uniquement");
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-search")).toBeTruthy();
  expect(selectionAt(BRANCH).items.map((one) => one.condition)).toEqual(["new"]);
});
