// « Envoyer ma demande » as a buyer does it (ADR-094, ADR-097; docs/plans/stage-6-app-listed-first.md; first written for
// B07), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - when no shop lists the product at the buyer's price, the results' page says who would receive the request, what they'd
//   read and that they never see the price (T8, T14); the count names no branch (T65, T73) and never carries the price (T8);
// - a zone added is for this search alone, never in Mes zones (T17), and the count is read again with it;
// - with nobody to answer, there's no way to send, and nothing goes (ai §7.2);
// - a request without a description goes with its product's title (FQ106);
// - it's sent once, the price only there, under one key across its retries (T54), kept with the draft before it goes, so
//   leaving the page or restarting the app sends it again while the request is unchanged; a changed request, or one refused
//   on its merits, takes a new one; a try with no answer says it may have gone; a second press while one is out sends
//   nothing; the draft goes on success alone;
// - a phone number or an email in what the buyer wrote warns first (T14), and « Envoyer tel quel » sends the same body under
//   the same key; its failures show on the results, whose retry doesn't warn again;
// - NO_ELIGIBLE_BRANCH, ZONE_NOT_ACTIVE, MEDIA_NOT_READY and a catalog that moved on send nothing and say what to do;
// - a guest signs in from the results and lands back on them with the draft carried, marked, within its time; an unmarked
//   guest's draft is never carried, nor one whose guest went back and signed in elsewhere;
// - nothing of a request but its list's whitelisted fields reaches the phone's storage.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import type { Terms } from "../src/requests/terms.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  checked,
  follow,
  gounghin,
  HISENSE,
  installFakeApi,
  json,
  ouaga,
  ouaga2000,
  patteDoie,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  TV_FAMILY,
  world,
  ZONES,
  type FakeDayPrice,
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

const TAG = "tag-ben";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

const recently = () => new Date(Date.now() - 60_000).toISOString();
const family = { kind: "family" as const, id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 };
const terms = (more: Partial<Terms> = {}): Terms => ({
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
  ...more,
});

async function openWith(draft: Partial<FindDraft> = {}, url = "/trouve-moi-ca/resultats", tag = TAG) {
  // A guest looks in the zones kept on the phone (T19).
  if (tag === "guest") await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await saveDraft(tag, { words: "smart tv", chosen: family, keptAt: recently(), terms: terms(), ...draft });
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: FindDraft });
};

/** What the family fixes, sent with every request as the server wants it (T64). */
const FIXED = [
  { type: "number", value: 43, key: "ecran_pouces", importance: "required", source: "default" },
  { type: "boolean", value: true, key: "smart_tv", importance: "required", source: "default" },
  { type: "boolean", value: true, key: "wifi", importance: "required", source: "default" },
];

const press = async (testID: string) => {
  await fireEvent.press(await screen.findByTestId(testID));
  await settle();
};

/** Whom the request would reach, as the card says it. */
const who = (count: number) =>
  `${count === 1 ? tb("listed.sellersOne") : tb("listed.sellers", { count: String(count) })} ${tb("listed.onlyYours")}`;

/** The zones of this search, from its first page. */
async function openZones() {
  await press("listed-edit");
  await press("ask-zones-change");
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
}

/** The results with nothing at the buyer's price, their request beneath. */
const onResults = async () => {
  expect(await screen.findByTestId("listed-none")).toBeTruthy();
  expect(await screen.findByTestId("listed-request")).toBeTruthy();
};

/** « Valider » on the zones, then « Chercher » when they were opened from the search's first page: the results again,
 * read in those zones. */
async function zonesDone() {
  await press("zones-done");
  if (screen.queryByTestId("ask-go")) await press("ask-go");
  await onResults();
}

/** The page a try with no answer keeps, whatever was read since: that request, and « Réessayer ». */
const onSent = async () => {
  expect(await screen.findByTestId("listed-sent")).toBeTruthy();
  expect(screen.getByTestId("publish-lost")).toBeTruthy();
};

/** Back to the search's first page, another price asked: the request changed, the results are free again. */
async function asksFor(price: string) {
  await act(() => {
    router.dismissTo("/trouve-moi-ca");
  });
  await settle();
  await fireEvent.changeText(screen.getByTestId("ask-price"), price);
  await press("ask-go");
  await onResults();
}

test("the zones list Mes zones fixed, add one for this search alone, and who would answer is counted again, without the price", async () => {
  signIn();
  await openWith();
  await onResults();
  expect(screen.getByText(tb("listed.missing"))).toBeTruthy();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(who(3));
  const first = sent("POST", "/v1/intent-previews");
  expect(first).toHaveLength(1);
  expect(first[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    requirements: FIXED,
    condition: "new",
    quantity: 1,
  });

  world.eligible = 5;
  await openZones();
  for (const zone of [gounghin, pissy, patteDoie]) {
    expect(checked(`publish-default-${zone.id}`)).toBe(true);
    expect(screen.getByTestId(`publish-default-${zone.id}`).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  }
  // The city's other open zones: Ouaga 2000 alone, as Ben's Mes zones hold the rest.
  expect(await screen.findByTestId(`publish-zone-${ouaga2000.id}`)).toBeTruthy();
  for (const zone of ZONES.filter((one) => one.id !== ouaga2000.id))
    expect(screen.queryByTestId(`publish-zone-${zone.id}`)).toBeNull();
  await press(`publish-zone-${ouaga2000.id}`);
  expect(await screen.findByTestId(`publish-extra-${ouaga2000.id}`)).toBeTruthy();
  expect((await kept())?.draft.extraZones).toEqual([ouaga2000]);
  await zonesDone();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(who(5));
  expect(sent("POST", "/v1/listed-product-searches").at(-1)?.body).toMatchObject({
    zone_ids: [gounghin.id, pissy.id, patteDoie.id, ouaga2000.id],
  });
  expect(sent("POST", "/v1/intent-previews").at(-1)?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
  // Mes zones never change here (spec §28).
  expect(world.calls.filter((call) => call.method !== "GET" && call.path.startsWith("/v1/me"))).toEqual([]);
  // What the buyer would pay went to the search alone, never with a count (T8).
  expect(
    world.calls
      .filter((call) => JSON.stringify(call).includes("150000"))
      .every((call) => call.path === "/v1/listed-product-searches"),
  ).toBe(true);

  // Ticked again: off this search, and counted again without it. Android's Back is « Valider ».
  world.eligible = 3;
  await openZones();
  await press(`publish-extra-${ouaga2000.id}`);
  expect(await pressBack()).toBe(true);
  await settle();
  await press("ask-go");
  await onResults();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(who(3));
  expect((await kept())?.draft.extraZones ?? []).toEqual([]);
});

test("nobody can answer: it's said, there's no way to send, and the draft stays on the phone", async () => {
  signIn();
  world.eligible = 0;
  await openWith();
  await onResults();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(tb("listed.nobody"));
  // Nothing invites to send what nobody would read; what's left is a zone, or another search.
  expect(screen.queryByText(tb("listed.missingBody"))).toBeNull();
  expect(screen.queryByTestId("listed-send")).toBeNull();
  expect(screen.queryByTestId("listed-seen")).toBeNull();
  expect(screen.getByTestId("listed-zones")).toBeTruthy();
  await press("listed-other");
  expect(await screen.findByTestId("ask")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  expect((await kept())?.draft.terms?.budget).toBe("150000");
});

test("nobody can answer, then a zone added: who would receive it, ready to send", async () => {
  signIn();
  world.eligible = 0;
  await openWith();
  await onResults();
  await press("listed-zones");
  world.eligible = 2;
  await press(`publish-zone-${ouaga2000.id}`);
  await zonesDone();
  expect(screen.getByTestId("listed-who")).toHaveTextContent(who(2));
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
});

test("no description: none is shown, and the request goes with its product's title (FQ106)", async () => {
  signIn();
  await openWith({ terms: terms({ description: "  " }) });
  await onResults();
  expect(screen.queryByTestId("listed-description")).toBeNull();
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({ description: TV_FAMILY.title });
});

test("the page says each thing shops will read once, and nothing of what the buyer left open", async () => {
  signIn();
  await openWith({
    terms: terms({
      quantity: "2",
      answers: { resolution: { value: "uhd_4k", required: true }, poids: { value: "9", required: false } },
      warranty: "preferred",
      alternatives: false,
    }),
  });
  await onResults();
  const card = within(screen.getByTestId("listed-request"));
  expect(card.getByTestId("listed-seen")).toHaveTextContent(
    tb("listed.seen", {
      product: TV_FAMILY.title,
      condition: tb("listed.conditions.new"),
      count: tb("listed.pieces", { count: "2" }),
    }),
    { exact: false },
  );
  const row = (id: string, label: string, value: string) => {
    expect(within(screen.getByTestId(id)).getByText(label)).toBeTruthy();
    expect(within(screen.getByTestId(id)).getByText(value)).toBeTruthy();
  };
  row("preview-required-resolution", "Résolution", tb("publish.must", { value: "4K" }));
  row("preview-warranty", tb("compose.warranty"), tb("compose.warranties.preferred"));
  row("preview-alternatives", tb("publish.similar"), tb("publish.similarNo"));
  // Said in the line above: never twice.
  expect(screen.queryByTestId("preview-quantity")).toBeNull();
  expect(screen.queryByTestId("preview-condition")).toBeNull();
  // The price, for that many, in what was asked, never in what they read (T8).
  expect(card.queryByText(/150/u)).toBeNull();
  expect(card.getByText(tb("listed.unseen"))).toBeTruthy();
  expect(
    within(screen.getByTestId("listed-asked")).getByText(
      tb("listed.askedFor", { count: tb("listed.pieces", { count: "2" }), amount: formatAmount(150_000) }),
    ),
  ).toBeTruthy();
});

test("Envoyer ma demande sends the request once, its price there alone; the draft goes once it's sent", async () => {
  signIn();
  await openWith();
  await onResults();
  expect(within(screen.getByTestId("listed-request")).getByText("Un téléviseur pour le salon.")).toBeTruthy();
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(screen.queryByTestId("published-double")).toBeNull();
  expect(screen.getByText(tb("publish.sent", { count: "3" }))).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(posts[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    requirements: FIXED,
    condition: "new",
    quantity: 1,
    max_total_xof: 150_000,
    description: "Un téléviseur pour le salon.",
    accepts_alternatives: true,
    warranty: "not_needed",
  });
  // The price went in that body and in the search's, nowhere else (T8).
  expect(
    new Set(world.calls.filter((call) => JSON.stringify(call).includes("150000")).map((call) => call.path)),
  ).toEqual(new Set(["/v1/listed-product-searches", "/v1/intents"]));
  expect(await kept()).toBeNull();
  expect(world.intents).toHaveLength(1);

  // Recherches is beneath it: its back shows the list, with the request.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("searches")).toBeTruthy();
  expect(await screen.findByTestId("mine-int_1")).toBeTruthy();
  // On the phone: the list's fields alone, no price, no description, no request, no search (T8, T52).
  expect(persisted()).toContain('"my-intents"');
  expect(persisted()).not.toContain("150000");
  expect(persisted()).not.toContain("Un téléviseur pour le salon.");
  expect(persisted()).not.toContain('"intent"');
  expect(persisted()).not.toContain('"listed"');
});

test("a retry goes under the same key, and its answer says it went once; Voir ma demande opens it", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  // Sent, and no answer: it may have published.
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  expect(screen.getByText(tb("publish.lostBody"))).toBeTruthy();
  // Kept, and the server has it: the answer was lost on the way.
  expect((await kept())?.draft.terms?.budget).toBe("150000");
  expect(world.intents).toHaveLength(1);
  await fireEvent.press(screen.getByTestId("publish-retry"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(posts[0]?.key);
  expect(posts[1]?.body).toEqual(posts[0]?.body);
  // One request, as the server keeps one per key (T54).
  expect(world.intents).toHaveLength(1);
  expect(await kept()).toBeNull();
  await fireEvent.press(screen.getByTestId("published-see"));
  await settle();
  expect(await screen.findByTestId("request")).toBeTruthy();
  expect(screen.getByTestId("request-no-answer")).toBeTruthy();
});

test("a try with no answer keeps its key with the draft: after a restart the same key goes again", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  const first = sent("POST", "/v1/intents")[0];
  // Kept with the draft before it went (T54).
  expect((await kept())?.draft.pending?.key).toBe(first?.key);

  // The app starts again and the buyer comes back to the results: the same key, and the server's
  // answer is the request it made.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/resultats" });
  await settle();
  // Said before anything is pressed.
  await onSent();
  await press("publish-retry");
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(first?.key);
  expect(world.intents).toHaveLength(1);
  expect(await kept()).toBeNull();
});

test("as many requests as one sends in a day, or keeps open: said, the draft kept, and the way to close one (FQ173)", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", refusal(409, "INTENT_LIMIT", { retry_after_seconds: 4 * 3600 + 1 }));
  await press("listed-send");
  expect(await screen.findByTestId("publish-dayLimit")).toBeTruthy();
  expect(screen.getByText(tb("publish.dayLimitTitle"))).toBeTruthy();
  expect(screen.getByText(tb("publish.dayLimitBody", { time: "5 h" }))).toBeTruthy();
  reply("POST /v1/intents", refusal(409, "INTENT_LIMIT", { retry_after_seconds: 90 }));
  await press("listed-send");
  expect(await screen.findByText(tb("publish.dayLimitBody", { time: tb("publish.underAnHour") }))).toBeTruthy();
  reply("POST /v1/intents", refusal(409, "INTENT_LIMIT"));
  await press("listed-send");
  expect(await screen.findByTestId("publish-openLimit")).toBeTruthy();
  expect(screen.queryByTestId("publish-dayLimit")).toBeNull();
  // Each press was a new command, and nothing of it is held: the server judged each one.
  const keyed = sent("POST", "/v1/intents").map((one) => one.key);
  expect(new Set(keyed).size).toBe(3);
  expect((await kept())?.draft.pending).toBeUndefined();
  await press("publish-to-searches");
  await settle();
  expect(screen).toHavePathname("/recherches");
  expect(await kept()).not.toBeNull();
});

test("too many tries judge nothing: the server's wait said; after a try with no answer the key stays, a first try's goes", async () => {
  signIn();
  await openWith();
  await onResults();
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const wait = async (ms: number) => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  };
  const offline = async (to: boolean) => {
    await act(() => {
      onlineManager.setOnline(!to);
    });
  };
  // A first try refused for too many tries: the wait said, nothing judged, and no key kept for the
  // next; offline afterwards, nothing says a try may have published.
  reply("POST /v1/intents", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("listed-send");
  expect(await screen.findByTestId("publish-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(screen.getByText(tb("publish.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("publish-retry")).toBeNull();
  expect((await kept())?.draft.pending).toBeUndefined();
  // « Envoyer ma demande » waits for the wait's end, counted down on the screen (handoff 4's part
  // 3, F24); at its end the panel goes and nothing is sent until the buyer presses.
  expect(held("listed-send")).toBe(true);
  await wait(10_000);
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:20" }))).toBeTruthy();
  await wait(20_000);
  expect(screen.queryByTestId("publish-rateLimited")).toBeNull();
  expect(held("listed-send")).toBe(false);
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  await offline(true);
  await press("listed-send");
  expect(screen.getByText(tb("publish.offlineTitle"))).toBeTruthy();
  // Its « Réessayer » sends again; the dock waits meanwhile (F22).
  expect(held("listed-send")).toBe(true);
  await offline(false);

  // A try with no answer, then too many tries: the lost try may have published, so its key stays,
  // and the wait says so.
  reply(
    "POST /v1/intents",
    (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    },
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }),
  );
  await press("publish-retry");
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  // The try may have published: nothing of it can change (F23).
  await onSent();
  for (const way of ["listed-send", "listed-edit", "listed-precise", "listed-other"])
    expect([way, screen.queryByTestId(way)]).toEqual([way, null]);
  await press("publish-retry");
  expect(await screen.findByTestId("publish-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("publish.lostBody"))).toBeTruthy();
  expect(held("publish-retry")).toBe(true);
  const lost = sent("POST", "/v1/intents")[1];
  expect((await kept())?.draft.pending?.key).toBe(lost?.key);
  // At the wait's end the lost try is still unknown: « Réessayer » sends it again (F23).
  await wait(30_000);
  expect(screen.getByTestId("publish-lost")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toHaveLength(3);
  await offline(true);
  await press("publish-retry");
  expect(screen.getByTestId("publish-lost")).toBeTruthy();
  await offline(false);

  // The next try sends that key again: the server's answer is the request the lost try made.
  await press("publish-retry");
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(4);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  expect(posts.slice(1).map((one) => one.key)).toEqual([lost?.key, lost?.key, lost?.key]);
  expect(world.intents).toHaveLength(1);
});

test("a changed request refused for too many tries gives back the try with no answer before it", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  const first = (await kept())?.draft.pending;
  expect(first?.key).toBe(sent("POST", "/v1/intents")[0]?.key);
  // Another price asked: another request, under another key, refused without being judged.
  await asksFor("140000");
  reply("POST /v1/intents", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("publish.rateLimitedBody"))).toBeTruthy();
  expect(sent("POST", "/v1/intents")[1]?.key).not.toBe(first?.key);
  // The lost try's key is held again, for its own terms.
  expect((await kept())?.draft.pending).toEqual(first);
  expect(world.intents).toEqual([]);
});

test("a zone added after a try with no answer and a restart is another request, under a new key", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  // Held while that try may have gone.
  expect(screen.queryByTestId("listed-edit")).toBeNull();
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/resultats" });
  await settle();
  await onSent();
  await act(() => {
    router.dismissTo("/trouve-moi-ca");
  });
  await settle();
  await press("ask-zones-change");
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  await press(`publish-zone-${ouaga2000.id}`);
  await zonesDone();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  expect(posts[1]?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
});

test("a stop goes with the zones opened after it: nothing publishes before the new count is read", async () => {
  signIn();
  await openWith();
  await onResults();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-retry")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  await openZones();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED"));
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  expect(screen.queryByTestId("publish-retry")).toBeNull();
  expect(screen.queryByTestId("publish-offline")).toBeNull();
  expect(screen.getByTestId("listed-send")).toBeDisabled();
  expect(sent("POST", "/v1/intents")).toEqual([]);
});

test("a changed request after a try with no answer is a new key; a refusal on its merits keeps none", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  expect((await kept())?.draft.pending).toBeDefined();
  // Another price asked: another request, under another key.
  await asksFor("140000");
  world.eligible = 0;
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByText(tb("listed.nobody"))).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  // Refused on its merits: nothing published, and no key kept for the next try.
  expect((await kept())?.draft.pending).toBeUndefined();
  expect(world.intents).toEqual([]);
});

test("a second press while Envoyer ma demande is out sends nothing more", async () => {
  signIn();
  await openWith();
  await onResults();
  const button = screen.getByTestId("listed-send");
  // Two presses before the screen draws again.
  await act(async () => {
    void fireEvent.press(button);
    void fireEvent.press(button);
    await Promise.resolve();
  });
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  expect(world.intents).toHaveLength(1);
});

test("a phone number or an email in the description warns first; Envoyer tel quel sends the same body", async () => {
  signIn();
  await openWith({ terms: terms({ description: "Appelle-moi au 70 12 34 56 pour le salon." }) });
  await onResults();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
  expect(
    within(screen.getByTestId("contact-text")).getByText("Appelle-moi au 70 12 34 56 pour le salon."),
  ).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  // « Modifier ce texte »: the precisions, where it's open to change, nothing sent.
  await fireEvent.press(screen.getByTestId("contact-edit"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(screen.getByTestId("compose-description").props.value).toBe("Appelle-moi au 70 12 34 56 pour le salon.");
  expect(sent("POST", "/v1/intents")).toEqual([]);

  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  await onResults();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  await fireEvent.press(await screen.findByTestId("contact-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.body).toMatchObject({ description: "Appelle-moi au 70 12 34 56 pour le salon." });

  // An email, however it's written, warns too.
  queryClient.clear();
  await openWith({ terms: terms({ description: "Écris à ben (at) exemple.com pour le salon." }) });
  await onResults();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
});

test("a failure after Envoyer tel quel shows on the results, whose retry doesn't warn again", async () => {
  signIn();
  await openWith({ terms: terms({ description: "Appelle-moi au 70 12 34 56 pour le salon." }) });
  await onResults();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  reply("POST /v1/intents", json(500, { code: "INTERNAL", message: "x", request_id: "r" }));
  await fireEvent.press(await screen.findByTestId("contact-publish"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  expect(screen.queryByTestId("contact-warning")).toBeNull();
  await fireEvent.press(screen.getByTestId("publish-retry"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(posts[0]?.key);
  expect(world.intents).toHaveLength(1);
});

test("an added zone closed since stops the count, until it's taken off", async () => {
  signIn();
  world.openZones = ZONES.filter((zone) => zone.id !== ouaga2000.id);
  await openWith({ extraZones: [ouaga2000] });
  expect(await screen.findByTestId("publish-count-zone-closed")).toBeTruthy();
  expect(screen.getByText(tb("publish.zoneClosed"))).toBeTruthy();
  expect(screen.getByTestId("listed-send").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("publish-count-to-zones"));
  await settle();
  await fireEvent.press(await screen.findByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  expect(await screen.findByText(who(3))).toBeTruthy();
  expect(screen.queryByTestId("publish-count-zone-closed")).toBeNull();
});

// The count shares the publication's limit (the api lane's PR #148: previewIntent, createIntent and
// a material edit, 60 in 10 minutes): the server's wait said, nothing sent before it ends, then the
// count read again on its own; no publishing meanwhile.
test("too many count reads: the server's wait said, then the count read again on its own", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(screen.getByText(tb("publish.countLimited"))).toBeTruthy();
  expect(screen.queryByTestId("publish-count-retry")).toBeNull();
  const reads = () => sent("POST", "/v1/intent-previews").length;
  const before = reads();
  // The wait counts down on the screen (handoff 4's part 3, F20).
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:20" }))).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(19_000);
  });
  expect(reads()).toBe(before);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_500);
  });
  await settle();
  expect(await screen.findByText(who(3))).toBeTruthy();
  expect(reads()).toBe(before + 1);
  expect(screen.queryByTestId("publish-count-limited")).toBeNull();
});

test("the phone's clock set back while another page is over the results: their count is read again after the server's wait, not an hour on (T1)", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  const reads = () => sent("POST", "/v1/intent-previews").length;
  const before = reads();
  await act(() => {
    router.push("/preferences");
  });
  await settle();
  jest.setSystemTime(Date.now() - 3_600_000);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.getByTestId("publish-count-limited")).toBeTruthy();
  expect(reads()).toBe(before);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await settle();
  expect(reads()).toBe(before + 1);
  expect(await screen.findByText(who(3))).toBeTruthy();
});

test("too many count reads with no wait given: « plus tard », and nothing read again on its own", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED"));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimitedLater"))).toBeTruthy();
  expect(screen.getByText(tb("publish.countLimitedLater"))).toBeTruthy();
  const before = sent("POST", "/v1/intent-previews").length;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600_000);
  });
  expect(sent("POST", "/v1/intent-previews")).toHaveLength(before);
});

test("NO_ELIGIBLE_BRANCH at sending says nobody can answer, and sends nothing; the draft stays", async () => {
  signIn();
  await openWith();
  await onResults();
  world.eligible = 0;
  await press("listed-send");
  expect(await screen.findByText(tb("listed.nobody"))).toBeTruthy();
  // Said once, where it says who would receive it.
  expect(screen.queryByTestId("publish-none")).toBeNull();
  expect(world.intents).toEqual([]);
  expect((await kept())?.draft.terms?.description).toBe("Un téléviseur pour le salon.");
  await press("listed-precise");
  expect(await screen.findByTestId("compose")).toBeTruthy();
});

test("the shops counted can answer no more, others can: said, and only a new press asks them (T65)", async () => {
  signIn();
  await openWith();
  await onResults();
  reply("POST /v1/intents", refusal(409, "NO_ELIGIBLE_BRANCH"));
  world.eligible = 0;
  world.inCategory = 2;
  await press("listed-send");
  expect(within(await screen.findByTestId("publish-none")).getByText(tb("publish.none"))).toBeTruthy();
  // No « Réessayer » under words that named other shops.
  expect(screen.queryByTestId("publish-retry")).toBeNull();
  const before = sent("POST", "/v1/intents").length;
  await settle(5_000);
  expect(sent("POST", "/v1/intents")).toHaveLength(before);
  expect(screen.getByTestId("listed-who")).not.toHaveTextContent(who(3));
  await press("listed-send");
  expect(sent("POST", "/v1/intents").at(-1)?.body).toHaveProperty("category_id");
});

/** Shops' prices for the television. */
const wend = (amount: number, more: Partial<FakeDayPrice> = {}): FakeDayPrice => ({
  shop: "Wend Électronique",
  zone: gounghin,
  amount,
  confirmedAt: "2026-12-09T07:30:00.000Z",
  units: 6,
  ...more,
});
const newVersion = () => {
  world.families = world.families.map((one) => (one.id === TV_FAMILY.id ? { ...one, version: one.version + 1 } : one));
};
/** A send that reached the server, whose answer was lost. */
async function lose() {
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("listed-send");
  await onSent();
}
/** « Réessayer » sent the same request again, under the same key: the server has one (T54). */
async function sameAgain() {
  await press("publish-retry");
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts.map((one) => one.key)).toEqual([posts[0]?.key, posts[0]?.key]);
  expect(posts[1]?.body).toEqual(posts[0]?.body);
  expect(world.intents).toHaveLength(1);
}

test("a try with no answer is finished as it went, whatever shops list or the catalog says meanwhile (T54)", async () => {
  signIn();
  await openWith();
  await onResults();
  await lose();
  const reads = () => sent("POST", "/v1/listed-product-searches").length + sent("POST", "/v1/intent-previews").length;
  const before = reads();
  // A shop now lists it at that price, and the product has a new version: nothing is read under a request that may have gone.
  follow(HISENSE, [wend(120_000)]);
  newVersion();
  for (let left = 60_000; left > 0; left -= 10_000) await settle(10_000);
  await onSent();
  expect(reads()).toBe(before);
  expect(screen.getByTestId("listed-request")).toHaveTextContent(new RegExp(TV_FAMILY.title, "u"));
  await sameAgain();
});

test("after a restart too: the request as it went, though the product has a new version and a shop lists it", async () => {
  signIn();
  await openWith();
  await onResults();
  await lose();
  follow(HISENSE, [wend(120_000)]);
  newVersion();
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/resultats" });
  await settle();
  await onSent();
  expect(screen.getByTestId("listed-description")).toHaveTextContent("Un téléviseur pour le salon.");
  await sameAgain();
});

test("a price above theirs that ends while the request is out leaves the page as it was pressed", async () => {
  signIn();
  follow(HISENSE, [wend(165_000, { confirmedAt: "2026-12-08T08:02:00.000Z" }), wend(170_000, { shop: "Sahel" })]);
  await openWith();
  await onResults();
  await lose();
  world.priceTime = "2026-12-09T08:02:05.000Z";
  for (let left = 180_000; left > 0; left -= 10_000) await settle(10_000);
  await onSent();
  await sameAgain();
});

test("an added zone closed, a photo gone or a catalog moved on: nothing published, and the way on", async () => {
  signIn();
  await openWith({ extraZones: [ouaga2000] });
  await onResults();
  world.openZones = ZONES.filter((zone) => zone.id !== ouaga2000.id);
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-zoneClosed")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await fireEvent.press(screen.getByTestId("publish-to-zones"));
  await settle();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  expect((await kept())?.draft.extraZones ?? []).toEqual([]);

  // The catalog moved on (T64): the product is read again, and the next press sends its version.
  await zonesDone();
  world.families = world.families.map((one) => ({ ...one, version: 2 }));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-productMoved")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await settle();
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents").at(-1)?.body).toMatchObject({ product: { entry_id: TV_FAMILY.id, version: 2 } });
});

test("a guided session that isn't the buyer's: NOT_FOUND naming guidance_id, the draft goes on without it, and the next press publishes", async () => {
  signIn();
  await openWith({ guidance: { id: "aig_other", version: 2 } });
  await onResults();
  reply("POST /v1/intents", refusal(404, "NOT_FOUND", { param: "guidance_id" }));
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-failed")).toBeTruthy();
  expect(world.intents).toEqual([]);
  expect((await kept())?.draft.guidance).toBeUndefined();
  await fireEvent.press(screen.getByTestId("publish-retry"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts[0]?.body).toMatchObject({ guidance_id: "aig_other" });
  expect(posts[1]?.body).not.toHaveProperty("guidance_id");
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
});

test("a photo the server no longer has: NOT_FOUND naming it, and Voir ma photo opens the precisions", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) });
  await onResults();
  expect(screen.getByText(tb("listed.photo"))).toBeTruthy();
  world.uploads.delete("upl_7");
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-photoLapsed")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await fireEvent.press(screen.getByTestId("publish-to-photo"));
  await settle();
  expect(await screen.findByTestId("compose-photo-gone")).toBeTruthy();
});

test("a photo not checked yet at publishing: MEDIA_NOT_READY, the same stop, nothing published", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) });
  await onResults();
  const upload = world.uploads.get("upl_7");
  if (upload) upload.status = "processing";
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-photoLapsed")).toBeTruthy();
  expect(sent("POST", "/v1/intents").at(-1)?.body).toMatchObject({ photo_upload_ids: ["upl_7"] });
  expect(world.intents).toEqual([]);
});

test("a guest is told to sign in to know whom a request would go to, and signs in at Envoyer ma demande, back on the results with the draft", async () => {
  world.profile = ben();
  await openWith({}, "/trouve-moi-ca/resultats", "guest");
  await onResults();
  // No count is read for a guest (`previewIntent` answers buyers alone).
  expect(screen.getByTestId("listed-who")).toHaveTextContent(tb("listed.guest"));
  expect(sent("POST", "/v1/intent-previews")).toEqual([]);
  await press("listed-send");
  // Marked to carry, for a code's life.
  const marked = (await kept())?.draft;
  expect(marked?.carryUntil).toBeDefined();
  expect(Date.parse(marked?.carryUntil ?? "") - Date.now()).toBeLessThanOrEqual(15 * 60_000);
  await signInThroughB02();
  await settle();
  await onResults();
  const taken = await kept();
  expect(taken?.tag).not.toBe("guest");
  expect(taken?.draft.carryUntil).toBeUndefined();
  expect(taken?.draft.terms?.description).toBe("Un téléviseur pour le salon.");
  // Nothing went by itself: their press sends it.
  expect(sent("POST", "/v1/intents")).toEqual([]);
  expect(screen.getByTestId("listed-who")).toHaveTextContent(who(3));
  await press("listed-send");
  expect(await screen.findByTestId("published")).toBeTruthy();
});

test("a guest who goes back from B02 and signs in elsewhere carries nothing into the account", async () => {
  world.profile = ben();
  await openWith({}, "/trouve-moi-ca/resultats", "guest");
  await onResults();
  await press("listed-send");
  expect((await kept())?.draft.carryUntil).toBeDefined();
  // Back to the results without signing in, then signed in from elsewhere (Moi, say).
  await act(() => {
    router.back();
  });
  await settle();
  await onResults();
  await act(() => {
    router.push({ pathname: "/connexion", params: { next: "/moi" } });
  });
  await settle();
  await signInThroughB02();
  await settle();
  expect(await kept()).toBeNull();
});

test("a guest's draft not marked, or past its time, never goes into an account", async () => {
  await saveDraft("guest", { words: "smart tv", chosen: family, keptAt: recently(), terms: terms() });
  signIn();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/resultats" });
  await settle();
  expect(await screen.findByTestId("ask")).toBeTruthy();
  expect(await kept()).toBeNull();

  queryClient.clear();
  await saveDraft("guest", {
    words: "smart tv",
    chosen: family,
    keptAt: recently(),
    terms: terms(),
    carryUntil: new Date(Date.now() - 1_000).toISOString(),
  });
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/resultats" });
  await settle();
  expect(await screen.findByTestId("ask")).toBeTruthy();
  expect(await kept()).toBeNull();
});

// The request's short reference (FQ48; the api lane's PR #148) is drawn by the server at publication and said by support
// alone (ADR-067).
test("« Demande envoyée » says until when shops may answer, by the server's time, and no reference", async () => {
  signIn();
  await openWith();
  await onResults();
  await press("listed-send");
  expect(await screen.findByTestId("published-reach")).toBeTruthy();
  const reference = world.intents[0]?.reference ?? "";
  expect(reference).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/u);
  const expires = screen.getByTestId("published-expires");
  const ends = new Date(Date.parse(world.intentTime) + 7 * 24 * 3_600_000);
  expect(expires).toHaveTextContent(tb("publish.answers", { date: formatDateTime(ends, { now: world.intentTime }) }));
  expect(screen.queryByText(new RegExp(reference.slice(0, 4), "u"))).toBeNull();
});

test("a publication answered without its reference can't be read: said as not confirmed, never as published", async () => {
  signIn();
  await openWith();
  await onResults();
  // Required since the api lane's PR #153: an answer the app can't read may still have published.
  reply("POST /v1/intents", async (next) => {
    const body = (await next().json()) as Record<string, unknown>;
    delete body.reference;
    return json(201, body);
  });
  await fireEvent.press(screen.getByTestId("listed-send"));
  await settle();
  expect(await screen.findByTestId("publish-lost")).toBeTruthy();
  expect(screen.queryByTestId("published-reach")).toBeNull();
  // Sent again under the same key, the server's own answer: published once.
  await fireEvent.press(screen.getByTestId("publish-retry"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const tries = sent("POST", "/v1/intents");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.intents).toHaveLength(1);
});
