// B08 · Recherches and a request, and Home's way into Trouve-moi ça, as a buyer uses them
// (docs/plans/stage-2-app-requests.md, part 4c), over Expo Router's testing library and the fake API
// in tests/fake-api.ts:
// - the list under "En cours" and "Historique", each request with its status, offers and date; an
//   active one past its expiry by the server's time reads as expired (T1, T26);
// - a request's detail in each state, the budget for the buyer alone (T8); one removed by Mon Bro
//   gives no reason and the way to the help pages (FQ74); one not there, or not the buyer's, reads
//   as gone (T7); one open when the connection goes stays shown under "Hors connexion", with the
//   time of its answer (T52), and a read again that fails says so; one in front learns by itself what shops
//   did, said once, and reads expired at its last instant (T1, T52);
// - the list kept on the phone with its whitelisted fields alone, and read offline with the time of
//   its last refresh (T52);
// - a guest has none, and "Créer une recherche" opens Trouve-moi ça;
// - Home's search field and "Trouve-moi ça" open B05, or B06's kept draft (T66, FQ52).
import { formatAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { FOLLOW_MS } from "../src/plans/follow.ts";
import { saveDraft } from "../src/requests/draft.ts";
import {
  app,
  ben,
  checked,
  installFakeApi,
  json,
  pressBack,
  published,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  serverClockRuns,
  session,
  thread,
  TV_FAMILY,
  WEND_PISSY,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const TAG = "tag-ben";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}

const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const settle = () => wait(400);

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const text = (testID: string) => String(screen.getByTestId(testID).props.children);

test("Recherches lists requests under En cours and Historique; one past its expiry reads Expirée", async () => {
  signIn();
  published({ offers_received: 2 });
  published({ state: "reserved", offers_received: 1 });
  published({ state: "closed", updated_at: "2026-12-08T12:00:00.000Z" });
  // Still "active" on the server, but its week ended before the answer's time (T1, T26).
  published({ expires_at: "2026-12-09T07:00:00.000Z" });
  await open("/recherches");
  expect(await screen.findByTestId("searches")).toBeTruthy();
  expect(sent("GET", "/v1/me/intents")[0]?.query).toBe("?limit=100");
  expect(checked("searches-current")).toBe(true);
  expect(screen.getByTestId("mine-int_1")).toBeTruthy();
  expect(text("mine-int_1-offers")).toBe(tb("mine.offers", { count: "2" }));
  expect(text("mine-int_2-offers")).toBe(tb("mine.offersOne"));
  expect(screen.getByText(tb("mine.states.reserved"))).toBeTruthy();
  expect(screen.queryByTestId("mine-int_3")).toBeNull();
  expect(screen.queryByTestId("mine-int_4")).toBeNull();

  await fireEvent.press(screen.getByTestId("searches-history"));
  expect(checked("searches-history")).toBe(true);
  expect(screen.getByTestId("mine-int_3")).toBeTruthy();
  expect(screen.getByTestId("mine-int_4")).toBeTruthy();
  expect(screen.queryByTestId("mine-int_1")).toBeNull();
  expect(screen.getByText(tb("mine.states.closed"))).toBeTruthy();
  expect(screen.getByText(tb("mine.states.expired"))).toBeTruthy();

  // Opened: its detail, read afresh, says it expired; the budget isn't shown once it's over.
  await fireEvent.press(screen.getByTestId("mine-int_4"));
  await settle();
  expect(await screen.findByTestId("request-expired")).toBeTruthy();
  expect(screen.queryByTestId("private-budget")).toBeNull();
  expect(sent("GET", "/v1/intents/int_4")).toHaveLength(1);
  // Its back returns to the list, under the tab.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("searches")).toBeTruthy();
});

test("a request's detail: the budget for the buyer alone, and each state's card", async () => {
  signIn();
  published();
  published({ state: "reserved" });
  published({ state: "closed", updated_at: "2026-12-08T12:00:00.000Z", offers_received: 2 });
  published({ state: "fulfilled", offers_received: 1 });
  published({ state: "removed" });
  published({
    offers_received: 1,
    product: { kind: "family", entry_id: TV_FAMILY.id, version: 1, title: TV_FAMILY.title, archived: true },
  });

  await open("/recherches/int_1");
  expect(await screen.findByTestId("request")).toBeTruthy();
  // Its short reference is for support: B30 says it, this page doesn't (ADR-067).
  expect(screen.queryByText(/RCH2/u)).toBeNull();
  expect(text("request-line")).toBe(
    [tb("compose.allBrands"), tb("compose.conditions.new"), tb("mine.quantityLine", { count: "1" })].join(" · "),
  );
  expect(text("private-budget-amount")).toBe(tb("publish.yours", { amount: formatAmount(185_000) }));
  expect(screen.getByText(tb("mine.noAnswerBody", { count: "3" }))).toBeTruthy();
  expect(screen.getByTestId("request-expires")).toBeTruthy();
  expect(screen.getByTestId("request-zones")).toBeTruthy();

  const cards: [string, string][] = [
    ["int_2", "request-paused"],
    ["int_3", "request-closed"],
    ["int_4", "request-fulfilled"],
    ["int_5", "request-removed"],
    ["int_6", "request-offers"],
  ];
  for (const [id, card] of cards) {
    queryClient.clear();
    await open(`/recherches/${id}`);
    expect(await screen.findByTestId(card)).toBeTruthy();
    if (id !== "int_6") expect(screen.queryByTestId("private-budget")).toBeNull();
  }
  // Closed by the buyer: when, and what it received.
  queryClient.clear();
  await open("/recherches/int_3");
  expect(await screen.findByTestId("request-closed-at")).toBeTruthy();
  expect(screen.getByText(tb("mine.received", { count: "2" }))).toBeTruthy();
  // Its product archived since: said, and no new shop receives it.
  queryClient.clear();
  await open("/recherches/int_6");
  expect(await screen.findByTestId("request-archived")).toBeTruthy();
  // Removed by Mon Bro: no reason, and the way to the assistance, about that request (FQ74; B30).
  queryClient.clear();
  await open("/recherches/int_5");
  expect(screen.getByText(tb("mine.removedBody"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("request-help"));
  await settle();
  expect(screen).toHavePathnameWithParams("/assistance/nouveau?recherche=int_5");
});

test("a request in front learns by itself that a shop answered, or wrote, and says it once (T52)", async () => {
  signIn();
  serverClockRuns();
  const intent = published();
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await open(`/recherches/${intent.id}`);
  expect(screen.getByText(tb("mine.noAnswerBody", { count: "3" }))).toBeTruthy();
  expect(screen.queryByTestId("request-offers")).toBeNull();
  // Meanwhile a shop answers, and another writes.
  Object.assign(intent, { offers_received: 1 });
  thread(intent.id, WEND_PISSY, [{ author: "branch", body: "Je peux vous le garder jusqu’à demain." }]);
  await wait(FOLLOW_MS);
  expect(screen.getByTestId("request-offers")).toHaveTextContent(new RegExp(tb("mine.offersTitleOne"), "u"));
  expect(screen.getByTestId("request-conversations")).toHaveTextContent(new RegExp(WEND_PISSY.name, "u"));
  const said = () => say.mock.calls.filter(([words]) => words === tb("mine.offersTitleOne")).length;
  expect(said()).toBe(1);
  await wait(2 * FOLLOW_MS);
  expect(said()).toBe(1);
  // Under another page, it reads nothing.
  await act(() => {
    navigation.push("/moi/preferences");
  });
  await settle();
  const before = sent("GET", `/v1/intents/${intent.id}`).length;
  await wait(3 * FOLLOW_MS);
  expect(sent("GET", `/v1/intents/${intent.id}`)).toHaveLength(before);
});

test("an offer that leaves, its shop now above the budget, is never said as one that came (T8)", async () => {
  signIn();
  serverClockRuns();
  const intent = published({ offers_received: 2 });
  await open(`/recherches/${intent.id}`);
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  Object.assign(intent, { offers_received: 1 });
  await wait(FOLLOW_MS);
  expect(screen.getByTestId("request-offers")).toHaveTextContent(new RegExp(tb("mine.offersTitleOne"), "u"));
  expect(say).not.toHaveBeenCalled();
  Object.assign(intent, { offers_received: 2 });
  await wait(FOLLOW_MS);
  expect(say.mock.calls).toEqual([[tb("mine.offersTitle", { count: "2" })]]);
});

test("« Fermer ma recherche ? » open while the request is read again, then ends: the question stays, and its answer still goes, for the server to judge (T1, T54)", async () => {
  signIn();
  serverClockRuns();
  const intent = published({ expires_at: "2026-12-09T08:00:50.000Z" });
  await open(`/recherches/${intent.id}`);
  await fireEvent.press(screen.getByTestId("manage-close"));
  await settle();
  expect(screen.getByTestId("manage-confirm")).toBeTruthy();
  await wait(FOLLOW_MS);
  await wait(FOLLOW_MS);
  expect(screen.getByTestId("manage-confirm")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-confirm"));
  await settle();
  expect(sent("POST", `/v1/intents/${intent.id}/closure`)).toHaveLength(1);
  expect(screen.queryByTestId("manage-confirm")).toBeNull();
});

test("a request that's over is read again by nobody: its answer can't change without its buyer", async () => {
  signIn();
  serverClockRuns();
  const intent = published({ state: "closed", updated_at: "2026-12-08T12:00:00.000Z" });
  await open(`/recherches/${intent.id}`);
  const before = sent("GET", `/v1/intents/${intent.id}`).length;
  await wait(3 * FOLLOW_MS);
  expect(sent("GET", `/v1/intents/${intent.id}`)).toHaveLength(before);
  expect(sent("GET", `/v1/intents/${intent.id}/threads`)).toHaveLength(1);
});

test("a request open past its last instant reads expired at that instant, on its page and in the list, without a new read (T1)", async () => {
  signIn();
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  // The server's time is 08:00:00; the request ends 20 seconds later.
  const intent = published({ expires_at: "2026-12-09T08:00:20.000Z" });
  await open(`/recherches/${intent.id}`);
  const reads = sent("GET", `/v1/intents/${intent.id}`).length;
  await wait(19_000);
  expect(screen.getByTestId("private-budget")).toBeTruthy();
  expect(screen.queryByTestId("request-expired")).toBeNull();
  await wait(1_000);
  expect(screen.getByTestId("request-expired")).toBeTruthy();
  expect(screen.queryByTestId("private-budget")).toBeNull();
  expect(screen.queryByText(tb("mine.noAnswerBody", { count: "3" }))).toBeNull();
  expect(screen.getByTestId("manage-reopen")).toBeTruthy();
  expect(say.mock.calls.filter(([words]) => words === tb("mine.expiredTitle"))).toHaveLength(1);
  expect(sent("GET", `/v1/intents/${intent.id}`)).toHaveLength(reads);
  await screen.unmount();
  queryClient.clear();

  await open("/recherches");
  expect(screen.getByTestId("mine-int_1")).toBeTruthy();
  const lists = sent("GET", "/v1/me/intents").length;
  await wait(20_000);
  expect(screen.queryByTestId("mine-int_1")).toBeNull();
  await fireEvent.press(screen.getByTestId("searches-history"));
  expect(screen.getByTestId("mine-int_1")).toBeTruthy();
  expect(screen.getByText(tb("mine.states.expired"))).toBeTruthy();
  expect(sent("GET", "/v1/me/intents")).toHaveLength(lists);
});

test("a request not there, or not the buyer's, reads as gone; offline, it says so and reads again", async () => {
  signIn();
  await open("/recherches/int_9");
  expect(await screen.findByTestId("request-gone")).toBeTruthy();
  expect(screen.queryByTestId("request-retry")).toBeNull();

  queryClient.clear();
  published();
  // The read and its two retries couldn't leave the phone.
  const lost = () => new TypeError("Network request failed");
  reply("GET /v1/intents/int_1", lost(), lost(), lost());
  await open("/recherches/int_1");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("request-stopped")).toBeTruthy();
  expect(screen.getByText(tb("mine.offlineNone"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("request-retry"));
  await settle();
  expect(await screen.findByTestId("request-no-answer")).toBeTruthy();
});

test("a request open when the connection goes: shown from memory under Hors connexion, then a failed read says so", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  expect(await screen.findByTestId("request-no-answer")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(await screen.findByTestId("request-stale")).toBeTruthy();
  expect(screen.getByTestId("request-no-answer")).toBeTruthy();
  // "Réessayer" reads now, whatever the phone says; this read fails, and so does the read when the
  // connection comes back (with its two retries): the request stays shown, and the failure says so.
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  reply("GET /v1/intents/int_1", failing(), failing(), failing(), failing());
  await fireEvent.press(screen.getByTestId("request-retry"));
  await settle();
  expect(screen.getByTestId("request-stale")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("request-failed")).toBeTruthy();
  expect(screen.getByTestId("request-no-answer")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("request-retry"));
  await settle();
  expect(screen.queryByTestId("request-failed")).toBeNull();
  expect(screen.queryByTestId("request-stale")).toBeNull();
});

test("the list is kept on the phone by its whitelisted fields, and read offline with its last refresh", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  // A later contract's fields, or one a server should never send here, are never kept.
  reply(
    "GET /v1/me/intents",
    json(200, {
      items: [
        {
          id: intent.id,
          state: "active",
          title: intent.product.title,
          quantity: 1,
          offers_received: 1,
          expires_at: intent.expires_at,
          updated_at: intent.updated_at,
          max_total_xof: 999_777,
          description: "secret-sentinel-5e1d",
          // The request's short reference: Recherches' list doesn't show it, so it isn't kept (FQ48).
          reference: "Z8LF-5GUY",
        },
      ],
      server_time: SERVER_TIME,
    }),
  );
  await open("/recherches");
  expect(await screen.findByTestId("mine-int_1")).toBeTruthy();
  expect(persisted()).toContain(TV_FAMILY.title);
  expect(persisted()).not.toContain("999777");
  expect(persisted()).not.toContain("secret-sentinel-5e1d");
  expect(persisted()).not.toContain("Z8LF-5GUY");
  expect(persisted()).not.toContain("185000");

  expect(screen.getByTestId("searches-create")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(await screen.findByTestId("searches-stale")).toBeTruthy();
  expect(screen.getByTestId("mine-int_1")).toBeTruthy();
  // Offline, no new request (handoff 4's part 4 F04).
  expect(screen.queryByTestId("searches-create")).toBeNull();
  const before = sent("GET", "/v1/me/intents").length;
  // "Réessayer" reads now, whatever the phone says of its connection.
  await fireEvent.press(screen.getByTestId("searches-retry"));
  await settle();
  expect(sent("GET", "/v1/me/intents").length).toBe(before + 1);
});

test("a list that couldn't be read says so; Réessayer reads it again", async () => {
  signIn();
  published();
  const failing = () => json(500, { code: "INTERNAL", message: "x", request_id: "r" });
  // The first read and its two retries.
  reply("GET /v1/me/intents", failing(), failing(), failing());
  await open("/recherches");
  expect(await screen.findByTestId("searches-loading")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("searches-failed")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("searches-retry"));
  await settle();
  expect(await screen.findByTestId("mine-int_1")).toBeTruthy();
});

test("a guest has no requests: Aucune recherche, and Créer une recherche opens Trouve-moi ça", async () => {
  await open("/recherches");
  expect(await screen.findByTestId("searches-empty")).toBeTruthy();
  expect(sent("GET", "/v1/me/intents")).toEqual([]);
  await fireEvent.press(screen.getByTestId("searches-create"));
  await settle();
  expect(await screen.findByTestId("ask")).toBeTruthy();
});

test("a signed-in buyer with none: Aucune recherche with Créer une recherche", async () => {
  signIn();
  await open("/recherches");
  expect(await screen.findByTestId("searches-empty")).toBeTruthy();
  expect(screen.getByTestId("searches-create")).toBeTruthy();
  expect(screen.queryByTestId("searches-current")).toBeNull();
});

test("Home's search opens Que cherches-tu ?, its field ready to type in; a draft kept fills it", async () => {
  signIn();
  await open("/accueil");
  await screen.findByTestId("home-find");
  await settle();
  // Home reads only the account, the buyer's own reservations, for a pickup due today (ux §05), and, since
  // Stage 3's slice 4b, the first prices of the day in Mes zones (T53), whether a shop answered a price asked
  // for (slice 5), since Stage 4 the buyer's own payments still being checked (T53), and since Stage 6 the
  // running plans they take part in, then the others of Mes zones (B04 / Plan en cours), and the shops they
  // follow (B04 / Mes boutiques, ADR-100), and since Stage 7 whether a shop answered one of their Plans d'achat.
  const said = (calls: typeof world.calls) => calls.map((call) => `${call.method} ${call.path}`);
  expect(said(world.calls).sort()).toEqual([
    "GET /v1/campaigns",
    "GET /v1/daily-prices",
    "GET /v1/me",
    "GET /v1/me/buying-plans",
    "GET /v1/me/favourites",
    "GET /v1/me/participations",
    "GET /v1/me/payments",
    "GET /v1/me/price-inquiries",
    "GET /v1/me/reservations",
  ]);
  const before = world.calls.length;
  await fireEvent.press(screen.getByTestId("home-find"));
  // From its first drawing: a field takes the keyboard only as it comes.
  expect((await screen.findByTestId("ask-words")).props.autoFocus).toBe(true);
  await settle();
  expect(await screen.findByTestId("ask")).toBeTruthy();
  // Its search starts Trouve-moi ça and nothing else (T66): no price, plan or count read. Since Stage 2A's
  // slice 3 it opens Trouve-moi ça's own guided session, which the fake refuses as AI_UNAVAILABLE unless a
  // test turns it on (tests/guided.test.tsx).
  const others = world.calls.slice(before).filter((call) => call.path !== "/v1/me");
  expect(said(others)).toEqual(["POST /v1/intent-guidance"]);

  queryClient.clear();
  await saveDraft(TAG, {
    words: "smart tv",
    chosen: { kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 },
    keptAt: new Date(Date.now() - 60_000).toISOString(),
    terms: {
      entryId: TV_FAMILY.id,
      answers: {},
      condition: "new",
      quantity: "1",
      warranty: "not_needed",
      alternatives: true,
      description: "Un téléviseur pour le salon.",
      budget: "150000",
      budgetFor: "1",
      photoId: null,
    },
  });
  await open("/accueil");
  await fireEvent.press(await screen.findByTestId("home-find"));
  await settle();
  // The words and the price are there to search again: no page asks whether to resume.
  const words = await screen.findByTestId("ask-words");
  expect(words.props.value).toBe("smart tv");
  expect(words.props.autoFocus).toBe(false);
  expect(screen.getByTestId("ask-price").props.value).toBe("150\u202f000");
});

test("a request served without its short reference is refused like any answer the app can't read", async () => {
  signIn();
  published();
  // Required since the api lane's PR #153: the read and its two retries answer without one.
  const without = async (next: () => Response) => {
    const body = (await next().json()) as Record<string, unknown>;
    delete body.reference;
    return json(200, body);
  };
  reply("GET /v1/intents/int_1", without, without, without);
  await open("/recherches/int_1");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(await screen.findByTestId("request-stopped")).toBeTruthy();
  expect(screen.getByText(tb("mine.failedTitle"))).toBeTruthy();
  expect(screen.queryByTestId("request-state")).toBeNull();
});
