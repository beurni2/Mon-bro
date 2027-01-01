// B22 · reserving an offer and the reservation (docs/plans/stage-2-app-reservations.md, part 7a), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - B09's "Réserver" shows on an active offer of an open request, once a newer version was checked
//   (T27); while another offer of the request is reserved it gives way to a note;
// - the review asks `previewReservation`, which holds nothing, and shows what the counter collects,
//   where and until when (F37); nothing is reserved until "Réserver";
// - "Réserver" sends the terms reviewed under one key for every retry (T54): a lost answer is retried
//   with the same key and the server makes one reservation;
// - an offer changed since B09 shows the old total beside the new, and nothing is sent until the new
//   total is ticked (F40; T27); the units gone say what's available (F42; T24); every other refusal
//   ends the review in its words;
// - the reservation reads expired at its deadline by the server's time (T1), is cancelled once after
//   asking, under one key with the version read (T54), and nothing of it reaches the phone's storage
//   (T14), nor its purchase's or its storefront's id said, nor any code (T9, T13).
import { formatAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { deadlineOf, newTotalLabel, payOf, tickLabel } from "../src/requests/reservationWords.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import { LAID_OUT_MS } from "../src/ui/News.tsx";
import {
  app,
  atDayPrice,
  ben,
  held,
  HISENSE,
  installFakeApi,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  RESERVATION_SENTINELS,
  sent,
  SERVER_TIME,
  serverClockRuns,
  session,
  theirOffer,
  WEND_PICKUP,
  world,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command its own key, as on a phone.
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

/** « À retirer avant le … », by the reservation's own deadline. */
const dueBy = (made: { deadline: string } | undefined) =>
  deadlineOf(made?.deadline ?? "", Date.parse(SERVER_TIME)).text;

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

const now = Date.parse(SERVER_TIME);
const TOMORROW = "2026-12-10T08:00:00.000Z";

/** A request with one offer at Wend Électronique, ready to reserve. */
function offered(more: Parameters<typeof theirOffer>[1] = {}) {
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, more);
  return { intent, offer };
}

const reviewUrl = (intentId: string, offerId: string, version = 1, total = 125_000) =>
  `/reserver?demande=${intentId}&offre=${offerId}&version=${String(version)}&total=${String(total)}`;

test("B09's Réserver opens the review, which holds nothing; Réserver then reserves once and opens it (F37)", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-reserve");
  expect(screen).toHavePathname("/reserver");
  expect(screen.getByTestId("reserve")).toBeTruthy();
  // The page's own title is its only one.
  expect(screen.queryByTestId("reserve-title")).toBeNull();
  expect(text("reserve-pay-amount")).toBe(formatAmount(125_000));
  expect(screen.getByTestId("reserve-pay").props.accessibilityLabel).toBe(payOf(125_000).spoken);
  expect(screen.getByText(WEND_PICKUP.address)).toBeTruthy();
  expect(screen.getByText(tb("reserve.landmark", { landmark: WEND_PICKUP.landmark }))).toBeTruthy();
  expect(screen.getByText(deadlineOf(TOMORROW, now).text)).toBeTruthy();
  expect(screen.getByText(tb("reserve.kept"))).toBeTruthy();
  // The review reserved nothing: one preview, with the terms B09 showed.
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  const previews = sent("POST", "/v1/reservation-previews");
  expect(previews.at(-1)?.body).toEqual({
    source: { type: "offer", offer_id: offer.id, offer_version: 1 },
    branch_id: "bra_wend_pissy",
    variant_id: "var_hisense_43",
    quantity: 1,
    accepted_total_xof: 125_000,
  });
  expect(world.reservations).toHaveLength(0);
  const reads = sent("GET", `/v1/offers/${offer.id}`).length;
  await press("reserve-confirm");
  // What the reservation changed is read again: the offer now reads reserved.
  expect(sent("GET", `/v1/offers/${offer.id}`).length).toBeGreaterThan(reads);
  const made = sent("POST", "/v1/reservations");
  expect(made).toHaveLength(1);
  expect(made[0]?.key).toMatch(/^00000000-/);
  expect(made[0]?.body).toEqual(previews.at(-1)?.body);
  expect(world.reservations).toHaveLength(1);
  expect(screen).toHavePathname("/reservations/res_1");
  expect(screen.getByTestId("reservation-ready")).toBeTruthy();
  expect(screen.getByText(dueBy(world.reservations[0]))).toBeTruthy();
  expect(text("reserve-pay-amount")).toBe(formatAmount(125_000));
  expect(screen.getByTestId("reservation-cancel")).toBeTruthy();
  // Nothing of it on the phone, and never the purchase, the storefront's id or a code said (T9, T13,
  // T14).
  const kept = persisted();
  for (const one of ["res_1", world.reservations[0]?.reference ?? "?", ...Object.values(RESERVATION_SENTINELS)])
    expect(kept).not.toContain(one);
  expect(screen.queryByText(RESERVATION_SENTINELS.purchase)).toBeNull();
  expect(screen.queryByText(RESERVATION_SENTINELS.storefront)).toBeNull();
});

test("Réserver waits for a newer version to be checked, and isn't offered on an offer that isn't active (T27)", async () => {
  signIn();
  const { intent, offer } = offered({
    version: 2,
    unit_price_xof: 135_000,
    total_xof: 135_000,
    previous: {
      version: 1,
      product: { variant: { ...HISENSE }, catalog_version: 1, condition: "new", alternative: false },
      unit_price_xof: 125_000,
      fees: [],
      total_xof: 125_000,
      valid_until: "2026-12-11T18:00:00.000Z",
      warranty_months: 6,
    },
  });
  const declined = theirOffer(intent, { state: "declined" });
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.queryByTestId("offer-reserve")).toBeNull();
  await press("offer-check");
  await press("offer-reserve");
  expect(sent("POST", "/v1/reservation-previews").at(-1)?.body).toMatchObject({
    source: { offer_version: 2 },
    accepted_total_xof: 135_000,
  });
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=${declined.id}`);
  expect(screen.getByTestId("offer")).toBeTruthy();
  expect(screen.queryByTestId("offer-reserve")).toBeNull();
});

test.each([
  ["reserved", "offer-reserved-elsewhere"],
  ["expired", null],
] as const)("a request %s: no Réserver on its active offers", async (state, note) => {
  signIn();
  const { intent, offer } = offered();
  intent.state = state;
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByTestId("offer")).toBeTruthy();
  expect(screen.queryByTestId("offer-reserve")).toBeNull();
  if (note) expect(screen.getByText(tb("reserve.reservedNote"))).toBeTruthy();
  else expect(screen.queryByTestId("offer-reserved-elsewhere")).toBeNull();
});

test("a lost answer is retried with the same key, and the server makes one reservation (T54)", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  const kept = held();
  // The first answer never arrives, though the server made the reservation.
  reply("POST /v1/reservations", async (next) => {
    next();
    await Promise.resolve();
    throw new TypeError("Network request failed");
  });
  await press("reserve-confirm");
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
  expect(screen.queryByText(tb("reserve.kept"))).toBeNull();
  expect(screen.getByText(tb("reserve.retry"))).toBeTruthy();
  reply("POST /v1/reservations", kept.reply);
  await fireEvent.press(screen.getByTestId("reserve-confirm"));
  // A second tap while the try is under way sends nothing more.
  await fireEvent.press(screen.getByTestId("reserve-confirm"));
  await kept.release();
  await settle();
  const tries = sent("POST", "/v1/reservations");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.reservations).toHaveLength(1);
  expect(screen).toHavePathname("/reservations/res_1");
});

test("too many tries says the wait alone, in part 3's notice look; « Réserver » sends again when chosen", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  reply("POST /v1/reservations", refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(0);
  expect(screen.getByTestId("reserve-notice")).toBeTruthy();
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  // A limit isn't the connection: nothing says to check it.
  expect(screen.queryByText(tb("reserve.failedBody"))).toBeNull();
  expect(screen.getByText(tb("reserve.action"))).toBeTruthy();
  await press("reserve-confirm");
  expect(sent("POST", "/v1/reservations")).toHaveLength(2);
  expect(world.reservations).toHaveLength(1);
  expect(screen).toHavePathname("/reservations/res_1");
});

const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const busy = (seconds: number) => refusal(429, "RATE_LIMITED", { retry_after_seconds: seconds });

test("what became of « Réserver » is brought into view above the bar and said, each time a press ends with it, the same words again included", async () => {
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  const scrolls = laidOut("reserve");
  heard.mockClear();
  const wait = tooManyTitle(42);
  const unsure = `${tb("reserve.unconfirmedTitle")}. ${tb("reserve.unconfirmedBody")}`;
  const ends = [
    [busy(42), wait],
    [busy(42), wait],
    [noAnswer, unsure],
    [noAnswer, unsure],
    [noAnswer, unsure],
  ] as const;
  for (const [k, [answer, words]] of ends.entries()) {
    reply("POST /v1/reservations", answer);
    await press("reserve-confirm");
    expect(screen.getByTestId("reserve-notice")).toBeTruthy();
    expect(scrolls()).toEqual(Array.from({ length: k + 1 }, () => ({ y: 628, animated: false })));
    expect(heard).toHaveBeenCalledTimes(k + 1);
    expect(heard).toHaveBeenLastCalledWith(words);
  }
  forgetLayout();
  heard.mockRestore();
});

test("the notice is brought once the phone has laid it out, never before", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  const scrolls = laidOut("reserve");
  let lose: () => void = () => undefined;
  reply(
    "POST /v1/reservations",
    () =>
      new Promise<Response>((_answered, refuse) => {
        lose = () => {
          refuse(new TypeError("Network request failed"));
        };
      }),
  );
  await press("reserve-confirm");
  // On its way, however long it takes: nothing to bring yet.
  await settle(1000);
  expect(scrolls()).toEqual([]);
  await act(() => {
    lose();
  });
  for (let waited = 0; !screen.queryByTestId("reserve-notice") && waited < 50; waited += 1) await settle(1);
  expect(screen.getByTestId("reserve-notice")).toBeTruthy();
  await settle(LAID_OUT_MS / 2);
  expect(scrolls()).toEqual([]);
  await settle(LAID_OUT_MS / 2);
  expect(scrolls()).toHaveLength(1);
  forgetLayout();
});

test("a wait that comes from a read made on its own moves nothing: only a press does", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  const scrolls = laidOut("reserve");
  // Old enough to be read again once the connection is back.
  await settle(31_000);
  reply("POST /v1/reservation-previews", busy(42));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(scrolls()).toEqual([]);
  forgetLayout();
});

test("a lost answer stays a lost answer: read again after a reconnect, or left and opened again, Réessayer sends the same key (T54)", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  reply("POST /v1/reservations", async (next) => {
    next();
    await Promise.resolve();
    throw new TypeError("Network request failed");
  });
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(1);
  // The phone goes offline and back past the cache's 30 seconds: the offer, read again, reads
  // reserved; the try still waits.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  const reads = sent("GET", `/v1/offers/${offer.id}`).length;
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(sent("GET", `/v1/offers/${offer.id}`).length).toBeGreaterThan(reads);
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
  expect(screen.queryByTestId("reserve-refused")).toBeNull();
  // Left, then opened again: the same try.
  await screen.unmount();
  await open(reviewUrl(intent.id, offer.id));
  expect(screen.getByText(tb("reserve.unconfirmedTitle"))).toBeTruthy();
  await press("reserve-confirm");
  const tries = sent("POST", "/v1/reservations");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(tries[1]?.body).toEqual(tries[0]?.body);
  expect(world.reservations).toHaveLength(1);
  expect(screen).toHavePathname("/reservations/res_1");
});

test("an offer changed since B09: the old total beside the new, nothing sent until it's ticked (F40, T27)", async () => {
  signIn();
  const { intent, offer } = offered({ version: 2, unit_price_xof: 135_000, total_xof: 135_000 });
  await open(reviewUrl(intent.id, offer.id, 1, 125_000));
  expect(screen.getByTestId("reserve-changed-page")).toBeTruthy();
  expect(screen.getByText(tb("reserve.changedTitle"))).toBeTruthy();
  expect(screen.queryByText(tb("reserve.kept"))).toBeNull();
  expect(text("reserve-old-total")).toBe(formatAmount(125_000));
  expect(text("reserve-new-total")).toBe(formatAmount(135_000));
  expect(screen.getByText(newTotalLabel(1))).toBeTruthy();
  expect(screen.getByText(tb("reserve.nothingYet"))).toBeTruthy();
  expect(screen.getByTestId("reserve-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  // What it waits for is said over the button, and with it (ux §04).
  expect(screen.getByTestId("reserve-waits")).toHaveTextContent(tb("reserve.tickFirst"));
  expect(screen.getByTestId("reserve-confirm").props.accessibilityHint).toBe(tb("reserve.tickFirst"));
  await press("reserve-confirm");
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  expect(screen.getByText(tickLabel(135_000).text)).toBeTruthy();
  await press("reserve-tick");
  expect(screen.queryByTestId("reserve-waits")).toBeNull();
  await press("reserve-confirm");
  expect(sent("POST", "/v1/reservations").at(-1)?.body).toMatchObject({
    source: { offer_version: 2 },
    accepted_total_xof: 135_000,
  });
  expect(world.reservations).toHaveLength(1);
});

test("Refuser ce changement reserves nothing and goes back to the offer", async () => {
  signIn();
  const { intent, offer } = offered({ version: 2, unit_price_xof: 135_000, total_xof: 135_000 });
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await screen.unmount();
  await open(reviewUrl(intent.id, offer.id, 1, 125_000));
  await press("reserve-refuse");
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  expect(screen).toHavePathname(`/recherches/${intent.id}/offre`);
});

test("a newer version reached while reviewing: Réserver is refused as stale, the offer read again shows F40", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  expect(screen.getByTestId("reserve")).toBeTruthy();
  // The shop revises its offer before the buyer presses Réserver.
  Object.assign(offer, { version: 2, unit_price_xof: 120_000, total_xof: 120_000 });
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(0);
  expect(screen.getByTestId("reserve-changed-page")).toBeTruthy();
  expect(text("reserve-old-total")).toBe(formatAmount(125_000));
  expect(text("reserve-new-total")).toBe(formatAmount(120_000));
  expect(screen.getByTestId("reserve-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await press("reserve-tick");
  // Ticked for version 2; the shop revises again before Réserver: version 3 is ticked anew (T27).
  Object.assign(offer, { version: 3, unit_price_xof: 118_000, total_xof: 118_000 });
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(0);
  expect(text("reserve-new-total")).toBe(formatAmount(118_000));
  expect(screen.getByTestId("reserve-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  // Each version reviewed before anything was sent for it: version 1, then 2 once ticked; never 3.
  const version = (call: { body: unknown }) =>
    (call.body as { source: { offer_version: number } }).source.offer_version;
  expect(sent("POST", "/v1/reservation-previews").map(version)).toEqual([1, 2, 3]);
  expect(sent("POST", "/v1/reservations").map(version)).toEqual([1, 2]);
});

test("an offer cached on B09 at version 1 while the server has version 2: nothing is sent for version 1 (T27)", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  Object.assign(offer, { version: 2, unit_price_xof: 135_000, total_xof: 135_000 });
  await press("offer-reserve");
  expect(screen.getByTestId("reserve-changed-page")).toBeTruthy();
  expect(text("reserve-old-total")).toBe(formatAmount(125_000));
  const previews = sent("POST", "/v1/reservation-previews");
  expect(previews.length).toBeGreaterThan(0);
  for (const call of previews) expect(call.body).toMatchObject({ source: { offer_version: 2 } });
});

test("the same total, other terms: F40 shows the offer's rows, and the tick names the offer (T27)", async () => {
  signIn();
  const { intent, offer } = offered({ version: 2, warranty_months: 12 });
  await open(reviewUrl(intent.id, offer.id, 1, 125_000));
  expect(screen.getByText(tb("reserve.changedTermsTitle"))).toBeTruthy();
  expect(screen.getByTestId("reserve-rows")).toBeTruthy();
  expect(screen.getByText(tickLabel(125_000, true).text)).toBeTruthy();
});

test("the units gone before the preview: F42 with what's available, and back to the other offers (T24)", async () => {
  signIn();
  const { intent, offer } = offered();
  world.units[offer.id] = 0;
  // As on a phone: the comparison, the offer, then its review.
  await open(`/recherches/${intent.id}/offres`);
  await press(`compare-open-${offer.id}`);
  await press("offer-reserve");
  expect(screen.getByTestId("reserve-stock")).toBeTruthy();
  expect(screen.getByText(tb("reserve.stockTitle"))).toBeTruthy();
  expect(screen.getByText(tb("reserve.notCreated"))).toBeTruthy();
  // Nothing to reserve: the other offers are the only way on.
  expect(screen.queryByTestId("reserve-confirm")).toBeNull();
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  await press("reserve-others");
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
});

test("fewer units left than asked: F42 says how many (T24)", async () => {
  signIn();
  const intent = published({ offers_received: 1, quantity: 3, max_total_xof: 400_000 });
  const offer = theirOffer(intent);
  world.units[offer.id] = 2;
  await open(reviewUrl(intent.id, offer.id, 1, 375_000));
  expect(screen.getByText(tb("reserve.stockFew", { count: "2" }))).toBeTruthy();
  world.units[offer.id] = 1;
  await screen.unmount();
  await open(reviewUrl(intent.id, offer.id, 1, 375_000));
  expect(screen.getByText(tb("reserve.stockOne"))).toBeTruthy();
});

test("the units gone between the preview and Réserver: F42, nothing reserved", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  world.units[offer.id] = 0;
  await press("reserve-confirm");
  expect(world.reservations).toHaveLength(0);
  expect(screen.getByTestId("reserve-stock")).toBeTruthy();
});

test.each([
  ["NOT_FOUND", 404, "reserve.goneBody"],
  ["STATE_CONFLICT", 409, "reserve.conflictBody"],
  ["INTENT_EXPIRED", 409, "reserve.expiredBody"],
] as const)("Réserver refused with %s ends the review in its words", async (code, status, words) => {
  signIn();
  const { intent, offer } = offered();
  await open(reviewUrl(intent.id, offer.id));
  reply("POST /v1/reservations", refusal(status, code));
  await press("reserve-confirm");
  expect(screen.getByTestId("reserve-refused")).toBeTruthy();
  expect(screen.getByText(tb(words))).toBeTruthy();
  expect(screen.queryByTestId("reserve-confirm")).toBeNull();
  expect(screen.getByTestId("reserve-others")).toBeTruthy();
});

test("an offer of another request, or none, is not there (T7); a declined one can't be reserved", async () => {
  signIn();
  const { intent, offer } = offered();
  const other = published({ offers_received: 0 });
  await open(reviewUrl(other.id, offer.id));
  expect(screen.getByText(tb("reserve.goneBody"))).toBeTruthy();
  expect(sent("POST", "/v1/reservation-previews")).toHaveLength(0);
  await screen.unmount();
  offer.state = "declined";
  await open(reviewUrl(intent.id, offer.id));
  expect(screen.getByText(tb("reserve.conflictBody"))).toBeTruthy();
  expect(sent("POST", "/v1/reservation-previews")).toHaveLength(0);
  // An offer that reads reserved can only be the buyer's own reservation.
  await screen.unmount();
  offer.state = "reserved";
  await open(reviewUrl(intent.id, offer.id));
  expect(screen.getByText(tb("reserve.reservedBody"))).toBeTruthy();
});

test("the offer that can't be read stops the review with a retry, even with a copy from B09", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  const down = () => Promise.resolve(new Response(null, { status: 503 }));
  reply(`GET /v1/offers/${offer.id}`, down, down, down, down);
  await press("offer-reserve");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.getByTestId("reserve-failed")).toBeTruthy();
  expect(sent("POST", "/v1/reservation-previews")).toHaveLength(0);
  await press("reserve-retry-read");
  expect(screen.getByTestId("reserve")).toBeTruthy();
});

test("offline, B09 holds Réserver; the review says so and sends nothing, even with the offer read on B09", async () => {
  signIn();
  const { intent, offer } = offered();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByTestId("offer-reserve").props.accessibilityState).toMatchObject({ disabled: true });
  await press("offer-reserve");
  expect(screen).toHavePathname(`/recherches/${intent.id}/offre`);
  // Opened offline all the same (a link, say): the copy from B09 is no review.
  await act(() => {
    void testRouter.push(reviewUrl(intent.id, offer.id));
  });
  await settle();
  expect(screen.getByTestId("reserve-offline")).toBeTruthy();
  expect(sent("POST", "/v1/reservation-previews")).toHaveLength(0);
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
  // Back online, the offer is read again and the review shows; still nothing reserved.
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByTestId("reserve")).toBeTruthy();
  expect(sent("POST", "/v1/reservations")).toHaveLength(0);
});

test("a hold to the end of the next opening gives that hour as its deadline (FQ47)", async () => {
  signIn();
  const { intent, offer } = offered();
  world.holdUntil = "2026-12-10T18:00:00.000Z";
  await open(reviewUrl(intent.id, offer.id));
  expect(screen.getByText(deadlineOf("2026-12-10T18:00:00.000Z", Date.parse(SERVER_TIME)).text)).toBeTruthy();
});

test("cancel: asked first, then sent once with the version read; the request may resume (T54)", async () => {
  signIn();
  const { intent, offer } = offered();
  offer.state = "reserved";
  intent.state = "reserved";
  const made = reservation(offer);
  await open(`/reservations/${made.id}`);
  expect(screen.getByText(dueBy(made))).toBeTruthy();
  await press("reservation-cancel");
  expect(screen.getByTestId("reservation-cancel-ask")).toBeTruthy();
  expect(sent("POST", `/v1/reservations/${made.id}/cancellation`)).toHaveLength(0);
  await press("reservation-cancel-keep");
  expect(screen.queryByTestId("reservation-cancel-ask")).toBeNull();
  await press("reservation-cancel");
  reply(`POST /v1/reservations/${made.id}/cancellation`, new TypeError("Network request failed"));
  await press("reservation-cancel-confirm");
  expect(screen.getByText(tb("reserve.cancelUnconfirmed"))).toBeTruthy();
  await press("reservation-cancel-confirm");
  const tries = sent("POST", `/v1/reservations/${made.id}/cancellation`);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(tries.every((one) => one.ifMatch === '"1"')).toBe(true);
  expect(screen.getByTestId("reservation-cancelled")).toBeTruthy();
  expect(screen.getByText(tb("reserve.cancelledTitle"))).toBeTruthy();
  expect(screen.queryByTestId("reservation-cancel")).toBeNull();
  expect(screen.getByTestId("reservation-resume")).toBeTruthy();
  await press("reservation-resume-open");
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
});

test("a reservation from no request (a day's price, Stage 3): no conversation, cancelled once, no search to resume", async () => {
  signIn();
  const { offer } = offered();
  const made = atDayPrice(reservation(offer));
  // Even if the server named a conversation: its page is a request's.
  made.thread_id = "thr_1";
  await open(`/reservations/${made.id}`);
  expect(screen.getByText(dueBy(made))).toBeTruthy();
  expect(screen.getByTestId("reserve-shop")).toBeTruthy();
  expect(screen.queryByTestId("reservation-conversation")).toBeNull();
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  expect(sent("POST", `/v1/reservations/${made.id}/cancellation`)).toHaveLength(1);
  expect(screen.getByTestId("reservation-cancelled")).toBeTruthy();
  expect(screen.getByText(tb("reserve.cancelledReleased"))).toBeTruthy();
  expect(screen.queryByTestId("reservation-resume")).toBeNull();
});

test("a cancellation refused once it's no longer reserved says so and reads it again", async () => {
  signIn();
  const { offer } = offered();
  const made = reservation(offer);
  await open(`/reservations/${made.id}`);
  made.state = "collected";
  made.version = 2;
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  expect(screen.getByText(tb("reserve.cancelConflict"))).toBeTruthy();
  expect(screen.getByText(tb("pickup.collectedTitle"))).toBeTruthy();
  expect(screen.queryByTestId("reservation-cancel")).toBeNull();
});

test("a cancellation sent for a version since changed says so; still reserved, it's cancelled with the new one", async () => {
  signIn();
  const { offer } = offered();
  const made = reservation(offer);
  await open(`/reservations/${made.id}`);
  // A support case holds it meanwhile: a new version, still reserved, still cancellable (spec §17).
  Object.assign(made, { on_hold: true, version: 2 });
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  expect(screen.getByText(tb("reserve.cancelChanged"))).toBeTruthy();
  expect(screen.getByText(tb("pickup.heldTitle"))).toBeTruthy();
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  const tries = sent("POST", `/v1/reservations/${made.id}/cancellation`);
  expect(tries.map((one) => one.ifMatch)).toEqual(['"1"', '"2"']);
  expect(screen.getByText(tb("reserve.cancelledTitle"))).toBeTruthy();
  expect(screen.queryByText(tb("reserve.cancelChanged"))).toBeNull();
});

test("a cancellation whose answer was lost is read again at once: made, the page says so and nothing is left to confirm", async () => {
  signIn();
  const { offer } = offered();
  const made = reservation(offer);
  await open(`/reservations/${made.id}`);
  reply(`POST /v1/reservations/${made.id}/cancellation`, async (next) => {
    next();
    await Promise.resolve();
    throw new TypeError("Network request failed");
  });
  const reads = sent("GET", `/v1/reservations/${made.id}`).length;
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  await settle();
  expect(sent("GET", `/v1/reservations/${made.id}`).length).toBe(reads + 1);
  expect(screen.getByText(tb("reserve.cancelledTitle"))).toBeTruthy();
  expect(screen.queryByText(tb("reserve.cancelUnconfirmed"))).toBeNull();
  expect(screen.queryByTestId("reservation-cancel-ask")).toBeNull();
});

test("at its deadline by the server's time it reads expired, nothing to cancel (T1)", async () => {
  signIn();
  // The page is read again meanwhile, and the server says its own time each time.
  serverClockRuns();
  const { offer } = offered();
  const made = reservation(offer, { deadline: "2026-12-09T08:01:00.000Z" });
  await open(`/reservations/${made.id}`);
  expect(screen.getByText(dueBy(made))).toBeTruthy();
  // The screen reads the phone's clock every 30 seconds, and at the deadline.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.getByText(dueBy(made))).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.getByTestId("reservation-expired")).toBeTruthy();
  expect(screen.getByText(tb("reserve.expiredTitle"))).toBeTruthy();
  expect(screen.queryByTestId("reservation-cancel")).toBeNull();
});

test("a suspended branch: still to collect until its deadline, said so (F43, FQ46)", async () => {
  signIn();
  const { offer } = offered();
  const made = reservation(offer, { branch_standing: "suspended" });
  await open(`/reservations/${made.id}`);
  expect(screen.getByTestId("reservation-suspended")).toBeTruthy();
  expect(screen.getByText(tb("reserve.suspendedBody"))).toBeTruthy();
  expect(screen.getByTestId("reservation-cancel")).toBeTruthy();
});

test("a reservation that isn't the buyer's, or isn't there, reads the same (T7)", async () => {
  signIn();
  await open("/reservations/res_someone_else");
  expect(screen.getByTestId("reservation-gone")).toBeTruthy();
});
