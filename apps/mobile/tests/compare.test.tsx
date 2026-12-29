// B09 · the buyer's comparison and one offer (docs/plans/stage-2-app-offers.md, part 6b), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - B08's "Comparer les offres" opens the request's offers in receipt order by default (FQ61), every
//   card the same fields in the same order (T73); from three offers, each sort asks the server and
//   keeps its order (T28);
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
//   about another request is no answer;
// - as handoff 4's part 3 draws them (slice 8.3b): the order on its button and « Trier les offres » in
//   a sheet (F25), offline over the last answer each offer held (F26), the
//   decline asked in a sheet (F27), a declined offer's total as it was (F28), and the way back to the
//   request from an offer not there (F29).
import { formatAmount, formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, type BuyerKey } from "../src/copy/index.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import { keepShortWords } from "../src/ui/Card.tsx";
import {
  app,
  AWA_GOUNGHIN,
  ben,
  HISENSE,
  installFakeApi,
  json,
  OFFER_SENTINEL,
  pressBack,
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

const held = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled ?? false;

const text = (testID: string) => {
  const children: unknown = screen.getByTestId(testID).props.children;
  // Its words alone: a large amount ends with the room an Android phone needs (src/ui/Txt.tsx).
  return (Array.isArray(children) ? children : [children]).filter((one) => typeof one !== "object").join("");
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

/** The testID of what the last focus event went to: the element a sheet gave the focus back to. */
const focusedOn = (focus: jest.SpiedFunction<typeof AccessibilityInfo.sendAccessibilityEvent>) => {
  const [target, event] = focus.mock.calls.at(-1) ?? [];
  return event === "focus" ? (target as { props?: { testID?: string } } | undefined)?.props?.testID : undefined;
};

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
  expect(text("private-budget-amount")).toBe(tb("publish.yours", { amount: formatAmount(150_000) }));
  expect(text("compare-line")).toBe(tb("compare.line", { title: intent.product.title, count: "1" }));
  expect(screen.queryByText(OFFER_SENTINEL)).toBeNull();
  // Two offers show together: no order to choose.
  expect(screen.queryByTestId("compare-sort")).toBeNull();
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

test("the request itself ends while its offers are open: its budget goes from the page at its last instant, by the server's time (T1)", async () => {
  signIn();
  const intent = published({ offers_received: 1, expires_at: "2026-12-09T08:00:20.000Z" });
  theirOffer(intent);
  await open(`/recherches/${intent.id}/offres`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(19_000);
  });
  expect(screen.getByTestId("private-budget")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(screen.queryByTestId("private-budget")).toBeNull();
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
  expect(text("compare-older-1")).toBe(tb("compare.older", { count: "1" }));
  expect(words(`compare-card-${waiting.id}-state`)).toBe(badge("compare.badges.to_reconfirm"));
  // The offer's own page says what it waits for, once.
  await press(`compare-open-${waiting.id}`);
  expect(screen.getByText(tb("compare.reconfirmBody"))).toBeTruthy();
  expect(screen.queryByTestId("offer-reserve")).toBeNull();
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
      variant: { ...TCL },
      catalog_version: 1,
      condition: "new",
      alternative: true,
    },
  });
  await open(`/recherches/${intent.id}/offres`);
  expect(words(`compare-card-${offer.id}-alternative`)).toBe(badge("compare.badges.alternative"));
  expect(text(`compare-product-${offer.id}`)).toContain(TCL.title);
  await press(`compare-open-${offer.id}`);
  expect(
    screen.getByText(tb("compare.alternativeBody", { offered: TCL.title, requested: intent.product.title })),
  ).toBeTruthy();
  expect(screen.getByText(tb("compare.badges.alternative"))).toBeTruthy();
  expect(screen.queryAllByText(new RegExp(intent.product.title))).toHaveLength(1);
});

test("the product's photo: once over offers for the same one, on each card when they differ, nowhere without one (ADR-088, T73)", async () => {
  signIn();
  const image = {
    id: "img_hisense",
    kind: "exact",
    alt_text: "Hisense, de face",
    sizes: [{ width: 480, url: "https://photos.monbro.test/hisense-480.jpg" }],
  };
  const pictured = { variant: { ...HISENSE, image }, catalog_version: 1, condition: "new", alternative: false };
  const photos = () =>
    screen
      .queryAllByTestId(/^find-photo-[^.]*(?<!-image)$/u, { includeHiddenElements: true })
      .map((one) => String(one.props.testID).slice(11));
  const page = (intent: { id: string }) => `/recherches/${intent.id}/offres`;

  const model = { kind: "variant" as const, entry_id: HISENSE.id, version: 1, title: HISENSE.title, archived: false };
  const same = published({ offers_received: 2, product: model });
  theirOffer(same, { product: pictured });
  theirOffer(same, { branch: AWA_GOUNGHIN, product: pictured });
  await open(page(same));
  expect(cards()).toHaveLength(2);
  expect(photos()).toEqual([HISENSE.id]);
  await screen.unmount();

  const mixed = published({ offers_received: 2, accepts_alternatives: true });
  const asked = theirOffer(mixed, { product: pictured });
  theirOffer(mixed, {
    branch: AWA_GOUNGHIN,
    product: { variant: { ...TCL }, catalog_version: 1, condition: "new", alternative: true },
  });
  await open(page(mixed));
  expect(photos().sort()).toEqual([HISENSE.id, TCL.id].sort());
  // A card is heard as one, in the order it's read, its photo last.
  const heard = String(screen.getByTestId(`compare-open-${asked.id}`).props.accessibilityLabel);
  const order = [HISENSE.title, "Total pour", image.alt_text].map((words) => heard.indexOf(words));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order).not.toContain(-1);
  // On the offer's page the product's photo leads, and opens large as on any product's page: it says it's the
  // product's, never the shop's own (T71).
  await press(`compare-open-${asked.id}`);
  await press(`find-photo-${HISENSE.id}`);
  const sheet = within(screen.getByTestId(`find-photo-${HISENSE.id}-whole`));
  expect(sheet.getByRole("header")).toHaveTextContent("Photo du produit");
  expect(sheet.getByText("exacte", { includeHiddenElements: true })).toBeTruthy();
  await press(`find-photo-${HISENSE.id}-whole-close`);
  await screen.unmount();

  // Neither over them nor on a card that names its product: « Pas de photo » on each would say nothing.
  const none = published({ offers_received: 1 });
  theirOffer(none);
  await open(page(none));
  expect(photos()).toEqual([]);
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
  const intent = published({ offers_received: 3, max_total_xof: 200_000 });
  const dear = theirOffer(intent, { total_xof: 140_000 });
  const cheap = theirOffer(intent, { total_xof: 120_000 });
  const middle = theirOffer(intent, { total_xof: 130_000 });
  await open(`/recherches/${intent.id}/offres`);
  expect(cards()).toEqual([dear.id, cheap.id, middle.id].map((id) => `compare-card-${id}`));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("compare-sort");
  await press("compare-sort-total");
  // Not read: the same cards in the same order, under the offline panel, the order still « Ordre d’arrivée ».
  expect(cards()).toEqual([dear.id, cheap.id, middle.id].map((id) => `compare-card-${id}`));
  expect(screen.getByTestId("compare-stale")).toBeTruthy();
  expect(screen.getByText(tb("compare.sorts.received"))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(cards()).toEqual([cheap.id, middle.id, dear.id].map((id) => `compare-card-${id}`));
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
  // Too many tries: the question stays, its next try held until the server's wait ends, counted down,
  // and the same command then.
  expect(screen.getByText(tb("manage.rateLimitedBody"))).toBeTruthy();
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(held("offer-decline-confirm")).toBe(true);
  await press("offer-decline-confirm");
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(2);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(12_000);
  });
  expect(screen.getByText(tooManyTitle(30))).toBeTruthy();
  // Closed and asked again meanwhile, the wait still holds it.
  await press("offer-decline-cancel");
  await press("offer-decline");
  expect(screen.getByText(tooManyTitle(29))).toBeTruthy();
  expect(held("offer-decline-confirm")).toBe(true);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.queryByTestId("offer-decline-notice")).toBeNull();
  await press("offer-decline-confirm");
  const keysSent = sent("POST", `/v1/offers/${offer.id}/decline`).map((one) => one.key);
  expect(keysSent).toHaveLength(3);
  expect(keysSent[1]).not.toBe(keysSent[0]);
  expect(keysSent[2]).toBe(keysSent[1]);
  expect(screen.getByText(tb("compare.declinedBody"))).toBeTruthy();
});

test("a decline nobody knows the end of stays so through too many tries (T54)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  reply(
    `POST /v1/offers/${offer.id}/decline`,
    new TypeError("Network request failed"),
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 5 }),
    refusal(429, "RATE_LIMITED"),
  );
  await press("offer-decline");
  await press("offer-decline-confirm");
  expect(screen.getByText(tb("manage.lostTitle"))).toBeTruthy();
  // Closed and asked again, it's still said.
  await press("offer-decline-cancel");
  await press("offer-decline");
  expect(screen.getByText(tb("manage.lostTitle"))).toBeTruthy();
  await press("offer-decline-retry");
  // The wait says nothing of « Rien n’a changé. »: the first try may have arrived.
  expect(screen.getByText(tooManyTitle(5))).toBeTruthy();
  expect(screen.getByText(tb("manage.lostBody"))).toBeTruthy();
  expect(screen.queryByText(tb("manage.rateLimitedBody"))).toBeNull();
  expect(held("offer-decline-retry")).toBe(true);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(screen.getByText(tb("manage.lostTitle"))).toBeTruthy();
  // No wait given: « Réessayer » stays the way on at once.
  await press("offer-decline-retry");
  expect(screen.getByText(tooManyTitle(null))).toBeTruthy();
  expect(screen.getByText(tb("manage.lostBody"))).toBeTruthy();
  await press("offer-decline-retry");
  const keysSent = sent("POST", `/v1/offers/${offer.id}/decline`).map((one) => one.key);
  expect(keysSent).toHaveLength(4);
  expect(new Set(keysSent).size).toBe(1);
  expect(screen.getByText(tb("compare.declinedBody"))).toBeTruthy();
});

test("a decline in doubt never declines a newer version the buyer hasn't checked (T27, T54)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  reply(
    `POST /v1/offers/${offer.id}/decline`,
    new TypeError("Network request failed"),
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 5 }),
  );
  await press("offer-decline");
  await press("offer-decline-confirm");
  await press("offer-decline-retry");
  await press("offer-decline-cancel");
  expect(screen.getByTestId("offer-decline-retry")).toBeTruthy();
  // The shop revises its offer, read again while the wait runs.
  Object.assign(offer, {
    version: 2,
    unit_price_xof: 100_000,
    total_xof: 100_000,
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
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: keys.theirOffer(offer.id) });
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("offer-revised")).toBeTruthy();
  // The offer revised can't have been declined: nothing in doubt is left to try again.
  expect(screen.queryByTestId("offer-decline-notice")).toBeNull();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(screen.queryByTestId("offer-decline-retry")).toBeNull();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(2);
});

test("from an offer not there, the top bar's back and Android's lead to the request, not to the offers (F29)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  // The top bar's back comes first on the screen, before the dock's own button.
  const topBack = async () => {
    const [first] = screen.getAllByLabelText(tb("compare.back"));
    if (!first) throw new Error("no back");
    await fireEvent.press(first);
  };
  for (const leave of [topBack, pressBack]) {
    await open(`/recherches/${intent.id}/offres`);
    await act(() => {
      void testRouter.push(`/recherches/${intent.id}/offre?offre=off_nobody`);
    });
    await settle();
    expect(screen.getByTestId("compare-gone")).toBeTruthy();
    expect(screen.queryByLabelText(tb("compare.backOffers"))).toBeNull();
    await leave();
    await settle();
    expect(screen).toHavePathname(`/recherches/${intent.id}`);
    await screen.unmount();
  }
});

test("the shop's photo of the item is said as such, apart from the catalog's; with none, one line says so (T71)", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  const shown = theirOffer(intent);
  const none = theirOffer(intent, { photos: [] });
  await open(`/recherches/${intent.id}/offre?offre=${shown.id}`);
  expect(screen.getByLabelText(tb("compare.itemPhotoSpoken"))).toBeTruthy();
  expect(screen.queryByText(tb("compare.itemPhotosNone"))).toBeNull();
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=${none.id}`);
  expect(screen.getByText(tb("compare.itemPhotosNone"))).toBeTruthy();
  expect(screen.queryByLabelText(tb("compare.itemPhotoSpoken"))).toBeNull();
  // The catalog has no photo of it either: no second « Pas de photo ».
  expect(screen.queryByTestId(`find-photo-${HISENSE.id}`)).toBeNull();
  await screen.unmount();
  // The catalog's photo keeps its own label, beside the product, apart from the shop's.
  const image = {
    id: "img_hisense",
    kind: "exact",
    alt_text: "Hisense, de face",
    sizes: [{ width: 480, url: "https://photos.monbro.test/hisense-480.jpg" }],
  };
  const pictured = theirOffer(intent, {
    product: { variant: { ...HISENSE, image }, catalog_version: 1, condition: "new", alternative: false },
  });
  await open(`/recherches/${intent.id}/offre?offre=${pictured.id}`);
  expect(screen.getByTestId(`find-photo-${HISENSE.id}`)).toBeTruthy();
  expect(
    screen.getByLabelText(tb("find.photoSpokenOf", { alt: image.alt_text, kind: tb("find.photoKind.exact") })),
  ).toBeTruthy();
  expect(screen.getByLabelText(tb("compare.itemPhotoSpoken"))).toBeTruthy();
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

test("the order shows on its button and opens « Trier les offres » in a sheet: one order, chosen at once; « Fermer » or Back leave it, focus back on the button (F25)", async () => {
  signIn();
  const intent = published({ offers_received: 3, max_total_xof: 200_000 });
  const dear = theirOffer(intent, { total_xof: 140_000 });
  const cheap = theirOffer(intent, { total_xof: 120_000 });
  const middle = theirOffer(intent, { total_xof: 130_000 });
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  await open(`/recherches/${intent.id}/offres`);
  const said = (order: "received" | "total") => `${tb("compare.sort")}, ${tb(`compare.sorts.${order}`)}`;
  expect(screen.getByTestId("compare-sort").props.accessibilityLabel).toBe(said("received"));
  expect(screen.getByText(tb("compare.sorts.received"))).toBeTruthy();
  expect(screen.queryByTestId("compare-sort-sheet")).toBeNull();
  const reads = () => sent("GET", `/v1/intents/${intent.id}/matches`).length;
  const before = reads();
  await press("compare-sort");
  expect(screen.getByTestId("compare-sort-sheet")).toBeTruthy();
  expect(screen.getByText(tb("compare.sort"))).toBeTruthy();
  expect(screen.getByTestId("compare-sort-received").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("compare-sort-total").props.accessibilityState).toMatchObject({ checked: false });
  // « Fermer »: the order stays, nothing is read, and the reader is back on the button.
  focus.mockClear();
  await press("compare-sort-close");
  expect(screen.queryByTestId("compare-sort-sheet")).toBeNull();
  expect(reads()).toBe(before);
  expect(focusedOn(focus)).toBe("compare-sort");
  // Android's Back closes it the same way.
  await press("compare-sort");
  await fireEvent(screen.getByTestId("compare-sort-sheet-window"), "requestClose");
  await settle();
  expect(screen.queryByTestId("compare-sort-sheet")).toBeNull();
  expect(reads()).toBe(before);
  // An order chosen closes it and asks the server; the button shows it.
  await press("compare-sort");
  await press("compare-sort-total");
  expect(screen.queryByTestId("compare-sort-sheet")).toBeNull();
  expect(sent("GET", `/v1/intents/${intent.id}/matches`).at(-1)?.query).toContain("sort=total");
  expect(cards()).toEqual([cheap.id, middle.id, dear.id].map((id) => `compare-card-${id}`));
  expect(screen.getByTestId("compare-sort").props.accessibilityLabel).toBe(said("total"));
});

test("offline over the last answer, the page says so once and each offer waits for a fresh read (F26)", async () => {
  signIn();
  const intent = published({ offers_received: 3, max_total_xof: 200_000 });
  const first = theirOffer(intent, { total_xof: 140_000 });
  const second = theirOffer(intent, { total_xof: 120_000 });
  const third = theirOffer(intent, { total_xof: 130_000 });
  await open(`/recherches/${intent.id}/offres`);
  const held = (id: string) =>
    (screen.getByTestId(`compare-open-${id}`).props.accessibilityState as { disabled?: boolean } | undefined)
      ?.disabled === true;
  expect(held(first.id)).toBe(false);
  await act(() => {
    onlineManager.setOnline(false);
  });
  // A read again, which waits for the connection: the last answer stays under the offline panel.
  await press("compare-sort");
  await press("compare-sort-total");
  expect(screen.getByTestId("compare-stale")).toBeTruthy();
  expect(screen.getByText(tb("compare.offlineBody"))).toBeTruthy();
  for (const one of [first, second, third]) expect(held(one.id)).toBe(true);
  await fireEvent.press(screen.getByTestId(`compare-open-${first.id}`));
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.queryByTestId("compare-stale")).toBeNull();
  expect(held(first.id)).toBe(false);
  // A screen reader hears which branch's offer it opens.
  expect(String(screen.getByTestId(`compare-open-${first.id}`).props.accessibilityLabel)).toMatch(
    new RegExp(`^${tb("compare.seeOf", { branch: "" })}.+`),
  );
});

test("the decline is asked in a sheet over the offer: « Garder cette offre » or Back keep it, focus back on « Décliner cette offre » (F27)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.queryByTestId("offer-decline-ask")).toBeNull();
  await press("offer-decline");
  expect(screen.getByTestId("offer-decline-ask")).toBeTruthy();
  expect(screen.getByText(tb("compare.declineTitle"))).toBeTruthy();
  // The question opens over the offer: its opener stays under it, for the focus to come back to.
  expect(screen.getByTestId("offer-decline")).toBeTruthy();
  focus.mockClear();
  await press("offer-decline-cancel");
  expect(screen.queryByTestId("offer-decline-ask")).toBeNull();
  expect(focusedOn(focus)).toBe("offer-decline");
  await press("offer-decline");
  await fireEvent(screen.getByTestId("offer-decline-ask-window"), "requestClose");
  await settle();
  expect(screen.queryByTestId("offer-decline-ask")).toBeNull();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(0);
  // While a try is out, Back leaves the sheet as it is.
  let answer: (value: Response) => void = () => undefined;
  reply(
    `POST /v1/offers/${offer.id}/decline`,
    () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
  );
  await press("offer-decline");
  await press("offer-decline-confirm");
  await fireEvent(screen.getByTestId("offer-decline-ask-window"), "requestClose");
  await settle();
  expect(screen.getByTestId("offer-decline-ask")).toBeTruthy();
  // No answer came: what became of the try shows in the sheet, once, with its « Réessayer », held
  // offline as « Décliner définitivement » is.
  await act(async () => {
    answer(Response.error());
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("offer-decline-ask")).toBeTruthy();
  expect(screen.getByTestId("offer-decline-notice")).toBeTruthy();
  expect(screen.getAllByText(tb("manage.lostTitle"))).toHaveLength(1);
  expect(held("offer-decline-retry")).toBe(false);
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(held("offer-decline-retry")).toBe(true);
  expect(held("offer-decline-confirm")).toBe(true);
  await fireEvent.press(screen.getByTestId("offer-decline-retry"));
  await settle();
  expect(sent("POST", `/v1/offers/${offer.id}/decline`)).toHaveLength(1);
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("a declined offer keeps its total as it was, and an offer not there leads back to its request (F28, F29)", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  const declined = theirOffer(intent, { state: "declined" });
  await open(`/recherches/${intent.id}/offre?offre=${declined.id}`);
  expect(screen.getByText(tb("compare.declinedBody"))).toBeTruthy();
  expect(screen.getByText(tb("compare.totalForOne"))).toBeTruthy();
  expect(screen.queryByText(tb("compare.oldTotalForOne"))).toBeNull();
  expect(screen.getByTestId("offer-request")).toBeTruthy();
  await screen.unmount();
  await open(`/recherches/${intent.id}/offre?offre=off_nobody`);
  expect(screen.getByTestId("compare-gone")).toBeTruthy();
  await press("offer-request");
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
});
