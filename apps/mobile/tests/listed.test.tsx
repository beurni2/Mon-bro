// What shops already list for a search, and the request that may follow (B05; ADR-094, ADR-097;
// docs/plans/stage-6-app-listed-first.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - found at the buyer's price or below: those products, each with its shop, its zone and when its price was confirmed (T4),
//   cheapest first, all drawn alike (T73); no request is offered, counted or sent (T65);
// - listed above it: from how much, never which shop or product; the buyer may send their request, whose shops will know
//   it's wanted cheaper, never at what price (T8);
// - listed nowhere: the shops that have it, else its category's, else, for a product the catalog doesn't know, those of the
//   category the buyer chooses, none being chosen for them;
// - a price leaves at its last instant by the server's clock, and the page reads again (T1, T2);
// - one product at one shop, read again in its shop's zone, and « Réserver » reviews that price (T27);
// - nothing here reads Le Prix du Jour's lists, a plan or a shop's offer (T66), and nothing of a search is kept on the phone
//   but the draft (T8, T52).
// Sending it is tests/publish.test.tsx's.
import { onlineManager } from "@tanstack/react-query";
import { formatAmount, spokenAmount } from "@monbro/domain/format";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import type { Terms } from "../src/requests/terms.ts";
import {
  app,
  ben,
  CATEGORIES,
  follow,
  gounghin,
  HISENSE,
  installFakeApi,
  LEAD_SENTINELS,
  ouaga,
  ouaga2000,
  pissy,
  POLO_M,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  TCL,
  TV_FAMILY,
  world,
  type FakeDayPrice,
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
afterEach(async () => {
  await act(() => {
    onlineManager.setOnline(true);
  });
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const TAG = "tag-ben";
const SEARCH = "/v1/listed-product-searches";
const REACH = "/v1/intent-previews";
const RESULTS = "/trouve-moi-ca/resultats";
const ELECTRONIQUE = "cat_electronique";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
async function press(testID: string) {
  await fireEvent.press(await screen.findByTestId(testID));
  await settle();
}
/** The search a buyer typed, answered. */
async function look(draft: Partial<FindDraft> = {}, { tag = TAG, url = RESULTS } = {}) {
  await saveDraft(tag, {
    words: "smart tv",
    price: "150000",
    chosen: null,
    keptAt: new Date(Date.now() - 60_000).toISOString(),
    ...draft,
  });
  await renderRouter(app, { initialUrl: url });
  await settle();
}
const terms = (more: Partial<Terms> = {}): Terms => ({
  entryId: TV_FAMILY.id,
  answers: {},
  condition: "new",
  quantity: "1",
  warranty: "not_needed",
  alternatives: true,
  description: "",
  budget: "150000",
  budgetFor: "1",
  photoId: null,
  ...more,
});
const family = { kind: "family" as const, id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 };

/** A shop's price, confirmed at 07:30; the server reads at 08:00 on 9 December. */
const at = (shop: string, amount: number, more: Partial<FakeDayPrice> = {}): FakeDayPrice => ({
  shop,
  zone: gounghin,
  amount,
  confirmedAt: "2026-12-09T07:30:00.000Z",
  units: 6,
  ...more,
});
const cards = () =>
  screen.queryAllByTestId(/^listed-qte_/u).map((one) => (one.props as { testID: string }).testID.slice(7));
const spoken = (testID: string) =>
  String((screen.getByTestId(testID).props as { accessibilityLabel?: string }).accessibilityLabel);
const disabled = (testID: string) =>
  (screen.getByTestId(testID).props as { accessibilityState?: { disabled?: boolean } }).accessibilityState?.disabled ===
  true;

test("found at that price or below: each product at its shop, cheapest first, and no request offered, counted or sent", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 125_000, { zone: pissy }), at("Sahel Image", 150_000), at("Kira", 150_001)]);
  follow(TCL, [at("Maison Awa", 135_000), at("Faso Vision", 90_000, { zone: ouaga2000 })]);
  await look();
  expect(screen.getByText(tb("listed.found"))).toBeTruthy();
  // At the buyer's price itself too; not one franc above, and not outside their zones.
  expect(cards()).toEqual([
    "qte_wend_lectronique_var_hisense_43",
    "qte_maison_awa_var_tcl_43",
    "qte_sahel_image_var_hisense_43",
  ]);
  const first = screen.getByTestId("listed-qte_wend_lectronique_var_hisense_43");
  expect(within(first).getByText(HISENSE.title)).toBeTruthy();
  expect(within(first).getByText(formatAmount(125_000), { exact: false })).toBeTruthy();
  expect(within(first).getByText(tb("daily.place", { shop: "Wend Électronique", zone: pissy.name }))).toBeTruthy();
  // Its price said in full, with when it was confirmed (T4).
  expect(spoken("listed-qte_wend_lectronique_var_hisense_43")).toContain(spokenAmount(125_000));
  expect(spoken("listed-qte_wend_lectronique_var_hisense_43")).toContain("onfirmé");

  // Nothing is asked of a shop, and nothing says dearer ones exist.
  expect(screen.queryByTestId("listed-request")).toBeNull();
  expect(screen.queryByTestId("listed-send")).toBeNull();
  expect(screen.queryByText("Kira", { exact: false })).toBeNull();
  expect(sent("POST", REACH)).toEqual([]);
  expect(sent("POST", "/v1/intents")).toEqual([]);
  // One search, and none of the other features' lists (T66).
  expect(sent("POST", SEARCH)).toHaveLength(1);
  expect(world.calls.filter((call) => /daily-prices|campaigns|price-requests|offers/u.test(call.path))).toEqual([]);
  // What the answer mustn't hold is drawn nowhere and kept nowhere (T9).
  expect(screen.queryByText(new RegExp(LEAD_SENTINELS.name, "u"))).toBeNull();
  for (const leak of [LEAD_SENTINELS.name, String(LEAD_SENTINELS.budget), "150000", HISENSE.title])
    expect(persisted()).not.toContain(leak);
});

test("for several, the price asked is for them all, and each product says its own total", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 70_000), at("Sahel Image", 80_000)]);
  await look({ chosen: family, terms: terms({ quantity: "2", budgetFor: "2" }) });
  expect(sent("POST", SEARCH)[0]?.body).toMatchObject({ quantity: 2, max_total_xof: 150_000 });
  expect(cards()).toEqual(["qte_wend_lectronique_var_hisense_43"]);
  const two = tb("listed.pieces", { count: "2" });
  expect(screen.getByText(tb("listed.total", { count: two, amount: formatAmount(140_000) }))).toBeTruthy();
  expect(
    within(screen.getByTestId("listed-asked")).getByText(
      tb("listed.askedFor", { count: two, amount: formatAmount(150_000) }),
    ),
  ).toBeTruthy();
});

test("listed above it alone: from how much, no shop or product named, and a request whose shops will know it's wanted cheaper, not at what price", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 165_000), at("Sahel Image", 170_000)]);
  await look();
  expect(screen.getByText(tb("listed.above"))).toBeTruthy();
  expect(screen.getByText(tb("listed.aboveFrom", { amount: formatAmount(165_000) }))).toBeTruthy();
  expect(cards()).toEqual([]);
  expect(screen.queryByText(/Wend|Sahel|Hisense/u)).toBeNull();
  const card = within(screen.getByTestId("listed-request"));
  expect(card.getByText(tb("listed.better"))).toBeTruthy();
  expect(card.getByText(tb("listed.cheaper"))).toBeTruthy();
  expect(card.queryByText(/150/u)).toBeNull();
  // The count never carries what they'd pay (T8).
  expect(JSON.stringify(sent("POST", REACH))).not.toContain("150000");
  // Nothing is sent before they choose to.
  expect(sent("POST", "/v1/intents")).toEqual([]);

  // « Changer mon prix »: the same search, at another price, and what it finds.
  await press("listed-other");
  expect((screen.getByTestId("ask-price").props as { value?: string }).value).toBe("150\u202f000");
  await fireEvent.changeText(screen.getByTestId("ask-price"), "165000");
  await press("ask-go");
  expect(screen.getByText(tb("listed.found"))).toBeTruthy();
  expect(cards()).toEqual(["qte_wend_lectronique_var_hisense_43"]);
});

test("no shop has it: its category's shops are offered, and get it only once the buyer sends it", async () => {
  signIn();
  world.eligible = 0;
  world.inCategory = 5;
  await look();
  expect(screen.getByText(tb("listed.missing"))).toBeTruthy();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(
    `${tb("listed.ofCategory", { count: "5", category: "Téléviseurs" })} ${tb("listed.onlyYours")}`,
  );
  expect(world.intents).toEqual([]);
  // The count names no category for them (T65).
  expect(sent("POST", REACH).at(-1)?.body).not.toHaveProperty("category_id");
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    category_id: "cat_tv",
  });
  expect(screen.getByText(tb("publish.sent", { count: "5" }))).toBeTruthy();
  // The request says whose shops it went to.
  await press("published-see");
  expect(await screen.findByTestId("request-category")).toHaveTextContent(
    tb("mine.toCategory", { category: "Téléviseurs" }),
  );
});

test("a product the catalog doesn't know: the buyer chooses the category, none being chosen for them, and it goes in their own words", async () => {
  signIn();
  world.inCategory = 4;
  // As typed or heard, on two lines and with what shows nothing: shops read it on one, as the contract takes it.
  await look({ words: " moulin à maïs\n\u200b  électrique\u202e " });
  expect(screen.getByText(tb("listed.missing"))).toBeTruthy();
  expect(screen.getByText(tb("listed.which"))).toBeTruthy();
  // The top of the catalog's categories alone, none chosen, nothing counted, and nothing to send yet.
  for (const one of CATEGORIES)
    expect([one.id, screen.queryByTestId(`listed-category-${one.id}`) !== null]).toEqual([one.id, !one.parent_id]);
  expect(screen.queryByTestId("listed-who")).toBeNull();
  expect(sent("POST", REACH)).toEqual([]);
  expect(disabled("listed-send")).toBe(true);

  await press(`listed-category-${ELECTRONIQUE}`);
  expect(sent("POST", REACH).at(-1)?.body).toEqual({
    wanted: "moulin à maïs électrique",
    category_id: ELECTRONIQUE,
    requirements: [],
    condition: "new",
    quantity: 1,
  });
  expect(screen.getByTestId("listed-who")).toHaveTextContent(
    `${tb("listed.ofCategory", { count: "4", category: "Électronique" })} ${tb("listed.onlyYours")}`,
  );
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  const body = sent("POST", "/v1/intents")[0]?.body;
  expect(body).toMatchObject({
    wanted: "moulin à maïs électrique",
    category_id: ELECTRONIQUE,
    requirements: [],
    max_total_xof: 150_000,
    description: "moulin à maïs électrique",
  });
  expect(body).not.toHaveProperty("product");
  await press("published-see");
  expect(await screen.findByText("moulin à maïs électrique")).toBeTruthy();
});

test("a category with no shop in the buyer's zones says so, and offers another, or a zone", async () => {
  signIn();
  await look({ words: "moulin à maïs électrique" });
  await press(`listed-category-${ELECTRONIQUE}`);
  expect(screen.getByTestId("listed-who")).toHaveTextContent(tb("listed.nobodyHere"));
  expect(screen.queryByTestId("listed-send")).toBeNull();
  expect(screen.getByTestId("listed-zones")).toBeTruthy();
  world.inCategory = 2;
  await press("listed-category-cat_alimentation");
  expect(screen.getByTestId("listed-send")).toBeTruthy();
  expect(disabled("listed-send")).toBe(false);
});

test("a phone number in the words themselves warns first, as shops would read them (T14)", async () => {
  signIn();
  world.inCategory = 2;
  await look({ words: "moulin, appelle 70 12 34 56" });
  await press(`listed-category-${ELECTRONIQUE}`);
  await press("listed-send");
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  // « Modifier ce texte » opens the search itself: the words are there.
  await press("contact-edit");
  expect(await screen.findByTestId("ask")).toBeTruthy();
});

test("« Ce n'est pas le bon produit »: another the words found, or another altogether, in the buyer's own words", async () => {
  signIn();
  world.inCategory = 3;
  await look();
  // What the words find first is what's asked for.
  expect(screen.getByTestId("listed-seen")).toHaveTextContent(TV_FAMILY.title, { exact: false });
  await press("listed-other-product");
  await press(`listed-product-${TCL.id}`);
  expect(sent("POST", REACH).at(-1)?.body).toMatchObject({ product: { entry_id: TCL.id, version: 1 } });
  expect(screen.getByTestId("listed-seen")).toHaveTextContent(TCL.title, { exact: false });

  await press("listed-product-wanted");
  expect(screen.getByText(tb("listed.which"))).toBeTruthy();
  expect(disabled("listed-send")).toBe(true);
  await press(`listed-category-${ELECTRONIQUE}`);
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({ wanted: "smart tv", category_id: ELECTRONIQUE });
});

test("a detail shops need is asked before the request goes: « Compléter ma demande » opens it", async () => {
  signIn();
  world.families = world.families.map((one) => ({
    ...one,
    attributes: one.attributes.filter((attribute) => attribute.key !== "ecran_pouces"),
    required_attribute_keys: ["ecran_pouces"],
  }));
  await look();
  expect(screen.getByTestId("listed-needs")).toBeTruthy();
  expect(sent("POST", REACH)).toEqual([]);
  expect(screen.getByText(tb("listed.complete"))).toBeTruthy();
  await press("listed-send");
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
});

test("the product chosen gone from the catalog since: what the words find now answers in its place, and what was said beside it stays", async () => {
  signIn();
  await look({
    chosen: { kind: "variant", id: "var_parti", title: "Parti", version: 1 },
    terms: terms({ entryId: "var_parti", quantity: "2", budgetFor: "2", description: "Pour le salon." }),
  });
  await settle();
  expect(screen.getByTestId("listed-seen")).toHaveTextContent(TV_FAMILY.title, { exact: false });
  expect(screen.queryByText("Parti")).toBeNull();
  // Still two, for the price they typed for the two.
  expect(sent("POST", SEARCH).at(-1)?.body).toMatchObject({
    what: { type: "words", words: "smart tv" },
    quantity: 2,
    max_total_xof: 150_000,
  });
  expect(screen.getByText("Pour le salon.")).toBeTruthy();
});

test("a product named is what's looked for, not the words any more: what's above is its own price, or nothing", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 165_000)]);
  await look();
  expect(screen.getByText(tb("listed.cheaper"))).toBeTruthy();
  await press("listed-other-product");
  await press(`listed-product-${TCL.id}`);
  expect(sent("POST", SEARCH).at(-1)?.body).toMatchObject({ what: { type: "entry", entry_id: TCL.id } });
  // Another television's price says nothing of this one, and its shops are told nothing false.
  expect(screen.getByText(tb("listed.missing"))).toBeTruthy();
  expect(screen.queryByText(tb("listed.cheaper"))).toBeNull();
  expect(screen.getByText(tb("listed.unseen"))).toBeTruthy();
  // The others the words found are still there to choose from.
  expect(screen.getByTestId(`listed-product-${HISENSE.id}`)).toBeTruthy();
  await press(`listed-product-${HISENSE.id}`);
  expect(screen.getByText(tb("listed.cheaper"))).toBeTruthy();
});

test("a used one wanted: what's listed is new, so shops aren't told it's wanted cheaper", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 165_000)]);
  await look({ chosen: family, terms: terms({ condition: "used" }) });
  expect(screen.getByText(tb("listed.above"))).toBeTruthy();
  expect(screen.queryByText(tb("listed.cheaper"))).toBeNull();
  expect(screen.getByText(tb("listed.unseen"))).toBeTruthy();
});

test("a number of pieces nobody can ask for: the search is for one, and the request waits for it", async () => {
  signIn();
  await look({ chosen: family, terms: terms({ quantity: "0", budgetFor: "0" }) });
  expect(sent("POST", SEARCH).at(-1)?.body).toMatchObject({ quantity: 1 });
  expect(screen.getByText(tb("listed.complete"))).toBeTruthy();
  expect(sent("POST", REACH)).toEqual([]);
});

test("nothing is read from under the page of precisions, whatever is typed there", async () => {
  signIn();
  await look();
  await press("listed-precise");
  const reads = () => [sent("POST", SEARCH).length, sent("POST", REACH).length];
  const before = reads();
  for (const typed of ["1", "12", "120", "1200", "12000", "120000"]) {
    await fireEvent.changeText(screen.getByTestId("compose-budget"), typed);
    await settle(700);
  }
  expect(reads()).toEqual(before);
  await press("compose-next");
  expect(sent("POST", SEARCH).at(-1)?.body).toMatchObject({ max_total_xof: 120_000 });
});

test("a price leaves at its last instant by the server's clock, and the page reads again (T1, T2)", async () => {
  signIn();
  // Ends in one minute by the server's clock.
  follow(HISENSE, [at("Wend Électronique", 125_000, { confirmedAt: "2026-12-08T08:01:00.000Z" })]);
  await look();
  expect(cards()).toHaveLength(1);
  const before = sent("POST", SEARCH).length;
  await pass(50_000);
  expect(cards()).toHaveLength(1);
  world.priceTime = "2026-12-09T08:01:01.000Z";
  await pass(15_000);
  expect(cards()).toEqual([]);
  expect(sent("POST", SEARCH).length).toBeGreaterThan(before);
  expect(screen.getByText(tb("listed.missing"))).toBeTruthy();
});

test("offline, a failure or too many searches: each says so, and the search is read again", async () => {
  signIn();
  await look({}, { url: "/trouve-moi-ca" });
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("ask-go");
  expect(screen.getByText(tb("listed.offlineTitle"))).toBeTruthy();
  expect(sent("POST", SEARCH)).toEqual([]);
  // Never « no shop has it » when nobody was asked.
  expect(screen.queryByText(tb("listed.missing"))).toBeNull();
  follow(HISENSE, [at("Wend Électronique", 125_000)]);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(cards()).toHaveLength(1);

  queryClient.clear();
  reply(`POST ${SEARCH}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await look();
  expect(screen.getByTestId("listed-stopped")).toBeTruthy();
  expect(cards()).toEqual([]);
  await press("listed-retry");
  expect(cards()).toHaveLength(1);
});

test("with no search on the phone, the page is the search's first", async () => {
  signIn();
  await renderRouter(app, { initialUrl: RESULTS });
  await settle();
  expect(await screen.findByTestId("ask")).toBeTruthy();
  expect(sent("POST", SEARCH)).toEqual([]);
});

test("one product at one shop, read again in its zone; « Réserver » reviews that price there, and nothing else is reserved", async () => {
  signIn();
  follow(HISENSE, [
    at("Wend Électronique", 125_000, { zone: pissy, details: { id: "det_1", note: "Garantie 1 an." } }),
    at("Sahel Image", 140_000),
  ]);
  await look();
  await press("listed-qte_wend_lectronique_var_hisense_43");
  expect(await screen.findByTestId("listed-one")).toBeTruthy();
  const [read] = sent("GET", `/v1/daily-prices/${HISENSE.id}`);
  expect(new URLSearchParams(read?.query).getAll("zone_id")).toEqual([pissy.id]);
  expect(screen.getByText(HISENSE.title, { exact: false })).toBeTruthy();
  expect(within(screen.getByTestId("listed-shop")).getByText("Wend Électronique")).toBeTruthy();
  expect(screen.getByText("Garantie 1 an.", { exact: false })).toBeTruthy();
  // No other shop's price beside it: that's Le Prix du Jour's page (T66).
  expect(screen.queryByText(/Sahel/u)).toBeNull();

  await press("listed-reserve");
  await settle();
  const [asked] = sent("POST", "/v1/reservation-previews");
  expect(asked?.body).toMatchObject({
    source: { type: "daily_price", price_id: "qte_wend_lectronique_var_hisense_43", price_version: 1 },
  });
  expect(sent("POST", "/v1/reservations")).toEqual([]);
});

test("two asked for: their total on the product's page, and two on its review", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 70_000)]);
  await look({ chosen: family, terms: terms({ quantity: "2", budgetFor: "2" }) });
  await press("listed-qte_wend_lectronique_var_hisense_43");
  const two = tb("listed.pieces", { count: "2" });
  expect(await screen.findByTestId("listed-one")).toBeTruthy();
  expect(screen.getByText(tb("listed.total", { count: two, amount: formatAmount(140_000) }))).toBeTruthy();
  expect(screen.queryByTestId("listed-most")).toBeNull();
  await press("listed-reserve");
  await settle();
  expect((screen.getByTestId("reserve-quantity").props as { value?: string }).value).toBe("2");
  expect(sent("POST", "/v1/reservation-previews").map((one) => (one.body as { quantity: number }).quantity)).toContain(
    2,
  );
});

test("eight asked for: the product's page says five at most, and so does its review, which opens at five (FQ115)", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 70_000, { units: 20 })]);
  await look({ price: "600000", chosen: family, terms: terms({ quantity: "8", budget: "600000", budgetFor: "8" }) });
  await press("listed-qte_wend_lectronique_var_hisense_43");
  const most = tb("reserve.quantityMost", { most: 5 });
  expect(screen.getByTestId("listed-most")).toHaveTextContent(most);
  await press("listed-reserve");
  await settle();
  expect((screen.getByTestId("reserve-quantity").props as { value?: string }).value).toBe("5");
  expect(screen.getByText(most)).toBeTruthy();
  // One, for where to collect; then five. Eight are never asked of the server.
  const quantities = sent("POST", "/v1/reservation-previews").map((one) => (one.body as { quantity: number }).quantity);
  expect([...new Set(quantities)].sort()).toEqual([1, 5]);
});

test("a price changed since the search: the product's page says so, and the review asks to accept it (T27)", async () => {
  signIn();
  const pack = follow(HISENSE, [at("Wend Électronique", 125_000)]);
  await look();
  pack.prices = pack.prices.map((one) => ({ ...one, amount: 140_000 }));
  await press("listed-qte_wend_lectronique_var_hisense_43");
  expect(await screen.findByTestId("listed-moved")).toHaveTextContent(
    tb("listed.moved", { amount: formatAmount(125_000) }),
  );
  expect(screen.getByText(formatAmount(140_000), { exact: false })).toBeTruthy();
  await press("listed-reserve");
  await settle();
  expect(await screen.findByText(tb("reserve.changedTitle"))).toBeTruthy();
  expect(sent("POST", "/v1/reservations")).toEqual([]);
});

test("offline on a product's page: « Réserver » is held, and it says why (T52)", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 125_000)]);
  await look();
  await press("listed-qte_wend_lectronique_var_hisense_43");
  expect(screen.queryByTestId("listed-offline")).toBeNull();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(disabled("listed-reserve")).toBe(true);
  expect(screen.getByTestId("listed-offline")).toHaveTextContent(tb("reserve.offlineBody"));
});

test("a product's page and its review leave Le Prix du Jour's reads alone, and keep nothing on the phone (T52, T66)", async () => {
  signIn();
  follow(HISENSE, [at("Wend Électronique", 125_000)]);
  await look();
  await press("listed-qte_wend_lectronique_var_hisense_43");
  await press("listed-reserve");
  await settle();
  const read = queryClient
    .getQueryCache()
    .getAll()
    .map((one) => one.queryKey[0]);
  expect(read).toContain("listed-prices");
  expect(read.filter((key) => String(key).startsWith("daily"))).toEqual([]);
  expect(persisted()).not.toContain("listed-prices");
});

test("a review's address that names no price at a shop goes back to the search", async () => {
  signIn();
  await look({}, { url: `/trouve-moi-ca/article/${HISENSE.id}/reserver?prix=qte_1` });
  expect(await screen.findByTestId("listed-none")).toBeTruthy();
  expect(sent("POST", "/v1/reservation-previews")).toEqual([]);
});

test("a shop that never counted it: its page in place of « Réserver »", async () => {
  signIn();
  follow(HISENSE, [{ ...at("Wend Électronique", 125_000), units: undefined } as unknown as FakeDayPrice]);
  await look();
  await press("listed-qte_wend_lectronique_var_hisense_43");
  expect(await screen.findByTestId("listed-one")).toBeTruthy();
  expect(screen.queryByTestId("listed-reserve")).toBeNull();
  expect(screen.getByTestId("listed-open-shop")).toBeTruthy();
});

test("a price gone meanwhile says so, and goes back to the results", async () => {
  signIn();
  const pack = follow(HISENSE, [at("Wend Électronique", 125_000), at("Sahel Image", 130_000)]);
  await look();
  pack.prices = pack.prices.slice(1);
  await press("listed-qte_wend_lectronique_var_hisense_43");
  expect(await screen.findByTestId("listed-gone")).toBeTruthy();
  await press("listed-back-results");
  expect(await screen.findByTestId("listed")).toBeTruthy();
});

test("a guest finds the same, with no account; reserving signs them in and lands on that price's review", async () => {
  world.profile = ben();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  follow(HISENSE, [at("Wend Électronique", 125_000)]);
  follow(POLO_M, [at("Kira Mode", 5_000)]);
  await look({}, { tag: "guest" });
  expect(cards()).toEqual(["qte_wend_lectronique_var_hisense_43"]);
  expect(sent("POST", SEARCH)[0]?.body).toMatchObject({ zone_ids: [gounghin.id] });
  await press("listed-qte_wend_lectronique_var_hisense_43");
  await press("listed-reserve");
  await signInThroughB02();
  await settle();
  expect(sent("POST", "/v1/reservation-previews").at(-1)?.body).toMatchObject({
    source: { type: "daily_price", price_id: "qte_wend_lectronique_var_hisense_43", price_version: 1 },
  });
  expect(sent("POST", "/v1/reservations")).toEqual([]);
});

test("without zones, the results ask for them and read nothing", async () => {
  signIn();
  world.profile = { ...ben(), zones: [] };
  await look();
  expect(screen.getByTestId("listed-no-zones")).toBeTruthy();
  expect(sent("POST", SEARCH)).toEqual([]);
  await act(() => {
    router.back();
  });
});
