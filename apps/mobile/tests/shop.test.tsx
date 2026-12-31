// Slice 9 (docs/plans/stage-2-app-storefront.md): B31 · La boutique, over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - reached from an offer (B09), the review before reserving, and a reservation (B22),
//   by the public id the answer names, never from a list of shops (FQ52; ai §1.2); a guest reads it too;
// - the public projection alone (T9), the reviews apart, nothing of it on the phone's storage;
// - « Changer de succursale », and Back to the branch it came from (F57);
// - closed today by the server's clock, until midnight in branch time (F58; T1, T4); a branch that
//   welcomes no buyer for now, or restricted (F59; FQ42);
// - unknown or not published alike (T7); offline before and after a read (T49), a failed read, the
//   reviews failing alone.
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  ben,
  cardOfEntry,
  type Entry,
  follow,
  installFakeApi,
  ouaga2000,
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
    storefront: { ...front(PISSY, "Pissy"), ...more.front },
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
  expect(text("shop-place")).toBe("Pissy · Ouagadougou");
  expect(screen.getByText(tb("shop.standing.verified.line"))).toBeTruthy();
  expect(text("shop-address-0")).toBe("Rue fictive 12, Pissy");
  expect(text("shop-address-1")).toBe("Repère · Face à la pharmacie fictive");
  expect(text("shop-hours-0")).toBe("Lundi–vendredi · 8\u00A0h–18\u00A0h");
  // The categories by the catalog's names; one it doesn't name is left out.
  expect(text("shop-categories")).toBe("Électronique");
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
  expect(text("shop-place")).toBe("Pissy · Ouagadougou");
  expect(screen.getByTestId("shop-reviews-none")).toBeTruthy();
  // Opened alone, its Back leads to the app's first screen rather than nowhere.
  await fireEvent.press(screen.getByLabelText(tb("shop.pageTitle")));
  await settle();
  expect(screen).not.toHavePathname(`/boutique/${PISSY}`);
});

test("« Changer de succursale » lists the other branches and opens one over this one; Back, or choosing it again, returns (F57)", async () => {
  shops();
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
  expect(text("shop-place")).toBe("Gounghin · Ouagadougou");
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
  await open(`/boutique/${PISSY}?de=${GOUNGHIN}`);
  expect(await screen.findByTestId("shop-no-reservations")).toBeTruthy();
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

test("closed today by the server's clock, until midnight in branch time (F58; T1, T4)", async () => {
  shops({ page: { server_time: "2026-12-13T23:59:20Z" } });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByTestId("shop-closed-today")).toBeTruthy();
  expect(screen.getByText("Prochaine ouverture le 14\u00A0décembre à 8\u00A0h.")).toBeTruthy();
  expect(screen.getByText("Dimanche 13\u00A0décembre")).toBeTruthy();
  // The page moves the server's time on every half minute.
  await settle(30_000);
  await settle(30_000);
  expect(screen.queryByTestId("shop-closed-today")).toBeNull();
});

/** One of the shop's prices of the day, as the contract's `StorefrontPrice` has it. */
const RIZ: Entry = { ...TCL, id: "var_riz_25", title: "Riz parfumé · sac de 25\u00A0kg", attributes: [] };
const frontPrice = (n: number, amount: number, confirmedAt = "2026-12-09T07:40:00Z") => ({
  id: `prq_${String(n)}`,
  variant: cardOfEntry({ ...RIZ, id: `var_riz_${String(n)}` }),
  amount_xof: amount,
  confirmed_at: confirmedAt,
  expires_at: `2026-12-${confirmedAt.startsWith("2026-12-08") ? "09" : "10"}${confirmedAt.slice(10)}`,
});
const pricesShown = () =>
  screen.queryAllByTestId(/^day-pack-var_riz_\d+$/u).map((one) => String(one.props.testID).slice("day-pack-".length));

test("the shop's prices of the day: the four latest, then all, each on its card, which opens that exact pack's prices (Stage 3, slice 4b; T4, T64)", async () => {
  const prices = [14_500, 5_700, 16_500, 32_000, 9_000].map((amount, index) => frontPrice(index + 1, amount));
  shops({ page: { prices, price_count: prices.length } });
  signIn();
  await open(`/boutique/${PISSY}`);
  const section = screen.getByTestId("shop-prices");
  expect(section).toHaveTextContent(/14 500 F/u);
  expect(section).toHaveTextContent(/Confirmé aujourd’hui à 07:40/u);
  expect(pricesShown()).toEqual(["var_riz_1", "var_riz_2", "var_riz_3", "var_riz_4"]);
  await press("shop-prices-all");
  expect(pricesShown()).toEqual(["var_riz_1", "var_riz_2", "var_riz_3", "var_riz_4", "var_riz_5"]);
  expect(screen.queryByTestId("shop-prices-all")).toBeNull();
  // The price's kind, and what a press on a card does, are on the page (T49).
  expect(screen.getByText(tb("daily.retail"))).toBeTruthy();
  expect(screen.getAllByText(tb("daily.compare")).length).toBeGreaterThan(0);
  await press("day-pack-var_riz_2");
  expect(sent("GET", "/v1/daily-prices/var_riz_2")).toHaveLength(1);
});

test("a price of the day goes back to that pack's comparison when the page was opened from it, with the zones added there (T17)", async () => {
  signIn();
  follow(RIZ, [{ shop: "Wend", zone: ouaga2000, amount: 14_000, confirmedAt: "2026-12-09T07:40:00.000Z" }]);
  shops({ page: { prices: [{ ...frontPrice(1, 14_000), variant: cardOfEntry(RIZ) }], price_count: 1 } });
  const found = world.shops.get(PISSY);
  if (found) world.shops.set("wend", { ...found, storefront: { ...(found.storefront as Front), public_id: "wend" } });
  await open(`/prix-du-jour/${RIZ.id}`);
  await press("day-widen");
  await press(`publish-zone-${ouaga2000.id}`);
  await press("zones-done");
  await press(`day-shop-qte_wend_var_riz_25`);
  await press(`day-pack-${RIZ.id}`);
  expect(testRouter.canGoBack()).toBe(false);
  expect(screen.getByTestId("day-zones")).toHaveTextContent(/Ouaga 2000/u);
  expect(screen.getByTestId("day-summary")).toHaveTextContent(/14 000 F CFA/u);
});

test("a price past its last instant leaves the shop's page, which is read again; with none, nothing is said of them (T2)", async () => {
  shops({ page: { prices: [frontPrice(1, 14_500), frontPrice(2, 5_700, "2026-12-08T08:00:20Z")], price_count: 2 } });
  await open(`/boutique/${PISSY}`);
  expect(pricesShown()).toEqual(["var_riz_1", "var_riz_2"]);
  shops({ page: { prices: [], price_count: 0, server_time: "2026-12-09T08:00:21Z" } });
  const before = pages(PISSY).length;
  await settle(10_000);
  await settle(10_000);
  expect(pricesShown()).toEqual([]);
  expect(screen.queryByTestId("shop-prices")).toBeNull();
  expect(pages(PISSY)).toHaveLength(before + 1);
});

test("the shop's photos lead its page, each opened large; none, « Pas de photo »; none of a closed shop's (F59; T9)", async () => {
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
  expect(await screen.findByText(tb("find.photoNone"), { includeHiddenElements: true })).toBeTruthy();

  shops({ front: { standing: "closed", photos: [photo("facade")] } });
  queryClient.clear();
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText(tb("shop.standing.closed.title"))).toBeTruthy();
  expect(screen.queryByTestId("shop-photo")).toBeNull();
});

test("a branch that welcomes no buyer for now keeps its details and its reviews; a restricted one says so (F59; FQ42)", async () => {
  shops({ front: { standing: "closed" } });
  world.shopReviews.set(PISSY, {
    summary: { reviews: 1 },
    items: [review(1, { text: undefined, response: undefined })],
  });
  await open(`/boutique/${PISSY}`);
  expect(await screen.findByText(tb("shop.standing.closed.title"))).toBeTruthy();
  expect(screen.getByTestId("shop-no-reservations")).toBeTruthy();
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
  expect(screen.getByTestId("shop-reviews-loading")).toBeTruthy();
  await settle(10_000);
  expect(screen.getByTestId("shop-reviews-failed")).toBeTruthy();
  expect(screen.getByTestId("shop-details")).toBeTruthy();
  const read = pages(PISSY).length;
  await press("shop-reviews-retry");
  expect(pages(PISSY)).toHaveLength(read);
  expect(screen.getAllByTestId(/^shop-review-rev_/)).toHaveLength(2);
  expect(text("shop-reviews-newest")).toBe("Les 2 avis les plus récents sont affichés.");
});

test("no screen lists shops or opens a shop's page but an offer, a reservation, a shop's price of the day, its private answer (ux §08), a listed product at the buyer's price (ADR-097), their review (B22), a shop the buyer keeps (B26) and the page itself (FQ52; ai §1.2)", () => {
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
  // The page to its other branches, the way every other screen goes, and a guest's way back to the page they
  // were on when they signed in to keep it (src/nav/destination.ts, T19).
  expect(using(/["'`]\/boutique\//)).toEqual([
    "src/nav/destination.ts",
    "src/requests/ShopPageFlow.tsx",
    "src/requests/open.ts",
  ]);
  expect(using(/toShop\(/)).toEqual([
    "src/daily/AskFlow.tsx",
    "src/daily/DayFlow.tsx",
    "src/daily/ReservePriceFlow.tsx",
    "src/requests/CompareFlow.tsx",
    "src/requests/ListedFlow.tsx",
    "src/requests/ReservationFlow.tsx",
    "src/requests/ReserveFlow.tsx",
    "src/saved/SavedFlow.tsx",
  ]);
});
