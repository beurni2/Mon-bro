// Slice 7b (docs/plans/stage-2-app-reservations.md): the buyer's reservations, over Expo Router's
// testing library and the fake API in tests/fake-api.ts:
// - Moi's « Mes réservations » opens the list: À retirer apart from the history (ux §15), each card
//   with its state, the product, the branch, the quantity; to collect, what the counter collects and
//   « Avant le … »; and the reference; one reserved past its deadline by the server's time reads in
//   the history as expired (T1); a card opens « Ma réservation »,
//   where a cancellation reads the list again;
// - the list is kept on the phone by its cards' fields alone (T9, T13) and read offline with the time
//   of its last refresh (T52); nothing kept, or a read that failed, says so with « Réessayer »;
// - Accueil puts a pickup due today first (B04 / Retrait du jour; ux §05): not one due another day,
//   held by a case or lapsed; none for a guest, and Home stands on its own when the list can't be read.
import { spokenAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  ben,
  installFakeApi,
  json,
  pressBack,
  published,
  removeFakeApi,
  reply,
  reservation,
  RESERVATION_SENTINELS,
  sent,
  session,
  theirOffer,
  WEND_PISSY,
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
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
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
  // The room kept after a last word (src/ui/Txt.tsx `Room`) isn't one of its words.
  return [children]
    .flat()
    .filter((one) => typeof one === "string")
    .join("");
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
/** The reservations' cards, in the order the screen draws them. */
const cardOrder = () => drawn().filter((id) => /^reservation-card-[^-]+$/u.test(id));

/** Today, 9 December, at 14 h in branch time: a pickup due today (the server's time is 08:00). */
const TODAY_14H = "2026-12-09T14:00:00.000Z";
const TITLE = "Hisense 43″ Smart TV Wi-Fi";

/** One of Ben's reservations at Wend Électronique · Pissy, of an offer on a request of his. */
function reserved(more: Parameters<typeof reservation>[1] = {}) {
  const intent = published({ offers_received: 1, state: "reserved" });
  const offer = theirOffer(intent, { state: "reserved" });
  return reservation(offer, more);
}

test("Moi's Mes réservations lists À retirer apart from the history; each card says what F38 draws", async () => {
  signIn();
  const due = reserved({ deadline: TODAY_14H });
  const cancelled = reserved({
    state: "cancelled",
    created_at: "2026-12-08T10:00:00.000Z",
    ended_at: "2026-12-08T11:16:00.000Z",
  });
  // Its deadline passed before the answer's time: the server reads it expired (T1).
  const lapsed = reserved({ deadline: "2026-12-09T07:00:00.000Z", created_at: "2026-12-08T07:00:00.000Z" });
  await open("/moi");
  await press("me-reservations");
  expect(screen).toHavePathname("/moi/reservations");
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  expect(sent("GET", "/v1/me/reservations")[0]?.query).toBe("?limit=100");
  expect(text("my-reservations-due-title")).toBe(tb("reserve.toCollect"));
  expect(text("my-reservations-history-title")).toBe(tb("reserve.history"));

  // À retirer: the card to collect, as F38 draws it, with « Neuf · quantité 1 » and « Pas de photo » for
  // a variant with no approved one (FQ56), now that the list carries the product. Its state is the
  // heading's: no badge says it again, seen or heard.
  expect(screen.queryByTestId(`reservation-card-${due.id}-state`)).toBeNull();
  expect(text(`reservation-card-${due.id}-line`)).toBe("Neuf · quantité 1");
  // Silent for a screen reader: the card's words name the product already.
  expect(screen.queryAllByTestId("find-photo-var_hisense_43")).toHaveLength(0);
  expect(screen.getAllByTestId("find-photo-var_hisense_43", { includeHiddenElements: true })).toHaveLength(3);
  expect(screen.getAllByText(TITLE).length).toBeGreaterThan(0);
  expect(screen.getAllByText(`${WEND_PISSY.name} · ${WEND_PISSY.zone.name}`).length).toBeGreaterThan(0);
  expect(screen.getByTestId(`reservation-card-${due.id}-pay`)).toHaveTextContent(/125 000 F CFA/u);
  // The card's words are heard once, as one, the amount in words (T48).
  const words = String(screen.getByTestId(`reservation-card-${due.id}-open`).props.accessibilityLabel);
  expect(words).toContain(tb("reserve.dueSpoken", { amount: spokenAmount(125_000) }));
  expect(words).toContain(TITLE);
  expect(screen.getByTestId(`reservation-card-${due.id}-pay`).props.accessible).toBeUndefined();
  expect(text(`reservation-card-${due.id}-deadline`)).toBe(
    tb("reserve.before", { date: "9\u00A0décembre à 14\u00A0h" }),
  );
  // Its reference is on its own page, for the counter (ADR-067).
  expect(screen.queryByText(new RegExp(due.reference.slice(0, 4), "u"))).toBeNull();

  // The history: each says when it ended, the one that lapsed at its deadline; neither says what the
  // counter collects.
  expect(badge(`reservation-card-${lapsed.id}-state`)).toBe(tb("reserve.badges.expired"));
  expect(badge(`reservation-card-${cancelled.id}-state`)).toBe(tb("reserve.badges.cancelled"));
  expect(screen.queryByTestId(`reservation-card-${lapsed.id}-pay`)).toBeNull();
  expect(screen.queryByTestId(`reservation-card-${cancelled.id}-deadline`)).toBeNull();
  expect(text(`reservation-card-${lapsed.id}-ended`)).toBe(
    tb("reserve.endedAt", { date: "9\u00A0décembre à 7\u00A0h" }),
  );
  expect(text(`reservation-card-${cancelled.id}-ended`)).toBe(
    tb("reserve.endedAt", { date: "8\u00A0décembre à 11:16" }),
  );
  // In the server's order: À retirer, then the history, the last ended first, whichever was made
  // first (the one past its deadline already there, read expired by the server).
  expect(cardOrder()).toEqual([
    `reservation-card-${due.id}`,
    `reservation-card-${lapsed.id}`,
    `reservation-card-${cancelled.id}`,
  ]);
});

test("Android's Back on another page leaves the question of the page behind as it is", async () => {
  signIn();
  const due = reserved();
  await open(`/reservations/${due.id}`);
  await press("reservation-cancel");
  expect(screen.getByTestId("reservation-cancel-confirm")).toBeTruthy();
  await act(() => {
    void testRouter.navigate("/moi/reservations");
  });
  await settle();
  // Back is the page in view's own: it leaves that page, then its tabs.
  await pressBack();
  await settle();
  expect(screen).toHavePathname("/accueil");
  await pressBack();
  await settle();
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  expect(screen.getByTestId("reservation-cancel-confirm")).toBeTruthy();
  // The question in view again: Back closes it, and the page stays.
  await pressBack();
  await settle();
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  expect(screen.queryByTestId("reservation-cancel-confirm")).toBeNull();
  expect(sent("POST", `/v1/reservations/${due.id}/cancellation`)).toHaveLength(0);
});

test("a card to collect opens « Ma réservation »; cancelled there, the list reads it in the history", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/reservations/${due.id}`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  const reads = sent("GET", "/v1/me/reservations").length;
  await press("reservation-cancel");
  await press("reservation-cancel-confirm");
  expect(sent("POST", `/v1/reservations/${due.id}/cancellation`)).toHaveLength(1);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  expect(sent("GET", "/v1/me/reservations").length).toBeGreaterThan(reads);
  expect(badge(`reservation-card-${due.id}-state`)).toBe(tb("reserve.badges.cancelled"));
  expect(text(`reservation-card-${due.id}-ended`)).toBe(tb("reserve.endedAt", { date: "9\u00A0décembre à 8\u00A0h" }));
  expect(screen.getByTestId("my-reservations-none-due")).toBeTruthy();
});

test("a reservation whose deadline passes while the list is shown moves to the history at that instant", async () => {
  signIn();
  const lapsing = reserved({ deadline: "2026-12-09T08:00:10.000Z" });
  reserved({ state: "cancelled", created_at: "2026-12-09T07:30:00.000Z" });
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${lapsing.id}-pay`)).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9_000);
  });
  expect(screen.getByTestId(`reservation-card-${lapsing.id}-pay`)).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(badge(`reservation-card-${lapsing.id}-state`)).toBe(tb("reserve.badges.expired"));
  // It ended at its deadline: nothing was read since.
  expect(text(`reservation-card-${lapsing.id}-ended`)).toBe(
    tb("reserve.endedAt", { date: "9\u00A0décembre à 8\u00A0h" }),
  );
  expect(screen.queryByTestId(`reservation-card-${lapsing.id}-pay`)).toBeNull();
  expect(screen.getByTestId("my-reservations-none-due")).toBeTruthy();
  expect(cardOrder()).toEqual([`reservation-card-${lapsing.id}`, "reservation-card-res_2"]);
});

test("a reservation held by a case stays to collect, says so, and names no deadline (spec §14, §17)", async () => {
  signIn();
  // Its deadline passed, but a case holds it: it waits for the case's decision.
  const held = reserved({ deadline: "2026-12-09T07:00:00.000Z", on_hold: true });
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${held.id}-held`)).toBeTruthy();
  expect(text("my-reservations-due-title")).toBe(tb("reserve.toCollect"));
  expect(screen.getByTestId(`reservation-card-${held.id}-pay`)).toBeTruthy();
  expect(screen.queryByTestId(`reservation-card-${held.id}-deadline`)).toBeNull();
  expect(screen.queryByTestId("my-reservations-history-title")).toBeNull();
});

test("shown again once its copy is older than half a minute, the list is read again", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-ready")).toBeTruthy();
  const reads = sent("GET", "/v1/me/reservations").length;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("my-reservations")).toBeTruthy();
  expect(sent("GET", "/v1/me/reservations").length).toBe(reads + 1);
});

test("« Ma réservation » reading a reservation otherwise than the list kept it has the list read again", async () => {
  signIn();
  const due = reserved({ deadline: TODAY_14H });
  await open("/accueil");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  // Handed over at the counter since the list was read.
  due.state = "collected";
  await press(`reservation-card-${due.id}-open`);
  expect(await screen.findByTestId("reservation-collected")).toBeTruthy();
  await settle();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(screen.queryByTestId("home-pickups")).toBeNull();
});

test("none yet: one card says so, with no empty history under it", async () => {
  signIn();
  await open("/moi/reservations");
  expect(await screen.findByTestId("my-reservations-none-due")).toBeTruthy();
  expect(screen.getByText(tb("reserve.noneToCollect"))).toBeTruthy();
  expect(screen.getByText(tb("reserve.noneToCollectBody"))).toBeTruthy();
  expect(screen.queryByTestId("my-reservations-due-title")).toBeNull();
  expect(screen.queryByTestId("my-reservations-history-title")).toBeNull();
});

test("the list is kept on the phone by its cards' fields alone, and read offline with its last refresh", async () => {
  signIn();
  const due = reserved();
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  const kept = persisted();
  expect(kept).toContain(due.reference);
  expect(kept).toContain(TITLE);
  // The purchase the list planted, the request, the offer and the pickup place never reach the phone.
  expect(kept).not.toContain(RESERVATION_SENTINELS.purchase);
  expect(kept).not.toContain(due.intent_id);
  expect(kept).not.toContain(due.offer_id);
  expect(kept).not.toContain("stock_exception");
  // The product: its condition and its variant's id and title; nothing else of the variant's card.
  expect(kept).toContain('"condition":"new"');
  expect(kept).toContain("var_hisense_43");
  for (const field of ['"pack"', '"generic"', '"model"', '"brand"', '"on_card"', '"catalog_version"', '"alternative"'])
    expect(kept).not.toContain(field);

  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(await screen.findByTestId("my-reservations-stale")).toBeTruthy();
  expect(screen.getByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  const before = sent("GET", "/v1/me/reservations").length;
  // « Réessayer » reads now, whatever the phone says of its connection.
  await press("my-reservations-retry");
  expect(sent("GET", "/v1/me/reservations").length).toBe(before + 1);
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("a reserved variant's approved photo shows on its card, unlabelled, and only its public derivatives are kept (ADR-046)", async () => {
  signIn();
  const due = reserved();
  const product = due.product as { variant: Record<string, unknown> };
  // The api lane's PR #184: the list's product is the reservation's, with the variant's approved image.
  due.product = {
    ...product,
    variant: {
      ...product.variant,
      image: {
        id: "img_hisense_kept",
        kind: "exact",
        alt_text: "Téléviseur Hisense noir, de face",
        sizes: [160, 320, 640, 1200].map((width) => ({
          width,
          url: `https://storage.example/catalog/hisense/${String(width)}.webp`,
        })),
      },
    },
  };
  await open("/moi/reservations");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  // Nothing is said of it, for it's the product itself (ADR-091): the title names it.
  const hidden = { includeHiddenElements: true };
  const card = () => within(screen.getByTestId(`reservation-card-${due.id}`));
  const image = card().getByLabelText(`Téléviseur Hisense noir, de face. ${tb("find.photoHeard.exact")}`, hidden);
  expect((image.props.source as { uri: string }).uri).toMatch(/^https:\/\/storage\.example\/catalog\/hisense\//u);
  expect(card().queryByText(tb("find.photoNone"), hidden)).toBeNull();
  const kept = persisted();
  expect(kept).toMatch(/https:\/\/storage\.example\/catalog\/hisense\/\d+\.webp/u);
  expect(kept).toContain("Téléviseur Hisense noir, de face");
  // The image's id isn't part of what the card draws.
  expect(kept).not.toContain("img_hisense_kept");

  // Offline from the copy kept it can't load, and it says so at once, never empty (online it's asked for
  // again first: tests/product-photos.test.tsx).
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent(image, "error");
  expect(card().getByText(tb("find.photoFailed"), hidden)).toBeTruthy();
  expect(card().queryByText(tb("find.photoNone"), hidden)).toBeNull();
  expect(card().queryByText(/exacte|représentative/u, hidden)).toBeNull();
});

test("a photo of a product like the one reserved says so on its card, to the eye and to a screen reader (T71)", async () => {
  signIn();
  const due = reserved();
  const product = due.product as { variant: Record<string, unknown> };
  const image = {
    id: "img_like",
    kind: "representative",
    alt_text: "Un téléviseur noir, de face",
    sizes: [160, 320, 640, 1200].map((width) => ({ width, url: `https://storage.example/like/${String(width)}.webp` })),
  };
  due.product = { ...product, variant: { ...product.variant, image } };
  await open("/moi/reservations");
  const card = await screen.findByTestId(`reservation-card-${due.id}-open`);
  expect(within(card).getByText(tb("find.photoLike"), { includeHiddenElements: true })).toBeTruthy();
  expect(String(card.props.accessibilityLabel)).toContain(
    `Un téléviseur noir, de face. ${tb("find.photoHeard.representative")}`,
  );
});

test("offline with nothing kept, the list says so; a read that failed says so, and Réessayer reads it again", async () => {
  signIn();
  reserved();
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  // The first read and its two retries.
  reply("GET /v1/me/reservations", failing(), failing(), failing());
  await open("/moi/reservations");
  expect(await screen.findByTestId("my-reservations-loading")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("my-reservations-failed")).toBeTruthy();
  expect(screen.getByText(tb("reserve.listFailedBody"))).toBeTruthy();
  await press("my-reservations-retry");
  expect(await screen.findByTestId("reservation-card-res_1")).toBeTruthy();
});

test("offline before the first read: the panel says to check the connection", async () => {
  signIn();
  reserved();
  await open("/moi");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await act(() => {
    void testRouter.push("/moi/reservations");
  });
  await settle();
  expect(await screen.findByTestId("my-reservations-failed")).toBeTruthy();
  expect(screen.getByText(tb("reserve.failedBody"))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("a guest reaching Mes réservations goes to Moi, and Moi offers none", async () => {
  await open("/moi/reservations");
  expect(screen).toHavePathname("/moi");
  expect(screen.queryByTestId("me-reservations")).toBeNull();
  expect(sent("GET", "/v1/me/reservations")).toHaveLength(0);
});

test("Accueil puts a pickup due today first, as F01 draws it, and it opens « Ma réservation »", async () => {
  signIn();
  const due = reserved({ deadline: TODAY_14H });
  await open("/accueil");
  expect(await screen.findByTestId("home-pickups")).toBeTruthy();
  expect(screen.getByText(tb("home.pickupTitle"))).toBeTruthy();
  expect(screen.getByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  expect(text(`reservation-card-${due.id}-deadline`)).toBe(
    tb("reserve.before", { date: "9\u00A0décembre à 14\u00A0h" }),
  );
  // Its heading says what it is: no badge says it again.
  expect(screen.queryByTestId(`reservation-card-${due.id}-state`)).toBeNull();
  // Ahead of discovery (ux §05): before Trouve-moi ça.
  expect(drawn().indexOf("home-pickups")).toBeGreaterThanOrEqual(0);
  expect(drawn().indexOf("home-pickups")).toBeLessThan(drawn().indexOf("home-find"));
  await press(`reservation-card-${due.id}-open`);
  expect(screen).toHavePathname(`/reservations/${due.id}`);
});

test("a reservation made today shows on Accueil once made, and offline from the copy kept (T52)", async () => {
  signIn();
  world.holdUntil = TODAY_14H;
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open("/accueil");
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(screen.queryByTestId("home-pickups")).toBeNull();
  await act(() => {
    void testRouter.push(`/reserver?demande=${intent.id}&offre=${offer.id}&version=1&total=125000`);
  });
  await settle();
  await press("reserve-confirm");
  expect(screen).toHavePathname("/reservations/res_1");
  await act(() => {
    void testRouter.navigate("/accueil");
  });
  await settle();
  expect(await screen.findByTestId("home-pickups")).toBeTruthy();
  expect(screen.getByTestId("reservation-card-res_1")).toBeTruthy();
  // What a launch without a connection restores: the list's card fields.
  expect(persisted()).toContain(world.reservations[0]?.reference ?? "?");

  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(await screen.findByTestId("home-stale")).toBeTruthy();
  expect(screen.getByTestId("reservation-card-res_1")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("two due today: Tes retraits du jour, the nearest deadline first", async () => {
  signIn();
  const later = reserved({ deadline: "2026-12-09T17:00:00.000Z" });
  const sooner = reserved({ deadline: "2026-12-09T11:00:00.000Z" });
  await open("/accueil");
  expect(await screen.findByText(tb("home.pickupsTitle"))).toBeTruthy();
  expect(cardOrder()).toEqual([`reservation-card-${sooner.id}`, `reservation-card-${later.id}`]);
});

test.each([
  ["due tomorrow", { deadline: "2026-12-10T08:00:00.000Z" }],
  ["held by a case", { deadline: TODAY_14H, on_hold: true }],
  ["past its deadline by the server's time", { deadline: "2026-12-09T07:59:00.000Z" }],
  ["cancelled", { deadline: TODAY_14H, state: "cancelled" }],
])("Accueil shows no pickup for a reservation %s", async (_label, more) => {
  signIn();
  reserved(more);
  await open("/accueil");
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("GET", "/v1/me/reservations")).toHaveLength(1);
  expect(screen.queryByTestId("home-pickups")).toBeNull();
});

test("the deadline passes while Accueil is shown: the pickup leaves at that instant", async () => {
  signIn();
  const due = reserved({ deadline: "2026-12-09T08:00:10.000Z" });
  await open("/accueil");
  expect(await screen.findByTestId(`reservation-card-${due.id}`)).toBeTruthy();
  // The server's time moves on by the phone's clock, to the deadline itself (T1).
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9_000);
  });
  expect(screen.getByTestId("home-pickups")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(screen.queryByTestId("home-pickups")).toBeNull();
});

test("a guest's Accueil reads no reservation; a list that can't be read leaves Home as it is", async () => {
  await open("/accueil");
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("GET", "/v1/me/reservations")).toHaveLength(0);
  queryClient.clear();

  signIn();
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  reply("GET /v1/me/reservations", failing(), failing(), failing());
  await open("/accueil");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(screen.getByTestId("home-find")).toBeTruthy();
  expect(screen.queryByTestId("home-pickups")).toBeNull();
});
