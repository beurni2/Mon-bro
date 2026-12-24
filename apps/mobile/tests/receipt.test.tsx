// « Mon reçu » and « Mon avis » (docs/plans/stage-2-app-receipt.md, simple-reservation.md), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - a collected reservation's « Voir mon reçu » opens the receipt, and its « Donner mon avis » the
//   review's own page; « Voir mon avis » once given;
// - the receipt: what was paid at the counter and what remains, a line at zero left out, the shop's
//   receipt number, the handover's time; nothing of it on the phone's storage (T14);
// - the review: « Publier mon avis » held until five scores are chosen, and offline; sent once under
//   one key (T54), the retry after a lost answer with the same key, a changed review with a new one;
//   its answer replaces the form (F50); a phone number in the text refused, everything kept (T13);
//   STATE_CONFLICT reads the purchase again; RATE_LIMITED says the wait;
// - a reviewed purchase opens on its review (F50), a hidden one marked (FQ91), the branch's response;
//   one that can't be reviewed has no form (FQ87); an unknown purchase reads as gone (T7);
// - handoff 4's part 5 (8.5b): « Ton avis sera public » in the form; a try with no answer holds the
//   scores and the words as sent until a try is answered (F14), each try said; refused words hold
//   « Publier mon avis » until they change (F13); « Réessayer » on the stops offline (F19, F20).
import { formatDateTime, spokenAmount } from "@monbro/domain/format";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import { HANG } from "../src/ui/Txt.tsx";
import {
  app,
  atDayPrice,
  ben,
  held,
  installFakeApi,
  json,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  sent,
  session,
  theirOffer,
  world,
  type FakeTheirOffer,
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

/** Ben's Hisense, handed over at Wend Électronique · Pissy on 9 December at 7 h against the shop's
 * receipt A-3218: its purchase's id. */
function handedOver(more: { counterReceipt?: string | null; offer?: Partial<FakeTheirOffer> } = {}) {
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved", ...more.offer });
  const n = world.reservations.length + 1;
  const done = reservation(offer, { purchase_id: `pur_b24_${String(n)}`, state: "collected" });
  const id = done.purchase_id as string;
  world.handedOver[id] = "2026-12-09T07:00:00.000Z";
  const receipt = more.counterReceipt === undefined ? "A-3218" : more.counterReceipt;
  if (receipt) world.counterReceipts[id] = receipt;
  return { id, reservation: done };
}

const SCORES = { priceCompliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 } as const;
const COMMENT = "Produit conforme, retrait bien organisé.";

async function rateAll(scores: Record<keyof typeof SCORES, number> = SCORES) {
  for (const [aspect, score] of Object.entries(scores)) await press(`receipt-rate-${aspect}-${String(score)}`);
}

async function write(words: string) {
  await fireEvent.changeText(screen.getByTestId("receipt-review-text"), words);
  await settle();
}

const reviewsSent = (id: string) => sent("POST", `/v1/purchases/${id}/review`);

/** Everything the phone's storage holds now: AsyncStorage (where the cache is saved, a second after
 * a change) and the secure store, as text. */
async function onThePhone() {
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  return JSON.stringify([stored, [...SecureStore.__items.values()]]);
}

test("a collected reservation's « Voir mon reçu » opens the receipt (F46)", async () => {
  signIn();
  const done = handedOver();
  await open(`/reservations/${done.reservation.id}`);
  expect(await screen.findByTestId("reservation-collected")).toBeTruthy();
  await press("reservation-receipt");
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen).toHavePathname(`/recu/${done.id}`);
});

test("the receipt says what was paid at the counter and what remains, the warranty, the receipt's number and the handover, and nothing at zero (F49)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(sent("GET", `/v1/purchases/${done.id}`)).toHaveLength(1);
  expect(text("receipt-paid-counter")).toBe("125\u202F000\u00A0F\u00A0CFA");
  // The forest card is heard as one: the counter, then what remains, each in words.
  const spoken = (key: "receipt.paidAtCounter" | "receipt.outstanding", francs: number) =>
    tb("receipt.spokenRow", { label: tb(key), amount: spokenAmount(francs) });
  expect(screen.getByTestId("receipt-paid").props.accessibilityLabel).toBe(
    [spoken("receipt.paidAtCounter", 125_000), spoken("receipt.outstanding", 0)].join(". "),
  );
  expect(screen.queryByTestId("receipt-paid-online")).toBeNull();
  expect(screen.getByTestId("receipt-outstanding")).toBeTruthy();
  // The offer's six months, from the receipt (the api lane's PR #203).
  expect(screen.getByTestId("receipt-warranty").props.accessibilityLabel).toBe(`${tb("receipt.warranty")}, 6 mois`);
  expect(screen.getByTestId("receipt-number").props.accessibilityLabel).toBe(`${tb("receipt.number")}, A-3218`);
  expect(screen.getByTestId("receipt-handed-over").props.accessibilityLabel).toBe(
    `${tb("receipt.handedOver")}, 9\u00A0décembre à 7\u00A0h`,
  );
  expect(screen.getByText("Neuf · quantité 1")).toBeTruthy();
  // Kept in memory only (T14): nothing of the receipt reaches the phone's storage.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(await onThePhone()).not.toContain("A-3218");
});

test("B24 shows the receipt's fees and warranty, which stay as reserved when the shop revises its offer after (the fake API keeps them, T72)", async () => {
  signIn();
  const done = handedOver({
    offer: { fees: [{ label: "Installation", amount_xof: 5_000 }], total_xof: 130_000, warranty_months: 12 },
  });
  // The shop revises its offer after the handover: the receipt doesn't move.
  const offer = world.theirOffers.find((one) => one.id === done.reservation.offer_id);
  if (!offer) throw new Error("no offer");
  Object.assign(offer, { version: 2, warranty_months: 3, fees: [] });
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(text("receipt-paid-counter")).toBe("130\u202F000\u00A0F\u00A0CFA");
  expect(screen.getByTestId("receipt-fee-0")).toBeTruthy();
  expect(screen.getByTestId("receipt-paid").props.accessibilityLabel).toContain(
    tb("receipt.spokenRow", { label: "Frais · Installation", amount: spokenAmount(5_000) }),
  );
  expect(screen.getByTestId("receipt-warranty").props.accessibilityLabel).toBe(`${tb("receipt.warranty")}, 12 mois`);
});

test("an offer with no warranty: the receipt reads « Sans garantie » (the api lane's PR #203)", async () => {
  signIn();
  const done = handedOver({ offer: { warranty_months: 0 } });
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.getByTestId("receipt-warranty").props.accessibilityLabel).toBe(
    `${tb("receipt.warranty")}, ${tb("compare.noWarranty")}`,
  );
});

test("a shop that said nothing of a warranty: the receipt has no such row, never « Sans garantie »", async () => {
  signIn();
  const done = handedOver();
  const kept = world.reservations.find((one) => one.purchase_id === done.id);
  if (!kept) throw new Error("no reservation");
  atDayPrice(kept);
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.getByTestId("receipt-branch")).toBeTruthy();
  expect(screen.queryByTestId("receipt-warranty")).toBeNull();
  expect(screen.queryByText(tb("compare.noWarranty"))).toBeNull();
});

test("without the shop's receipt number, the row gives the purchase's reference", async () => {
  signIn();
  const done = handedOver({ counterReceipt: null });
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.getByTestId("receipt-number").props.accessibilityLabel).toBe(
    `${tb("receipt.reference")}, ${done.reservation.reference}`,
  );
});

test("« Publier mon avis » is held until the five aspects have a score, and offline", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  expect(disabled("receipt-review-publish")).toBe(true);
  expect(screen.queryByTestId("receipt-chosen-service")).toBeNull();
  // Four of the five: still held, and a press sends nothing.
  for (const aspect of ["priceCompliance", "accuracy", "availability", "collection"] as const)
    await press(`receipt-rate-${aspect}-${String(SCORES[aspect])}`);
  expect(disabled("receipt-review-publish")).toBe(true);
  await press("receipt-review-publish");
  expect(reviewsSent(done.id)).toHaveLength(0);
  await press("receipt-rate-service-5");
  expect(text("receipt-chosen-service")).toBe(tb("receipt.review.score", { score: "5" }) + HANG);
  expect(screen.getByTestId("receipt-rate-service-5").props.accessibilityState).toEqual({ checked: true });
  expect(disabled("receipt-review-publish")).toBe(false);
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(disabled("receipt-review-publish")).toBe(true);
  expect(screen.getByTestId("receipt-review-offline")).toBeTruthy();
  await press("receipt-review-publish");
  expect(reviewsSent(done.id)).toHaveLength(0);
});

test("publishing sends the five ratings and the text once, under one key, and shows the review (F50)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write(`  ${COMMENT}  `);
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.body).toEqual({
    price_compliance: 5,
    accuracy: 5,
    availability: 4,
    service: 5,
    collection: 4,
    text: COMMENT,
  });
  expect(calls[0]?.key).toBeDefined();
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  expect(screen.getByTestId("receipt-review-availability").props.accessibilityLabel).toBe(
    `${tb("receipt.review.aspects.availability")}, ${tb("receipt.review.value", { score: "4" })}`,
  );
  expect(text("receipt-review-text-given")).toBe(COMMENT);
  expect(screen.getByText(tb("receipt.review.once"))).toBeTruthy();
  expect(screen.queryByTestId("receipt-review-publish")).toBeNull();
});

test("an empty comment isn't sent", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write("   ");
  await press("receipt-review-publish");
  expect(reviewsSent(done.id)[0]?.body).not.toHaveProperty("text");
});

test("a lost answer holds the review as sent, so « Publier mon avis » sends it again under its key and it publishes once (T54, F14)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write(COMMENT);
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  said.mockClear();
  // The first try's answer is lost before the server did anything; the second's after it did.
  reply(
    `POST /v1/purchases/${done.id}/review`,
    () => {
      throw new TypeError("Network request failed");
    },
    async (next) => {
      next();
      await Promise.resolve();
      throw new TypeError("Network request failed");
    },
  );
  await press("receipt-review-publish");
  expect(screen.getByText(tb("receipt.review.unconfirmed"))).toBeTruthy();
  expect(screen.getByTestId("review-form")).toBeTruthy();
  // Held as sent: a score pressed changes nothing, the words take no typing.
  expect(disabled("receipt-rate-service-4")).toBe(true);
  await press("receipt-rate-service-4");
  expect(text("receipt-chosen-service")).toBe(tb("receipt.review.score", { score: "5" }) + HANG);
  expect(screen.getByTestId("receipt-review-text").props.editable).toBe(false);
  expect(disabled("receipt-review-publish")).toBe(false);
  await press("receipt-review-publish");
  expect(screen.getByText(tb("receipt.review.unconfirmed"))).toBeTruthy();
  expect(screen.getByTestId("receipt-review-text").props.editable).toBe(false);
  // Each try with no answer is said.
  expect(said.mock.calls.filter(([words]) => words === tb("receipt.review.unconfirmed"))).toHaveLength(2);
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(3);
  expect(calls[1]?.key).toBe(calls[0]?.key);
  expect(calls[2]?.key).toBe(calls[0]?.key);
  expect(calls[2]?.body).toEqual(calls[0]?.body);
  // The second try published; the third replays its answer.
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("answered after a try with no answer, the review can change again, and a changed one takes a new key", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  reply(
    `POST /v1/purchases/${done.id}/review`,
    () => {
      throw new TypeError("Network request failed");
    },
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }),
  );
  await press("receipt-review-publish");
  expect(disabled("receipt-rate-service-4")).toBe(true);
  // Limited: nothing was published under that key (a key the server kept replays, never limited).
  await press("receipt-review-publish");
  expect(screen.getByText(tooManyTitle(60))).toBeTruthy();
  expect(disabled("receipt-rate-service-4")).toBe(false);
  await press("receipt-rate-service-4");
  expect(text("receipt-chosen-service")).toBe(tb("receipt.review.score", { score: "4" }) + HANG);
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(3);
  expect(calls[1]?.key).toBe(calls[0]?.key);
  expect(calls[2]?.key).not.toBe(calls[0]?.key);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("a refusal that says nothing of the review keeps it held: it may be published already (T54, F14)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  reply(
    `POST /v1/purchases/${done.id}/review`,
    // Published, its answer lost; then an access refused, which says nothing of the review.
    async (next) => {
      next();
      await Promise.resolve();
      throw new TypeError("Network request failed");
    },
    refusal(403, "FORBIDDEN"),
  );
  await press("receipt-review-publish");
  expect(disabled("receipt-rate-service-4")).toBe(true);
  await press("receipt-review-publish");
  expect(screen.getByText(tb("receipt.review.failed"))).toBeTruthy();
  expect(disabled("receipt-rate-service-4")).toBe(true);
  expect(screen.getByTestId("receipt-review-text").props.editable).toBe(false);
  // Sent again as it was, it shows what was published.
  await press("receipt-review-publish");
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("a phone number in the comment is refused, the scores and the words kept (T13)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write("Appelez-moi au 00 00 00 27.");
  await press("receipt-review-publish");
  expect(screen.getByText(tb("receipt.review.phoneRefused"))).toBeTruthy();
  expect(screen.getByTestId("receipt-review-text").props.value).toBe("Appelez-moi au 00 00 00 27.");
  expect(text("receipt-chosen-collection")).toBe(tb("receipt.review.score", { score: "4" }) + HANG);
  // The refused words can't go again as they are (F13): « Publier mon avis » waits for a change, and
  // the words aren't held, so they can change.
  expect(disabled("receipt-review-publish")).toBe(true);
  expect(screen.getByTestId("receipt-review-text").props.editable).not.toBe(false);
  // Changed, the field's error goes, and the review is another: another key.
  await write(COMMENT);
  expect(screen.queryByText(tb("receipt.review.phoneRefused"))).toBeNull();
  expect(disabled("receipt-review-publish")).toBe(false);
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(2);
  expect(calls[1]?.key).not.toBe(calls[0]?.key);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("reviewed meanwhile, STATE_CONFLICT reads the purchase again and shows its review", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  // Another phone of Ben's published first.
  world.reviews[done.id] = {
    id: "rev_other",
    price_compliance: 3,
    accuracy: 3,
    availability: 3,
    service: 3,
    collection: 3,
    purchase_month: "2026-12",
    hidden: false,
    created_at: "2026-12-09T07:30:00.000Z",
  };
  await press("receipt-review-publish");
  expect(sent("GET", `/v1/purchases/${done.id}`)).toHaveLength(2);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  expect(screen.queryByTestId("receipt-review-notice")).toBeNull();
});

test("no longer reviewable, STATE_CONFLICT reads the purchase again and the page says it can't be reviewed (FQ87)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  world.notReviewable.push(done.id);
  await press("receipt-review-publish");
  expect(await screen.findByTestId("review-none")).toBeTruthy();
});

test("too many tries say the server's wait", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  reply(`POST /v1/purchases/${done.id}/review`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 120 }));
  await press("receipt-review-publish");
  expect(screen.getByText(tooManyTitle(120))).toBeTruthy();
  // The wait over, the same review tries again under the same key, and publishes.
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(2);
  expect(calls[1]?.key).toBe(calls[0]?.key);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("a second press while the first is on its way sends nothing more; published, it is said once", async () => {
  signIn();
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  // React Native's mock is already a spy, holding the file's earlier tests' calls: only this one's count.
  said.mockClear();
  const slow = held();
  reply(`POST /v1/purchases/${done.id}/review`, slow.reply);
  await fireEvent.press(screen.getByTestId("receipt-review-publish"));
  await fireEvent.press(screen.getByTestId("receipt-review-publish"));
  await settle();
  expect(reviewsSent(done.id)).toHaveLength(1);
  expect(said).not.toHaveBeenCalledWith(tb("receipt.review.savedTitle"));
  await slow.release();
  await settle();
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  expect(reviewsSent(done.id)).toHaveLength(1);
  expect(said.mock.calls.filter(([words]) => words === tb("receipt.review.savedTitle"))).toHaveLength(1);
  said.mockRestore();
});

test("reviewed meanwhile, but the purchase can't be read again: the review didn't publish, and says so", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  world.notReviewable.push(done.id);
  reply(`GET /v1/purchases/${done.id}`, json(500, {}), json(500, {}), json(500, {}), json(500, {}));
  await act(async () => {
    await fireEvent.press(screen.getByTestId("receipt-review-publish"));
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.getByText(tb("receipt.review.failed"))).toBeTruthy();
  expect(screen.getByTestId("review-form")).toBeTruthy();
});

test("a reviewed purchase opens on its review, marked when Studio hid it, with the branch's response (F50, FQ91)", async () => {
  signIn();
  const done = handedOver();
  world.reviews[done.id] = {
    id: "rev_1",
    price_compliance: 5,
    accuracy: 5,
    availability: 4,
    service: 5,
    collection: 4,
    text: COMMENT,
    purchase_month: "2026-12",
    hidden: true,
    created_at: "2026-12-09T07:10:00.000Z",
    response: { text: "Merci pour votre avis.", responded_at: "2026-12-09T17:30:00.000Z" },
  };
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  said.mockClear();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  // Given before, not published now: nothing to announce.
  expect(said).not.toHaveBeenCalledWith(tb("receipt.review.savedTitle"));
  expect(text("receipt-review-meta")).toBe(
    tb("receipt.review.meta", { date: formatDateTime("2026-12-09T07:10:00.000Z", { now: world.intentTime }) }),
  );
  expect(screen.getByText(tb("receipt.review.hidden"))).toBeTruthy();
  expect(screen.getByText("Merci pour votre avis.")).toBeTruthy();
  expect(screen.queryByTestId("receipt-review-form")).toBeNull();
});

test("the receipt opens the review's own page, and once given shows it there (« Voir mon avis »)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  // The receipt stays short: no question of the review on it.
  expect(screen.queryByTestId("receipt-review-form")).toBeNull();
  expect(screen.getByText(tb("receipt.review.give"))).toBeTruthy();
  await press("receipt-review-open");
  expect(screen).toHavePathname(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  // What is being reviewed: the product and its shop.
  expect(screen.getByTestId("review-about")).toHaveTextContent(/Hisense.*Wend Électronique · Pissy/u);
  await rateAll();
  await press("receipt-review-publish");
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.queryByText(tb("receipt.review.give"))).toBeNull();
  expect(screen.getByText(tb("receipt.review.see"))).toBeTruthy();
  await press("receipt-review-open");
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("back to the receipt and in again, the scores and the words are as they were left, in memory alone (T14)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}`);
  await press("receipt-review-open");
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write(COMMENT);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(await onThePhone()).not.toContain(COMMENT);
  await press("receipt-review-open");
  expect(screen.getByTestId("receipt-review-text").props.value).toBe(COMMENT);
  expect(screen.getByTestId("receipt-rate-service-5").props.accessibilityState).toEqual({ checked: true });
  await press("receipt-review-publish");
  expect(await screen.findByTestId("review-given")).toBeTruthy();
  expect(reviewsSent(done.id)).toHaveLength(1);
  // Published, nothing of the draft stays.
  expect(queryClient.getQueryData(["review-draft", done.id])).toBeUndefined();
});

test("left after a try with no answer, the page opened again holds it as sent, under the same key (T54, F14)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}`);
  await press("receipt-review-open");
  expect(await screen.findByTestId("review-form")).toBeTruthy();
  await rateAll();
  await write(COMMENT);
  reply(`POST /v1/purchases/${done.id}/review`, () => {
    throw new TypeError("Network request failed");
  });
  await press("receipt-review-publish");
  await act(() => {
    void testRouter.back();
  });
  await settle();
  await press("receipt-review-open");
  expect(screen.getByText(tb("receipt.review.unconfirmed"))).toBeTruthy();
  expect(disabled("receipt-rate-service-4")).toBe(true);
  expect(screen.getByTestId("receipt-review-text").props.editable).toBe(false);
  await press("receipt-review-publish");
  const calls = reviewsSent(done.id);
  expect(calls).toHaveLength(2);
  expect(calls[1]?.key).toBe(calls[0]?.key);
  expect(calls[1]?.body).toEqual(calls[0]?.body);
  expect(await screen.findByTestId("review-given")).toBeTruthy();
});

test("a purchase its buyer can't review has the receipt, no way to a review, and no form at its address (FQ87)", async () => {
  signIn();
  const done = handedOver();
  world.notReviewable.push(done.id);
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.queryByTestId("receipt-review-open")).toBeNull();
  await screen.unmount();
  await open(`/recu/${done.id}/avis`);
  expect(await screen.findByTestId("review-none")).toBeTruthy();
  expect(screen.getByText(tb("receipt.review.none"))).toBeTruthy();
  expect(screen.queryByTestId("receipt-review-form")).toBeNull();
});

test("another buyer's purchase, or none, reads as gone (T7)", async () => {
  signIn();
  await open("/recu/pur_unknown");
  expect(await screen.findByTestId("receipt-gone")).toBeTruthy();
  expect(screen.queryByTestId("receipt")).toBeNull();
});

test("a purchase not handed over yet has no receipt to show", async () => {
  signIn();
  const intent = published({ offers_received: 1, state: "reserved" });
  const due = reservation(theirOffer(intent, { state: "reserved" }), { purchase_id: "pur_b24_due" });
  expect(due.state).toBe("reserved");
  await open("/recu/pur_b24_due");
  expect(await screen.findByTestId("receipt-gone")).toBeTruthy();
});

test("opened offline with nothing read, B24 says it can't load the receipt", async () => {
  signIn();
  const done = handedOver();
  await open("/moi/reservations");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    void testRouter.push(`/recu/${done.id}`);
  });
  await settle();
  expect(await screen.findByTestId("receipt-offline")).toBeTruthy();
  expect(sent("GET", `/v1/purchases/${done.id}`)).toHaveLength(0);
  // Once the connection is back, it's read by itself (« Réessayer », F19, asks at once: the test of
  // the page below).
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(sent("GET", `/v1/purchases/${done.id}`)).toHaveLength(1);
});

test("read, then offline: the receipt stays, with when it was read (T49)", async () => {
  signIn();
  const done = handedOver();
  await open(`/recu/${done.id}`);
  expect(await screen.findByTestId("receipt")).toBeTruthy();
  expect(screen.queryByTestId("receipt-stale")).toBeNull();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByTestId("receipt-stale")).toBeTruthy();
  // When it was read, and nothing more: the time says it all.
  expect(within(screen.getByTestId("receipt-stale")).getByText(/Dernière actualisation/u)).toBeTruthy();
  expect(text("receipt-paid-counter")).toBe("125\u202F000\u00A0F\u00A0CFA");
  // « Réessayer » (part 5's F20) asks for it again: the read goes once the connection is back, and the
  // panel goes with it.
  await press("receipt-stale-retry");
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.queryByTestId("receipt-stale")).toBeNull();
});

test("a failed read offers to try again", async () => {
  signIn();
  const done = handedOver();
  reply(`GET /v1/purchases/${done.id}`, json(500, {}), json(500, {}), json(500, {}), json(500, {}));
  await open(`/recu/${done.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(await screen.findByTestId("receipt-failed")).toBeTruthy();
  // Online, it says only that it couldn't load (part 5's F21), not to check the connection.
  expect(screen.queryByText(tb("receipt.failedBody"))).toBeNull();
  await press("receipt-failed-retry");
  expect(await screen.findByTestId("receipt")).toBeTruthy();
});
