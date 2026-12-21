// Slice 8a (docs/plans/stage-2-app-pickup.md): B23 · Mon retrait, over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - « Voir mon retrait » opens B23 from Mes réservations, Accueil and B22 for a reservation to
//   collect; B23's « Voir ma réservation » goes back to B22;
// - the code (T13, FQ50): never read before the buyer ticks the check and chooses « Afficher mon
//   code »; hidden when unticked; never in the cache kept on the phone; gone from memory once B23
//   closes; gone at the deadline by the server's clock (T1); held while a case holds the
//   reservation; a STATE_CONFLICT reads the reservation again;
// - offline (F48): the reservation as last read or kept, the code masked; a code already shown stays;
// - « Obtenir un nouveau code »: asked first, one key for every retry (T54), the new code read; a
//   RATE_LIMITED says the wait;
// - Déjà remis says when from the purchase; an unknown reservation reads introuvable (T7).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { AccessibilityInfo, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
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

beforeEach(installFakeApi);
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
 * purchase, so B23 / Déjà remis can read it. */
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

test("Mes réservations' « Voir mon retrait » opens B23; the code is read only once checked and chosen", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  expect(screen.getByTestId(`reservation-card-${due.id}-open`).props.accessibilityLabel).toContain(tb("pickup.open"));
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/retrait/${due.id}`);
  // The phone's clock is days past the deadline; the server's says it's ready (T1).
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  expect(text("pickup-heading")).toBe(tb("pickup.readyTitle"));
  expect(screen.getByTestId("pickup-code-card")).toBeTruthy();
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
  expect(text("pickup-valid")).toBe(tb("pickup.valid", { date: "10\u00A0décembre à 8\u00A0h" }));

  // Once the code shows, the check is said done, with no box beside the code (part 5's F07).
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.getByTestId("pickup-checked")).toBeTruthy();
  expect(screen.getByText(tb("pickup.checked"))).toBeTruthy();
  expect(screen.getByTestId("pickup-code")).toBeTruthy();
});

test("unticked while its read is under way, the code isn't shown; ticked again, it waits for « Afficher mon code »", async () => {
  signIn();
  reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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

test("the code is never kept on the phone, and once B23 closes nothing in memory holds it (T13, FQ50)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(checked("pickup-check")).toBe(false);
  expect(codeReads()).toBe(1);
});

test("at the deadline by the server's clock the code goes at once and B23 reads Expiré", async () => {
  signIn();
  // The server's time is 08:00: thirty seconds left.
  reserved({ deadline: "2026-12-09T08:00:30.000Z" });
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(28_000);
  });
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(screen.getByTestId("pickup-expired")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(text("pickup-heading")).toBe(tb("pickup.expiredTitle"));
  expect(screen.getByText(tb("pickup.expiredCard"))).toBeTruthy();
  expect(disabled("pickup-show")).toBe(true);
  expect(codeQuery()).toBeUndefined();
  expect(screen.getByTestId("pickup-reservation")).toBeTruthy();
});

test("a code refused because the reservation changed reads it again and shows what it is now", async () => {
  signIn();
  const due = reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  const reads = sent("GET", `/v1/reservations/${due.id}`).length;
  // Cancelled from another phone since B23 read it.
  due.state = "cancelled";
  await showCode();
  expect(codeReads()).toBe(1);
  expect(sent("GET", `/v1/reservations/${due.id}`).length).toBe(reads + 1);
  expect(await screen.findByTestId("pickup-cancelled")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.queryByTestId("pickup-code-failed")).toBeNull();
  expect(screen.getByText(tb("reserve.cancelledTitle"))).toBeTruthy();
});

test("held by a case, the code isn't read and « Afficher mon code » stays held (spec §14, §17)", async () => {
  signIn();
  reserved({ on_hold: true });
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-held")).toBeTruthy();
  expect(text("pickup-heading")).toBe(tb("pickup.heldTitle"));
  expect(screen.getByText(tb("pickup.heldCard"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(disabled("pickup-show")).toBe(true);
  await press("pickup-show");
  expect(codeReads()).toBe(0);
});

test("Déjà remis says when it was handed over, from its purchase, and reads no code", async () => {
  signIn();
  const done = reserved({ state: "collected" });
  world.handedOver[done.purchase_id as string] = "2026-12-09T07:00:00.000Z";
  await open(`/retrait/${done.id}`);
  expect(await screen.findByTestId("pickup-collected")).toBeTruthy();
  expect(text("pickup-heading")).toBe(tb("pickup.collectedTitle"));
  expect(await screen.findByTestId("pickup-collected-on")).toBeTruthy();
  expect(screen.getByText(tb("pickup.collectedOn", { date: "9\u00A0décembre à 7\u00A0h" }))).toBeTruthy();
  expect(sent("GET", `/v1/purchases/${done.purchase_id as string}`)).toHaveLength(1);
  expect(codeReads()).toBe(0);
  expect(screen.queryByTestId("pickup-show")).toBeNull();
});

test("opened offline, B23 shows the reservation as Mes réservations kept it, its code masked (F48)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    void testRouter.push(`/retrait/${due.id}`);
  });
  await settle();
  expect(await screen.findByTestId("pickup-masked")).toBeTruthy();
  expect(screen.getByTestId("pickup-stale")).toBeTruthy();
  expect(text("pickup-heading")).toBe(tb("pickup.offlineTitle"));
  expect(screen.getByText(tb("pickup.maskedTitle"))).toBeTruthy();
  expect(disabled("pickup-show")).toBe(true);
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.getByTestId("pickup-reference")).toBeTruthy();
  expect(codeReads()).toBe(0);
  // The product as F48 draws it, from the copy kept: its photo (the labelled placeholder here) and
  // « Neuf · quantité 1 », which the list carries since the api lane's PR #184.
  expect(screen.getByText("Neuf · quantité 1")).toBeTruthy();
  expect(screen.getByTestId("find-photo-var_hisense_43")).toBeTruthy();

  expect(screen.getByTestId("pickup-retry")).toBeTruthy();
  // Back online, the reservation is read, and the code's card comes back.
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(await screen.findByTestId("pickup-code-card")).toBeTruthy();
  expect(screen.queryByTestId("pickup-stale")).toBeNull();
  expect(codeReads()).toBe(0);
});

test("a code on screen stays when the connection drops; B23 opened again offline masks it (FQ50)", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  expect(screen.getByTestId("pickup-stale")).toBeTruthy();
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
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.getByTestId("pickup-code-masked")).toBeTruthy();
  expect(screen.queryByText(tb("pickup.maskedRetryBody"))).toBeNull();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(screen.getByTestId("pickup-checked")).toBeTruthy();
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
  // The server's time is 08:00: thirty seconds left.
  reserved({ deadline: "2026-12-09T08:00:30.000Z" });
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await slow.release();
  await settle();
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(1);
  expect(screen.getByTestId("pickup-expired")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeQuery()?.state.data).toBeUndefined();
  expect(inMemory()).not.toContain(PICKUP_CODE);
  expect(inMemory()).not.toContain(REISSUED_CODE);
});

test("a new code whose read fails says it was made, and the old one no longer works", async () => {
  signIn();
  reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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

  // Offline, B23 shows what it kept, its code masked (F48), nothing sent or read; back online, the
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
    await open("/retrait/res_1");
    expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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

test("a new code answered after B23 closed reads no code: the code is read on B23 alone", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  // Back closes the question, then B23.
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
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
  expect(world.reissues).toHaveLength(0);
});

test("B22's « Voir mon retrait » opens B23, and B23's « Voir ma réservation » goes back to it", async () => {
  signIn();
  const due = reserved();
  await open(`/reservations/${due.id}`);
  expect(await screen.findByTestId("reservation")).toBeTruthy();
  await press("reservation-pickup");
  expect(screen).toHavePathname(`/retrait/${due.id}`);
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await press("pickup-reservation");
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  expect(await screen.findByTestId("reservation")).toBeTruthy();
});

test("B22 offers « Voir mon retrait » only while the reservation is to collect", async () => {
  signIn();
  const done = reserved({ state: "cancelled" });
  await open(`/reservations/${done.id}`);
  expect(await screen.findByTestId("reservation")).toBeTruthy();
  expect(screen.queryByTestId("reservation-pickup")).toBeNull();
});

test("Accueil's pickup due today opens B23", async () => {
  signIn();
  const due = reserved({ deadline: "2026-12-09T14:00:00.000Z" });
  await open("/accueil");
  expect(await screen.findByTestId("home-pickups")).toBeTruthy();
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/retrait/${due.id}`);
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
});

// The server answers another buyer's reservation as it answers one that doesn't exist (T7): the fake's
// world is the buyer's own, so an unknown id stands for both.
test("an unknown reservation reads introuvable, and no code is read (T7)", async () => {
  signIn();
  await open("/retrait/res_9");
  expect(await screen.findByTestId("pickup-gone")).toBeTruthy();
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
    void testRouter.push(`/retrait/${due.id}`);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("pickup-masked")).toBeTruthy();
  expect(screen.getByTestId("pickup-stale")).toBeTruthy();
  expect(screen.getAllByText(tb("pickup.failed")).length).toBeGreaterThan(0);
  expect(screen.getByText(tb("pickup.maskedRetryBody"))).toBeTruthy();
  expect(screen.queryByTestId("pickup-check")).toBeNull();
  expect(disabled("pickup-show")).toBe(true);
  expect(codeReads()).toBe(0);
  // « Réessayer » reads it, and the code's card comes back.
  await press("pickup-retry");
  expect(await screen.findByTestId("pickup-code-card")).toBeTruthy();
  expect(screen.queryByTestId("pickup-stale")).toBeNull();
});

test("the code read refused for too many reads says the wait, read once", async () => {
  signIn();
  reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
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

test("a code no longer there (NOT_FOUND) reads the reservation again: gone, B23 says introuvable", async () => {
  signIn();
  reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await press("pickup-check");
  // The reservation is no longer the buyer's to read.
  world.reservations.splice(0, 1);
  await press("pickup-show");
  expect(codeReads()).toBe(1);
  expect(await screen.findByTestId("pickup-gone")).toBeTruthy();
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
});
