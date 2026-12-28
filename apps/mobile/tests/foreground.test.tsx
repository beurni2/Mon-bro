// The app coming back in front (src/api/focus.ts): React Native's AppState reaches TanStack's
// focusManager, so the queries of the screens the app holds whose copy is older than half a minute
// (src/api/cache.ts) are read again, as after a reconnection; going to the background reads nothing,
// nor does a return within the half minute. Over Expo Router's testing library and the fake API in
// tests/fake-api.ts, with AppState's listeners held here so a test can say what the phone did.
import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AppState, type AppStateStatus } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { watchFocus } from "../src/api/focus.ts";
import { FOLLOW_MS } from "../src/plans/follow.ts";
import { THREAD_REFRESH_MS } from "../src/requests/ThreadFlow.tsx";
import {
  app,
  ben,
  installFakeApi,
  PICKUP_CODE,
  REISSUED_CODE,
  published,
  removeFakeApi,
  reservation,
  sent,
  session,
  theirOffer,
  thread,
  WEND_PISSY,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

/** AppState's « change » listeners, as the phone would call them. */
const listeners = new Set<(status: AppStateStatus) => void>();

beforeEach(installFakeApi);
beforeEach(() => {
  listeners.clear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((type, listener) => {
    if (type === "change") listeners.add(listener);
    return {
      remove: () => {
        listeners.delete(listener);
      },
    };
  });
});
// A test that stops while the app is away leaves the next one in front, as a phone starts.
afterEach(() => {
  if (!focusManager.isFocused()) focusManager.setFocused(undefined);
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

const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

/** The phone puts the app in `status`: each listener hears it, as React Native calls them. */
async function phone(status: AppStateStatus) {
  await act(() => {
    for (const listener of [...listeners]) listener(status);
  });
  await settle();
}

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

/** One of Ben's reservations at Wend Électronique · Pissy, of an offer on a request of his. */
function reserved() {
  const intent = published({ offers_received: 1, state: "reserved" });
  return reservation(theirOffer(intent, { state: "reserved" }));
}

const reads = (path: string) => sent("GET", path).length;

test("back in front after half a minute away, the list on screen is read again; going away reads nothing", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  const before = reads("/v1/me/reservations");
  await phone("background");
  await wait(31_000);
  expect(reads("/v1/me/reservations")).toBe(before);
  await phone("active");
  expect(reads("/v1/me/reservations")).toBe(before + 1);
});

test("back in front within half a minute, nothing is read again", async () => {
  signIn();
  reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  const before = reads("/v1/me/reservations");
  await phone("background");
  await wait(10_000);
  await phone("active");
  expect(reads("/v1/me/reservations")).toBe(before);
});

test("every query of the screen in front is read again: Accueil's profile and its pickups alike", async () => {
  signIn();
  reserved();
  await open("/accueil");
  expect(await screen.findByTestId("home")).toBeTruthy();
  const profile = reads("/v1/me");
  const pickups = reads("/v1/me/reservations");
  expect(profile).toBeGreaterThan(0);
  expect(pickups).toBeGreaterThan(0);
  // iOS's « inactive » (a call, the control centre) counts as away too.
  await phone("inactive");
  await wait(31_000);
  await phone("active");
  expect(reads("/v1/me")).toBe(profile + 1);
  expect(reads("/v1/me/reservations")).toBe(pickups + 1);
});

test("a screen held behind the one in front is read again too, once, with it", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`reservation-card-${due.id}-open`));
  await settle();
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  const list = reads("/v1/me/reservations");
  const one = reads(`/v1/reservations/${due.id}`);
  await phone("background");
  await wait(31_000);
  await phone("active");
  // Mes réservations, under « Ma réservation », and the reservation itself.
  expect(reads("/v1/me/reservations")).toBe(list + 1);
  expect(reads(`/v1/reservations/${due.id}`)).toBe(one + 1);
});

test("away, a conversation's half-minute read stops; back in front, it's read at once, then goes on", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  const offer = theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [{ author: "buyer", body: "La garantie figure-t-elle sur le reçu ?" }]);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(await screen.findByTestId("thread-waiting-reply")).toBeTruthy();
  const messages = () => reads(`/v1/threads/${thr.id}/messages`);
  const before = messages();
  await phone("background");
  await wait(2 * THREAD_REFRESH_MS + 1000);
  expect(messages()).toBe(before);
  await phone("active");
  expect(messages()).toBe(before + 1);
  await wait(THREAD_REFRESH_MS + 1000);
  expect(messages()).toBeGreaterThan(before + 1);
});

test("away, « Ma recherche » stops reading; back in front, what a shop did meanwhile shows at once", async () => {
  signIn();
  const intent = published();
  await open(`/recherches/${intent.id}`);
  const one = () => reads(`/v1/intents/${intent.id}`);
  const before = one();
  await phone("background");
  Object.assign(intent, { offers_received: 1 });
  await wait(3 * FOLLOW_MS);
  expect(one()).toBe(before);
  expect(screen.queryByTestId("request-offers")).toBeNull();
  await phone("active");
  expect(one()).toBe(before + 1);
  expect(screen.getByTestId("request-offers")).toBeTruthy();
});

test("started in the background, the app is away until it comes in front; stopped, it no longer listens", () => {
  const was = Object.getOwnPropertyDescriptor(AppState, "currentState");
  Object.defineProperty(AppState, "currentState", { value: "background", configurable: true });
  const stop = watchFocus();
  if (was) Object.defineProperty(AppState, "currentState", was);
  expect(focusManager.isFocused()).toBe(false);
  expect(listeners.size).toBe(1);
  for (const listener of [...listeners]) listener("background");
  expect(focusManager.isFocused()).toBe(false);
  for (const listener of [...listeners]) listener("active");
  expect(focusManager.isFocused()).toBe(true);
  stop();
  expect(listeners.size).toBe(0);
});

test("the pickup code, back in front after half a minute, is read again: one replaced on another phone shows", async () => {
  signIn();
  const due = reserved();
  await open(`/reservations/${due.id}`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pickup-check"));
  await settle();
  await fireEvent.press(screen.getByTestId("pickup-show"));
  await settle();
  expect(screen.getByTestId("pickup-digits").props.children).toBe(PICKUP_CODE);
  const before = reads(`/v1/reservations/${due.id}/pickup-code`);
  // Replaced from another phone while this one was away.
  world.pickupCodes[due.id] = REISSUED_CODE;
  await phone("background");
  await wait(31_000);
  expect(reads(`/v1/reservations/${due.id}/pickup-code`)).toBe(before);
  await phone("active");
  expect(reads(`/v1/reservations/${due.id}/pickup-code`)).toBe(before + 1);
  expect(screen.getByTestId("pickup-digits").props.children).toBe(REISSUED_CODE);
});
