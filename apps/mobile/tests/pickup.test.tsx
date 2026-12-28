// The pickup code on « Ma réservation » (docs/plans/stage-2-app-pickup.md, simple-reservation.md), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - « Voir ma réservation » opens the one page from Mes réservations and Accueil: what is reserved, the
//   amount, the shop, the deadline, then the code;
// - the code (T13, FQ50): never read before the buyer ticks the check and chooses « Afficher mon
//   code »; hidden when unticked; never in the cache kept on the phone; gone from memory once the page
//   closes; gone at the deadline by the server's clock (T1); held while a case holds the
//   reservation; a STATE_CONFLICT reads the reservation again;
// - offline (F48): the reservation as last read or kept, the code masked; a code already shown stays;
// - « Obtenir un nouveau code »: asked first, one key for every retry (T54), the new code read; a
//   RATE_LIMITED says the wait;
// - Déjà remis says when from the purchase; an unknown reservation reads introuvable (T7).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { AccessibilityInfo, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { codeSpoken } from "../src/requests/pickupWords.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import { color } from "../src/ui/theme.ts";
import {
  app,
  ben,
  checked,
  held,
  installFakeApi,
  json,
  PICKUP_CODE,
  pressBack,
  published,
  refusal,
  removeFakeApi,
  REISSUED_CODE,
  reply,
  reservation,
  sent,
  serverClockRuns,
  session,
  theirOffer,
  world,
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

beforeEach(async () => {
  await installFakeApi();
  serverClockRuns();
});
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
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
  return Array.isArray(children) ? children.join("") : String(children);
};

const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;

/** The testID of what the last focus event went to. */
const focusedOn = (focus: jest.SpiedFunction<typeof AccessibilityInfo.sendAccessibilityEvent>) => {
  const [target, event] = focus.mock.calls.at(-1) ?? [];
  return event === "focus" ? (target as { props?: { testID?: string } } | undefined)?.props?.testID : undefined;
};

const edge = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style as StyleProp<ViewStyle>)?.borderLeftColor;

/** A replacement whose answer never arrives; `made`: though the server made the new code. */
function lostAnswer(made: boolean) {
  reply("POST /v1/reservations/res_1/pickup-code-reissues", async (next) => {
    if (made) next();
    await Promise.resolve();
    throw new TypeError("Network request failed");
  });
}

/** Every code read, by the route the code has. */
const codeReads = (id = "res_1") => sent("GET", `/v1/reservations/${id}/pickup-code`).length;

/** The code's query, as the cache holds it in memory now (undefined once removed). */
const codeQuery = (id = "res_1") => queryClient.getQueryCache().find({ queryKey: keys.pickupCode(id), exact: true });

/** Everything the cache holds in memory now, as text. */
const inMemory = () =>
  JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );

/** Everything the phone's storage holds now: AsyncStorage (where the cache is saved, a second after
 * a change) and the secure store, as text. */
async function onThePhone() {
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  return JSON.stringify([stored, [...SecureStore.__items.values()]]);
}

/** One of Ben's reservations at Wend Électronique · Pissy, of an offer on a request of his; its own
 * purchase, so a collected one can read when it was handed over. */
function reserved(more: Parameters<typeof reservation>[1] = {}) {
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved" });
  const n = world.reservations.length + 1;
  return reservation(offer, { purchase_id: `pur_b23_${String(n)}`, ...more });
}

/** Ticks the check, then chooses « Afficher mon code ». */
async function showCode() {
  await press("pickup-check");
  await press("pickup-show");
}

test("Mes réservations' « Voir ma réservation » opens its one page; the code is read only once checked and chosen", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  expect(screen.getByTestId(`reservation-card-${due.id}-open`).props.accessibilityLabel).toContain(tb("reserve.open"));
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  // The phone's clock is days past the deadline; the server's says it's ready (T1).
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  // The amount, the shop, the deadline, then the code: one page, each said once.
  const order = ["reservation-head", "reserve-pay", "reserve-pickup", "reserve-deadline", "pickup-code-card"];
  const drawn = JSON.stringify(screen.toJSON());
  const places = order.map((id) => drawn.indexOf(`"testID":"${id}"`));
  expect(places.every((at) => at >= 0)).toBe(true);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(codeReads()).toBe(0);

  // « Afficher mon code » holds until the box is ticked; a press then reads nothing.
  expect(disabled("pickup-show")).toBe(true);
  await press("pickup-show");
  expect(codeReads()).toBe(0);
  await press("pickup-check");
  expect(checked("pickup-check")).toBe(true);
  expect(disabled("pickup-show")).toBe(false);
  expect(codeReads()).toBe(0);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();

  await press("pickup-show");
  expect(codeReads()).toBe(1);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  // Heard digit by digit, never as a number.
  expect(screen.getByTestId("pickup-digits").props.accessibilityLabel).toBe(codeSpoken(PICKUP_CODE));
  expect(codeSpoken(PICKUP_CODE)).toContain("5, 8, 3, 1, 0, 4");

  // Once the code shows, no box beside it (part 5's F07), and nothing to press again; the deadline
  // stays above it.
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.queryByTestId("pickup-show")).toBeNull();
  expect(screen.getByText(tb("pickup.howTo"))).toBeTruthy();
  expect(screen.getAllByTestId("reserve-deadline")).toHaveLength(1);
  expect(screen.getByTestId("pickup-code")).toBeTruthy();
});

test("unticked while its read is under way, the code isn't shown; ticked again, it waits for « Afficher mon code »", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  const slow = held();
  reply("GET /v1/reservations/res_1/pickup-code", slow.reply);
  await showCode();
  expect(screen.getByText(tb("pickup.codeLoading"))).toBeTruthy();
  // The box stays while nothing shows: unticked, the read under way is dropped and its query removed.
  expect(checked("pickup-check")).toBe(true);
  await press("pickup-check");
  await slow.release();
  await settle();
  expect(codeReads()).toBe(1);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeQuery()).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(checked("pickup-check")).toBe(false);
  await press("pickup-check");
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeReads()).toBe(1);
  await press("pickup-show");
  expect(codeReads()).toBe(2);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  // Past the saved cache's throttle, so no save is left waiting on this test's clock for the next.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
});

test("the code is never kept on the phone, and once the page closes nothing in memory holds it (T13, FQ50)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  expect(persisted()).not.toContain(PICKUP_CODE);
  expect(persisted()).not.toContain('"pickup-code"');
  // Past the saved cache's throttle: what the phone stores holds the list, never the code.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  const stored = await onThePhone();
  expect(stored).toContain(due.reference);
  expect(stored).not.toContain(PICKUP_CODE);

  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  expect(codeQuery()).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(persisted()).not.toContain(PICKUP_CODE);
  // Opened again, it's read again only once chosen.
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(checked("pickup-check")).toBe(false);
  expect(codeReads()).toBe(1);
});

test("at the deadline by the server's clock the code goes at once and the page reads Expiré", async () => {
  signIn();
  // The server's time is 08:00: fifteen seconds left, so the page's own countdown says it, before any read again.
  reserved({ deadline: "2026-12-09T08:00:15.000Z" });
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(13_000);
  });
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(screen.getByTestId("reservation-expired")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.getByText(tb("reserve.expiredTitle"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-show")).toBeNull();
  // Nothing in memory holds it: its query was removed (the page, still open, may name an empty one).
  expect(codeQuery()?.state.data).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
});

const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const reservationReads = () => sent("GET", "/v1/reservations/res_1").length;

test("handed over at the counter while its code is on screen: within half a minute the page says so by itself, once by ear, and the code is gone", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  signIn();
  const one = reserved();
  await open("/reservations/res_1");
  await showCode();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  announce.mockClear();
  one.state = "collected";
  await wait(30_000);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.getByTestId("reservation-collected")).toBeTruthy();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(announce.mock.calls.flat()).toEqual([tb("pickup.collectedTitle")]);
  // Ended, nothing more is asked.
  const reads = reservationReads();
  await wait(90_000);
  expect(reservationReads()).toBe(reads);
  expect(announce).toHaveBeenCalledTimes(1);
});

test("a read that fails meanwhile leaves the code on screen; one held by a case meanwhile takes it away and says so", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  signIn();
  const one = reserved();
  await open("/reservations/res_1");
  await showCode();
  announce.mockClear();
  reply("GET /v1/reservations/res_1", ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await wait(45_000);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  one.on_hold = true;
  await wait(60_000);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.getByTestId("reservation-held")).toBeTruthy();
  expect(announce.mock.calls.flat()).toEqual([`${tb("pickup.heldTitle")}. ${tb("pickup.heldBody")}`]);
});

test("opened once handed over, the page announces nothing: it's what it says", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  announce.mockClear();
  signIn();
  reserved({ state: "collected" });
  await open("/reservations/res_1");
  expect(screen.getByTestId("reservation-collected")).toBeTruthy();
  expect(announce).not.toHaveBeenCalled();
});

test("under another page, « Ma réservation » asks nothing; back in front, it's read at once and says what it became", async () => {
  signIn();
  const one = reserved();
  await open("/reservations/res_1");
  await showCode();
  await act(async () => {
    router.push("/economies");
    await Promise.resolve();
  });
  await settle();
  expect(screen).toHavePathname("/economies");
  const reads = reservationReads();
  one.state = "collected";
  await wait(90_000);
  expect(reservationReads()).toBe(reads);
  await act(async () => {
    router.back();
    await Promise.resolve();
  });
  await settle();
  expect(reservationReads()).toBe(reads + 1);
  expect(screen.getByTestId("reservation-collected")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(inMemory()).not.toContain(PICKUP_CODE);
});

test("a code refused because the reservation changed reads it again and shows what it is now", async () => {
  signIn();
  const due = reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  const reads = sent("GET", `/v1/reservations/${due.id}`).length;
  // Cancelled from another phone since the page read it.
  due.state = "cancelled";
  await showCode();
  expect(codeReads()).toBe(1);
  expect(sent("GET", `/v1/reservations/${due.id}`).length).toBe(reads + 1);
  expect(await screen.findByTestId("reservation-cancelled")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.queryByTestId("pickup-code-failed")).toBeNull();
  expect(screen.getByText(tb("reserve.cancelledTitle"))).toBeTruthy();
});

test("held by a case, there's no code to ask for, and the page says why (spec §14, §17)", async () => {
  signIn();
  reserved({ on_hold: true });
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-held")).toBeTruthy();
  expect(screen.getByText(tb("pickup.heldTitle"))).toBeTruthy();
  expect(screen.getByText(tb("pickup.heldBody"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-code-card")).toBeNull();
  expect(screen.queryByTestId("pickup-show")).toBeNull();
  expect(screen.queryByTestId("reserve-deadline")).toBeNull();
  expect(codeReads()).toBe(0);
});

test("Déjà remis says when it was handed over, from its purchase, and reads no code", async () => {
  signIn();
  const done = reserved({ state: "collected" });
  world.handedOver[done.purchase_id as string] = "2026-12-09T07:00:00.000Z";
  await open(`/reservations/${done.id}`);
  expect(await screen.findByTestId("reservation-collected")).toBeTruthy();
  expect(screen.getByText(tb("pickup.collectedTitle"))).toBeTruthy();
  expect(await screen.findByTestId("reservation-when")).toBeTruthy();
  expect(screen.getByText(tb("pickup.collectedOn", { date: "9\u00A0décembre à 7\u00A0h" }))).toBeTruthy();
  expect(sent("GET", `/v1/purchases/${done.purchase_id as string}`)).toHaveLength(1);
  expect(codeReads()).toBe(0);
  expect(screen.queryByTestId("pickup-show")).toBeNull();
});

test("opened offline, the page shows the reservation as Mes réservations kept it, its code masked (F48)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    void testRouter.push(`/reservations/${due.id}`);
  });
  await settle();
  expect(await screen.findByTestId("pickup-masked")).toBeTruthy();
  expect(screen.getByTestId("reservation-stale")).toBeTruthy();
  expect(screen.getByText(tb("pickup.maskedTitle"))).toBeTruthy();
  expect(screen.getByText(tb("pickup.maskedBody"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-show")).toBeNull();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.getByTestId("reservation-reference")).toBeTruthy();
  expect(codeReads()).toBe(0);
  // The product from the copy kept, with its shop (the copy has no address) and « Neuf · quantité 1 »,
  // which the list carries since the api lane's PR #184.
  expect(screen.getByText("Neuf · quantité 1")).toBeTruthy();
  expect(screen.getByText("Wend Électronique · Pissy")).toBeTruthy();

  expect(screen.getByTestId("reservation-refresh")).toBeTruthy();
  // Back online, the reservation is read, and the code's card comes back.
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(await screen.findByTestId("pickup-code-card")).toBeTruthy();
  expect(screen.queryByTestId("reservation-stale")).toBeNull();
  expect(codeReads()).toBe(0);
});

test("a code on screen stays when the connection drops; the page opened again offline masks it (FQ50)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  expect(screen.getByTestId("reservation-stale")).toBeTruthy();
  expect(disabled("pickup-reissue")).toBe(true);

  expect(await pressBack()).toBe(true);
  await settle();
  expect(codeQuery()).toBeUndefined();
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("pickup-masked")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("« Obtenir un nouveau code » asks first, then sends once under one key and reads the new code (T54)", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  await press("pickup-reissue");
  expect(screen.getByTestId("pickup-reissue-ask")).toBeTruthy();
  expect(screen.getByText(tb("pickup.reissueBody"))).toBeTruthy();
  await press("pickup-reissue-keep");
  expect(screen.queryByTestId("pickup-reissue-ask")).toBeNull();
  expect(sent("POST", "/v1/reservations/res_1/pickup-code-reissues")).toHaveLength(0);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);

  // The first answer is lost, though the server made a new code: the code shown may no longer work, so
  // it stays hidden and unread (part 5's F08); « Réessayer » sends the same key, then reads the code.
  lostAnswer(true);
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  focus.mockClear();
  said.mockClear();
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  // For a screen reader: said, and the focus on « Réessayer », the question's opener gone.
  expect(said).toHaveBeenCalledWith(tb("pickup.reissueUnconfirmed"));
  expect(focusedOn(focus)).toBe("pickup-reissue-retry");
  expect(world.pickupCodes.res_1).toBe(REISSUED_CODE);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  // The query holds no code: neither the old one nor the new.
  expect(codeQuery()?.state.data).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(inMemory()).not.toContain(REISSUED_CODE);
  expect(codeReads()).toBe(1);
  expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
  expect(screen.getByText(tb("pickup.maskedTitle"))).toBeTruthy();
  expect(screen.getByText(tb("pickup.maskedRetryBody"))).toBeTruthy();
  expect(screen.getByTestId("pickup-reissue-unconfirmed")).toBeTruthy();
  expect(screen.getByText(tb("pickup.reissueUnconfirmed"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-reissue-ask")).toBeNull();
  expect(screen.queryByTestId("pickup-reissue")).toBeNull();
  // Nothing reads the code meanwhile, however long the buyer waits.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  expect(codeReads()).toBe(1);
  await press("pickup-reissue-retry");
  const tries = sent("POST", "/v1/reservations/res_1/pickup-code-reissues");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.reissues).toEqual(["res_1"]);
  expect(REISSUED_CODE).toMatch(/^[0-9]{6}$/u);
  expect(REISSUED_CODE).not.toBe(PICKUP_CODE);
  expect(codeReads()).toBe(2);
  // V01: the new code alone, and that the old one no longer works, on the forest edge with the check;
  // the new code takes the focus.
  expect(text("pickup-digits")).toBe(REISSUED_CODE);
  expect(screen.getByText(tb("pickup.reissued"))).toBeTruthy();
  expect(edge("pickup-reissue-notice")).toBe(color.forest);
  expect(focusedOn(focus)).toBe("pickup-digits");
  expect(screen.queryByTestId("pickup-code-masked")).toBeNull();
  expect(screen.queryByTestId("pickup-reissue-unconfirmed")).toBeNull();
  expect(screen.queryByTestId("pickup-reissue-retry")).toBeNull();
  expect(screen.queryByTestId("pickup-reissue")).toBeNull();
  expect(persisted()).not.toContain(REISSUED_CODE);
});

test("while « Remplacer mon code » is sent, the code is hidden at once and the check stays done (part 5's F07, F08)", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
  expect(screen.queryByText(tb("pickup.maskedRetryBody"))).toBeNull();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  await slow.release();
  await settle();
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(2);
  expect(text("pickup-digits")).toBe(REISSUED_CODE);
  expect(screen.getByText(tb("pickup.reissued"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-code-masked")).toBeNull();
});

test("a new code answered past the deadline reads no code and keeps none", async () => {
  signIn();
  // The server's time is 08:00: fifteen seconds left, so it's the page's own countdown, before any read again.
  reserved({ deadline: "2026-12-09T08:00:15.000Z" });
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  // Made in time, its answer on the way past the deadline.
  const slow = held("answer");
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(16_000);
  });
  await slow.release();
  await settle();
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(1);
  expect(screen.getByTestId("reservation-expired")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeQuery()?.state.data).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(inMemory()).not.toContain(REISSUED_CODE);
});

test("a new code whose read fails says it was made, and the old one no longer works", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  reply("GET /v1/reservations/res_1/pickup-code", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(2);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(screen.getByText(tb("pickup.reissuedHidden"))).toBeTruthy();
  expect(screen.queryByText(tb("pickup.reissued"))).toBeNull();
  // The read's own failure, with its wait, and its « Réessayer ».
  expect(screen.getByTestId("pickup-code-failed")).toBeTruthy();
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
});

test("with no answer to « Réessayer » either, the code stays hidden and unread, said again, and the same key goes (T54)", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  lostAnswer(false);
  lostAnswer(false);
  // Already a mock in jest's setup: its calls from earlier tests cleared.
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  await press("pickup-reissue-retry");
  const tries = sent("POST", "/v1/reservations/res_1/pickup-code-reissues");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(said.mock.calls.filter(([words]) => words === tb("pickup.reissueUnconfirmed"))).toHaveLength(2);
  expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeReads()).toBe(1);

  // Offline, the page shows what it kept, its code masked (F48), nothing sent or read; back online, the
  // replacement still waits for « Réessayer ».
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("pickup-masked")).toBeTruthy();
  expect(screen.queryByTestId("pickup-reissue-retry")).toBeNull();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
  expect(screen.getByTestId("pickup-reissue-retry")).toBeTruthy();
  expect(codeReads()).toBe(1);
  await press("pickup-reissue-retry");
  expect(world.reissues).toEqual(["res_1"]);
  expect(text("pickup-digits")).toBe(REISSUED_CODE);
  expect(sent("POST", "/v1/reservations/res_1/pickup-code-reissues").every((one) => one.key === tries[0]?.key)).toBe(
    true,
  );
});

test.each([
  ["refused on its merits", refusal(422, "INVALID_REQUEST"), tb("pickup.reissueFailed")],
  ["limited", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }), tooManyTitle(42)],
])(
  "after a try with no answer, « Réessayer » %s made no code: the code there is read again and shown",
  async (_how, answer, words) => {
    signIn();
    reserved();
    await open("/reservations/res_1");
    expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
    await showCode();
    lostAnswer(false);
    reply("POST /v1/reservations/res_1/pickup-code-reissues", answer);
    await press("pickup-reissue");
    await press("pickup-reissue-confirm");
    expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
    await press("pickup-reissue-retry");
    expect(world.reissues).toHaveLength(0);
    expect(screen.queryByTestId("pickup-code-masked")).toBeNull();
    expect(screen.queryByTestId("pickup-reissue-unconfirmed")).toBeNull();
    expect(codeReads()).toBe(2);
    expect(text("pickup-digits")).toBe(PICKUP_CODE);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByTestId("pickup-reissue")).toBeTruthy();
  },
);

test("a new code answered after the page closed reads no code: the code is read on it alone", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  // Back closes the question, then the page.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  await slow.release();
  await settle();
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(1);
  expect(codeQuery()).toBeUndefined();
  expect(inMemory()).not.toContain(REISSUED_CODE);
});

test("a new code refused for another reason says it wasn't replaced; the question stays", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", refusal(422, "INVALID_REQUEST"));
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.getByText(tb("pickup.reissueFailed"))).toBeTruthy();
  expect(screen.queryByText(tb("pickup.reissueEnded"))).toBeNull();
  expect(screen.getByTestId("pickup-reissue-ask")).toBeTruthy();
});

test("a new code refused for too many tries says the wait; the code shown stays", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await showCode();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  expect(world.reissues).toHaveLength(0);
});

test("one ended has no code, no deadline and nothing to pay: its status says what happened", async () => {
  signIn();
  const done = reserved({ state: "cancelled" });
  await open(`/reservations/${done.id}`);
  expect(await screen.findByTestId("reservation-cancelled")).toBeTruthy();
  for (const id of ["reservation-state", "reserve-pay", "reserve-pickup", "reserve-deadline", "pickup-code-card"])
    expect(screen.queryByTestId(id)).toBeNull();
  expect(codeReads()).toBe(0);
});

test("Accueil's pickup due today opens « Ma réservation »", async () => {
  signIn();
  const due = reserved({ deadline: "2026-12-09T14:00:00.000Z" });
  await open("/accueil");
  expect(await screen.findByTestId("home-pickups")).toBeTruthy();
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
});

// The server answers another buyer's reservation as it answers one that doesn't exist (T7): the fake's
// world is the buyer's own, so an unknown id stands for both.
test("an unknown reservation reads introuvable, and no code is read (T7)", async () => {
  signIn();
  await open("/reservations/res_9");
  expect(await screen.findByTestId("reservation-gone")).toBeTruthy();
  expect(screen.getByText(tb("reserve.gone"))).toBeTruthy();
  expect(codeReads("res_9")).toBe(0);
});

test("online, a reservation whose read fails shows Mes réservations' copy labelled, its code masked (T52)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  reply(`GET /v1/reservations/${due.id}`, failing(), failing(), failing());
  await act(() => {
    void testRouter.push(`/reservations/${due.id}`);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("pickup-masked")).toBeTruthy();
  expect(screen.getByTestId("reservation-stale")).toBeTruthy();
  expect(screen.getAllByText(tb("reserve.pageFailed")).length).toBeGreaterThan(0);
  expect(screen.getByText(tb("pickup.maskedRetryBody"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.queryByTestId("pickup-show")).toBeNull();
  expect(codeReads()).toBe(0);
  // « Réessayer » reads it, and the code's card comes back.
  await press("reservation-refresh");
  expect(await screen.findByTestId("pickup-code-card")).toBeTruthy();
  expect(screen.queryByTestId("reservation-stale")).toBeNull();
});

test("the code read refused for too many reads says the wait, read once", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  reply("GET /v1/reservations/res_1/pickup-code", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await showCode();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(screen.getByTestId("pickup-code-failed")).toBeTruthy();
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(screen.queryByText(tb("pickup.codeFailedBody"))).toBeNull();
  expect(codeReads()).toBe(1);
  await press("pickup-code-retry");
  expect(codeReads()).toBe(2);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
});

test("a code no longer there (NOT_FOUND) reads the reservation again: gone, the page says introuvable", async () => {
  signIn();
  reserved();
  await open("/reservations/res_1");
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await press("pickup-check");
  // The reservation is no longer the buyer's to read.
  world.reservations.splice(0, 1);
  await press("pickup-show");
  expect(codeReads()).toBe(1);
  expect(await screen.findByTestId("reservation-gone")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
});

describe("the code, the cancellation and a new code on one page", () => {
  test("a cancellation made whose answer was lost takes the code off the screen and out of memory (T13)", async () => {
    signIn();
    const due = reserved();
    await open(`/reservations/${due.id}`);
    expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
    await showCode();
    expect(text("pickup-digits")).toBe(PICKUP_CODE);
    reply(`POST /v1/reservations/${due.id}/cancellation`, async (next) => {
      next();
      await Promise.resolve();
      throw new TypeError("Network request failed");
    });
    await press("reservation-cancel");
    // One question at a time: no new code while the cancellation is asked, nor the page's other ways.
    expect(screen.queryByTestId("pickup-reissue")).toBeNull();
    expect(screen.queryByTestId("reservation-report")).toBeNull();
    await press("reservation-cancel-confirm");
    await settle();
    expect(await screen.findByTestId("reservation-cancelled")).toBeTruthy();
    expect(screen.queryByTestId("pickup-digits")).toBeNull();
    expect(inMemory()).not.toContain(PICKUP_CODE);
  });

  test("while a new code is asked, the page's other ways wait; Android's Back closes the question alone", async () => {
    signIn();
    const due = reserved();
    await open("/moi/reservations");
    await press(`reservation-card-${due.id}-open`);
    expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
    await showCode();
    await press("pickup-reissue");
    for (const id of ["reservation-cancel", "reservation-report", "reservation-conversation"])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen.queryByTestId("pickup-reissue-ask")).toBeNull();
    expect(text("pickup-digits")).toBe(PICKUP_CODE);
    await press("reservation-cancel");
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen.queryByTestId("reservation-cancel-ask")).toBeNull();
    expect(screen.getByTestId("reservation-ready")).toBeTruthy();
    // No question open: Back leaves the page.
    expect(await pressBack()).toBe(true);
    await settle();
    expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  });

  test.each(["reservation-cancel", "pickup-reissue"])(
    "%s asked, then past the deadline: the question goes with the code, and Back leaves the page",
    async (question) => {
      signIn();
      // The server's time is 08:00: fifteen seconds left.
      const due = reserved({ deadline: "2026-12-09T08:00:15.000Z" });
      await open("/moi/reservations");
      await press(`reservation-card-${due.id}-open`);
      expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
      await showCode();
      await press(question);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(16_000);
      });
      expect(screen.getByTestId("reservation-expired")).toBeTruthy();
      expect(screen.queryByTestId(`${question}-ask`)).toBeNull();
      expect(screen.queryByTestId("pickup-digits")).toBeNull();
      expect(await pressBack()).toBe(true);
      await settle();
      expect(await screen.findByTestId("my-reservations")).toBeTruthy();
    },
  );

  test.each(["collected", "cancelled"] as const)(
    "one %s, its read failed: as Mes réservations kept it, with « Réessayer »",
    async (state) => {
      signIn();
      const due = reserved({ state });
      await open("/moi/reservations");
      expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
      const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
      reply(`GET /v1/reservations/${due.id}`, failing(), failing(), failing());
      await press(`reservation-card-${due.id}-open`);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5_000);
      });
      expect(await screen.findByTestId("reservation-stale")).toBeTruthy();
      expect(screen.getByTestId(`reservation-${state}`)).toBeTruthy();
      // The kept copy names no purchase: its receipt opens once the reservation is read.
      expect(screen.queryByTestId("reservation-receipt")).toBeNull();
      await press("reservation-refresh");
      await settle();
      expect(screen.queryByTestId("reservation-stale")).toBeNull();
      expect(screen.queryByTestId("reservation-receipt") !== null).toBe(state === "collected");
    },
  );
});
