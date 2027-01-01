// M08 · Confirmer mes prix as a person uses it (Stage 3, slice 3; docs/plans/stage-3-shop-prices.md),
// over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - nothing is ticked at first, and nothing goes that wasn't ticked; « Tout sélectionner » leaves out what
//   confirming again wouldn't settle: a product said unavailable, one never priced, one withdrawn, one out
//   of stock in Mes produits;
// - yesterday's price never counts as today's (T2): it turns « expiré » at its last instant, page open;
// - each row is answered on its own, a refused one shown as it is now; a lost answer is sent again under
//   the same key (T54);
// - only someone who may confirm this branch's prices opens it (T20); offline, the list as last read, and
//   nothing is sent or kept beyond the whitelist (T9, T52).
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { readToTheEnd } from "./body.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  LEAD_SENTINELS,
  pissy,
  POLO_M,
  POLO_S,
  priceAt,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  TCL,
  type Entry,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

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
const PRICES = `/v1/branches/${BRANCH}/prices`;
const URL = "/pro/produits/prix";

const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque", attributes: [] });
const RIZ = pack("var_riz", "Riz parfumé · sac de 25 kg");
const HUILE = pack("var_huile", "Huile végétale · bidon de 5 L");
const SUCRE = pack("var_sucre", "Sucre · sac de 50 kg");
const SAVON = pack("var_savon", "Savon · carton de 20");

/** The server reads at 08:00 on 9 December: a price said at 07:00 the day before is an hour past. */
const PAST = "2026-12-08T07:00:00.000Z";
const RECENT = "2026-12-08T09:30:00.000Z";
const past = (amount: number) => ({ amount, confirmedAt: PAST });
const recent = (amount: number) => ({ amount, confirmedAt: RECENT });

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url = URL) {
  signIn();
  const router = await renderRouter(app, { initialUrl: url });
  await settle();
  return router;
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const awa = (zones = [gounghin]) => addMerchant("Maison Awa", zones, "approved");

/** Its rice and its oil past their 24 hours, its sugar still seen, its soap never priced. */
function morning() {
  awa();
  priceAt(BRANCH, RIZ, past(14_000));
  priceAt(BRANCH, HUILE, past(5_500));
  priceAt(BRANCH, SUCRE, recent(32_000));
  priceAt(BRANCH, SAVON, null);
}

const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
/** What a line says to a screen reader, its spaces plain. */
const heard = (id: string) =>
  plain(
    String(
      (screen.queryByTestId(`price-tick-${id}`) ?? screen.getByTestId(`price-line-${id}`)).props.accessibilityLabel,
    ),
  );
const ticked = (id: string) =>
  (screen.getByTestId(`price-tick-${id}`).props.accessibilityState as { checked: boolean }).checked;
/** Leaves only these ticked, of all the page ticks as it opens (ADR-108). */
async function only(...ids: string[]) {
  const changed = screen
    .getAllByTestId(/^price-tick-/u)
    .map((one) => String(one.props.testID).slice("price-tick-".length))
    .filter((id) => ticked(id) !== ids.includes(id));
  for (const id of changed) await press(`price-tick-${id}`);
}
const button = () => screen.getByTestId("prices-confirm");
const label = () => plain(String(button().props.accessibilityLabel));
const heldBack = (testID: string) =>
  Boolean((screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled);
const posted = () => sent("POST", PRICES);
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
/** The page out of sight and back, as on another tab. */
async function awayAndBack(ms = 0) {
  await act(() => {
    navigation.navigate("/pro/accueil");
  });
  await settle(ms);
  await act(() => {
    navigation.navigate(URL);
  });
  await settle();
}
/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return noAnswer();
};

test("each line says its product, its last price and each is ticked but the one with none, and the button counts them (F14, ADR-108)", async () => {
  morning();
  await open();
  expect(screen.getByRole("header", { name: tp("prices.title") })).toBeTruthy();
  // What to confirm again first, then what buyers see, then what was never priced (`byNeed`).
  expect(screen.getAllByTestId(/^price-(?:tick|line)-/u).map((one) => String(one.props.testID).slice(11))).toEqual([
    HUILE.id,
    RIZ.id,
    SUCRE.id,
    SAVON.id,
  ]);
  // How long buyers see them is said once, over the button.
  expect(screen.queryByText(/En stock/u)).toBeNull();
  expect(screen.getByTestId("prices-until")).toHaveTextContent(tp("prices.day"));
  expect(screen.getByText("14 000 F CFA")).toBeTruthy();
  expect(screen.getByText(tp("prices.none"))).toBeTruthy();
  expect(heard(RIZ.id)).toBe(
    "Riz parfumé · sac de 25 kg, 14000 francs CFA, En stock, prix expiré le mercredi 9 décembre 2026 à 7 h",
  );
  expect([RIZ, HUILE, SUCRE].map((one) => ticked(one.id))).toEqual([true, true, true]);
  expect(screen.queryByTestId(`price-tick-${SAVON.id}`)).toBeNull();
  expect(label()).toBe("Confirmer les 3 prix");
  expect(heldBack("prices-confirm")).toBe(false);
});

test("the ticked lines alone go, each at its own amount and version, unchanged ones included; the list says it at once, and a second press sends nothing (T2, T54)", async () => {
  morning();
  await open();
  await only(RIZ.id);
  expect(label()).toBe("Confirmer ce prix");
  await press(`price-tick-${HUILE.id}`);
  expect(label()).toBe("Confirmer les 2 prix");
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  await press("prices-confirm");
  expect(posted()).toHaveLength(1);
  expect(posted()[0]?.body).toEqual({
    prices: [
      { availability: "in_stock", variant_id: HUILE.id, expected_version: 1, amount_xof: 5_500 },
      { availability: "in_stock", variant_id: RIZ.id, expected_version: 1, amount_xof: 14_000 },
    ],
  });
  expect(posted()[0]?.key).toBeTruthy();
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("2 prix confirmés.");
  expect(say.mock.calls.map(([text]) => text)).toContain("2 prix confirmés.");
  say.mockRestore();
  for (const one of [RIZ, HUILE]) expect(heard(one.id)).toMatch(/visible jusqu’au jeudi 10 décembre/u);
  expect([RIZ, HUILE].map((one) => ticked(one.id))).toEqual([false, false]);
  expect(label()).toBe("Confirmer mes prix");
  await press("prices-confirm");
  expect(posted()).toHaveLength(1);
  // What wasn't ticked is as it was.
  expect(world.prices.get(BRANCH)?.find((one) => one.entry === SUCRE)).toMatchObject({
    version: 1,
    confirmed_at: RECENT,
  });
});

test("a press while the first send is under way sends nothing more", async () => {
  morning();
  await open();
  const wait = held();
  reply(`POST ${PRICES}`, wait.reply);
  await fireEvent.press(button());
  await fireEvent.press(button());
  expect(heldBack("prices-confirm")).toBe(true);
  expect(heldBack(`price-tick-${RIZ.id}`)).toBe(true);
  await wait.release();
  await settle();
  expect(posted()).toHaveLength(1);
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("3 prix confirmés.");
});

test("nothing is ticked of what confirming again wouldn't settle: unavailable, never priced, withdrawn, out of stock in Mes produits", async () => {
  morning();
  const unavailable = pack("var_the", "Thé vert");
  const withdrawn = pack("var_sel", "Sel fin");
  const none = pack("var_lait", "Lait en poudre");
  const noUnit = pack("var_cafe", "Café soluble");
  priceAt(BRANCH, unavailable, recent(900), { availability: "unavailable" });
  priceAt(BRANCH, withdrawn, recent(300), {
    withdrawal: { reason: "different_amount", withdrawn_at: "2026-12-08T12:00:00.000Z" },
  });
  priceAt(BRANCH, none, recent(4_500), { outOfStock: true });
  priceAt(BRANCH, noUnit, recent(2_500), { noFreeUnit: true });
  await open();
  expect(label()).toBe("Confirmer les 4 prix");
  expect([RIZ, HUILE, SUCRE, noUnit].map((one) => ticked(one.id))).toEqual([true, true, true, true]);
  for (const one of [unavailable, withdrawn, none, SAVON])
    expect(screen.queryByTestId(`price-tick-${one.id}`)).toBeNull();
  // Each says why buyers don't see it, and what's done about it.
  expect(heard(unavailable.id)).toBe("Thé vert, 900 francs CFA, Indisponible");
  expect(heard(withdrawn.id)).toContain(plain(tp("prices.withdrawn.different_amount")));
  expect(heard(none.id)).toContain(plain(tp("prices.inProducts")));
  expect(heard(noUnit.id)).toContain(plain(tp("prices.noUnit")));
  expect(screen.getByTestId(`price-edit-${withdrawn.id}`)).toBeTruthy();
  expect(screen.getByTestId(`price-products-${none.id}`)).toBeTruthy();
  await press(`price-products-${none.id}`);
  expect(screen.getByTestId("products-empty")).toBeTruthy();
});

test("a price turns « expiré » at its last instant, the page open, whatever was read before (T1, T2)", async () => {
  awa();
  // Its 24 hours end 30 seconds after the server's answer.
  priceAt(BRANCH, SUCRE, { amount: 32_000, confirmedAt: "2026-12-08T08:00:30.000Z" });
  await open();
  expect(heard(SUCRE.id)).toMatch(/visible jusqu’au/u);
  await settle(29_000);
  expect(heard(SUCRE.id)).toMatch(/visible jusqu’au/u);
  await settle(1_000);
  expect(heard(SUCRE.id)).toMatch(/prix expiré le/u);
});

test("a row refused leaves the others confirmed; it shows as it is now, says so and isn't ticked (ux §16)", async () => {
  morning();
  await open();
  await only(RIZ.id, HUILE.id);
  // A colleague confirms the rice at another amount meanwhile.
  const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
  Object.assign(rice ?? {}, { version: 2, amount_xof: 14_250, confirmed_at: SERVER_TIME });
  await press("prices-confirm");
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toBe(
    "1 prix confirmé. 1 prix reste à vérifier.",
  );
  expect(screen.getByTestId(`price-problem-${RIZ.id}`)).toHaveTextContent(tp("prices.changed"));
  expect(screen.queryByTestId(`price-problem-${HUILE.id}`)).toBeNull();
  expect(screen.getByText("14 250 F CFA")).toBeTruthy();
  expect(ticked(RIZ.id)).toBe(false);
  // Looked at and ticked, it goes at what it says now.
  await press(`price-tick-${RIZ.id}`);
  expect(screen.queryByTestId(`price-problem-${RIZ.id}`)).toBeNull();
  await press("prices-confirm");
  expect(posted()[1]?.body).toEqual({
    prices: [{ availability: "in_stock", variant_id: RIZ.id, expected_version: 2, amount_xof: 14_250 }],
  });
});

test("a tick goes with the amount it was put on: a price read again at another amount is no longer ticked", async () => {
  morning();
  await open();
  await only(RIZ.id, HUILE.id);
  const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
  Object.assign(rice ?? {}, { version: 2, amount_xof: 99_000 });
  await act(async () => {
    await queryClient.invalidateQueries();
  });
  await settle();
  expect(screen.getByText("99 000 F CFA")).toBeTruthy();
  expect(ticked(RIZ.id)).toBe(false);
  expect(ticked(HUILE.id)).toBe(true);
  expect(label()).toBe("Confirmer ce prix");
});

test("a confirmation whose answer is lost says so and is sent again under the same key; the server does it once (T54)", async () => {
  morning();
  await open();
  await only(RIZ.id);
  reply(`POST ${PRICES}`, lostAfterDone);
  // The connection is still bad: the list can't be read again either.
  reply(`GET ${PRICES}`, ...Array<typeof noAnswer>(3).fill(noAnswer));
  await press("prices-confirm");
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toBe(plain(tp("prices.errors.unsure")));
  expect(ticked(RIZ.id)).toBe(true);
  await press("prices-confirm");
  const [first, second] = posted();
  expect(second?.body).toEqual(first?.body);
  expect(second?.key).toBe(first?.key);
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("1 prix confirmé.");
  expect(world.prices.get(BRANCH)?.find((one) => one.entry === RIZ)?.version).toBe(2);
});

test("after a lost answer the list is read again: what it says was done is the outcome, and nothing is left to send", async () => {
  morning();
  await open();
  await only(RIZ.id);
  reply(`POST ${PRICES}`, lostAfterDone);
  await press("prices-confirm");
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("1 prix confirmé.");
  expect(ticked(RIZ.id)).toBe(false);
  expect(heard(RIZ.id)).toMatch(/visible jusqu’au/u);
  // The same for one line's price.
  await press(`price-edit-${HUILE.id}`);
  await fireEvent.changeText(screen.getByTestId("price-amount"), "5600");
  reply(`POST ${PRICES}`, lostAfterDone);
  await press("price-save");
  expect(screen.queryByTestId("price-form")).toBeNull();
  expect(screen.getByText("5 600 F CFA")).toBeTruthy();
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("1 prix confirmé.");
  expect(posted()).toHaveLength(2);
});

test("all of them confirmed at once with the answer lost: the list read again says so, and none is ticked again", async () => {
  morning();
  await open();
  reply(`POST ${PRICES}`, lostAfterDone);
  await press("prices-confirm");
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("3 prix confirmés.");
  for (const one of [RIZ, HUILE, SUCRE]) expect(ticked(one.id)).toBe(false);
  expect(heldBack("prices-confirm")).toBe(true);
});

test("a price a colleague changed since the page opened isn't ticked at its new amount: the page says it moved (T2)", async () => {
  morning();
  await open();
  const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
  Object.assign(rice ?? {}, { version: 2, amount_xof: 99_000 });
  await act(async () => {
    await queryClient.invalidateQueries();
  });
  await settle();
  expect(screen.getByText("99 000 F CFA")).toBeTruthy();
  expect(ticked(RIZ.id)).toBe(false);
  expect(screen.getByTestId(`price-problem-${RIZ.id}`)).toHaveTextContent(tp("prices.changed"));
  expect(ticked(HUILE.id)).toBe(true);
});

test("what was unticked, or confirmed, stays so when the page is left and opened again the same day", async () => {
  morning();
  const first = await open();
  await press(`price-tick-${RIZ.id}`);
  await press("prices-confirm");
  await first.unmount();
  await open();
  for (const one of [RIZ, HUILE, SUCRE]) expect(ticked(one.id)).toBe(false);
});

test("after a lost answer, a line a colleague changed meanwhile is no longer said to have had no answer", async () => {
  morning();
  await open();
  await only(RIZ.id);
  reply(`POST ${PRICES}`, () => {
    const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
    Object.assign(rice ?? {}, { version: 2, amount_xof: 14_250, confirmed_at: SERVER_TIME });
    return noAnswer();
  });
  await press("prices-confirm");
  expect(screen.getByText("14 250 F CFA")).toBeTruthy();
  expect(screen.queryByTestId("prices-outcome")).toBeNull();
  expect(ticked(RIZ.id)).toBe(false);
});

test("a confirmation never turns the clock back: a price past stays past while the list can't be read again (T1, T2)", async () => {
  awa();
  // The oil's 24 hours end half an hour after the page opened.
  priceAt(BRANCH, HUILE, { amount: 5_500, confirmedAt: "2026-12-08T08:30:00.000Z" });
  priceAt(BRANCH, RIZ, past(14_000));
  await open();
  await settle(46 * 60_000);
  await settle(60_000);
  expect(heard(HUILE.id)).toMatch(/prix expiré le .* 08:30/u);
  await only(RIZ.id);
  reply(`GET ${PRICES}`, ...Array<typeof noAnswer>(3).fill(noAnswer));
  await press("prices-confirm");
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("1 prix confirmé.");
  expect(heard(HUILE.id)).toMatch(/prix expiré le .* 08:30/u);
});

test("a changed price is typed on its line and counts at once: one row, the bar away meanwhile, what was ticked kept (F15)", async () => {
  morning();
  await open();
  await only(HUILE.id);
  await press(`price-edit-${RIZ.id}`);
  expect(screen.queryByTestId("prices-confirm")).toBeNull();
  expect(plain(String(screen.getByTestId("price-amount").props.value))).toBe("14 000");
  await fireEvent.changeText(screen.getByTestId("price-amount"), "14 300");
  await press("price-save");
  expect(posted()).toHaveLength(1);
  expect(posted()[0]?.body).toEqual({
    prices: [{ availability: "in_stock", variant_id: RIZ.id, expected_version: 1, amount_xof: 14_300 }],
  });
  expect(screen.queryByTestId("price-form")).toBeNull();
  expect(screen.getByText("14 300 F CFA")).toBeTruthy();
  expect(ticked(HUILE.id)).toBe(true);
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("1 prix confirmé.");
});

test.each([
  ["", tp("prices.errors.amount", { currency: "F CFA" })],
  ["0", tp("prices.errors.amount", { currency: "F CFA" })],
  ["14,5", tp("prices.errors.amount", { currency: "F CFA" })],
  ["1 000 000 001", tp("prices.errors.most", { amount: "1 000 000 000 F CFA" })],
])("a price of « %s » is refused on its field and nothing goes", async (typed, why) => {
  morning();
  await open();
  await press(`price-edit-${RIZ.id}`);
  await fireEvent.changeText(screen.getByTestId("price-amount"), typed);
  await press("price-save");
  expect(screen.getByText(plain(why))).toBeTruthy();
  expect(posted()).toEqual([]);
  await press("price-cancel");
  expect(screen.queryByTestId("price-form")).toBeNull();
  expect(screen.getByText("14 000 F CFA")).toBeTruthy();
});

test("« Indisponible » takes the price down, its amount not sent and kept for next time; back in stock from its line", async () => {
  morning();
  await open();
  await press(`price-edit-${SUCRE.id}`);
  await press("price-unavailable");
  await press("price-save");
  expect(posted()[0]?.body).toEqual({
    prices: [{ availability: "unavailable", variant_id: SUCRE.id, expected_version: 1 }],
  });
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent(tp("prices.noted"));
  expect(heard(SUCRE.id)).toBe("Sucre · sac de 50 kg, 32000 francs CFA, Indisponible");
  expect(screen.queryByTestId(`price-tick-${SUCRE.id}`)).toBeNull();
  await press(`price-edit-${SUCRE.id}`);
  await press("price-in_stock");
  await press("price-save");
  expect(posted()[1]?.body).toEqual({
    prices: [{ availability: "in_stock", variant_id: SUCRE.id, expected_version: 2, amount_xof: 32_000 }],
  });
  expect(screen.getByTestId(`price-tick-${SUCRE.id}`)).toBeTruthy();
});

test("a first price is typed alone: no « Indisponible » for what was never priced, sent at version 0", async () => {
  morning();
  await open();
  await press(`price-add-${SAVON.id}`);
  expect(screen.queryByTestId("price-unavailable")).toBeNull();
  expect(screen.getByTestId("price-amount").props.value).toBe("");
  await fireEvent.changeText(screen.getByTestId("price-amount"), "7500");
  await press("price-save");
  expect(posted()[0]?.body).toEqual({
    prices: [{ availability: "in_stock", variant_id: SAVON.id, expected_version: 0, amount_xof: 7_500 }],
  });
  expect(ticked(SAVON.id)).toBe(false);
});

test("a line changed while its price was typed is shown as it is now, what was typed kept to send again", async () => {
  morning();
  await open();
  await press(`price-edit-${RIZ.id}`);
  await fireEvent.changeText(screen.getByTestId("price-amount"), "14300");
  const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
  Object.assign(rice ?? {}, { version: 2, amount_xof: 14_250, confirmed_at: SERVER_TIME });
  await press("price-save");
  expect(screen.getByTestId("price-refusal")).toHaveTextContent(tp("prices.errors.conflict"));
  expect(screen.getByText("14 250 F CFA")).toBeTruthy();
  expect(screen.getByTestId("price-amount").props.value).toBe("14300");
  await press("price-save");
  expect(posted()[1]?.body).toMatchObject({ prices: [{ expected_version: 2, amount_xof: 14_300 }] });
  expect(screen.getByText("14 300 F CFA")).toBeTruthy();
});

test("a price changed while its line was open is never written over, though the list was read again meanwhile (T54)", async () => {
  morning();
  await open();
  await press(`price-edit-${RIZ.id}`);
  const rice = world.prices.get(BRANCH)?.find((one) => one.entry === RIZ);
  Object.assign(rice ?? {}, { version: 2, amount_xof: 14_250, confirmed_at: SERVER_TIME });
  await act(() => queryClient.invalidateQueries());
  await settle();
  expect(screen.getByText("14 250 F CFA")).toBeTruthy();
  await press("price-save");
  // Sent at the version it was opened at: the server refuses it, and says so.
  expect(posted()[0]?.body).toMatchObject({ prices: [{ expected_version: 1, amount_xof: 14_000 }] });
  expect(screen.getByTestId("price-refusal")).toHaveTextContent(tp("prices.errors.conflict"));
  expect(rice?.amount_xof).toBe(14_250);
});

test("a product Mon Bro stopped following since the list was read leaves it, and the page says which", async () => {
  morning();
  await open();
  await only(RIZ.id, HUILE.id);
  world.prices.set(
    BRANCH,
    (world.prices.get(BRANCH) ?? []).filter((one) => one.entry !== RIZ),
  );
  await press("prices-confirm");
  expect(screen.queryByTestId(`price-${RIZ.id}`)).toBeNull();
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toBe(
    "1 prix confirmé. Riz parfumé · sac de 25 kg n’est plus dans votre liste de prix.",
  );
});

test("when none of the shop's prices reaches buyers, the page says why once: the amounts to read, nothing to tick, change or confirm", async () => {
  morning();
  world.hiddenPrices.set(BRANCH, "prices_off");
  await open();
  expect(screen.getByTestId("prices-hidden")).toHaveTextContent(/Le Prix du Jour n’est pas encore ouvert/u);
  expect(heard(SUCRE.id)).toBe("Sucre · sac de 50 kg, 32000 francs CFA, En stock");
  for (const id of ["prices-confirm", `price-tick-${RIZ.id}`, `price-edit-${RIZ.id}`])
    expect(screen.queryByTestId(id)).toBeNull();
});

test("prices switched off while the page was open: nothing is confirmed, and the list read again says why", async () => {
  morning();
  await open();
  await only(RIZ.id);
  world.hiddenPrices.set(BRANCH, "branch_suspended");
  await press("prices-confirm");
  expect(screen.getByTestId("prices-hidden")).toHaveTextContent(/Cette boutique est suspendue/u);
  expect(screen.queryByTestId("prices-confirm")).toBeNull();
  expect(world.prices.get(BRANCH)?.every((one) => one.version < 2)).toBe(true);
});

test("prices switched off while a line is open: its form goes with the rest, and the page says why", async () => {
  morning();
  await open();
  await press(`price-edit-${RIZ.id}`);
  world.hiddenPrices.set(BRANCH, "prices_off");
  await press("price-save");
  expect(screen.getByTestId("prices-hidden")).toBeTruthy();
  expect(screen.queryByTestId("price-form")).toBeNull();
  expect(screen.queryByTestId("prices-outcome")).toBeNull();
});

test("a right gone meanwhile: nothing is confirmed, and the page refuses in words", async () => {
  morning();
  await open();
  await only(RIZ.id);
  Object.assign(world.pro.branches[0] ?? {}, { roles: ["cashier"], capabilities: ["confirm_pickups"] });
  reply(`GET /v1/me/pro`, () => new Promise<Response>(() => undefined));
  await press("prices-confirm");
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toBe(plain(tp("prices.errors.forbidden")));
  expect(world.prices.get(BRANCH)?.every((one) => one.version < 2)).toBe(true);
});

test("too many tries is said in words, what was ticked kept", async () => {
  morning();
  await open();
  await only(RIZ.id);
  reply(`POST ${PRICES}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 120 })));
  await press("prices-confirm");
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toMatch(/^Trop d’essais\./u);
  expect(ticked(RIZ.id)).toBe(true);
});

test("without the right to confirm prices: refused in words, nothing read, and Boutique doesn't list the page (T20)", async () => {
  awa();
  priceAt(BRANCH, RIZ, past(14_000));
  Object.assign(world.pro.branches[0] ?? {}, { roles: ["cashier"], capabilities: ["confirm_pickups"] });
  await open();
  expect(screen.getByTestId("denied-prices")).toBeTruthy();
  expect(world.calls.filter((call) => call.path === PRICES)).toEqual([]);
  await press("denied-back");
  expect(screen.queryByTestId(/-prices$/u)).toBeNull();
});

test("Produits leads to « Confirmer mes prix » for whoever may, and Accueil's « 2 prix à confirmer » opens it", async () => {
  morning();
  registered(BRANCH, TCL);
  await open("/pro/produits");
  await press("products-prices");
  expect(screen.getByTestId("prices")).toBeTruthy();
  await act(() => {
    navigation.navigate("/pro/accueil");
  });
  await settle();
  // Its number in large, its words beside it, heard as one.
  expect(plain(String(screen.getByTestId("pro-home-prices").props.accessibilityLabel))).toBe("2 prix à confirmer");
  expect(screen.getByTestId("pro-home-prices")).toHaveTextContent(/^2\s*prix à confirmer/u);
  await press("pro-home-prices");
  expect(screen.getByTestId("prices")).toBeTruthy();
});

test("another branch under the open page is another page: nothing ticked or typed for one goes to the other (T20)", async () => {
  awa([gounghin, pissy]);
  priceAt(BRANCH, RIZ, past(14_000));
  priceAt("brn_mer_1_2", RIZ, past(13_000));
  await open();
  await press(`price-edit-${RIZ.id}`);
  // Their access to the first ends while its page is open: the other is the active one.
  world.pro.branches.shift();
  await act(() => queryClient.refetchQueries({ queryKey: keys.pro(), exact: true }));
  await settle();
  expect(screen.getByText("13 000 F CFA")).toBeTruthy();
  expect(screen.queryByTestId("price-form")).toBeNull();
  // Its own price, ticked as its page opens.
  expect(label()).toBe("Confirmer ce prix");
});

test("no product followed yet: the page says so, with the way to Mes produits", async () => {
  awa();
  await open();
  expect(screen.getByTestId("prices-none")).toBeTruthy();
  expect(screen.queryByTestId("prices-confirm")).toBeNull();
  await press("prices-products");
  expect(screen.getByTestId("products-empty")).toBeTruthy();
});

test("offline, the list as last read with its time, each price judged by the clock, and nothing goes (T52)", async () => {
  morning();
  await open();
  await only(RIZ.id);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("prices-stale")).toHaveTextContent(/Dernière actualisation\s·\s9\sdécembre\sà\s8\sh/u);
  for (const id of ["prices-confirm", `price-tick-${RIZ.id}`, `price-edit-${RIZ.id}`]) expect(heldBack(id)).toBe(true);
  // Two hours, then the clock's next look at it.
  await settle(2 * 3_600_000);
  await settle(60_000);
  expect(heard(SUCRE.id)).toMatch(/prix expiré le .* 09:30/u);
  expect(posted()).toEqual([]);
});

test("the phone keeps the list alone, and nothing the server would never send reaches it or the page (T8, T9)", async () => {
  morning();
  await open();
  const kept = JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
  expect(kept).toContain(RIZ.title);
  for (const planted of [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone]) {
    expect(kept).not.toContain(planted);
    expect(screen.queryByText(planted, { exact: false })).toBeNull();
  }
});

test("a long list shortens as its products are typed, and only the prices listed are confirmed", async () => {
  awa();
  for (let n = 1; n <= 12; n += 1) priceAt(BRANCH, pack(`var_${String(n)}`, `Produit ${String(n)}`), past(n * 100));
  priceAt(BRANCH, HUILE, past(5_500));
  await open();
  expect(label()).toBe("Confirmer les 13 prix");
  await fireEvent.changeText(screen.getByTestId("prices-find"), "vegetale");
  expect(screen.getAllByTestId(/^price-tick-/u).map((one) => String(one.props.testID))).toEqual([
    "price-tick-var_huile",
  ]);
  await press("prices-confirm");
  expect((posted()[0]?.body as { prices: unknown[] }).prices).toHaveLength(1);
  await fireEvent.changeText(screen.getByTestId("prices-find"), "zzz");
  expect(screen.getByTestId("prices-no-match")).toBeTruthy();
  // The others wait, still ticked.
  await fireEvent.changeText(screen.getByTestId("prices-find"), "");
  expect(label()).toBe("Confirmer les 12 prix");
});

test("ten products or fewer have no search", async () => {
  morning();
  await open();
  expect(screen.queryByTestId("prices-find")).toBeNull();
});

test("a confirmation takes fifty lines: the page ticks no more and says so, then ticks the rest", async () => {
  awa();
  for (let n = 1; n <= 53; n += 1) priceAt(BRANCH, pack(`var_${String(n)}`, `Produit ${String(n)}`), past(n * 100));
  await open();
  expect(label()).toBe("Confirmer les 50 prix");
  // Said over the button, and the lines left can't be ticked.
  expect(plain(String(screen.getByTestId("prices-outcome").props.children))).toBe("50 prix au plus à la fois.");
  await readToTheEnd("prices");
  const left = screen.getAllByTestId(/^price-tick-/u).filter((one) => {
    const state = one.props.accessibilityState as { checked: boolean; disabled?: boolean };
    return !state.checked && state.disabled === true;
  });
  expect(left).toHaveLength(3);
  await press("prices-confirm");
  const ids = (n: number) =>
    (posted()[n]?.body as { prices: { variant_id: string }[] }).prices.map((one) => one.variant_id);
  expect(ids(0)).toHaveLength(50);
  expect(screen.getByTestId("prices-outcome")).toHaveTextContent("50 prix confirmés.");
  // The three left are ticked in their turn.
  expect(label()).toBe("Confirmer les 3 prix");
  await press("prices-confirm");
  expect(ids(1)).toHaveLength(3);
  expect(world.prices.get(BRANCH)?.every((one) => one.version === 2)).toBe(true);
});

test("after fifty, the lines ticked next come to the top, in sight as the button counts them", async () => {
  awa();
  for (let n = 1; n <= 53; n += 1) priceAt(BRANCH, pack(`var_${String(n)}`, `Produit ${String(n)}`), past(n * 100));
  await open();
  await press("prices-confirm");
  expect(label()).toBe("Confirmer les 3 prix");
  const first = screen.getAllByTestId(/^price-tick-/u).slice(0, 4);
  expect(first.map((one) => (one.props.accessibilityState as { checked: boolean }).checked)).toEqual([
    true,
    true,
    true,
    false,
  ]);
});

test("a price of more than seven days arrives unticked and says since when; the shop ticks it to confirm it (FQ172)", async () => {
  awa();
  priceAt(BRANCH, RIZ, past(14_000));
  priceAt(BRANCH, HUILE, { amount: 5_500, confirmedAt: "2026-11-30T07:00:00.000Z" });
  await open();
  expect([ticked(RIZ.id), ticked(HUILE.id)]).toEqual([true, false]);
  expect(label()).toBe("Confirmer ce prix");
  expect(screen.getByTestId(`price-${HUILE.id}`)).toHaveTextContent(/Prix expiré depuis le 1\S*\sdécembre/u);
  await press(`price-tick-${HUILE.id}`);
  await press("prices-confirm");
  const [sentPrices] = posted();
  expect((sentPrices?.body as { prices: { variant_id: string }[] }).prices.map((one) => one.variant_id).sort()).toEqual(
    [HUILE.id, RIZ.id].sort(),
  );
});

test("an old price the shop ticked itself stays ticked when a search leaves it out of a confirmation (FQ172)", async () => {
  awa();
  for (let n = 1; n <= 12; n += 1) priceAt(BRANCH, pack(`var_${String(n)}`, `Produit ${String(n)}`), past(n * 100));
  priceAt(BRANCH, HUILE, { amount: 5_500, confirmedAt: "2026-11-30T07:00:00.000Z" });
  await open();
  await readToTheEnd("prices");
  await press(`price-tick-${HUILE.id}`);
  expect(label()).toBe("Confirmer les 13 prix");
  await fireEvent.changeText(screen.getByTestId("prices-find"), "Produit 3");
  await press("prices-confirm");
  await fireEvent.changeText(screen.getByTestId("prices-find"), "");
  expect(label()).toBe("Confirmer les 12 prix");
  await readToTheEnd("prices");
  expect(ticked(HUILE.id)).toBe(true);
});

test("none of its prices is of this week: nothing is ticked, and the page says what to do (FQ172)", async () => {
  awa();
  for (const one of [RIZ, HUILE]) priceAt(BRANCH, one, { amount: 5_500, confirmedAt: "2026-11-30T07:00:00.000Z" });
  await open();
  expect(heldBack("prices-confirm")).toBe(true);
  expect(screen.getByTestId("prices-waits")).toHaveTextContent(tp("prices.tick"));
  expect(button().props.accessibilityHint).toBe(tp("prices.tick"));
  await press(`price-tick-${RIZ.id}`);
  expect(screen.queryByTestId("prices-waits")).toBeNull();
  expect(label()).toBe("Confirmer ce prix");
});

test("another visit places the lines again and forgets the last outcome; what was unticked or confirmed stays so for the day", async () => {
  morning();
  await open();
  const order = () => screen.getAllByTestId(/^price-var_/u).map((one) => String(one.props.testID));
  await only(RIZ.id);
  await press("prices-confirm");
  // The rice keeps its place under the finger.
  expect(order()[1]).toBe(`price-${RIZ.id}`);
  await press(`price-tick-${HUILE.id}`);
  await press(`price-tick-${SUCRE.id}`);
  await press(`price-tick-${SUCRE.id}`);
  await awayAndBack();
  expect(screen.queryByTestId("prices-outcome")).toBeNull();
  expect(ticked(HUILE.id)).toBe(true);
  expect(order()).toEqual([HUILE, SUCRE, RIZ, SAVON].map((one) => `price-${one.id}`));
});

test("on another day the page starts again, left open or not: what was unticked yesterday is ticked, the last outcome gone", async () => {
  morning();
  await open();
  await only(RIZ.id);
  await press("prices-confirm");
  expect(ticked(HUILE.id)).toBe(false);
  // The server's day changes sixteen hours after 08:00.
  reply(`GET ${PRICES}`, ...Array<typeof noAnswer>(40).fill(noAnswer));
  await settle(16 * 3_600_000);
  await settle(60_000);
  expect(ticked(HUILE.id)).toBe(true);
  expect(label()).toBe("Confirmer les 3 prix");
  expect(screen.queryByTestId("prices-outcome")).toBeNull();
});

test("a screen reader goes to the field as its line opens, and back to « Modifier » once it's closed (T51)", async () => {
  morning();
  await open();
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  const last = () => {
    const [on, event] = focus.mock.calls.at(-1) ?? [];
    return event === "focus" ? (on as { props?: { testID?: string } } | undefined)?.props?.testID : undefined;
  };
  await press(`price-edit-${RIZ.id}`);
  expect(last()).toBe("price-amount");
  await press("price-cancel");
  expect(last()).toBe(`price-edit-${RIZ.id}`);
});

test("two products of one title are told apart by their card's line (T4)", async () => {
  awa();
  priceAt(BRANCH, POLO_M, past(3_000));
  priceAt(BRANCH, POLO_S, past(2_800));
  await open();
  expect(heard(POLO_M.id)).toMatch(/^Polo en coton, .*\bM\b.*3000 francs CFA/u);
  expect(heard(POLO_S.id)).toMatch(/^Polo en coton, .*\bS\b.*2800 francs CFA/u);
});

test("a list that can't be read says so with Réessayer, then shows", async () => {
  morning();
  reply(
    `GET ${PRICES}`,
    () => Promise.resolve(refusal(503, "UNAVAILABLE")),
    () => Promise.resolve(refusal(503, "UNAVAILABLE")),
    () => Promise.resolve(refusal(503, "UNAVAILABLE")),
  );
  await open();
  await settle(10_000);
  expect(screen.getByTestId("prices-waiting")).toBeTruthy();
  await fireEvent.press(screen.getByText(tp("stopped.retry")));
  await settle();
  expect(screen.getByTestId("prices")).toBeTruthy();
});
