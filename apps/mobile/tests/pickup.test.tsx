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
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { codeSpoken } from "../src/requests/pickupWords.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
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

  // Unticked, the code is hidden and its query removed; ticked again, it waits for the choice.
  await press("pickup-check");
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeQuery()).toBeUndefined();
  await press("pickup-check");
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(codeReads()).toBe(1);
  await press("pickup-show");
  expect(codeReads()).toBe(2);
  expect(text("pickup-digits")).toBe(PICKUP_CODE);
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

  // The first answer is lost, though the server made a new code: the old one, void now, is hidden and
  // the code read again, so the one shown is the one that works; the retry sends the same key.
  reply("POST /v1/reservations/res_1/pickup-code-reissues", async (next) => {
    next();
    await Promise.resolve();
    throw new TypeError("Network request failed");
  });
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  expect(screen.getByText(tb("pickup.reissueUnconfirmed"))).toBeTruthy();
  expect(world.pickupCodes.res_1).toBe(REISSUED_CODE);
  expect(text("pickup-digits")).toBe(REISSUED_CODE);
  expect(screen.getByTestId("pickup-reissue-ask")).toBeTruthy();
  await press("pickup-reissue-confirm");
  const tries = sent("POST", "/v1/reservations/res_1/pickup-code-reissues");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.reissues).toEqual(["res_1"]);
  expect(REISSUED_CODE).toMatch(/^[0-9]{6}$/u);
  expect(REISSUED_CODE).not.toBe(PICKUP_CODE);
  expect(text("pickup-digits")).toBe(REISSUED_CODE);
  expect(screen.getByText(tb("pickup.reissued"))).toBeTruthy();
  expect(persisted()).not.toContain(REISSUED_CODE);
});

test("a new code made while the box was unticked isn't read, and says so", async () => {
  signIn();
  reserved();
  await open("/retrait/res_1");
  expect(await screen.findByTestId("pickup-ready")).toBeTruthy();
  await showCode();
  const slow = held();
  reply("POST /v1/reservations/res_1/pickup-code-reissues", slow.reply);
  await press("pickup-reissue");
  await press("pickup-reissue-confirm");
  await press("pickup-check");
  await slow.release();
  await settle();
  expect(world.reissues).toEqual(["res_1"]);
  expect(codeReads()).toBe(1);
  expect(screen.queryByTestId("pickup-digits")).toBeNull();
  expect(screen.getByText(tb("pickup.reissuedHidden"))).toBeTruthy();
  expect(screen.queryByText(tb("pickup.reissued"))).toBeNull();
});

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
