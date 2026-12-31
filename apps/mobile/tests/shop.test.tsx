// Slice 9 (docs/plans/stage-2-app-storefront.md): B31 · La boutique, over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - reached from an offer (B09), the review before reserving, and a reservation (B22), by the public id the answer
//   names, and from « Les boutiques » and « Mes boutiques » (tests/shops.test.tsx; ADR-100); a guest reads it too;
// - the public projection alone (T9), the reviews apart, nothing of it on the phone's storage;
// - « Changer de succursale », and Back to the branch it came from (F57);
// - open until when, by the server's clock in branch time (F58; T1, T4); a branch that
//   welcomes no buyer for now, or restricted (F59; FQ42);
// - unknown or not published alike (T7); offline before and after a read (T49), a failed read, the
//   reviews failing alone.
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Share } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { SITE_URL } from "../src/session/site.ts";
import {
  app,
  ben,
  cardOfEntry,
  type Entry,
  follow,
  gounghin,
  installFakeApi,
  offered,
  pissy,
  planCardBody,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  sent,
  session,
  TCL,
  theirOffer,
  WEND_PICKUP,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const text = (testID: string) => {
  const children: unknown = screen.getByTestId(testID).props.children;
  // The room kept after a last word (src/ui/Txt.tsx `Room`) isn't one of its words.
  return [children]
    .flat()
    .filter((one) => typeof one === "string")
    .join("");
};

const PISSY = "bq_wend_pissy";
const GOUNGHIN = "bq_wend_gounghin";
const pages = (id: string) => sent("GET", `/v1/storefronts/${id}`);
const reviewsRead = (id: string) => sent("GET", `/v1/storefronts/${id}/reviews`);

type Front = Record<string, unknown>;
/** Wend Électronique's Pissy branch, as anyone reads it, and its Gounghin one. */
function shops(more: { front?: Front; page?: Record<string, unknown> } = {}) {
  const front = (id: string, zone: string): Front => ({
    public_id: id,
    business_name: "Wend Électronique",
    name: "Wend Électronique",
    locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
    zone: { id: `zone_${zone.toLowerCase()}`, name: zone },
    address: WEND_PICKUP.address,
    landmark: WEND_PICKUP.landmark,
    hours: WEND_PICKUP.hours,
    photos: [],
    category_ids: ["cat_electronique", "cat_retired"],
    standing: "verified",
  });
  const other = (id: string, zone: string) => ({
    public_id: id,
    name: "Wend Électronique",
    zone: { id: `zone_${zone.toLowerCase()}`, name: zone },
    standing: "verified",
  });
  world.shops.set(PISSY, {
    storefront: {
      ...front(PISSY, "Pissy"),
      categories: [{ id: "cat_electronique", name: "Électronique" }],
      ...more.front,
    },
    other_branches: [other(GOUNGHIN, "Gounghin")],
    ...more.page,
  });
  world.shops.set(GOUNGHIN, { storefront: front(GOUNGHIN, "Gounghin"), other_branches: [other(PISSY, "Pissy")] });
}

const review = (n: number, more: Record<string, unknown> = {}) => ({
  id: `rev_${String(n)}`,
  price_compliance: 5,
  accuracy: 5,
  availability: 4,
  service: 5,
  collection: 3,
  text: "Produit conforme, retrait bien organisé.",
  purchase_month: "2026-11",
  response: { text: "Merci pour votre retour.", responded_at: "2026-11-20T10:00:00Z" },
  ...more,
});

test("an offer's « Voir la boutique » opens its branch's page, and Back returns to the offer (F29, F56)", async () => {
  signIn();
  shops();
  world.shopReviews.set(PISSY, { summary: { reviews: 1 }, items: [review(1)] });
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, { storefront_id: PISSY });
  const url = `/recherches/${intent.id}/offre?offre=${offer.id}`;
  await open(url);
  await press("offer-shop");
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop")).toBeTruthy();
  expect(pages(PISSY)).toHaveLength(1);
  expect(reviewsRead(PISSY)).toHaveLength(1);
  expect(text("shop-name")).toBe("Wend Électronique");
  expect(text("shop-place")).toBe("Électronique · Pissy");
  // « Boutique vérifiée », and what was verified for a screen reader.
  expect(screen.getByTestId("shop-standing").props.accessibilityLabel).toBe(
    `${tb("shop.standing.verified.title")}. ${tb("shop.standing.verified.line")}`,
  );
  expect(text("shop-address-0")).toBe("Rue fictive 12, Pissy");
  expect(text("shop-address-1")).toBe("Repère · Face à la pharmacie fictive");
  expect(text("shop-hours-0")).toBe("Ouverte jusqu’à 18\u00A0h");
  expect(text("shop-hours-1")).toBe("Lundi–vendredi · 8\u00A0h–18\u00A0h");
  expect(screen.getByText(tb("shop.reviews"))).toBeTruthy();
  expect(screen.getByLabelText("Retrait, 3 / 5")).toBeTruthy();
  expect(screen.getByText(/Novembre 2026/u)).toBeTruthy();
  expect(screen.getByText("Merci pour votre retour.")).toBeTruthy();
  expect(screen.queryByTestId("shop-confirm-pickup")).toBeNull();
  await fireEvent.press(screen.getByLabelText(tb("shop.pageTitle")));
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}/offre`);
  expect(persisted()).not.toContain(PISSY);
});

test("the review before reserving and the reservation open it too; none without a public page (F37, F43, F44)", async () => {
  signIn();
  shops();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, { storefront_id: PISSY });
  await open(
    `/reserver?demande=${intent.id}&offre=${offer.id}&version=${String(offer.version)}&total=${String(offer.total_xof)}`,
  );
  await press("reserve-shop");
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  // Looking at the shop reserves nothing.
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  const held = reservation(offer, { storefront_id: PISSY });
  await open(`/reservations/${held.id}`);
  await press("reserve-shop");
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  // Back from the shop returns to the reservation it was opened from.
  await fireEvent.press(screen.getByLabelText(tb("shop.pageTitle")));
  await settle();
  expect(screen).toHavePathname(`/reservations/${held.id}`);
  held.storefront_id = undefined;
  queryClient.clear();
  await open(`/reservations/${held.id}`);
  expect(screen.getByTestId("reserve-pickup")).toBeTruthy();
  expect(screen.queryByTestId("reserve-shop")).toBeNull();
});

test("a guest reads it without signing in", async () => {
  shops();
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop")).toBeTruthy();
  expect(text("shop-place")).toBe("Électronique · Pissy");
  // Nothing is said of what it doesn't have.
  expect(screen.queryByText(tb("shop.reviews"))).toBeNull();
  expect(screen.queryByTestId("shop-products")).toBeNull();
  expect(screen.queryByTestId("shop-plans")).toBeNull();
  // Opened alone, its Back leads to the app's first screen rather than nowhere.
  await fireEvent.press(screen.getByLabelText(tb("shop.pageTitle")));
  await settle();
  expect(screen).not.toHavePathname(`/boutique/${PISSY}`);
});

test("« Changer de succursale » lists the other branches and opens one over this one; Back, or choosing it again, returns (F57)", async () => {
  shops();
  world.shopReviews.set(GOUNGHIN, { summary: { reviews: 1 }, items: [review(1)] });
  await open(`/boutique/${PISSY}`);
  expect(screen.queryByTestId(`shop-branch-${GOUNGHIN}`)).toBeNull();
  const expanded = () =>
    (screen.getByTestId("shop-change").props.accessibilityState as { expanded?: boolean }).expanded;
  expect(expanded()).toBe(false);
  await press("shop-change");
  expect(expanded()).toBe(true);
  expect(screen.getByLabelText("Wend Électronique. Gounghin")).toBeTruthy();
  await press(`shop-branch-${GOUNGHIN}`);
  expect(screen).toHavePathname(`/boutique/${GOUNGHIN}`);
  expect(text("shop-place")).toBe("Gounghin");
  // Another branch's page: its own reviews, and a pickup is that branch's to confirm.
  expect(screen.getByTestId("shop-confirm-pickup")).toBeTruthy();
  expect(screen.getByText(tb("shop.reviewsHere"))).toBeTruthy();
  expect(screen.queryByText(tb("shop.reviews"))).toBeNull();
  // Back returns to the branch it came from, its list closed.
  await fireEvent.press(screen.getByLabelText(tb("shop.pageTitle")));
  await settle();
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  expect(screen.queryByTestId("shop-confirm-pickup")).toBeNull();
  expect(screen.queryByTestId(`shop-branch-${GOUNGHIN}`)).toBeNull();
  // So does choosing it again, rather than opening it over itself.
  await press("shop-change");
  await press(`shop-branch-${GOUNGHIN}`);
  await press("shop-change");
  await press(`shop-branch-${PISSY}`);
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  expect(screen.queryByTestId("shop-confirm-pickup")).toBeNull();
  expect(screen.queryByTestId(`shop-branch-${GOUNGHIN}`)).toBeNull();
});

test("a link that names a branch it never came from opens the branch chosen, not the screen under it", async () => {
  signIn();
  shops();
  const held = reservation(theirOffer(published({ offers_received: 1 })), { storefront_id: PISSY });
  await open(`/reservations/${held.id}`);
  await act(() => {
    router.push(`/boutique/${PISSY}?de=${GOUNGHIN}`);
  });
  await settle();
  await press("shop-change");
  await press(`shop-branch-${GOUNGHIN}`);
  expect(screen).toHavePathname(`/boutique/${GOUNGHIN}`);
});

test("a branch changed to that welcomes no buyer for now speaks of no pickup (F57, F59)", async () => {
  shops({ front: { standing: "closed" } });
  world.shopReviews.set(PISSY, { summary: { reviews: 1 }, items: [review(1)] });
  await open(`/boutique/${PISSY}?de=${GOUNGHIN}`);
  expect(await screen.findByText(tb("shop.standing.closed.title"))).toBeTruthy();
  expect(screen.queryByTestId("shop-confirm-pickup")).toBeNull();
  expect(screen.getByText(tb("shop.reviewsHere"))).toBeTruthy();
});

test("a merchant with one published branch offers no change; a branch that welcomes no buyer for now says so in the list", async () => {
  shops({ page: { other_branches: [] } });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop")).toBeTruthy();
  expect(screen.queryByTestId("shop-change")).toBeNull();
  shops({
    page: {
      other_branches: [
        { public_id: GOUNGHIN, name: "Wend", zone: { id: "zone_gounghin", name: "Gounghin" }, standing: "closed" },
      ],
    },
  });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  await press("shop-change");
  expect(screen.getByLabelText(`Wend. ${tb("shop.standing.closed.title")}. Gounghin`)).toBeTruthy();
});

test("open or not by the server's clock, the page open as the day changes (F58; T1, T4)", async () => {
  shops({ page: { server_time: "2026-12-14T07:59:20Z" } });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText("Fermée · ouvre à 8\u00A0h")).toBeTruthy();
  // The page moves the server's time on every half minute.
  await settle(30_000);
  await settle(30_000);
  expect(screen.getByText("Ouverte jusqu’à 18\u00A0h")).toBeTruthy();
});

/** One of the shop's products, with its price of the day, or without one. */
const RIZ: Entry = { ...TCL, id: "var_riz_25", title: "Riz parfumé · sac de 25\u00A0kg", attributes: [] };
const product = (n: number, amount: number | null, confirmedAt = "2026-12-09T07:40:00Z") => ({
  variant: cardOfEntry({ ...RIZ, id: `var_riz_${String(n)}` }),
  ...(amount === null
    ? {}
    : {
        price: {
          id: `prq_${String(n)}`,
          amount_xof: amount,
          confirmed_at: confirmedAt,
          expires_at: `2026-12-${confirmedAt.startsWith("2026-12-08") ? "09" : "10"}${confirmedAt.slice(10)}`,
        },
      }),
});
const sells = (products: unknown[], count = products.length) => ({ products, product_count: count });
const productsShown = () =>
  screen.queryAllByTestId(/^day-pack-var_riz_\d+$/u).map((one) => String(one.props.testID).slice("day-pack-".length));

test("what the shop sells: four, then all; each opens that product at this shop alone (ADR-100; T4, T64)", async () => {
  const prices = [14_500, 5_700, 16_500, 32_000, 9_000].map((amount, index) => product(index + 1, amount));
  shops({ page: sells(prices, 6) });
  follow({ ...RIZ, id: "var_riz_2" }, [
    { shop: "Alimentation Sana", zone: pissy, amount: 5_000, confirmedAt: "2026-12-09T07:40:00.000Z" },
    { shop: PISSY, zone: pissy, amount: 5_700, confirmedAt: "2026-12-09T07:40:00.000Z", units: 5 },
  ]);
  signIn();
  await open(`/boutique/${PISSY}`);
  const section = screen.getByTestId("shop-products");
  expect(section).toHaveTextContent(/14 500 F/u);
  expect(section).toHaveTextContent(/Confirmé aujourd’hui à 07:40/u);
  expect(productsShown()).toEqual(["var_riz_1", "var_riz_2", "var_riz_3", "var_riz_4"]);
  await press("shop-products-all");
  expect(productsShown()).toEqual(["var_riz_1", "var_riz_2", "var_riz_3", "var_riz_4", "var_riz_5"]);
  expect(screen.queryByTestId("shop-products-all")).toBeNull();
  // It sells one more than the page reads, and says so.
  expect(section).toHaveTextContent(/Les 5 premiers produits sont affichés\./u);
  await press("day-pack-var_riz_2");
  expect(screen).toHavePathname(`/boutique/${PISSY}/produit/var_riz_2`);
  // This shop's price, not the lower one next door; read in the shop's zone, wherever the buyer's are.
  const read = sent("GET", "/v1/daily-prices/var_riz_2")[0];
  expect(new URLSearchParams(read?.query).getAll("zone_id")).toEqual([pissy.id]);
  expect(screen.getByLabelText("5700 francs CFA")).toBeTruthy();
  // Its shop is the page under this one: back to it, not over it.
  await press("listed-see-shop");
  expect(screen).toHavePathname(`/boutique/${PISSY}`);
  expect(pages(PISSY).length).toBeGreaterThan(0);
});

test("a product without a price of the day says so, and opens where it can be asked for, its shop's zone among those (B12; T17)", async () => {
  shops({ page: sells([product(1, null)]) });
  follow({ ...RIZ, id: "var_riz_1" }, [], { sellers: [{ shop: PISSY, zone: pissy }] });
  signIn();
  // The shop is in a zone that isn't one of theirs.
  world.profile = { ...world.profile, zones: [gounghin] };
  await open(`/boutique/${PISSY}`);
  expect(screen.getByTestId("shop-products")).toHaveTextContent(/Prix à voir en boutique/u);
  expect(screen.getByTestId("shop-products")).not.toHaveTextContent(/Demander/u);
  await press("day-pack-var_riz_1");
  expect(screen).toHavePathname("/prix-du-jour/var_riz_1");
  const [read] = sent("GET", "/v1/daily-prices/var_riz_1");
  expect(new URLSearchParams(read?.query).getAll("zone_id")).toEqual([gounghin.id, pissy.id]);
  await press("ask-price");
  expect(sent("POST", "/v1/price-inquiries").map(({ body }) => body)).toEqual([
    { variant_id: "var_riz_1", zone_ids: [gounghin.id, pissy.id] },
  ]);
  // For that visit alone.
  expect(world.profile.zones).toEqual([gounghin]);
});

test("a price past its last instant is said no more, and the shop's page is read again (T2)", async () => {
  shops({ page: sells([product(1, 14_500), product(2, 5_700, "2026-12-08T08:00:20Z")]) });
  await open(`/boutique/${PISSY}`);
  expect(screen.getByTestId("shop-products")).toHaveTextContent(/5 700 F/u);
  shops({ page: { ...sells([]), server_time: "2026-12-09T08:00:21Z" } });
  const before = pages(PISSY).length;
  await settle(10_000);
  await settle(10_000);
  expect(productsShown()).toEqual([]);
  expect(screen.queryByTestId("shop-products")).toBeNull();
  expect(pages(PISSY)).toHaveLength(before + 1);
});

test("an opening is counted once for the shop, a product's too, naming nobody; one that isn't there, never (ADR-100)", async () => {
  const visits = () => sent("POST", `/v1/storefronts/${PISSY}/visits`).map(({ body }) => body);
  shops({ page: sells([product(2, 5_700)]) });
  follow({ ...RIZ, id: "var_riz_2" }, [
    { shop: PISSY, zone: pissy, amount: 5_700, confirmedAt: "2026-12-09T07:40:00.000Z", units: 5 },
  ]);
  await open(`/boutique/${PISSY}`);
  expect(visits()).toEqual([{ opened: "page" }]);
  await press("day-pack-var_riz_2");
  expect(visits()).toEqual([{ opened: "page" }, { opened: "product" }]);
  // Back on the page still open, and read again: the same visit.
  await press("listed-see-shop");
  await settle(31_000);
  expect(visits()).toHaveLength(2);
  await open("/boutique/bq_nowhere");
  expect(sent("POST", "/v1/storefronts/bq_nowhere/visits")).toHaveLength(0);
});

test("« Partager » sends the shop's name and its public page's address, nothing else (T9)", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
  shops();
  await open(`/boutique/${PISSY}`);
  await press("shop-share");
  expect(share.mock.calls).toEqual([
    [{ message: `Découvre Wend Électronique sur Mon Bro\u00A0:\n${String(SITE_URL)}/boutique/${PISSY}` }],
  ]);
});

test("the shop's photos lead its page, each opened large; none, its first letter; none of a closed shop's (F59; T9)", async () => {
  const photo = (name: string) => ({
    url: `https://photos.example/${name}.webp`,
    small_url: `https://photos.example/${name}-640.webp`,
    width: 1200,
    height: 900,
  });
  shops({ front: { photos: [photo("facade")] } });
  await open(`/boutique/${PISSY}`);
  const facade = await screen.findByTestId("shop-photo");
  expect(String(facade.props.accessibilityLabel)).toContain(tb("shop.photoOf", { name: "Wend Électronique" }));
  // The page loads the small copy; the large one waits for the press (T52).
  const small = screen.getByTestId("shop-photo-image", { includeHiddenElements: true });
  expect((small.props as { source: unknown }).source).toEqual({ uri: "https://photos.example/facade-640.webp" });
  await fireEvent.press(facade);
  await fireEvent(screen.getByTestId("shop-photo-whole-box"), "layout", {
    nativeEvent: { layout: { width: 360, height: 640 } },
  });
  const drawn = screen.getByTestId("shop-photo-whole-image").props as { source: { uri: string }[] };
  expect(drawn.source).toEqual([expect.objectContaining({ uri: "https://photos.example/facade.webp" })]);
  // It's the shop's own: no kind, which is the catalog's to say (T71).
  expect(screen.queryByText(tb("find.photoLike"), { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByTestId("shop-photo-whole-close"));

  shops({ front: { photos: [photo("facade"), photo("rayon")] } });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop-photo-2")).toBeTruthy();

  shops();
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  // None: its first letter, which says nothing a screen reader needs.
  expect(await screen.findByTestId("shop-face", { includeHiddenElements: true })).toHaveTextContent("W");
  expect(screen.queryByTestId("shop-face")).toBeNull();

  shops({ front: { standing: "closed", photos: [photo("facade")] } });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText(tb("shop.standing.closed.title"))).toBeTruthy();
  expect(screen.queryByTestId("shop-photo")).toBeNull();
});

test("a branch that welcomes no buyer for now keeps its details and its reviews, and offers nothing; a restricted one says so (F59; FQ42)", async () => {
  const plan = planCardBody(offered({ shop: PISSY }));
  shops({ front: { standing: "closed" }, page: { ...sells([product(1, 14_500)]), campaigns: [plan] } });
  world.shopReviews.set(PISSY, {
    summary: { reviews: 1 },
    items: [review(1, { text: undefined, response: undefined })],
  });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText(tb("shop.standing.closed.title"))).toBeTruthy();
  expect(screen.queryByTestId("shop-products")).toBeNull();
  expect(screen.queryByTestId("shop-plans")).toBeNull();
  expect(screen.queryByTestId("shop-follow")).toBeNull();
  expect(screen.getByTestId("shop-address-0")).toBeTruthy();
  expect(screen.getByTestId("shop-review-rev_1")).toBeTruthy();
  expect(screen.queryByText(tb("shop.response"))).toBeNull();
  shops({ front: { standing: "restricted" } });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText(tb("shop.standing.restricted.line"))).toBeTruthy();
});

test("an unknown shop and one not published read alike, and a failed answer can be tried again (T7)", async () => {
  await open("/boutique/bq_nowhere");
  expect(await screen.findByTestId("shop-gone")).toBeTruthy();
  expect(screen.queryByTestId("shop")).toBeNull();
  // So does an id no shop can have, as a link copied with its full stop: nothing to try again.
  await open(`/boutique/${PISSY}.`);
  expect(await screen.findByTestId("shop-gone")).toBeTruthy();
  expect(pages(`${PISSY}.`)).toHaveLength(1);
  // Another branch's page is no answer to this one.
  shops({ front: { public_id: GOUNGHIN } });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  await settle(10_000);
  expect(screen.getByTestId("shop-failed")).toBeTruthy();
  expect(screen.queryByTestId("shop")).toBeNull();
  shops();
  await press("shop-failed-retry");
  expect(await screen.findByTestId("shop")).toBeTruthy();
});

test("opened offline with nothing read, it says it can't load the shop, and reads it once the connection is back", async () => {
  signIn();
  shops();
  const held = reservation(theirOffer(published({ offers_received: 1 })), { storefront_id: PISSY });
  await open(`/reservations/${held.id}`);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("reserve-shop");
  expect(screen.getByTestId("shop-offline")).toBeTruthy();
  expect(screen.getByTestId("shop-offline-retry")).toBeTruthy();
  expect(pages(PISSY)).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByTestId("shop")).toBeTruthy();
  expect(pages(PISSY)).toHaveLength(1);
});

test("read, then offline: the page as last read, with when; a read that fails again keeps it too (T49)", async () => {
  shops();
  world.shopReviews.set(PISSY, { summary: { reviews: 1 }, items: [review(1)] });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByText(tb("home.offlineTitle"))).toBeTruthy();
  expect(screen.getByText("Dernière actualisation · 9\u00A0décembre à 8\u00A0h")).toBeTruthy();
  expect(text("shop-name")).toBe("Wend Électronique");
  expect(screen.getByTestId("shop-review-rev_1")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.queryByTestId("shop-stale")).toBeNull();
  reply(`GET /v1/storefronts/${PISSY}`, ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await act(() => {
    void queryClient.refetchQueries({ queryKey: ["shop", PISSY] });
  });
  await settle(10_000);
  expect(screen.getByText(tb("shop.failed"))).toBeTruthy();
  expect(text("shop-name")).toBe("Wend Électronique");
  await press("shop-stale-retry");
  expect(screen.queryByTestId("shop-stale")).toBeNull();
});

test("the reviews failing leave the page, and are tried again alone; the newest are said when there are more", async () => {
  shops();
  world.shopReviews.set(PISSY, {
    summary: { reviews: 3 },
    items: [review(1), review(2)],
    next_cursor: "cur_2",
  });
  const path = `GET /v1/storefronts/${PISSY}/reviews`;
  reply(path, ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop")).toBeTruthy();
  await settle(10_000);
  expect(screen.getByTestId("shop-reviews-failed")).toBeTruthy();
  expect(screen.getByTestId("shop-details")).toBeTruthy();
  const read = pages(PISSY).length;
  await press("shop-reviews-retry");
  expect(pages(PISSY)).toHaveLength(read);
  expect(screen.getAllByTestId(/^shop-review-rev_/)).toHaveLength(2);
  expect(text("shop-reviews-newest")).toBe("Les 2 avis les plus récents sont affichés.");
});

test("a shop's page opens from « Les boutiques », « Mes boutiques » (ADR-100), an offer, a reservation, a shop's price of the day, its private answer (ux §08), a listed product at the buyer's price (ADR-097), their review (B22) and the page itself; and shops are listed nowhere else (T62)", () => {
  const sources = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((one) =>
      one.isDirectory() ? sources(join(folder, one.name)) : [join(folder, one.name)],
    );
  const root = join(__dirname, "..");
  const using = (words: RegExp) =>
    [...sources(join(root, "src")), ...sources(join(root, "app"))]
      .filter((file) => /\.tsx?$/.test(file) && words.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(root.length + 1))
      .sort();
  // The page to its other branches, the shops listed, the way every other screen goes, and a guest's way back to the page
  // of the shop they pressed « Suivre » for (src/nav/destination.ts, src/shops/following.ts; T19).
  expect(using(/["'`]\/boutique\//)).toEqual([
    "src/daily/ReservePriceFlow.tsx",
    "src/nav/destination.ts",
    "src/requests/ShopPageFlow.tsx",
    "src/requests/open.ts",
    "src/shops/MyShopsFlow.tsx",
    "src/shops/ShopsFlow.tsx",
    "src/shops/following.ts",
  ]);
  expect(using(/\/v1\/storefronts["'`]/)).toEqual(["src/api/shapes.ts", "src/api/shops.ts"]);
  expect(using(/\bshopsQuery\(/)).toEqual(["src/shops/ShopsFlow.tsx"]);
  expect(using(/toShop\(/)).toEqual([
    "src/daily/AskFlow.tsx",
    "src/daily/DayFlow.tsx",
    "src/daily/ReservePriceFlow.tsx",
    "src/requests/CompareFlow.tsx",
    "src/requests/OneAtShop.tsx",
    "src/requests/ReservationFlow.tsx",
    "src/requests/ReserveFlow.tsx",
    "src/shops/ShopProductFlow.tsx",
  ]);
});
