// B22 at a shop's price of the day and at its private answer (Stage 3, slice 7; A01;
// docs/plans/stage-3-app-reserve-price.md), over Expo Router's testing library and the fake API:
// - compared on B11, reserved at the shop chosen, one reservation, at the total the server confirms;
// - a price at its 24th hour, or withdrawn, can't be reserved (T2); another amount is ticked first, the same
//   amount confirmed again isn't asked about (T27);
// - one key until the server has answered (T54); five at most, and no more than the shop has (FQ115, T24);
// - a shop outside Mes zones is said, and accepted for this reservation alone (T18); a guest signs in and
//   lands on the same shop's price (T19);
// - a private answer is its buyer's alone (T7, T11), and nothing of a reservation is kept on the phone (T14).
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  app,
  askedFor,
  ben,
  dayPriceId,
  follow,
  gounghin,
  held,
  installFakeApi,
  newAccount,
  ouaga,
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  WEND_PICKUP,
  type Entry,
  type FakeAnswer,
  type FakeDayPrice,
  type FakePack,
  world,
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

const PREVIEW = "/v1/reservation-previews";
const RESERVE = "/v1/reservations";
const RIZ: Entry = {
  ...TCL,
  id: "var_riz_25",
  title: "Riz parfumé · Marque du Marché · sac de 25 kg",
  brand: "Marque du Marché",
  attributes: [],
};
const page = `/prix-du-jour/${RIZ.id}`;

/** Maison Awa's price, confirmed at 07:30; the server reads at 08:00 on 9 December 2026. */
const awa = (more: Partial<FakeDayPrice> = {}): FakeDayPrice => ({
  shop: "Maison Awa",
  zone: gounghin,
  amount: 14_500,
  confirmedAt: "2026-12-09T07:30:00.000Z",
  units: 6,
  ...more,
});
/** Cheaper, and it never counted its stock. */
const wend = (): FakeDayPrice => ({
  shop: "Alimentation Wend",
  zone: pissy,
  amount: 14_000,
  confirmedAt: "2026-12-09T07:00:00.000Z",
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
function signIn(zones = [gounghin, pissy]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones };
}
async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(text: string) {
  await fireEvent.changeText(screen.getByTestId("reserve-quantity"), text);
  await settle();
}
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const shown = (testID: string) => {
  const children: unknown = screen.getByTestId(testID).props.children;
  // The room kept after a last word (src/ui/Txt.tsx `Room`) isn't one of its words.
  return plain(
    [children]
      .flat()
      .filter((one) => typeof one === "string")
      .join(""),
  );
};
const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
const lost = async (next: () => Response) => {
  next();
  await Promise.resolve();
  throw new TypeError("Network request failed");
};

type Made = { branch: object };

/** The server judges at once; its answer waits for `arrives`, or is lost then. */
function slowly({ lose = false } = {}) {
  let end: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    end = resolve;
  });
  return {
    answer: async (next: () => Response) => {
      const judged = next();
      await gate;
      if (lose) throw new TypeError("Network request failed");
      return judged;
    },
    arrives: async () => {
      end();
      await settle();
    },
  };
}
const goBack = async () => {
  await act(() => {
    void testRouter.back();
  });
  await settle();
};

/** The rice compared on B11, and Maison Awa's review opened from it. */
async function review(pack: FakePack, before: () => void = () => undefined) {
  signIn();
  await open(page);
  before();
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
}
const reviewUrl = (pack: FakePack) => `${page}/reserver?prix=${dayPriceId(pack, { shop: "Maison Awa" })}`;

test("compared, then reserved at the shop chosen, once, at the total the server confirms (A01)", async () => {
  const pack = follow(RIZ, [wend(), awa()]);
  signIn();
  await open(page);
  // One button a shop: the cheapest never counted its stock, so its page (FQ111).
  expect(screen.getByTestId("day-shop-qte_alimentation_wend_var_riz_25")).toBeTruthy();
  expect(screen.queryByTestId("day-reserve-qte_alimentation_wend_var_riz_25")).toBeNull();
  const reserve = `day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`;
  expect(screen.queryByTestId("day-shop-qte_maison_awa_var_riz_25")).toBeNull();
  expect(screen.getByTestId(reserve).props.accessibilityLabel).toBe("Réserver · Maison Awa · Gounghin");
  // Reservable or not, a shop's card and its button look the same: a filled « Réserver » would recommend one (T73).
  const look = (testID: string) => JSON.stringify(StyleSheet.flatten(screen.getByTestId(testID).props.style));
  expect(look(reserve)).toBe(look("day-shop-qte_alimentation_wend_var_riz_25"));
  expect(look(`day-price-${dayPriceId(pack, { shop: "Maison Awa" })}`)).toBe(
    look("day-price-qte_alimentation_wend_var_riz_25"),
  );
  await press(reserve);
  expect(screen).toHavePathname(`${page}/reserver`);
  expect(screen.getByTestId("reserve")).toBeTruthy();
  expect(shown("reserve-pay-amount")).toBe("14 500 F CFA");
  expect(screen.getByText("Maison Awa · Gounghin")).toBeTruthy();
  expect(screen.getByText(WEND_PICKUP.address)).toBeTruthy();
  expect(screen.getByText("Neuf")).toBeTruthy();
  // What a day's price doesn't say isn't there: no warranty, no fee; and one costs what's shown.
  expect(screen.queryByText(tb("reserve.warranty"))).toBeNull();
  expect(screen.queryByTestId("reserve-rows")).toBeNull();
  expect(screen.queryByTestId("reserve-outside")).toBeNull();
  expect(screen.queryByTestId("reserve-accept")).toBeNull();
  await type("3");
  expect(shown("reserve-pay-amount")).toBe("43 500 F CFA");
  expect(screen.getByTestId("reserve-rows")).toHaveTextContent(/Prix unitaire\s*14.500 F CFA/u);
  // Nothing is held until « Réserver ».
  expect(sent("POST", RESERVE)).toEqual([]);
  await press("reserve-confirm");
  const [made, ...others] = sent("POST", RESERVE);
  expect(others).toEqual([]);
  expect(made?.key).toBeTruthy();
  expect(made?.body).toEqual({
    source: { type: "daily_price", price_id: "qte_maison_awa_var_riz_25", price_version: 1 },
    variant_id: RIZ.id,
    quantity: 3,
    accepted_total_xof: 43_500,
  });
  expect(screen).toHavePathname("/reservations/res_1");
  expect(world.reservations).toHaveLength(1);
  expect(pack.prices.find((one) => one.shop === "Maison Awa")?.units).toBe(3);
  // From no request: no conversation and no search to resume.
  expect(screen.queryByText(tb("reserve.conversation"))).toBeNull();
});

test("reserved, the prices are closed with their review: the way back is the page before them", async () => {
  const pack = follow(RIZ, [awa()]);
  signIn();
  await open("/accueil");
  await press("home-prices-compare");
  await press(`day-pack-${RIZ.id}`);
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  await press("reserve-confirm");
  expect(screen).toHavePathname("/reservations/res_1");
  await goBack();
  expect(screen).toHavePathname("/accueil");
});

test("a price at its 24th hour can't be reserved: said on the page, and refused by the server (T2, R2)", async () => {
  const pack = follow(RIZ, [awa({ confirmedAt: "2026-12-08T08:01:00.000Z" })]);
  await review(pack);
  expect(screen.getByTestId("reserve-confirm")).toBeTruthy();
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  world.priceTime = "2026-12-09T08:01:00.000Z";
  await pass(60_000);
  expect(screen.getByTestId("reserve-refused")).toBeTruthy();
  expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
  expect(said).toHaveBeenCalledWith("Ce prix n’est plus disponible.");
  expect(screen.queryByTestId("reserve-confirm")).toBeNull();
  await press("reserve-others");
  expect(screen).toHavePathname(page);
  expect(sent("POST", RESERVE)).toEqual([]);
});

test("ended on the server while the phone still shows it: refused, read again, and gone", async () => {
  await review(follow(RIZ, [awa({ confirmedAt: "2026-12-08T08:10:00.000Z" })]));
  world.priceTime = "2026-12-09T08:10:00.000Z";
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)).toHaveLength(1);
  expect(world.reservations).toEqual([]);
  expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
});

test("another amount since the comparison: the old total beside the new, nothing sent until that total is ticked (F40, T27)", async () => {
  const price = awa();
  const pack = follow(RIZ, [price]);
  await review(pack, () => {
    Object.assign(price, { amount: 15_000, version: 2 });
  });
  expect(screen.getByTestId("reserve-changed-page")).toBeTruthy();
  expect(shown("reserve-old-total")).toBe("14 500 F CFA");
  expect(shown("reserve-new-total")).toBe("15 000 F CFA");
  expect(disabled("reserve-confirm")).toBe(true);
  // What the button waits for is said over it, and with it (ux §04).
  expect(shown("reserve-waits")).toBe(tb("reserve.tickFirst"));
  expect(screen.getByTestId("reserve-confirm").props.accessibilityHint).toBe(tb("reserve.tickFirst"));
  await press("reserve-tick");
  expect(screen.queryByTestId("reserve-waits")).toBeNull();
  expect(disabled("reserve-confirm")).toBe(false);
  // The total ticked is that one: for two, it's another.
  await type("2");
  expect(shown("reserve-old-total")).toBe("29 000 F CFA");
  expect(shown("reserve-new-total")).toBe("30 000 F CFA");
  expect(disabled("reserve-confirm")).toBe(true);
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)).toEqual([]);
  await press("reserve-tick");
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)[0]?.body).toMatchObject({
    source: { price_version: 2 },
    quantity: 2,
    accepted_total_xof: 30_000,
  });
  expect(screen).toHavePathname("/reservations/res_1");
});

test("another amount, at a shop outside the buyer's zones: both boxes are asked for, then the one left", async () => {
  const price = awa({ zone: patteDoie });
  const pack = follow(RIZ, [price]);
  signIn();
  await open(page);
  await press("day-widen");
  await press(`publish-zone-${patteDoie.id}`);
  await press("zones-done");
  const id = dayPriceId(pack, { shop: "Maison Awa" });
  Object.assign(price, { amount: 15_000, version: 2 });
  await press(`day-reserve-${id}`);
  expect(shown("reserve-waits")).toBe(tb("reserve.tickBoth"));
  await press("reserve-tick");
  expect(shown("reserve-waits")).toBe(tb("reserve.tickFirst"));
  await press("reserve-accept");
  expect(screen.queryByTestId("reserve-waits")).toBeNull();
  expect(disabled("reserve-confirm")).toBe(false);
});

test("« Refuser ce changement » goes back to the prices and reserves nothing", async () => {
  const price = awa();
  await review(follow(RIZ, [price]), () => {
    Object.assign(price, { amount: 15_000, version: 2 });
  });
  await press("reserve-refuse");
  expect(screen).toHavePathname(page);
  expect(sent("POST", RESERVE)).toEqual([]);
});

test("the same amount confirmed again: nothing to check, and the version sent is the one read since (T27)", async () => {
  const price = awa();
  await review(follow(RIZ, [price]), () => {
    Object.assign(price, { version: 2, confirmedAt: "2026-12-09T07:59:00.000Z" });
  });
  expect(screen.getByTestId("reserve")).toBeTruthy();
  expect(screen.queryByTestId("reserve-tick")).toBeNull();
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)[0]?.body).toMatchObject({ source: { price_version: 2 }, accepted_total_xof: 14_500 });
});

test("changed while the review is open: refused, read again without saying it's gone, then the new total to tick", async () => {
  const price = awa();
  await review(follow(RIZ, [price]));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  Object.assign(price, { amount: 13_900, version: 2 });
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)).toHaveLength(1);
  expect(world.reservations).toEqual([]);
  expect(shown("reserve-old-total")).toBe("14 500 F CFA");
  expect(shown("reserve-new-total")).toBe("13 900 F CFA");
  expect(said).not.toHaveBeenCalledWith(tb("reserve.priceGone"));
  // Read once, not in a loop.
  const reads = sent("GET", `/v1/daily-prices/${RIZ.id}`).length;
  await pass(20_000);
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toHaveLength(reads);
  await press("reserve-tick");
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("still refused at the version just read (its shop suspended meanwhile): gone, with one read more", async () => {
  await review(follow(RIZ, [awa()]));
  const reads = sent("GET", `/v1/daily-prices/${RIZ.id}`).length;
  reply(`POST ${RESERVE}`, refusal(409, "PRICE_STALE"));
  await press("reserve-confirm");
  expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
  await pass(20_000);
  expect(sent("GET", `/v1/daily-prices/${RIZ.id}`)).toHaveLength(reads + 1);
});

test("a lost answer is sent again as it was, under its key, even left and opened again: one reservation (T54)", async () => {
  const pack = follow(RIZ, [awa()]);
  await review(pack);
  await type("2");
  reply(`POST ${RESERVE}`, lost);
  await press("reserve-confirm");
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
  // What was sent can't be changed meanwhile, and says how many.
  expect(screen.queryByTestId("reserve-quantity")).toBeNull();
  expect(screen.getByText("Neuf · quantité 2")).toBeTruthy();
  expect(shown("reserve-pay-amount")).toBe("29 000 F CFA");
  const previews = sent("POST", PREVIEW).length;
  await goBack();
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
  // The server may have made it: nothing else is asked until that's known.
  expect(sent("POST", PREVIEW)).toHaveLength(previews);
  await press("reserve-confirm");
  const tries = sent("POST", RESERVE);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
  expect(world.reservations).toHaveLength(1);
  expect(screen).toHavePathname("/reservations/res_1");
});

test("a sixth unit can't be asked for, nor none (FQ115)", async () => {
  await review(follow(RIZ, [awa({ units: 40 })]));
  for (const typed of ["6", "0", "12"]) {
    await type(typed);
    expect(screen.getByText("Saisis une quantité entre 1 et 5.")).toBeTruthy();
    expect(screen.queryByTestId("reserve-pay")).toBeNull();
    expect(disabled("reserve-confirm")).toBe(true);
    await press("reserve-confirm");
  }
  // Emptied to type another: held, and nothing refused yet.
  await type("");
  expect(screen.queryByText("Saisis une quantité entre 1 et 5.")).toBeNull();
  expect(screen.getByText("De 1 à 5.")).toBeTruthy();
  expect(disabled("reserve-confirm")).toBe(true);
  expect(sent("POST", RESERVE)).toEqual([]);
  expect(sent("POST", PREVIEW).map((one) => (one.body as { quantity: number }).quantity)).toEqual([1]);
  await type("5");
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)[0]?.body).toMatchObject({ quantity: 5, accepted_total_xof: 72_500 });
});

test("« Réserver » waits for the server to judge the quantity typed", async () => {
  await review(follow(RIZ, [awa()]));
  const slow = held();
  reply(`POST ${PREVIEW}`, slow.reply);
  await type("2");
  expect(shown("reserve-pay-amount")).toBe("29 000 F CFA");
  expect(disabled("reserve-confirm")).toBe(true);
  await slow.release();
  await settle();
  expect(disabled("reserve-confirm")).toBe(false);
});

test("fewer than asked: how many are left, under the quantity, and a smaller one goes through (T24)", async () => {
  await review(follow(RIZ, [awa({ units: 2 })]));
  await type("3");
  expect(screen.getByText("Il n’en reste que 2.")).toBeTruthy();
  expect(screen.getByText(WEND_PICKUP.address)).toBeTruthy();
  expect(disabled("reserve-confirm")).toBe(true);
  await type("2");
  expect(screen.queryByText("Il n’en reste que 2.")).toBeNull();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("taken by someone else before « Réserver »: fewer, then none, and nothing is reserved (T24)", async () => {
  const price = awa({ units: 3 });
  await review(follow(RIZ, [price]));
  await type("3");
  price.units = 1;
  await press("reserve-confirm");
  expect(screen.getByText("Il n’en reste qu’un.")).toBeTruthy();
  await type("1");
  price.units = 0;
  await press("reserve-confirm");
  expect(screen.getByTestId("reserve-stock")).toBeTruthy();
  expect(screen.getByTestId("reserve-title")).toHaveTextContent("Il n’en reste plus à réserver.");
  expect(world.reservations).toEqual([]);
  await press("reserve-others");
  expect(screen).toHavePathname(page);
});

test("already held at that shop: said, with the way to the reservations (FQ115)", async () => {
  const pack = follow(RIZ, [awa()]);
  await review(pack);
  await press("reserve-confirm");
  await act(() => {
    void testRouter.push(reviewUrl(pack));
  });
  await settle();
  expect(screen.getByText("Tu as déjà réservé ce produit dans cette boutique.")).toBeTruthy();
  await press("reserve-others");
  expect(screen).toHavePathname("/moi/reservations");
  expect(world.reservations).toHaveLength(1);
});

const FULL =
  "Tu as trop de réservations en cours dans Le Prix du Jour. Retire un achat ou annule une réservation pour continuer.";

test("five already held at such prices, one collected makes room: said, with the way to them (FQ117)", async () => {
  const pack = follow(RIZ, [awa()]);
  for (const size of ["1", "2", "3", "4", "5"]) {
    const other = follow({ ...RIZ, id: `var_riz_${size}`, title: `Riz brisé · sac de ${size} kg` }, [awa()]);
    signIn();
    await open(`/prix-du-jour/${other.entry.id}/reserver?prix=${dayPriceId(other, { shop: "Maison Awa" })}`);
    await press("reserve-confirm");
    await screen.unmount();
    queryClient.clear();
  }
  expect(world.reservations).toHaveLength(5);
  await review(pack);
  expect(screen.getByText(FULL)).toBeTruthy();
  expect(screen.queryByTestId("reserve-confirm")).toBeNull();
  await press("reserve-others");
  expect(screen).toHavePathname("/moi/reservations");
  const [first] = world.reservations;
  if (first) Object.assign(first, { state: "collected" });
  await act(() => {
    void testRouter.push(reviewUrl(pack));
  });
  await settle();
  expect(screen.queryByText(FULL)).toBeNull();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(6);
});

test("the fifth taken on another phone meanwhile: refused as it's reserved, never said unconfirmed (FQ117, T54)", async () => {
  const pack = follow(RIZ, [awa()]);
  await review(pack);
  reply(`POST ${RESERVE}`, refusal(409, "RESERVATION_LIMIT"));
  await press("reserve-confirm");
  expect(screen.getByText(FULL)).toBeTruthy();
  expect(screen.queryByText(tb("reserve.unconfirmedTitle"))).toBeNull();
  expect(sent("POST", RESERVE)).toHaveLength(1);
});

test("a shop in a zone added for this comparison is said, and accepted for this reservation alone (T18)", async () => {
  const pack = follow(RIZ, [awa({ zone: patteDoie })]);
  signIn();
  await open(page);
  expect(screen.queryByTestId(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`)).toBeNull();
  await press("day-widen");
  await press(`publish-zone-${patteDoie.id}`);
  await press("zones-done");
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  // Its address, then the zone, to accept before anything can be reserved.
  expect(screen.getByText(WEND_PICKUP.address)).toBeTruthy();
  expect(screen.getByTestId("reserve-outside")).toHaveTextContent("Retrait à Patte d’Oie, en dehors de tes zones.");
  expect(screen.getByTestId("reserve-accept")).toHaveTextContent("Je peux retirer l’article à Patte d’Oie.");
  expect(disabled("reserve-confirm")).toBe(true);
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)).toEqual([]);
  expect(shown("reserve-waits")).toBe(tb("reserve.tickFirst"));
  // A quantity nobody can take is what it waits for first, said at its field.
  await type("9");
  expect(screen.queryByTestId("reserve-waits")).toBeNull();
  await type("1");
  await press("reserve-accept");
  // Another quantity asks nothing more of it; unticked, it's held again.
  await type("2");
  expect(disabled("reserve-confirm")).toBe(false);
  await press("reserve-accept");
  expect(disabled("reserve-confirm")).toBe(true);
  await press("reserve-accept");
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)[0]?.body).toMatchObject({
    source: { type: "daily_price", accepted_zone_id: patteDoie.id },
  });
  expect(world.reservations).toHaveLength(1);
  expect(world.profile.zones).toEqual([gounghin, pissy]);
  expect(sent("PATCH", "/v1/me")).toEqual([]);
});

/** Signs in as a guest is asked to, from B11's « Réserver ». */
async function signInFromHere() {
  expect(screen).toHavePathname("/connexion");
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
}

test("a guest signs in and lands on that shop's price, in a zone their account doesn't have (T18, T19)", async () => {
  const pack = follow(RIZ, [awa()]);
  world.profile = { ...ben(), zones: [pissy] };
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await open(page);
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  await signInFromHere();
  expect(screen).toHavePathname(`${page}/reserver`);
  expect(shown("reserve-pay-amount")).toBe("14 500 F CFA");
  // Nothing was reserved in their place, and that zone isn't one of theirs.
  expect(sent("POST", RESERVE)).toEqual([]);
  await press("reserve-accept");
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("a new account chooses its zones first, then finds the same price", async () => {
  const pack = follow(RIZ, [awa()]);
  world.profile = newAccount();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await open(page);
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  await signInFromHere();
  expect(screen).toHavePathname("/preferences");
  world.profile = { ...ben(), zones: [gounghin] };
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  });
  await goBack();
  expect(screen).toHavePathname(`${page}/reserver`);
  expect(shown("reserve-pay-amount")).toBe("14 500 F CFA");
});

test("a guest never reads the review: the comparison instead", async () => {
  const pack = follow(RIZ, [awa()]);
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await open(reviewUrl(pack));
  expect(screen).toHavePathname(page);
  expect(sent("POST", PREVIEW)).toEqual([]);
});

test("a pack no longer followed, or a price that isn't there, reads gone and asks nothing (T7)", async () => {
  const pack = follow(RIZ, [awa()], { followed: false });
  signIn();
  await open(reviewUrl(pack));
  expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
  await screen.unmount();
  pack.followed = true;
  await open(`${page}/reserver?prix=qte_personne`);
  expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
  expect(sent("POST", PREVIEW)).toEqual([]);
});

test("opened with a copy of the comparison already there: the review reads the price again before it shows one (T27)", async () => {
  const price = awa();
  const pack = follow(RIZ, [price]);
  signIn();
  await open(page);
  const slow = held();
  reply(`GET /v1/daily-prices/${RIZ.id}`, slow.reply);
  Object.assign(price, { amount: 15_000, version: 2 });
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  expect(screen.getByText(tb("reserve.loading"))).toBeTruthy();
  expect(sent("POST", PREVIEW)).toEqual([]);
  await slow.release();
  await settle();
  expect(shown("reserve-new-total")).toBe("15 000 F CFA");
});

test("offline: « Réserver » is held on the comparison, and the review says it can't check (T52)", async () => {
  const pack = follow(RIZ, [awa()]);
  signIn();
  await open(page);
  const reserve = `day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`;
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(disabled(reserve)).toBe(true);
  await press(reserve);
  expect(screen).toHavePathname(page);
  await act(() => {
    void testRouter.push(reviewUrl(pack));
  });
  await settle();
  expect(screen.getByTestId("reserve-offline")).toBeTruthy();
  expect(sent("POST", PREVIEW)).toEqual([]);
});

test("the pickup that can't be checked stops the review, with a retry; too many tries say the wait", async () => {
  const pack = follow(RIZ, [awa()]);
  reply(`POST ${PREVIEW}`, ...Array.from({ length: 3 }, () => refusal(500, "INTERNAL")));
  signIn();
  await open(reviewUrl(pack));
  await pass(20_000);
  expect(screen.getByTestId("reserve-failed")).toBeTruthy();
  await press("reserve-retry-read");
  expect(screen.getByTestId("reserve-confirm")).toBeTruthy();
  reply(`POST ${RESERVE}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
  await press("reserve-confirm");
  expect(screen.getByText(tooManyTitle(40))).toBeTruthy();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("refused for a reason no word of the page has: it can't be reserved, and the way back", async () => {
  await review(follow(RIZ, [awa()]));
  reply(`POST ${RESERVE}`, refusal(422, "INVALID_REQUEST", { param: "source.accepted_zone_id" }));
  await press("reserve-confirm");
  expect(screen.getByText("Ce prix ne peut pas être réservé.")).toBeTruthy();
  expect(screen.getByTestId("reserve-others")).toHaveTextContent("Revenir aux prix");
});

test.each([
  ["at another branch", (body: Made) => ({ branch: { ...body.branch, id: "bra_other" } })],
  ["at another total", () => ({ total_xof: 14_400 })],
  ["for another quantity", () => ({ quantity: 2 })],
  ["from an offer", () => ({ source: "offer", intent_id: "int_9", offer_id: "off_9", offer_version: 1 })],
  ["from a private answer", () => ({ source: "price_answer" })],
])("a reservation answered %s than the one reviewed is no answer", async (_, other) => {
  await review(follow(RIZ, [awa()]));
  reply(`POST ${RESERVE}`, async (next) => {
    const body = (await next().json()) as Made;
    return new Response(JSON.stringify({ ...body, ...other(body) }), {
      status: 201,
      headers: { "content-type": "application/json" },
    });
  });
  await press("reserve-confirm");
  expect(screen).toHavePathname(`${page}/reserver`);
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
});

describe("while « Réserver » is on its way", () => {
  const sentSlowly = async (pack: FakePack) => {
    await review(pack);
    const slow = slowly();
    reply(`POST ${RESERVE}`, slow.answer);
    return slow;
  };

  test("two presses send it once, and nothing can be changed meanwhile (T54)", async () => {
    const slow = await sentSlowly(follow(RIZ, [awa()]));
    const button = screen.getByTestId("reserve-confirm");
    await fireEvent.press(button);
    await fireEvent.press(button);
    await settle();
    expect(sent("POST", RESERVE)).toHaveLength(1);
    expect(disabled("reserve-confirm")).toBe(true);
    expect(screen.getByTestId("reserve-quantity").props.editable).toBe(false);
    await slow.arrives();
    expect(screen).toHavePathname("/reservations/res_1");
  });

  test("left and opened again: the same try, as it was sent, then its reservation (T54)", async () => {
    const pack = follow(RIZ, [awa()]);
    const slow = await sentSlowly(pack);
    await type("2");
    await press("reserve-confirm");
    await goBack();
    expect(screen).toHavePathname(page);
    await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
    expect(screen.queryByTestId("reserve-quantity")).toBeNull();
    expect(screen.getByText("Neuf · quantité 2")).toBeTruthy();
    expect(screen.queryByTestId("reserve-notice")).toBeNull();
    expect(disabled("reserve-confirm")).toBe(true);
    await press("reserve-confirm");
    await slow.arrives();
    expect(sent("POST", RESERVE)).toHaveLength(1);
    expect(screen).toHavePathname("/reservations/res_1");
  });

  test("left for good: the page the buyer is on stays, and the review says it's reserved", async () => {
    const pack = follow(RIZ, [awa()]);
    const slow = await sentSlowly(pack);
    await press("reserve-confirm");
    await goBack();
    await slow.arrives();
    expect(screen).toHavePathname(page);
    await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
    expect(screen.getByText("Tu as déjà réservé ce produit dans cette boutique.")).toBeTruthy();
    expect(screen.queryByText(tb("reserve.unconfirmedTitle"))).toBeNull();
    expect(sent("POST", RESERVE)).toHaveLength(1);
  });

  test("lost after the buyer left: opened again, it's said unconfirmed, and retried under its key", async () => {
    const pack = follow(RIZ, [awa()]);
    await review(pack);
    const slow = slowly({ lose: true });
    reply(`POST ${RESERVE}`, slow.answer);
    await press("reserve-confirm");
    await goBack();
    await slow.arrives();
    await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
    expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
    await press("reserve-confirm");
    const [first, second, ...more] = sent("POST", RESERVE);
    expect(more).toEqual([]);
    expect(second?.key).toBe(first?.key);
    expect(world.reservations).toHaveLength(1);
  });

  test("the price's last instant meanwhile says nothing: the server has judged it already (T2)", async () => {
    const slow = await sentSlowly(follow(RIZ, [awa({ confirmedAt: "2026-12-08T08:01:00.000Z" })]));
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    said.mockClear();
    await press("reserve-confirm");
    world.priceTime = "2026-12-09T08:01:00.000Z";
    await pass(60_000);
    expect(screen.getByTestId("reserve")).toBeTruthy();
    expect(shown("reserve-pay-amount")).toBe("14 500 F CFA");
    expect(said).not.toHaveBeenCalled();
    await slow.arrives();
    expect(screen).toHavePathname("/reservations/res_1");
  });

  test("the session over: nothing of the try is written back into the emptied memory (T14)", async () => {
    const pack = follow(RIZ, [awa()]);
    await review(pack);
    const slow = slowly({ lose: true });
    reply(`POST ${RESERVE}`, slow.answer);
    await press("reserve-confirm");
    await act(() => {
      queryClient.clear();
    });
    await slow.arrives();
    const kept = queryClient.getQueriesData({ queryKey: ["reserve-unanswered"] }).map(([, data]) => data ?? null);
    expect(kept.filter((one) => one !== null)).toEqual([]);
  });
});

test("a try kept for one shop is no other shop's", async () => {
  const pack = follow(RIZ, [awa(), awa({ shop: "Boutique A", amount: 15_200 })]);
  await review(pack);
  reply(`POST ${RESERVE}`, lost);
  await press("reserve-confirm");
  await goBack();
  await press(`day-reserve-${dayPriceId(pack, { shop: "Boutique A" })}`);
  expect(screen.queryByText(tb("reserve.unconfirmedTitle"))).toBeNull();
  expect(shown("reserve-pay-amount")).toBe("15 200 F CFA");
  await press("reserve-confirm");
  const [first, second] = sent("POST", RESERVE);
  expect(second?.key).not.toBe(first?.key);
  expect(second?.body).toMatchObject({ accepted_total_xof: 15_200 });
});

test("an unanswered try is said, asks the server nothing more, and keeps its key through too many tries (T54)", async () => {
  await review(follow(RIZ, [awa()]));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  reply(`POST ${RESERVE}`, lost, refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
  const previews = sent("POST", PREVIEW).length;
  await press("reserve-confirm");
  expect(said).toHaveBeenCalledWith(`${tb("reserve.unconfirmedTitle")}. ${tb("reserve.unconfirmedBody")}`);
  await press("reserve-confirm");
  await pass(40_000);
  await press("reserve-confirm");
  expect(sent("POST", PREVIEW)).toHaveLength(previews);
  expect(new Set(sent("POST", RESERVE).map((one) => one.key)).size).toBe(1);
  expect(world.reservations).toHaveLength(1);
});

test("units that came back: the quantity typed again is judged again", async () => {
  const price = awa({ units: 3 });
  await review(follow(RIZ, [price]));
  await type("3");
  price.units = 2;
  await press("reserve-confirm");
  expect(screen.getByText("Il n’en reste que 2.")).toBeTruthy();
  expect(disabled("reserve-confirm")).toBe(true);
  price.units = 6;
  await type("2");
  await type("3");
  expect(screen.queryByText("Il n’en reste que 2.")).toBeNull();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("what a press came to is brought into view each time, and nothing moves while a quantity is typed", async () => {
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  await review(follow(RIZ, [awa()]));
  const scrolls = laidOut("reserve");
  const busy = () => refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 });
  // Judged again as it's typed, too many times: said, and the field stays where it is.
  await type("2");
  reply(`POST ${PREVIEW}`, busy());
  await type("1");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(scrolls()).toEqual([]);
  heard.mockClear();
  reply(`POST ${RESERVE}`, busy());
  await press("reserve-confirm");
  expect(scrolls()).toHaveLength(1);
  // Typed again, and too many times again: nothing was pressed.
  await type("2");
  reply(`POST ${PREVIEW}`, busy());
  await type("1");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(scrolls()).toHaveLength(1);
  heard.mockClear();
  for (const nth of [1, 2]) {
    reply(`POST ${RESERVE}`, () => Promise.reject<Response>(new TypeError("Network request failed")));
    await press("reserve-confirm");
    expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
    expect(scrolls()).toHaveLength(1 + nth);
    expect(heard).toHaveBeenCalledTimes(nth);
  }
  forgetLayout();
  heard.mockRestore();
});

test("« Voir mes réservations » closes the review; once cancelled there, the same price can be reserved again", async () => {
  const pack = follow(RIZ, [awa()]);
  await review(pack);
  await press("reserve-confirm");
  await act(() => {
    void testRouter.push(reviewUrl(pack));
  });
  await settle();
  await press("reserve-others");
  await press("reservation-card-res_1-open");
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  await goBack();
  expect(screen).toHavePathname("/moi/reservations");
  await goBack();
  expect(screen).toHavePathname("/moi");
  await act(() => {
    void testRouter.push(reviewUrl(pack));
  });
  await settle();
  expect(screen.queryByText("Tu as déjà réservé ce produit dans cette boutique.")).toBeNull();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(2);
});

test("the connection lost on the review: said, with « Réserver » held; back, a read that fails keeps what's shown (T52)", async () => {
  await review(follow(RIZ, [awa()]));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("reserve-cut-off")).toHaveTextContent(
    /Hors connexion.*Tu pourras réserver quand la connexion reviendra\./u,
  );
  expect(said).toHaveBeenCalledTimes(1);
  expect(disabled("reserve-confirm")).toBe(true);
  reply(`POST ${PREVIEW}`, ...Array.from({ length: 3 }, () => refusal(500, "INTERNAL")));
  await act(() => {
    onlineManager.setOnline(true);
  });
  await pass(20_000);
  expect(sent("POST", PREVIEW).length).toBeGreaterThan(1);
  expect(screen.queryByTestId("reserve-failed")).toBeNull();
  expect(screen.queryByTestId("reserve-cut-off")).toBeNull();
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
});

test("changed, and the new price can't be read: it isn't said to be gone; read again, its total to tick (T27)", async () => {
  const price = awa();
  await review(follow(RIZ, [price]));
  Object.assign(price, { amount: 15_000, version: 2 });
  reply(`GET /v1/daily-prices/${RIZ.id}`, ...Array.from({ length: 3 }, () => refusal(500, "INTERNAL")));
  await press("reserve-confirm");
  await pass(20_000);
  expect(screen.getByTestId("reserve-failed")).toBeTruthy();
  expect(screen.queryByText("Ce prix n’est plus disponible.")).toBeNull();
  await press("reserve-retry-read");
  expect(shown("reserve-new-total")).toBe("15 000 F CFA");
  expect(disabled("reserve-confirm")).toBe(true);
});

test("the change stays in sight while another quantity is typed (F40)", async () => {
  const price = awa();
  await review(follow(RIZ, [price]), () => {
    Object.assign(price, { amount: 15_000, version: 2 });
  });
  await type("2");
  await press("reserve-tick");
  await type("");
  expect(shown("reserve-new-total")).toBe("30 000 F CFA");
  expect(screen.getByTestId("reserve-refuse")).toBeTruthy();
  expect(disabled("reserve-confirm")).toBe(true);
  await type("3");
  expect(shown("reserve-new-total")).toBe("45 000 F CFA");
  expect(disabled("reserve-confirm")).toBe(true);
});

test("a link can't make up an old total: only the price « Réserver » was pressed on is compared, that once", async () => {
  const price = awa();
  const pack = follow(RIZ, [price]);
  await review(pack);
  await goBack();
  Object.assign(price, { amount: 13_000, version: 2 });
  await act(() => {
    void testRouter.push(`${reviewUrl(pack)}&montant=50000`);
  });
  await settle();
  expect(screen.queryByTestId("reserve-old-total")).toBeNull();
  expect(shown("reserve-pay-amount")).toBe("13 000 F CFA");
});

test("the price's end on the review is said once, by the review alone (T51)", async () => {
  await review(follow(RIZ, [awa({ confirmedAt: "2026-12-08T08:01:00.000Z" })]));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  world.priceTime = "2026-12-09T08:01:00.000Z";
  await pass(60_000);
  expect(said.mock.calls).toEqual([["Ce prix n’est plus disponible."]]);
});

test("confirmed again before its end: read at that instant, the review goes on (T2)", async () => {
  const price = awa({ confirmedAt: "2026-12-08T08:01:00.000Z" });
  await review(follow(RIZ, [price]));
  Object.assign(price, { confirmedAt: "2026-12-09T08:00:30.000Z", version: 2 });
  world.priceTime = "2026-12-09T08:01:00.000Z";
  await pass(60_000);
  expect(screen.getByTestId("reserve-confirm")).toBeTruthy();
  await press("reserve-confirm");
  expect(sent("POST", RESERVE)[0]?.body).toMatchObject({ source: { price_version: 2 } });
});

test("until when to collect, said once, and the shop's page, from the review", async () => {
  await review(follow(RIZ, [awa()]));
  expect(screen.getByTestId("reserve-deadline")).toHaveTextContent(/À retirer avant le 10 décembre/u);
  await press("reserve-shop");
  expect(screen).toHavePathname("/boutique/maison_awa");
});

test("none left is said, and too many checks say the wait", async () => {
  const price = awa();
  const pack = follow(RIZ, [price]);
  signIn();
  await open(page);
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  reply(`POST ${PREVIEW}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
  await press(`day-reserve-${dayPriceId(pack, { shop: "Maison Awa" })}`);
  expect(screen.getByTestId("reserve-failed")).toHaveTextContent(new RegExp(plain(tooManyTitle(40)), "u"));
  price.units = 0;
  await press("reserve-retry-read");
  expect(screen.getByTestId("reserve-stock")).toBeTruthy();
  expect(said).toHaveBeenLastCalledWith(tb("reserve.stockNone"));
});

test("an account without a zone is asked for one", async () => {
  const pack = follow(RIZ, [awa()]);
  signIn([]);
  await open(reviewUrl(pack));
  expect(sent("POST", PREVIEW)).toEqual([]);
  expect(screen.queryByTestId("reserve-confirm")).toBeNull();
});

describe("at a private answer", () => {
  const answer = (more: Partial<FakeAnswer> = {}): FakeAnswer => ({
    shop: "Maison Awa",
    zone: gounghin,
    amount: 13_800,
    answeredAt: "2026-12-09T07:30:00.000Z",
    units: 3,
    ...more,
  });

  test("« Réserver » is the page's button, with the shop's page under it; it reserves at that amount (T11)", async () => {
    const pack = follow(RIZ, []);
    const asked = askedFor(pack, { answers: [answer(), answer({ shop: "Boutique A", amount: 14_100, units: 0 })] });
    signIn();
    await open(`/prix-du-jour/demandes/${asked.id}`);
    // The one that can't be reserved keeps its shop's page as its button.
    expect(screen.queryByTestId("answer-reserve-ans_inq_1_boutique_a")).toBeNull();
    expect(screen.getByTestId("answer-shop-ans_inq_1_boutique_a")).toBeTruthy();
    expect(screen.getByTestId("answer-shop-ans_inq_1_maison_awa")).toBeTruthy();
    await press("answer-reserve-ans_inq_1_maison_awa");
    expect(screen).toHavePathname(`/prix-du-jour/demandes/${asked.id}/reserver`);
    expect(shown("reserve-pay-amount")).toBe("13 800 F CFA");
    // Nothing of a private answer, nor of the pickup, is ever kept on the phone (T14).
    expect(persisted()).not.toContain("13800");
    expect(persisted()).not.toContain(WEND_PICKUP.address);
    await press("reserve-confirm");
    expect(sent("POST", RESERVE)[0]?.body).toEqual({
      source: { type: "price_answer", answer_id: "ans_inq_1_maison_awa", answer_version: 1 },
      variant_id: RIZ.id,
      quantity: 1,
      accepted_total_xof: 13_800,
    });
    expect(screen).toHavePathname("/reservations/res_1");
  });

  test("taken back or ended since, or someone else's: it reads the same, and nothing is asked of it (T2, T7, T11)", async () => {
    const pack = follow(RIZ, []);
    const asked = askedFor(pack, { answers: [answer()] });
    signIn();
    await open(`/prix-du-jour/demandes/${asked.id}`);
    asked.answers = [];
    await press("answer-reserve-ans_inq_1_maison_awa");
    expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
    await press("reserve-others");
    expect(screen).toHavePathname(`/prix-du-jour/demandes/${asked.id}`);
    await screen.unmount();
    const other = askedFor(pack, { other: true, answers: [answer()] });
    await open(`/prix-du-jour/demandes/${other.id}/reserver?reponse=ans_${other.id}_maison_awa`);
    expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
    expect(sent("POST", PREVIEW)).toEqual([]);
    await screen.unmount();
    const ended = askedFor(pack, { answers: [answer({ answeredAt: "2026-12-08T08:00:30.000Z" })] });
    await open(`/prix-du-jour/demandes/${ended.id}/reserver?reponse=ans_${ended.id}_maison_awa`);
    expect(screen.getByTestId("reserve-confirm")).toBeTruthy();
    world.priceTime = "2026-12-09T08:00:30.000Z";
    await pass(30_000);
    expect(screen.getByText("Ce prix n’est plus disponible.")).toBeTruthy();
  });

  test("answered again at another amount: the new total to tick (T27)", async () => {
    const given = answer();
    const asked = askedFor(follow(RIZ, []), { answers: [given] });
    signIn();
    await open(`/prix-du-jour/demandes/${asked.id}`);
    Object.assign(given, { amount: 13_500, version: 2 });
    await press("answer-reserve-ans_inq_1_maison_awa");
    expect(shown("reserve-old-total")).toBe("13 800 F CFA");
    expect(shown("reserve-new-total")).toBe("13 500 F CFA");
    expect(disabled("reserve-confirm")).toBe(true);
  });

  test("each shop's « Réserver » opens its own answer; offline, they're held (T52)", async () => {
    const asked = askedFor(follow(RIZ, []), {
      answers: [answer(), answer({ shop: "Boutique A", amount: 14_100, units: 2 })],
    });
    signIn();
    await open(`/prix-du-jour/demandes/${asked.id}`);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(disabled("answer-reserve-ans_inq_1_boutique_a")).toBe(true);
    await act(() => {
      onlineManager.setOnline(true);
    });
    await settle();
    await press("answer-reserve-ans_inq_1_boutique_a");
    expect(shown("reserve-pay-amount")).toBe("14 100 F CFA");
    expect(screen.queryByTestId("reserve-tick")).toBeNull();
    // A lost try there isn't the other shop's.
    reply(`POST ${RESERVE}`, lost);
    await press("reserve-confirm");
    await goBack();
    await press("answer-reserve-ans_inq_1_maison_awa");
    expect(screen.queryByText(tb("reserve.unconfirmedTitle"))).toBeNull();
    expect(shown("reserve-pay-amount")).toBe("13 800 F CFA");
  });

  test("a guest is sent to Recherches", async () => {
    const asked = askedFor(follow(RIZ, []), { answers: [answer()] });
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await open(`/prix-du-jour/demandes/${asked.id}/reserver?reponse=ans_inq_1_maison_awa`);
    expect(screen).toHavePathname("/recherches");
  });
});
