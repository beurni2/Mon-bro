// Ventes (ADR-108; docs/plans/stage-6-app-pro-sales.md): the branch's reservations in one list for its staff, over Expo
// Router's testing library and the fake API in tests/fake-api.ts, which plants in every reservation what the list never
// keeps (the total, the catalog photo's id):
// - a role holding `confirm_pickups` reads what's to hand over, then what's over, in the server's order, each card's words;
//   one reserved past its deadline is over at that instant, by the server's clock (T1); a case or a stock exception says so;
// - the number a buyer shows finds its reservation as it's typed; a whole one the list doesn't hold is asked of the server,
//   without the code (spec §14), and never kept;
// - an expired or cancelled one opens M12 / Libérée (F29): its units back once (T23), M11's line for a role that may manage
//   stock; one to hand over or handed over opens the counter's M17;
// - the list is kept by its cards' fields alone (T9, T13), read offline with its time (T52), refused when it names another
//   branch, gone once the role no longer confirms pickups, and every page read;
// - any other role reads M03 / Accès refusé and asks the server nothing (T20); none: M16.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import type { ShopReservations } from "../src/api/reservations.ts";
import { tp } from "../src/copy/index.ts";
import { shownReference, spokenReference } from "../src/ui/reference.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  json,
  pissy,
  pressBack,
  published,
  removeFakeApi,
  reply,
  stockAt,
  reservation,
  RESERVATION_SENTINELS,
  sent,
  session,
  theirOffer,
  TV,
  world,
  type FakeReservation,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";
import { proBranch, proMode } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const OTHER = "brn_mer_1_2";
const LIST = `/v1/branches/${BRANCH}/reservations`;
const TITLE = "Hisense 43″ Smart TV Wi-Fi";
const PHOTO = "https://storage.example/catalog/photo-sentinel-m12.jpg";
const ALT = "Téléviseur Hisense vu de face";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, in Gounghin (and Pissy). */
function awa(zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
}

/** Ben's role at the branch he works at first: a cashier, a sales clerk… */
function as(roles: string[], capabilities: string[]) {
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles, capabilities };
}

/** A reservation at one of Awa's branches, of an offer it made, its catalog photo planted. */
function at(branchId: string, more: Partial<FakeReservation> = {}) {
  const branch = world.branches.get(branchId)?.ref;
  if (!branch) throw new Error(`no branch ${branchId}`);
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved", branch });
  const product = offer.product as { variant: Record<string, unknown> };
  const image = { id: "img_sentinel", kind: "exact", alt_text: ALT, sizes: [{ width: 480, url: PHOTO }] };
  return reservation(offer, { product: { ...product, variant: { ...product.variant, image } }, ...more });
}

/** A request that never reaches the server. */
const noAnswer = () => Promise.reject(new TypeError("Network request failed"));

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url = "/pro/ventes") {
  signIn();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const text = (testID: string) => {
  const children: unknown = screen.getByTestId(testID).props.children;
  return Array.isArray(children) ? children.join("") : String(children);
};

/** The test ids, in the order the screen draws them. */
const drawn = () =>
  [...JSON.stringify(screen.toJSON()).matchAll(/"testID":"([^"]+)"/gu)].map((match) => match[1] ?? "");
const cardOrder = () => drawn().filter((id) => /^sale-res_\d+$/u.test(id));
/** A view's name, with how many there are to hand over. */
const viewName = (of: "ready" | "done") => screen.getByTestId(`sales-view-${of}`).props.accessibilityLabel as string;
const ids = (...all: { id: string }[]) => all.map((one) => `sale-${one.id}`);
async function type(typed: string) {
  await fireEvent.changeText(screen.getByTestId("sales-search"), typed);
  await settle();
}
const kept = () =>
  queryClient.getQueryData<{ data: ShopReservations; at: string }>(keys.branch(BRANCH, "reservations"));

test("a cashier reads what's to hand over, then what's over, in the server's order, each card's words", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const later = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  const sooner = at(BRANCH, { deadline: "2026-12-09T10:00:00.000Z", quantity: 2, amount_due_xof: 250_000 });
  const cancelled = at(BRANCH, { state: "cancelled", created_at: "2026-12-08T10:00:00.000Z" });
  // Its deadline passed before the answer's time: the server reads it expired (T1).
  const lapsed = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z", created_at: "2026-12-08T07:00:00.000Z" });
  const collected = at(BRANCH, { state: "collected", amount_due_xof: 0, created_at: "2026-12-07T07:00:00.000Z" });
  const resolved = at(BRANCH, { state: "resolved", created_at: "2026-12-06T07:00:00.000Z" });
  await open();
  expect(await screen.findByTestId("sales")).toBeTruthy();
  expect(sent("GET", LIST)[0]?.query).toBe("?limit=100");
  expect(screen.getAllByRole("header").map((one) => String(one.props.children))).toEqual([tp("counter.title")]);
  expect(proMode()).toBe("Espace Pro · Caisse");
  expect(viewName("ready")).toBe("À remettre · 2");
  expect(screen.getByTestId("sales-view-ready").props.accessibilityState).toMatchObject({ selected: true });
  expect(cardOrder()).toEqual(ids(sooner, later));

  // To collect: its words, the amount the counter collects and the deadline.
  const id = `sale-${sooner.id}`;
  expect(screen.getByText("43 pouces · Smart TV · Wi-Fi · Neuf · quantité 2")).toBeTruthy();
  expect(text(`${id}-reference`)).toBe(`Réservation ${shownReference(sooner.reference)}`);
  expect(screen.getByTestId(`${id}-amount`)).toHaveTextContent(tp("sales.due", { amount: formatAmount(250_000) }));
  expect(screen.getByTestId(`${id}-time`)).toHaveTextContent("Retrait avant le 9 décembre à 10 h");
  for (const none of ["status", "held", "stock"]) expect(screen.queryByTestId(`${id}-${none}`)).toBeNull();
  expect(screen.getByTestId(`${id}-open`).props.accessibilityLabel).toBe(
    [
      tp("reservations.open"),
      `${TITLE}, Réservée`,
      "43 pouces · Smart TV · Wi-Fi · Neuf · quantité\u00a02",
      `Réservation ${spokenReference(sooner.reference)}`,
      tp("sales.due", { amount: spokenAmount(250_000) }),
      tp("reservations.deadline", { date: formatFullDateTime("2026-12-09T10:00:00.000Z") }),
      // The photo drawn on it, as the catalog says it (T71).
      `${ALT}. ${tp("products.photoHeard.exact")}`,
    ].join(". "),
  );
  // The deadline is heard once, with the card: no node of its own (Android focuses one apart).
  expect(screen.getByTestId(`${id}-time`).props.accessible).toBeUndefined();

  await press("sales-view-done");
  expect(screen.getByTestId("sales-view-done").props.accessibilityState).toMatchObject({ selected: true });
  expect(cardOrder()).toEqual(ids(cancelled, lapsed, collected, resolved));
  const status = (one: { id: string }) => screen.getByTestId(`sale-${one.id}-status`);
  for (const [one, said] of [
    [lapsed, "expired"],
    [cancelled, "cancelled"],
    [collected, "collected"],
    [resolved, "resolved"],
  ] as const) {
    expect(status(one)).toHaveTextContent(tp(`reservations.badges.${said}`), { exact: false });
    // Nothing is collected any more: no sum.
    expect(screen.queryByTestId(`sale-${one.id}-amount`)).toBeNull();
  }
  expect(screen.getByTestId(`sale-${lapsed.id}-time`)).toHaveTextContent("Délai passé le 9 décembre à 7 h");
  expect(screen.queryByTestId(`sale-${cancelled.id}-time`)).toBeNull();
  // Closed by a case: its state alone (the case may have released or handed over its units).
  expect(screen.queryByTestId(`sale-${resolved.id}-open`)).toBeNull();
  // Handed over: its receipt.
  await press(`sale-${collected.id}-open`);
  expect(screen).toHavePathname("/pro/ventes/remise");
});

test("a view with none says so; coming back to Ventes keeps the view it was left at", async () => {
  awa();
  const cancelled = at(BRANCH, { state: "cancelled" });
  await open();
  expect(viewName("ready")).toBe("À remettre");
  expect(text("sales-none")).toBe(tp("sales.none.ready"));
  await press("sales-view-done");
  await press(`sale-${cancelled.id}-open`);
  await press("shop-reservation-back");
  expect(cardOrder()).toEqual(ids(cancelled));
});

test("a reservation past its deadline is over at that instant, by the server's clock (T1)", async () => {
  awa();
  // Ten seconds after the server's time of the read (08:00).
  const due = at(BRANCH, { deadline: "2026-12-09T08:00:10.000Z" });
  await open();
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9_000);
  });
  expect(cardOrder()).toEqual(ids(due));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(cardOrder()).toEqual([]);
  expect(viewName("ready")).toBe("À remettre");
  await press("sales-view-done");
  expect(screen.getByTestId(`sale-${due.id}-time`)).toHaveTextContent("Délai passé le 9 décembre à 8 h");
});

test("one held by a case says not to hand it over, without a deadline, and never lapses; a stock exception says so too", async () => {
  awa();
  // Held past its deadline: the case decides, so it stays reserved.
  const held = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z", on_hold: true });
  const short = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z", stock_exception: true });
  await open();
  // What can be handed over first, and counted alone.
  expect(cardOrder()).toEqual(ids(short, held));
  expect(viewName("ready")).toBe("À remettre · 1");
  const id = `sale-${held.id}`;
  expect(text(`${id}-held`)).toBe(tp("sales.held"));
  expect(screen.queryByTestId(`${id}-time`)).toBeNull();
  expect(screen.getByTestId(`${id}-open`).props.accessibilityLabel).toContain(tp("sales.held"));
  const other = `sale-${short.id}`;
  expect(text(`${other}-stock`)).toBe(tp("reservations.stockException"));
  expect(screen.getByTestId(`${other}-time`)).toBeTruthy();
  expect(screen.queryByTestId(`${other}-held`)).toBeNull();
});

describe("the number a buyer shows", () => {
  const PURCHASES = `/v1/branches/${BRANCH}/purchases`;

  test("finds its reservation as it's typed, whichever view it's in; only a whole number is asked of the server", async () => {
    awa();
    const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
    const done = at(BRANCH, { state: "collected", amount_due_xof: 0 });
    await open();
    await type(due.reference.slice(0, 6).toLowerCase());
    expect(cardOrder()).toEqual(ids(due));
    expect(sent("GET", PURCHASES)).toHaveLength(0);
    await type(due.reference.toLowerCase().replace("-", " "));
    expect(cardOrder()).toEqual(ids(due));
    expect(sent("GET", PURCHASES)).toHaveLength(1);
    expect(screen.queryByTestId("sales-view-ready")).toBeNull();
    await type(done.reference);
    expect(cardOrder()).toEqual(ids(done));
    await type("");
    expect(screen.getByTestId("sales-view-ready")).toBeTruthy();
    await type(due.reference);
    await press(`sale-${due.id}-open`);
    expect(screen).toHavePathname("/pro/ventes/remise");
    // The next buyer's starts from the list.
    await act(() => {
      navigation.back();
    });
    await settle();
    expect(screen.getByTestId("sales-search").props.value).toBe("");
  });

  test("not whole yet and nobody's here: the rest is asked for, and nothing goes to the server", async () => {
    awa();
    at(BRANCH);
    await open();
    await type("ZZ");
    expect(text("sales-found-none")).toBe(tp("counter.search.invalid"));
    expect(sent("GET", PURCHASES)).toHaveLength(0);
  });

  test("whole and not in the list: the server is asked once, and what it finds opens the counter; nothing of it is kept", async () => {
    awa();
    at(BRANCH);
    await open();
    // Made since the list was read.
    const fresh = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z", purchase_id: "pur_fresh" });
    await type(fresh.reference);
    expect(sent("GET", PURCHASES).map((call) => call.query)).toEqual([`?reference=${fresh.reference}&limit=1`]);
    expect(screen.getByTestId("sale-pur_fresh-amount")).toBeTruthy();
    expect(persisted()).not.toContain(fresh.reference);
    await press("sale-pur_fresh-open");
    expect(screen).toHavePathname("/pro/ventes/remise");
    expect(screen).toHaveSearchParams({ id: "pur_fresh" });
  });

  test("nobody's here, another branch's included: said the same (T7)", async () => {
    awa([gounghin, pissy]);
    at(BRANCH);
    const theirs = at(OTHER);
    await open();
    for (const typed of ["ZZZZ-ZZZZ", theirs.reference]) {
      await type(typed);
      expect(text("sales-found-none")).toBe(tp("counter.search.none"));
      expect(cardOrder()).toEqual([]);
    }
  });

  test("offline it says so, and never that there's none; a failure offers to try again (T52)", async () => {
    awa();
    at(BRANCH);
    await open();
    reply(`GET ${PURCHASES}`, json(500, { code: "INTERNAL", message: "x", request_id: "r" }));
    await type("ZZZZ-ZZZZ");
    expect(screen.queryByTestId("sales-found-none")).toBeNull();
    await press("sales-found-retry");
    expect(text("sales-found-none")).toBe(tp("counter.search.none"));
    await act(() => {
      onlineManager.setOnline(false);
    });
    await type("YYYY-YYYY");
    expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
    expect(screen.queryByTestId("sales-found-none")).toBeNull();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });

  test("a request that can't leave a phone that thinks it's connected can be tried again (T52)", async () => {
    awa();
    at(BRANCH);
    await open();
    reply(`GET ${PURCHASES}`, noAnswer);
    await type("ZZZZ-ZZZZ");
    await press("sales-found-retry");
    expect(text("sales-found-none")).toBe(tp("counter.search.none"));
  });

  test("cancelled since the list was read: the whole number says so, with nothing to collect, and opens M12 / Libérée", async () => {
    awa();
    const one = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
    await open();
    Object.assign(one, { state: "cancelled", amount_due_xof: 0 });
    await type(one.reference.slice(0, 5));
    expect(screen.getByTestId(`sale-${one.id}-amount`)).toBeTruthy();
    await type(one.reference);
    const card = `sale-${String(one.purchase_id)}`;
    expect(screen.getByTestId(`${card}-status`)).toHaveTextContent(tp("reservations.badges.over"));
    expect(screen.queryByTestId(`${card}-amount`)).toBeNull();
    await press(`${card}-open`);
    await settle();
    expect(screen).toHavePathname("/pro/ventes/reservation");
    expect(screen.getByTestId("shop-reservation-cancelled")).toBeTruthy();
  });

  test("handed over at another phone, then past its deadline by the list's clock: the whole number opens its receipt, never « Expirée »", async () => {
    awa();
    const one = at(BRANCH, { deadline: "2026-12-09T08:00:10.000Z" });
    await open();
    const id = String(one.purchase_id);
    Object.assign(one, { state: "collected", amount_due_xof: 0 });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    await type(one.reference.slice(0, 6));
    expect(screen.getByTestId(`sale-${one.id}-status`)).toHaveTextContent(tp("reservations.badges.expired"));
    await type(one.reference);
    expect(screen.getByTestId(`sale-${id}-status`)).toHaveTextContent(tp("reservations.badges.collected"));
    await press(`sale-${id}-open`);
    expect(screen).toHavePathname("/pro/ventes/remise");
  });

  test("what it finds, or that there's none, is said to a screen reader", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    awa();
    const one = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
    await open();
    await type("ZZZZ-ZZZZ");
    expect(said.mock.calls.flat()).toContain(tp("counter.search.none"));
    await type(one.reference);
    expect(said.mock.calls.flat().filter((words) => words.includes("à encaisser"))).toHaveLength(1);
    said.mockRestore();
  });
});

test("one cancelled since the list was read, opened from its card: the counter leads to M12 / Libérée, read again", async () => {
  awa();
  const one = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  Object.assign(one, { state: "cancelled", amount_due_xof: 0 });
  await press(`sale-${one.id}-open`);
  await settle();
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(screen.getByTestId("shop-reservation-cancelled")).toBeTruthy();
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.queryByTestId(`sale-${one.id}`)).toBeNull();
});

test("one a case closed since the list was read: Ventes opens on « Terminées », where its card says « Clôturée »", async () => {
  awa();
  const one = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  Object.assign(one, { state: "resolved", amount_due_xof: 0 });
  await press(`sale-${one.id}-open`);
  await settle();
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId(`sale-${one.id}-status`)).toHaveTextContent(tp("reservations.badges.resolved"));
});

test("the list that can't be read again before a released one is shown says so, with Réessayer and a way back", async () => {
  awa();
  const one = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  Object.assign(one, { state: "cancelled", amount_due_xof: 0 });
  reply(`GET /v1/branches/${BRANCH}/reservations`, json(500, { code: "INTERNAL", message: "x", request_id: "r" }));
  await press(`sale-${one.id}-open`);
  await settle();
  expect(screen.getByTestId("reservation-waiting")).toBeTruthy();
  expect(screen.queryByTestId("shop-reservation-cancelled")).toBeNull();
  await fireEvent.press(screen.getByText("Réessayer"));
  await settle();
  expect(screen.getByTestId("shop-reservation-cancelled")).toBeTruthy();
});

test("an expired one opens M12 / Libérée: its units back once, when, and M11's line for a role that manages stock", async () => {
  awa();
  const lapsed = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z", quantity: 2, amount_due_xof: 250_000 });
  stockAt(BRANCH, { ...TV, id: "var_hisense_43", label: TITLE }, { on_hand: 2 });
  await open();
  await press("sales-view-done");
  await press(`sale-${lapsed.id}-open`);
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  expect(screen.getByText(tp("reservations.released.title"))).toBeTruthy();
  expect(screen.getByText(`Réservation ${shownReference(lapsed.reference)}`)).toBeTruthy();
  expect(screen.getByText(TITLE)).toBeTruthy();
  expect(screen.getByText("43 pouces · Smart TV · Wi-Fi · Neuf · quantité 2")).toBeTruthy();
  // Its card, as the list has it: on its own page it opens nothing.
  expect(screen.queryByTestId("shop-reservation-card-open")).toBeNull();
  expect(screen.queryByTestId("shop-reservation-card-amount")).toBeNull();
  expect(screen.getByTestId("shop-reservation-card-time")).toHaveTextContent("Délai passé le 9 décembre à 7 h");
  expect(screen.queryByTestId("shop-reservation-cancelled")).toBeNull();
  expect(screen.getByText("2 unités sont de nouveau libres")).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
  // Nothing is sent: a shop never ends a buyer's reservation (FQ45).
  expect(world.calls.filter((call) => call.method !== "GET")).toEqual([]);
  // The owner may manage stock: M11's line of that variant and condition, to read, inside Ventes.
  await press("shop-reservation-movement");
  expect(screen).toHavePathname("/pro/ventes/mouvement");
  expect(screen).toHaveSearchParams({ variant: "var_hisense_43", condition: "new" });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(screen.queryByTestId("stock-count")).toBeNull();
  expect(screen.queryByTestId("stock-gap")).toBeNull();
  // Back returns to the reservation.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(screen.getByTestId("shop-reservation-units")).toBeTruthy();
});

test("the stock refused in Ventes, the branch changed to one without the right: « Revenir à Boutique » and Android's Back both lead to Boutique (T20)", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const movement = "/pro/ventes/mouvement?variant=var_hisense_43&condition=new";
  for (const leave of [() => press("denied-back"), pressBack]) {
    await open(movement);
    expect(await screen.findByTestId("denied-stock")).toBeTruthy();
    await leave();
    await settle();
    expect(screen).toHavePathname("/pro/boutique");
  }
  expect(world.calls.filter((call) => call.path.includes("/stock"))).toEqual([]);
});

test("a cancelled one opens M12 / Libérée without a time; a cashier has no way to the stock; back returns to the list", async () => {
  awa();
  as(["cashier"], ["confirm_pickups"]);
  const cancelled = at(BRANCH, { state: "cancelled" });
  await open();
  await press("sales-view-done");
  await press(`sale-${cancelled.id}-open`);
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  expect(text("shop-reservation-cancelled")).toBe(tp("reservations.released.cancelled"));
  expect(screen.getByText(tp("reservations.released.unitsOne"))).toBeTruthy();
  expect(screen.queryByTestId("shop-reservation-card-time")).toBeNull();
  expect(screen.queryByTestId("shop-reservation-movement")).toBeNull();
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId(`sale-${cancelled.id}`)).toBeTruthy();
  await press(`sale-${cancelled.id}-open`);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname("/pro/ventes");
});

test("a link to a reservation the list doesn't hold says it isn't there; one still reserved opens the list", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open("/pro/ventes/reservation?id=res_elsewhere");
  expect(await screen.findByTestId("shop-reservation-gone")).toBeTruthy();
  expect(screen.getByText(tp("reservations.released.goneBody"))).toBeTruthy();
  expect(screen.queryByTestId("shop-reservation-units")).toBeNull();
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.getByTestId(`sale-${due.id}`)).toBeTruthy();
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/reservation", params: { id: due.id } });
  });
  await settle();
  expect(screen).toHavePathname("/pro/ventes");
  expect(screen.queryByTestId("shop-reservation-gone")).toBeNull();
});

test("the list is kept by its cards' fields alone, its purchase's id included: never the total; of the photo, one address and its kind (T9, T13)", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
  expect(Object.keys(kept()?.data.items[0] ?? {}).sort()).toEqual(
    [
      "amountDue",
      "attributes",
      "condition",
      "deadline",
      "id",
      "image",
      "onHold",
      "purchaseId",
      "quantity",
      "reference",
      "state",
      "stockException",
      "title",
      "variantId",
    ].sort(),
  );
  const saved = persisted();
  expect(saved).toContain(due.reference);
  // Its purchase's id opens M17 from the card (slice 8b): an id, never a code (T13).
  expect(saved).toContain(RESERVATION_SENTINELS.purchase);
  for (const planted of ["img_sentinel", "total_xof"])
    expect([planted, saved.includes(planted)]).toEqual([planted, false]);
  // The catalog's own photograph, which anyone may see (cat §4.2, T71): its kind, its words and one address.
  expect(kept()?.data.items[0]?.image).toEqual({ kind: "exact", alt: ALT, url: PHOTO });
  expect(JSON.stringify(screen.toJSON())).toContain(PHOTO);
});

test("offline, the list kept shows with the time of its last refresh; Réessayer reads it again", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("sales-stale")).toBeTruthy();
  expect(screen.getByTestId(`sale-${due.id}`)).toBeTruthy();
  const read = new Date(kept()?.at ?? "");
  expect(screen.getByText(tp("stopped.lastRefresh", { when: formatDateTime(read, { now: read }) }))).toBeTruthy();
  const later = at(BRANCH, { deadline: "2026-12-09T15:00:00.000Z" });
  await press("sales-retry");
  expect(await screen.findByTestId(`sale-${later.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("nothing kept and a read that fails says so, with Réessayer that reads it again", async () => {
  awa();
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  // The first read and its two retries.
  reply(`GET ${LIST}`, failing(), failing(), failing());
  await open();
  expect(screen.getByTestId("sales-loading")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(await screen.findByTestId("sales-failed")).toBeTruthy();
  expect(screen.getByText(tp("counter.failedTitle"))).toBeTruthy();
  expect(screen.getByText(tp("reservations.failedBody"))).toBeTruthy();
  expect(screen.queryByTestId("sales-loading")).toBeNull();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await press("sales-retry");
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
  expect(screen.queryByTestId("sales-failed")).toBeNull();
});

test("offline before the first read, the list says to check the connection, and reads it once back online", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open("/pro/boutique");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    navigation.navigate("/pro/ventes");
  });
  await settle();
  expect(await screen.findByTestId("sales-failed")).toBeTruthy();
  expect(screen.getByText(tp("stopped.offlineBody"))).toBeTruthy();
  expect(sent("GET", LIST)).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
});

test("none at all reads M16 / Aucune vente", async () => {
  awa();
  await open();
  expect(await screen.findByTestId("sales-never")).toHaveTextContent(tp("empty.salesTitle"), { exact: false });
  expect(sent("GET", LIST)).toHaveLength(1);
  // A buyer reserves and comes at once: the number they show still finds it.
  const fresh = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z", purchase_id: "pur_fresh" });
  await type(fresh.reference);
  expect(screen.getByTestId("sale-pur_fresh-amount")).toBeTruthy();
});

test("a role that can't confirm pickups reads M03 / Accès refusé (ventes) and asks the server nothing (T20)", async () => {
  awa();
  as(["sales_clerk"], ["answer_requests", "confirm_prices"]);
  at(BRANCH);
  await open();
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.salesTitle"))).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.salesBody"))).toBeTruthy();
  await open("/pro/ventes/reservation?id=res_1");
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/reservations"))).toEqual([]);
  await press("denied-back");
  expect(screen).toHavePathname("/pro/boutique");
});

test("a role that no longer confirms pickups keeps no reservation on the phone, even still at the branch (T20)", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`sale-${due.id}`)).toBeTruthy();
  expect(persisted()).toContain(due.reference);
  as(["sales_clerk"], ["answer_requests", "confirm_prices"]);
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true }));
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  expect(persisted()).not.toContain(due.reference);
});

test("another branch chosen reads its own reservations, none of the first's (T20)", async () => {
  awa([gounghin, pissy]);
  const first = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  const second = at(OTHER, { deadline: "2026-12-09T15:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`sale-${first.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`sale-${second.id}`)).toBeNull();
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId(`switch-branch-${OTHER}`));
  await press("switch-open");
  await act(() => {
    navigation.navigate("/pro/ventes");
  });
  expect(await screen.findByTestId(`sale-${second.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`sale-${first.id}`)).toBeNull();
  expect(sent("GET", `/v1/branches/${OTHER}/reservations`)).toHaveLength(1);
});

test("an answer naming another branch's reservation is refused: nothing of it is shown or kept (T20)", async () => {
  awa([gounghin, pissy]);
  const theirs = at(OTHER, { deadline: "2026-12-09T14:00:00.000Z" });
  // The first read and its two retries.
  const wrong = () => json(200, { items: [theirs], server_time: world.intentTime });
  reply(`GET ${LIST}`, wrong(), wrong(), wrong());
  await open();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(await screen.findByTestId("sales-failed")).toBeTruthy();
  expect(screen.queryByTestId(`sale-${theirs.id}`)).toBeNull();
  expect(persisted()).not.toContain(theirs.reference);
});

/** A first page of every reservation, with a cursor to the fake's second: the next page repeats it
 * (after a cursor whose item left the list, the server starts again from the top, the api lane's
 * PR #151: a page may repeat items but never skips one). */
const firstPage = async (next: () => Response): Promise<Response> => {
  const body = (await next().json()) as { items: unknown[]; server_time: string };
  return json(200, { items: body.items, server_time: body.server_time, next_cursor: "1" });
};

test("every page of the list is read, each reservation shown and kept once, where it first came", async () => {
  awa();
  const first = at(BRANCH, { deadline: "2026-12-09T10:00:00.000Z" });
  const second = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  reply(`GET ${LIST}`, firstPage);
  await open();
  expect(await screen.findByTestId(`sale-${second.id}`)).toBeTruthy();
  expect(sent("GET", LIST).map((call) => call.query)).toEqual(["?limit=100", "?limit=100&cursor=1"]);
  expect(cardOrder()).toEqual([first, second].map((one) => `sale-${one.id}`));
  expect(kept()?.data.items.map((one) => one.id)).toEqual([first.id, second.id]);
});

test("Ventes shown again reads the list again once its copy is older than half a minute", async () => {
  awa();
  const lapsed = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z" });
  await open();
  expect(sent("GET", LIST)).toHaveLength(1);
  await press("sales-view-done");
  await press(`sale-${lapsed.id}-open`);
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes");
  expect(sent("GET", LIST)).toHaveLength(2);
});

test("an empty list kept offline says the branch has none", async () => {
  awa();
  await open();
  expect(await screen.findByTestId("sales-never")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("sales-stale")).toBeTruthy();
  expect(screen.getByTestId("sales-never")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});
