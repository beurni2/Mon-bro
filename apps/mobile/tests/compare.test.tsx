// B09 · the buyer's comparison and one offer (docs/plans/stage-2-app-offers.md, part 6b), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - B08's "Comparer les offres" opens the request's offers in receipt order by default (FQ61), every
//   card the same fields in the same order (T73); each sort asks the server and keeps its order (T28);
// - an offer above the budget is never listed, and its page reads as not there like an offer that
//   isn't the buyer's (T7, T8);
// - an active offer past its validity by the server's time reads expired at once (T1; ux §07);
// - offers for an earlier version wait apart after "Ta recherche a changé" (F31; T26); a withdrawal
//   says FQ69's words for an earlier version, neutral ones otherwise, never a reason;
// - a revised offer opens on "Comparer les changements" until "Vérifier la nouvelle offre" (F33; T27);
// - an alternative says what it offers in place of what was asked (F30; T28);
// - the decline is asked first, sent under one key for its retries with the version read (T54), and
//   each refusal is said;
// - nothing of an offer (prices, photos' signed URLs) reaches the phone's storage (T14), and an answer
//   about another request is no answer.
import { formatAmount, formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, type BuyerKey } from "../src/copy/index.ts";
import { keepShortWords } from "../src/ui/Card.tsx";
import {
  app,
  AWA_GOUNGHIN,
  ben,
  HISENSE,
  installFakeApi,
  json,
  OFFER_SENTINEL,
  published,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  theirOffer,
  world,
} from "./fake-api.ts";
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

/** Every word inside one element, as read: a badge holds its icon and its words. */
function words(testID: string): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") out.push(node);
    else if (node && typeof node === "object")
      for (const child of (node as { children: unknown[] }).children) walk(child);
  };
  walk(screen.getByTestId(testID));
  return out.join("").trim();
}

/** A badge's words as the pill sets them: a short word kept to the next (src/ui/Card.tsx). */
const badge = (path: BuyerKey) => keepShortWords(tb(path));

const cards = () => screen.queryAllByTestId(/^compare-card-off_\d+$/).map((one) => String(one.props.testID));

/** Every testID inside one card, its offer's id taken out: the card's fields, in their order. */
function fieldsOf(offerId: string): string[] {
  const card = screen.getByTestId(`compare-card-${offerId}`);
  const ids: string[] = [];
  const walk = (node: { props: Record<string, unknown>; children: unknown[] }) => {
    const id = node.props.testID;
    if (typeof id === "string" && id !== `compare-card-${offerId}`)
      ids.push(id.replace(offerId, "*").replace(/^find-photo-.+$/, "find-photo"));
    for (const child of node.children) if (typeof child === "object" && child) walk(child as typeof node);
  };
  walk(card);
  return [...new Set(ids)];
}

// The server never lists an offer above the budget (T8): the fake leaves it out as `dev` does, and this
// checks that nothing on the phone brings it back.
test("B08 opens Comparer les offres: receipt order, the same fields on every card, none above the budget", async () => {
  signIn();
  const intent = published({ offers_received: 2, max_total_xof: 150_000 });
  const first = theirOffer(intent);
  const second = theirOffer(intent, {
    branch: AWA_GOUNGHIN,
    product: {
      variant: { ...HISENSE, id: TCL.id, title: TCL.title },
      catalog_version: 1,
      condition: "new",
      alternative: false,
    },
    unit_price_xof: 135_000,
    total_xof: 135_000,
    warranty_months: 12,
  });
  const above = theirOffer(intent, { total_xof: 160_000, unit_price_xof: 160_000, branch: AWA_GOUNGHIN });
  await open(`/recherches/${intent.id}`);
  await press("request-compare");
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
  expect(sent("GET", `/v1/intents/${intent.id}/matches`)[0]?.query).toContain("sort=received");
  expect(cards()).toEqual([`compare-card-${first.id}`, `compare-card-${second.id}`]);
  expect(screen.queryByTestId(`compare-card-${above.id}`)).toBeNull();
  expect(screen.queryByText(formatAmount(160_000))).toBeNull();
  expect(fieldsOf(first.id)).toEqual(fieldsOf(second.id));
  expect(text(`compare-total-${first.id}`)).toBe(formatAmount(125_000));
  expect(text("private-budget-amount")).toBe(formatAmount(150_000));
  expect(text("compare-line")).toBe(tb("compare.line", { title: intent.product.title, count: "1" }));
  expect(screen.queryByText(OFFER_SENTINEL)).toBeNull();
  // The cards draw no photo of the actual item: their signed URLs aren't kept, even in memory.
  expect(JSON.stringify(queryClient.getQueryData(keys.matches(intent.id, "received")))).not.toContain("offer-1.jpg");
  // Nothing of the offers is kept on the phone: no price, no photo's signed URL (T14).
  expect(persisted()).not.toContain("offer-1.jpg");
  expect(persisted()).not.toContain("135000");
  expect(persisted()).not.toContain(OFFER_SENTINEL);
});

test("each sort asks the server and keeps the order it answers, ties by id (FQ61, T28)", async () => {
  signIn();
  const intent = published({ offers_received: 3, max_total_xof: 200_000 });
  const dear = theirOffer(intent, { total_xof: 140_000, received_at: "2026-12-08T09:00:00.000Z" });
  const cheap = theirOffer(intent, { total_xof: 120_000, received_at: "2026-12-08T10:00:00.000Z" });
  const revised = theirOffer(intent, {
    total_xof: 130_000,
    received_at: "2026-12-08T08:00:00.000Z",
    revised_at: "2026-12-08T11:00:00.000Z",
  });
  await open(`/recherches/${intent.id}/offres`);
  expect(cards()).toEqual([revised.id, dear.id, cheap.id].map((id) => `compare-card-${id}`));
  await press("compare-sort");
  await press("compare-sort-total");
  expect(sent("GET", `/v1/intents/${intent.id}/matches`).at(-1)?.query).toContain("sort=total");
  expect(cards()).toEqual([cheap.id, revised.id, dear.id].map((id) => `compare-card-${id}`));
  await press("compare-sort");
  await press("compare-sort-recent");
  expect(sent("GET", `/v1/intents/${intent.id}/matches`).at(-1)?.query).toContain("sort=recent");
  expect(cards()).toEqual([revised.id, cheap.id, dear.id].map((id) => `compare-card-${id}`));
});

test("an offer above the budget reads as not there, exactly like one that isn't the buyer's (T7, T8)", async () => {
  signIn();
  const intent = published({ offers_received: 1, max_total_xof: 150_000 });
  const above = theirOffer(intent, { total_xof: 151_000 });
  await open(`/recherches/${intent.id}/offre?offre=${above.id}`);
  expect(screen.getByTestId("compare-gone")).toBeTruthy();
  const aboveWords = JSON.stringify(screen.toJSON());
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=off_nobody`);
  expect(screen.getByTestId("compare-gone")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).toBe(aboveWords);
});

test("an active offer past its validity by the server's time reads expired at that instant, on its card and page (T1)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  // The server's time is 08:00:00; the offer lapses 20 seconds later.
  const offer = theirOffer(intent, { valid_until: "2026-12-09T08:00:20.000Z" });
  await open(`/recherches/${intent.id}/offres`);
  expect(screen.queryByTestId(`compare-card-${offer.id}-state`)).toBeNull();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(19_000);
  });
  expect(screen.queryByTestId(`compare-card-${offer.id}-state`)).toBeNull();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(words(`compare-card-${offer.id}-state`)).toBe(badge("compare.badges.expired"));
  // The server's own time has moved on too: the page reads it expired from its answer.
  world.intentTime = "2026-12-09T08:00:21.000Z";
  await press(`compare-open-${offer.id}`);
  expect(screen.getByText(tb("compare.expiredBody"))).toBeTruthy();
  expect(screen.getByTestId("offer-others")).toBeTruthy();
  expect(screen.queryByTestId("offer-decline")).toBeNull();
});

test("an offer kept in memory and shown again is as old as it is: past its validity, it reads expired before any new answer (T1)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, { valid_until: "2026-12-09T08:00:20.000Z" });
  await open(`/recherches/${intent.id}/offres`);
  await press(`compare-open-${offer.id}`);
  expect(screen.getByTestId("offer-decline")).toBeTruthy();
  await screen.unmount();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  // Read again, nothing answers: what shows is the answer kept in memory, a minute old.
  const never = () => new Promise<Response>(() => undefined);
  reply(`GET /v1/offers/${offer.id}`, never);
  reply(`GET /v1/intents/${intent.id}`, never);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByText(tb("compare.expiredBody"))).toBeTruthy();
  expect(screen.queryByTestId("offer-decline")).toBeNull();
  await screen.unmount();
  reply(`GET /v1/intents/${intent.id}/matches`, never);
  reply(`GET /v1/intents/${intent.id}`, never);
  await open(`/recherches/${intent.id}/offres`);
  expect(words(`compare-card-${offer.id}-state`)).toBe(badge("compare.badges.expired"));
});

test("offers for an earlier version wait apart, after Ta recherche a changé (F31, T26)", async () => {
  signIn();
  const intent = published({ revision: 2, quantity: 2, offers_received: 2, max_total_xof: 300_000 });
  const waiting = theirOffer(intent, { intent_revision: 1, quantity: 1, state: "to_reconfirm" });
  await open(`/recherches/${intent.id}/offres`);
  expect(screen.getByTestId("compare-changed")).toBeTruthy();
  expect(screen.getByText(tb("compare.changedQuantity", { count: "2" }))).toBeTruthy();
  expect(text("compare-older-1")).toBe(tb("compare.older", { revision: "1", count: "1" }));
  expect(words(`compare-card-${waiting.id}-state`)).toBe(badge("compare.badges.to_reconfirm"));
  expect(screen.getByTestId("compare-reconfirm-note")).toBeTruthy();
});

test("a withdrawal says FQ69's words for an earlier version, the neutral ones otherwise, never why", async () => {
  signIn();
  const intent = published({ revision: 2, offers_received: 2 });
  const older = theirOffer(intent, { intent_revision: 1, state: "withdrawn" });
  const current = theirOffer(intent, { intent_revision: 2, state: "withdrawn", branch: AWA_GOUNGHIN });
  await open(`/recherches/${intent.id}/offre?offre=${older.id}`);
  expect(screen.getByText(tb("compare.withdrawnRevised"))).toBeTruthy();
  expect(screen.getByText(tb("compare.historyNote"))).toBeTruthy();
  expect(screen.getByText(tb("compare.oldTotalForOne"))).toBeTruthy();
  // F32: until when it was valid, as history.
  expect(
    screen.getByLabelText(tb("compare.oldValidUntil", { date: formatFullDateTime("2026-12-11T18:00:00.000Z") })),
  ).toBeTruthy();
  expect(screen.getByTestId("offer-request")).toBeTruthy();
  expect(screen.queryByTestId("offer-decline")).toBeNull();
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=${current.id}`);
  expect(screen.getByText(tb("compare.withdrawnOther"))).toBeTruthy();
  expect(screen.queryByText(tb("compare.withdrawnRevised"))).toBeNull();
});

test("a revised offer opens on Comparer les changements until Vérifier la nouvelle offre (F33, T27)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, {
    version: 2,
    unit_price_xof: 135_000,
    total_xof: 135_000,
    revised_at: "2026-12-08T13:40:00.000Z",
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
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByTestId("offer-revised")).toBeTruthy();
  expect(text("offer-before")).toBe(formatAmount(125_000));
  expect(text("offer-after")).toBe(formatAmount(135_000));
  expect(screen.getByText(tb("compare.unchangedF", { value: tb("compare.months", { count: "6" }) }))).toBeTruthy();
  expect(screen.queryByTestId("offer-head")).toBeNull();
  await press("offer-check");
  expect(screen.getByTestId("offer-head")).toBeTruthy();
  // Checked for this version, for the session: opening it again shows it whole.
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByTestId("offer-head")).toBeTruthy();
});

test("an earlier version the server leaves out above the budget: the offer opens as a first one (T8)", async () => {
  signIn();
  const intent = published({ offers_received: 1, max_total_xof: 185_000 });
  const offer = theirOffer(intent, {
    version: 2,
    unit_price_xof: 135_000,
    total_xof: 135_000,
    revised_at: "2026-12-08T13:40:00.000Z",
    previous: {
      version: 1,
      product: { variant: { ...HISENSE }, catalog_version: 1, condition: "new", alternative: false },
      unit_price_xof: 190_000,
      fees: [],
      total_xof: 190_000,
      valid_until: "2026-12-11T18:00:00.000Z",
      warranty_months: 6,
    },
  });
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByTestId("offer-head")).toBeTruthy();
  expect(screen.queryByTestId("offer-revised")).toBeNull();
  expect(screen.queryByText(formatAmount(190_000))).toBeNull();
});

test("an alternative says what it offers in place of what was asked (F30, T28)", async () => {
  signIn();
  const intent = published({ offers_received: 1, accepts_alternatives: true });
  const offer = theirOffer(intent, {
    branch: AWA_GOUNGHIN,
    product: {
      variant: { ...HISENSE, id: TCL.id, title: TCL.title },
      catalog_version: 1,
      condition: "new",
      alternative: true,
    },
  });
  await open(`/recherches/${intent.id}/offres`);
  expect(words(`compare-card-${offer.id}-kind`)).toBe(badge("compare.badges.alternative"));
  await press(`compare-open-${offer.id}`);
  expect(
    screen.getByText(tb("compare.alternativeBody", { offered: TCL.title, requested: intent.product.title })),
  ).toBeTruthy();
  expect(screen.getByText(tb("compare.requestedNote"))).toBeTruthy();
});

test("decline: asked first, then one key for its retries with the version read (T54)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-decline");
  expect(screen.getByTestId("offer-decline-ask")).toBeTruthy();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(0);
  reply(`POST /v1/offers/${offer.id}/decline`, new TypeError("Network request failed"));
  await press("offer-decline-confirm");
  expect(screen.getByText(tb("manage.lostTitle"))).toBeTruthy();
  await press("offer-decline-retry");
  const declines = sent("POST", `/v1/offers/${offer.id}/decline`);
  expect(declines).toHaveLength(2);
  expect(declines[1]?.key).toBe(declines[0]?.key);
  expect(declines.every((one) => one.ifMatch === '"1"')).toBe(true);
  expect(screen.getByText(tb("compare.declinedBody"))).toBeTruthy();
  expect(screen.queryByTestId("offer-decline")).toBeNull();
});

test("a decline refused on its merits is said, and the offer read again", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  reply(`POST /v1/offers/${offer.id}/decline`, refusal(409, "STATE_CONFLICT"));
  const reads = sent("GET", `/v1/offers/${offer.id}`).length;
  await press("offer-decline");
  await press("offer-decline-confirm");
  expect(screen.getByText(tb("compare.declineEnded"))).toBeTruthy();
  expect(sent("GET", `/v1/offers/${offer.id}`).length).toBeGreaterThan(reads);
  reply(`POST /v1/offers/${offer.id}/decline`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("offer-decline");
  await press("offer-decline-confirm");
  expect(screen.getByText(tb("manage.rateLimitedBody"))).toBeTruthy();
});

test("an answer naming another request is no answer", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  const elsewhere = () =>
    Promise.resolve(
      json(200, {
        items: [{ ...offer, intent_id: "int_other", server_time: world.intentTime }],
        server_time: world.intentTime,
      }),
    );
  reply(`GET /v1/intents/${intent.id}/matches`, elsewhere, elsewhere, elsewhere, elsewhere);
  await open(`/recherches/${intent.id}/offres`);
  expect(cards()).toEqual([]);
  expect(screen.queryByTestId("compare")).toBeNull();
});

test("back from an offer, the comparison is read again: a revision read there shows on its card (T27)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offres`);
  expect(text(`compare-total-${offer.id}`)).toBe(formatAmount(125_000));
  await press(`compare-open-${offer.id}`);
  Object.assign(offer, { version: 2, unit_price_xof: 120_000, total_xof: 120_000 });
  await fireEvent.press(screen.getByLabelText(tb("compare.backOffers")));
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
  expect(text(`compare-total-${offer.id}`)).toBe(formatAmount(120_000));
});

test("a new order shows once the server has answered it; offline, the cards and the order shown stay (FQ61)", async () => {
  signIn();
  const intent = published({ offers_received: 2, max_total_xof: 200_000 });
  const dear = theirOffer(intent, { total_xof: 140_000 });
  const cheap = theirOffer(intent, { total_xof: 120_000 });
  await open(`/recherches/${intent.id}/offres`);
  expect(cards()).toEqual([dear.id, cheap.id].map((id) => `compare-card-${id}`));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("compare-sort");
  await press("compare-sort-total");
  // Not read: the same cards in the same order, under the offline panel, the order still « Ordre d’arrivée ».
  expect(cards()).toEqual([dear.id, cheap.id].map((id) => `compare-card-${id}`));
  expect(screen.getByTestId("compare-stale")).toBeTruthy();
  expect(screen.getByText(tb("compare.sorts.received"))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(cards()).toEqual([cheap.id, dear.id].map((id) => `compare-card-${id}`));
  expect(screen.getByText(tb("compare.sorts.total"))).toBeTruthy();
});

test("the comparison of a request that isn't there says so, as for one that isn't the buyer's (T7)", async () => {
  signIn();
  await open("/recherches/int_nobody/offres");
  expect(screen.getByTestId("compare-request-gone")).toBeTruthy();
  expect(screen.queryByTestId("compare-gone")).toBeNull();
});

test("decline: a double tap sends once; offline, nothing is sent", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offres`);
  await press(`compare-open-${offer.id}`);
  await press("offer-decline");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("offer-decline-confirm"));
  await settle();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  // Two presses before the screen has drawn the first one's wait.
  const confirm = screen.getByTestId("offer-decline-confirm");
  await act(async () => {
    void fireEvent.press(confirm);
    void fireEvent.press(confirm);
    await Promise.resolve();
  });
  await settle();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(1);
  // Back on the comparison, its card reads declined.
  await fireEvent.press(screen.getByLabelText(tb("compare.backOffers")));
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
  expect(words(`compare-card-${offer.id}-state`)).toBe(badge("compare.badges.declined"));
});

test("a decline refused for a newer version reads the offer again and shows what changed (F33, T54)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-decline");
  // The shop revised it meanwhile.
  Object.assign(offer, {
    version: 2,
    unit_price_xof: 120_000,
    total_xof: 120_000,
    revised_at: "2026-12-09T07:59:00.000Z",
    previous: {
      version: 1,
      product: offer.product,
      unit_price_xof: 125_000,
      fees: [],
      total_xof: 125_000,
      valid_until: offer.valid_until,
      warranty_months: 6,
    },
  });
  await press("offer-decline-confirm");
  expect(screen.getByText(tb("compare.declineChanged"))).toBeTruthy();
  expect(screen.getByTestId("offer-revised")).toBeTruthy();
  expect(text("offer-after")).toBe(formatAmount(120_000));
  expect(sent("POST", `/v1/offers/${offer.id}/decline`).map((one) => one.ifMatch)).toEqual(['"1"']);
});

test("each decline after a refusal on its merits has a new key; after a wait, the same one (T54)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  reply(
    `POST /v1/offers/${offer.id}/decline`,
    refusal(409, "STATE_CONFLICT"),
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }),
  );
  await press("offer-decline");
  await press("offer-decline-confirm");
  // Refused on its merits, the question closed; asked again.
  await press("offer-decline");
  await press("offer-decline-confirm");
  // Too many tries: the question stays, and its next try is the same command.
  expect(screen.getByText(tb("manage.rateLimitedBody"))).toBeTruthy();
  await press("offer-decline-confirm");
  const keysSent = sent("POST", `/v1/offers/${offer.id}/decline`).map((one) => one.key);
  expect(keysSent).toHaveLength(3);
  expect(keysSent[1]).not.toBe(keysSent[0]);
  expect(keysSent[2]).toBe(keysSent[1]);
  expect(screen.getByText(tb("compare.declinedBody"))).toBeTruthy();
});

test("the shop's photo of the item is said as such; with none, a screen reader hears that there is none (T71)", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  const shown = theirOffer(intent);
  const none = theirOffer(intent, { photos: [] });
  await open(`/recherches/${intent.id}/offre?offre=${shown.id}`);
  expect(screen.getByLabelText(tb("compare.itemPhotoSpoken"))).toBeTruthy();
  expect(screen.queryByLabelText(tb("compare.itemPhotoNoneSpoken"))).toBeNull();
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=${none.id}`);
  expect(screen.getByLabelText(tb("compare.itemPhotoNoneSpoken"))).toBeTruthy();
  expect(screen.queryByLabelText(tb("compare.itemPhotoSpoken"))).toBeNull();
});

test("a request Mon Bro removed still opens its offers, each read suspended (FQ74)", async () => {
  signIn();
  const intent = published({ state: "removed", offers_received: 1 });
  const offer = theirOffer(intent, { state: "suspended" });
  await open(`/recherches/${intent.id}`);
  await press("request-compare");
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
  expect(screen.queryByTestId("private-budget")).toBeNull();
  expect(words(`compare-card-${offer.id}-state`)).toBe(badge("compare.badges.suspended"));
});
