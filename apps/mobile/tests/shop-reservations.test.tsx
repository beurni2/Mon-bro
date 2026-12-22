// Slice 7c (docs/plans/stage-2-app-reservations.md): M12 · Réservations, the branch's reservations for
// its staff, over Expo Router's testing library and the fake API in tests/fake-api.ts, which plants in
// every reservation what M12 never keeps (the total, the catalog photo):
// - a role holding `confirm_pickups` reads the active branch's reservations by state, in the server's
//   order, with F28's filters and counts; each card's words; one reserved past its deadline reads
//   expired at that instant, by the server's clock (T1); a case or a stock exception says so;
// - an expired or cancelled one opens M12 / Libérée (F29): its units back once (T23), M11's line for
//   a role that may manage stock; a reserved one opens the counter's M17 for its purchase (slice 8b);
// - the list is kept by its cards' fields alone (T9, T13), read offline with its time (T52), refused
//   when it names another branch, gone once the role no longer confirms pickups, and every page read;
// - any other role reads M03 / Accès refusé and asks the server nothing (T20); none: M16.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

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
  const image = { id: "img_sentinel", kind: "exact", alt_text: "", sizes: [{ width: 480, url: PHOTO }] };
  return reservation(offer, { product: { ...product, variant: { ...product.variant, image } }, ...more });
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url = "/pro/ventes/reservations") {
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

/** A badge's words (src/ui/Card.tsx `Badge`: its pill holds them, a short word kept to the next by a
 * no-break space, and room after them). */
const badge = (testID: string) =>
  String((screen.getByTestId(testID).props.children as { props: { children: unknown } }).props.children)
    .replace(/\s+/gu, " ")
    .trim();

/** The test ids, in the order the screen draws them. */
const drawn = () =>
  [...JSON.stringify(screen.toJSON()).matchAll(/"testID":"([^"]+)"/gu)].map((match) => match[1] ?? "");
const cardOrder = () => drawn().filter((id) => /^shop-reservation-res_\d+$/u.test(id));
const sectionOrder = () =>
  drawn().filter((id) => /^shop-reservations-(reserved|expired|cancelled|collected|resolved)$/u.test(id));
/** A filter chip, as a screen reader hears it (« Réservées, 2 »; shown « Réservées · 2 »). */
const chip = (filter: string) =>
  screen.getByTestId(`shop-reservations-filter-${filter}`).props.accessibilityLabel as string;
const kept = () =>
  queryClient.getQueryData<{ data: ShopReservations; at: string }>(keys.branch(BRANCH, "reservations"));

test("a cashier reads the branch's reservations by state, in the server's order, each card as F28 draws it", async () => {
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
  expect(await screen.findByTestId("shop-reservations")).toBeTruthy();
  expect(sent("GET", LIST)[0]?.query).toBe("?limit=100");
  expect(screen.getByText(tp("reservations.title"))).toBeTruthy();
  expect(badge("pro-role")).toBe(tp("branches.role", { role: tp("roles.cashier") }).replace(/\s+/gu, " "));

  // F28's filters, each count as of the read.
  expect(chip("all")).toBe(tp("reservations.filters.all"));
  expect(chip("reserved")).toBe("Réservées, 2");
  expect(chip("expired")).toBe("Expirées, 1");
  expect(screen.getByText("Réservées · 2")).toBeTruthy();
  expect(screen.getByText("Expirées · 1")).toBeTruthy();
  expect(screen.getByTestId("shop-reservations-filter-all").props.accessibilityState).toMatchObject({ checked: true });

  // A section per state, in F28's order; reserved by the nearest deadline, the rest the newest first.
  expect(sectionOrder()).toEqual([
    "shop-reservations-reserved",
    "shop-reservations-expired",
    "shop-reservations-cancelled",
    "shop-reservations-collected",
    "shop-reservations-resolved",
  ]);
  expect(cardOrder()).toEqual(
    [sooner, later, lapsed, cancelled, collected, resolved].map((one) => `shop-reservation-${one.id}`),
  );

  // To collect: its words, the amount the counter collects and the deadline.
  const id = `shop-reservation-${sooner.id}`;
  expect(badge(`${id}-state`)).toBe(tp("reservations.badges.reserved"));
  expect(screen.getAllByText(TITLE).length).toBe(6);
  expect(screen.getAllByText("43 pouces · Smart TV · Wi-Fi · Neuf · quantité 2")).toHaveLength(1);
  expect(text(`${id}-reference`)).toBe(`Réservation ${shownReference(sooner.reference)}`);
  expect(screen.getByTestId(`${id}-amount`)).toHaveTextContent(`${tp("reservations.due")}${formatAmount(250_000)}`);
  expect(screen.getByTestId(`${id}-time`)).toHaveTextContent("Échéance · 9 décembre à 10 h");
  expect(screen.getByTestId(`${id}-open`)).toBeTruthy();
  expect(screen.queryByTestId(`${id}-held`)).toBeNull();
  expect(screen.queryByTestId(`${id}-stock`)).toBeNull();
  expect(screen.getByTestId(`${id}-words`).props.accessibilityLabel).toBe(
    [
      `${TITLE}, Réservée`,
      "43 pouces · Smart TV · Wi-Fi · Neuf · quantité 2",
      `Réservation ${spokenReference(sooner.reference)}`,
      tp("reservations.amountSpoken", { label: tp("reservations.due"), amount: spokenAmount(250_000) }),
      tp("reservations.deadlineSpoken", { date: formatFullDateTime("2026-12-09T10:00:00.000Z") }),
    ].join(". "),
  );
  // The deadline is heard once, with the card: no node of its own (Android focuses one apart).
  expect(screen.getByTestId(`${id}-time`).props.accessible).toBeUndefined();
  // Expired: what was planned, when its deadline passed, and a way to M12 / Libérée.
  const expired = `shop-reservation-${lapsed.id}`;
  expect(badge(`${expired}-state`)).toBe(tp("reservations.badges.expired"));
  expect(screen.getByTestId(`${expired}-amount`)).toHaveTextContent(
    `${tp("reservations.planned")}${formatAmount(125_000)}`,
  );
  expect(screen.getByTestId(`${expired}-time`)).toHaveTextContent("Échéance passée · 9 décembre à 7 h");
  expect(screen.getByTestId(`${expired}-open`)).toBeTruthy();
  // Cancelled: what was planned, no time, a way to M12 / Libérée.
  const gone = `shop-reservation-${cancelled.id}`;
  expect(badge(`${gone}-state`)).toBe(tp("reservations.badges.cancelled"));
  expect(screen.getByTestId(`${gone}-amount`)).toHaveTextContent(
    `${tp("reservations.planned")}${formatAmount(125_000)}`,
  );
  expect(screen.queryByTestId(`${gone}-time`)).toBeNull();
  expect(screen.getByTestId(`${gone}-open`).props.accessibilityLabel).toBe(
    `Ouvrir la réservation ${spokenReference(cancelled.reference)}`,
  );
  // Handed over: its state alone, nothing to collect and nowhere to go yet.
  const done = `shop-reservation-${collected.id}`;
  expect(badge(`${done}-state`)).toBe(tp("reservations.badges.collected"));
  expect(screen.queryByTestId(`${done}-amount`)).toBeNull();
  expect(screen.queryByTestId(`${done}-open`)).toBeNull();
  // Closed by a case: its state alone (the case may have released or handed over its units).
  const closed = `shop-reservation-${resolved.id}`;
  expect(badge(`${closed}-state`)).toBe(tp("reservations.badges.resolved"));
  expect(screen.queryByTestId(`${closed}-amount`)).toBeNull();
  expect(screen.queryByTestId(`${closed}-open`)).toBeNull();
});

test("the filters keep one state each, with the line for none", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  const cancelled = at(BRANCH, { state: "cancelled" });
  await open();
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  await press("shop-reservations-filter-reserved");
  expect(screen.getByTestId("shop-reservations-filter-reserved").props.accessibilityState).toMatchObject({
    checked: true,
  });
  expect(cardOrder()).toEqual([`shop-reservation-${due.id}`]);
  await press("shop-reservations-filter-expired");
  expect(cardOrder()).toEqual([]);
  expect(text("shop-reservations-none")).toBe(tp("reservations.noneFiltered"));
  await press("shop-reservations-filter-all");
  expect(cardOrder()).toEqual([due, cancelled].map((one) => `shop-reservation-${one.id}`));
});

test("a reservation reserved past its deadline reads expired at that instant, by the server's clock (T1)", async () => {
  awa();
  // Ten seconds after the server's time of the read (08:00).
  const due = at(BRANCH, { deadline: "2026-12-09T08:00:10.000Z" });
  const old = at(BRANCH, {
    state: "expired",
    deadline: "2026-12-08T20:00:00.000Z",
    created_at: "2026-12-08T09:00:00.000Z",
  });
  await open();
  expect(await screen.findByTestId("shop-reservations-reserved")).toBeTruthy();
  expect(chip("reserved")).toBe("Réservées, 1");
  expect(chip("expired")).toBe("Expirées, 1");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9_000);
  });
  expect(badge(`shop-reservation-${due.id}-state`)).toBe(tp("reservations.badges.reserved"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(screen.queryByTestId("shop-reservations-reserved")).toBeNull();
  expect(screen.getByTestId("shop-reservations-expired")).toBeTruthy();
  expect(chip("expired")).toBe("Expirées, 2");
  // The one that just lapsed heads Expirées, as the server would put it at the next read.
  expect(cardOrder()).toEqual([due, old].map((one) => `shop-reservation-${one.id}`));
  expect(badge(`shop-reservation-${due.id}-state`)).toBe(tp("reservations.badges.expired"));
  expect(screen.getByTestId(`shop-reservation-${due.id}-time`)).toHaveTextContent("Échéance passée · 9 décembre à 8 h");
  expect(screen.getByTestId(`shop-reservation-${due.id}-open`)).toBeTruthy();
});

test("one held by a case says so, without a deadline, and never lapses; a stock exception says so too", async () => {
  awa();
  // Held past its deadline: the case decides, so it stays reserved.
  const held = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z", on_hold: true });
  const short = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z", stock_exception: true });
  await open();
  const id = `shop-reservation-${held.id}`;
  expect(await screen.findByTestId(id)).toBeTruthy();
  expect(badge(`${id}-state`)).toBe(tp("reservations.badges.reserved"));
  expect(within(screen.getByTestId(`${id}-held`)).getByText(tp("counter.suspended.title"))).toBeTruthy();
  expect(within(screen.getByTestId(`${id}-held`)).getByText(tp("reservations.held"))).toBeTruthy();
  expect(screen.queryByTestId(`${id}-time`)).toBeNull();
  expect(screen.getByTestId(`${id}-amount`)).toBeTruthy();
  expect(screen.getByTestId(`${id}-words`).props.accessibilityLabel).toContain(tp("reservations.held"));
  const other = `shop-reservation-${short.id}`;
  expect(text(`${other}-stock`)).toBe(tp("reservations.stockException"));
  expect(screen.getByTestId(`${other}-time`)).toBeTruthy();
  expect(screen.queryByTestId(`${other}-held`)).toBeNull();
  expect(chip("reserved")).toBe("Réservées, 2");
});

test("an expired one opens M12 / Libérée: its units back once, when, and M11's line for a role that manages stock", async () => {
  awa();
  const lapsed = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z", quantity: 2, amount_due_xof: 250_000 });
  stockAt(BRANCH, { ...TV, id: "var_hisense_43", label: TITLE }, { on_hand: 2 });
  await open();
  await press(`shop-reservation-${lapsed.id}-open`);
  expect(screen).toHavePathname("/pro/ventes/reservation");
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  expect(screen.getByText(tp("reservations.released.title"))).toBeTruthy();
  expect(screen.getByText(`Réservation ${shownReference(lapsed.reference)}`)).toBeTruthy();
  expect(screen.getByText(`${TITLE} · 43 pouces · Smart TV · Wi-Fi · Neuf · quantité 2`)).toBeTruthy();
  expect(screen.getByTestId("shop-reservation-amount")).toHaveTextContent(
    `${tp("reservations.planned")}${formatAmount(250_000)}`,
  );
  expect(screen.getByTestId("shop-reservation-passed")).toHaveTextContent("Échéance passée · 9 décembre à 7 h");
  expect(screen.queryByTestId("shop-reservation-cancelled")).toBeNull();
  expect(screen.getByText(tp("reservations.released.panelTitle"))).toBeTruthy();
  expect(screen.getByText("2 unités ont été rendues au stock libre.")).toBeTruthy();
  expect(screen.getByTestId("shop-reservation-recorded")).toHaveTextContent(
    "Libération enregistrée le 9 décembre à 7 h",
  );
  expect(screen.getByTestId("shop-reservation-recorded").props.accessibilityLabel).toBe(
    tp("reservations.released.recordedAt", { date: formatFullDateTime(lapsed.deadline) }),
  );
  expect(screen.getByText(tp("reservations.released.once"))).toBeTruthy();
  expect(screen.getByText("Maison Awa · Gounghin")).toBeTruthy();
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
  await press(`shop-reservation-${cancelled.id}-open`);
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  expect(text("shop-reservation-cancelled")).toBe(tp("reservations.released.cancelled"));
  expect(screen.getByText(tp("reservations.released.unitsOne"))).toBeTruthy();
  expect(screen.queryByTestId("shop-reservation-passed")).toBeNull();
  expect(screen.queryByTestId("shop-reservation-recorded")).toBeNull();
  expect(screen.queryByTestId("shop-reservation-movement")).toBeNull();
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes/reservations");
  expect(screen.getByTestId(`shop-reservation-${cancelled.id}`)).toBeTruthy();
  await press(`shop-reservation-${cancelled.id}-open`);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname("/pro/ventes/reservations");
});

test("a link to a reservation the list doesn't hold says it isn't there; one still reserved opens the list", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open("/pro/ventes/reservation?id=res_elsewhere");
  expect(await screen.findByTestId("shop-reservation-gone")).toBeTruthy();
  expect(screen.getByText(tp("reservations.released.goneBody"))).toBeTruthy();
  expect(screen.queryByTestId("shop-reservation-units")).toBeNull();
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes/reservations");
  expect(screen.getByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  await act(() => {
    navigation.navigate({ pathname: "/pro/ventes/reservation", params: { id: due.id } });
  });
  await settle();
  expect(screen).toHavePathname("/pro/ventes/reservations");
  expect(screen.queryByTestId("shop-reservation-gone")).toBeNull();
});

test("the list is kept by its cards' fields alone, its purchase's id included: never the total or the photo (T9, T13)", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  expect(Object.keys(kept()?.data.items[0] ?? {}).sort()).toEqual(
    [
      "amountDue",
      "attributes",
      "condition",
      "deadline",
      "id",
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
  for (const planted of [PHOTO, "img_sentinel", "total_xof"])
    expect([planted, saved.includes(planted)]).toEqual([planted, false]);
  expect(JSON.stringify(screen.toJSON())).not.toContain(PHOTO);
});

test("offline, the list kept shows with the time of its last refresh; Réessayer reads it again", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open();
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("shop-reservations-stale")).toBeTruthy();
  expect(screen.getByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  const read = new Date(kept()?.at ?? "");
  expect(screen.getByText(tp("stopped.lastRefresh", { when: formatDateTime(read, { now: read }) }))).toBeTruthy();
  const later = at(BRANCH, { deadline: "2026-12-09T15:00:00.000Z" });
  await press("shop-reservations-retry");
  expect(await screen.findByTestId(`shop-reservation-${later.id}`)).toBeTruthy();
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
  expect(screen.getByTestId("shop-reservations-loading")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(await screen.findByTestId("shop-reservations-failed")).toBeTruthy();
  expect(screen.getByText(tp("reservations.failedTitle"))).toBeTruthy();
  expect(screen.getByText(tp("reservations.failedBody"))).toBeTruthy();
  expect(screen.queryByTestId("shop-reservations-loading")).toBeNull();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await press("shop-reservations-retry");
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
  expect(screen.queryByTestId("shop-reservations-failed")).toBeNull();
});

test("offline before the first read, the list says to check the connection, and reads it once back online", async () => {
  awa();
  const due = at(BRANCH, { deadline: "2026-12-09T14:00:00.000Z" });
  await open("/pro/boutique");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    navigation.navigate("/pro/ventes/reservations");
  });
  await settle();
  expect(await screen.findByTestId("shop-reservations-failed")).toBeTruthy();
  expect(screen.getByText(tp("stopped.offlineBody"))).toBeTruthy();
  expect(sent("GET", LIST)).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
});

test("none at all reads M16 / Aucune vente", async () => {
  awa();
  await open();
  expect(await screen.findByTestId("pro-sales")).toBeTruthy();
  expect(sent("GET", LIST)).toHaveLength(1);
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
  expect(await screen.findByTestId(`shop-reservation-${due.id}`)).toBeTruthy();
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
  expect(await screen.findByTestId(`shop-reservation-${first.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`shop-reservation-${second.id}`)).toBeNull();
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId(`switch-branch-${OTHER}`));
  await press("switch-open");
  await act(() => {
    navigation.navigate("/pro/ventes/reservations");
  });
  expect(await screen.findByTestId(`shop-reservation-${second.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`shop-reservation-${first.id}`)).toBeNull();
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
  expect(await screen.findByTestId("shop-reservations-failed")).toBeTruthy();
  expect(screen.queryByTestId(`shop-reservation-${theirs.id}`)).toBeNull();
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
  expect(await screen.findByTestId(`shop-reservation-${second.id}`)).toBeTruthy();
  expect(sent("GET", LIST).map((call) => call.query)).toEqual(["?limit=100", "?limit=100&cursor=1"]);
  expect(cardOrder()).toEqual([first, second].map((one) => `shop-reservation-${one.id}`));
  expect(kept()?.data.items.map((one) => one.id)).toEqual([first.id, second.id]);
});

test("Ventes shown again reads the list again once its copy is older than half a minute", async () => {
  awa();
  const lapsed = at(BRANCH, { deadline: "2026-12-09T07:00:00.000Z" });
  await open();
  expect(sent("GET", LIST)).toHaveLength(1);
  await press(`shop-reservation-${lapsed.id}-open`);
  expect(await screen.findByTestId("shop-reservation-released")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await press("shop-reservation-back");
  expect(screen).toHavePathname("/pro/ventes/reservations");
  expect(sent("GET", LIST)).toHaveLength(2);
});

test("an empty list kept offline says the branch has none", async () => {
  awa();
  await open();
  expect(await screen.findByTestId("pro-sales")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("shop-reservations-stale")).toBeTruthy();
  expect(text("shop-reservations-none")).toBe(tp("reservations.none"));
  await act(() => {
    onlineManager.setOnline(true);
  });
});
