// B05 · Que cherches-tu ? as a buyer uses it (ADR-097; docs/plans/stage-6-app-listed-first.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - one page asks what, the most they'd pay and where; nothing is sent as they type, and « Chercher » opens the results
//   (tests/listed.test.tsx);
// - words and a price are both asked for; the first one wrong takes the focus;
// - what's typed stays on this phone, by whichever back; coming back opens it filled in, and other words start afresh;
// - a family's models are chosen from the composer (tests/compose.test.tsx);
// - the draft is read only by the session that wrote it, for 7 days at most, and goes at sign-out.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { TextInput } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { MOST_MESSAGE } from "../src/api/guidance.ts";
import { tb } from "../src/copy/index.ts";
import { KEPT_DAYS, readDraft, saveDraft } from "../src/requests/draft.ts";
import { clearAccount, FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  gounghin,
  HISENSE,
  installFakeApi,
  ouaga2000,
  pressBack,
  removeFakeApi,
  sent,
  session,
  TCL,
  TV_FAMILY,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const TAG = "tag-ben";
const SEARCH = "/v1/listed-product-searches";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url = "/trouve-moi-ca") {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

/** What a buyer types on the page: the product, and the most they'd pay. */
async function type(words: string, price: string) {
  await fireEvent.changeText(await screen.findByTestId("ask-words"), words);
  await fireEvent.changeText(screen.getByTestId("ask-price"), price);
}

const value = (testID: string) => (screen.getByTestId(testID).props as { value?: string }).value;
const recently = () => new Date(Date.now() - 60_000).toISOString();
const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: Record<string, unknown> });
};

test("one page asks what, the most they'd pay and where; nothing is sent as they type, and Chercher opens what shops list", async () => {
  signIn();
  await open();
  expect(screen.getByText(tb("listed.heading"))).toBeTruthy();
  // One button, and nothing of Le Prix du Jour, of a plan or of a shop (T66).
  expect(within(screen.getByTestId("ask-zones")).getByText(gounghin.name, { exact: false })).toBeTruthy();
  // There's nothing to read yet: the keyboard comes with the page.
  expect((screen.getByTestId("ask-words").props as { autoFocus?: boolean }).autoFocus).toBe(true);
  await type("  smart tv ", "150000");
  await settle();
  expect(value("ask-price")).toBe("150\u202f000");
  expect(sent("POST", SEARCH)).toHaveLength(0);
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);

  await press("ask-go");
  const searches = sent("POST", SEARCH);
  expect(searches).toHaveLength(1);
  expect(searches[0]?.body).toEqual({
    what: { type: "words", words: "smart tv" },
    quantity: 1,
    max_total_xof: 150_000,
    zone_ids: world.profile.zones.map((zone) => zone.id),
  });
  // What they'd pay is in that body alone: in no address (T8).
  expect(world.calls.some((call) => /150/u.test(`${call.path}${call.query}`))).toBe(false);
  expect(await kept()).toMatchObject({ tag: TAG, draft: { words: "smart tv", price: "150000", chosen: null } });
});

test("the words and the price are both asked for: what's missing is said, and nothing is sent", async () => {
  signIn();
  await open();
  await press("ask-go");
  expect(screen.getByTestId("ask-words-error")).toHaveTextContent(tb("listed.noWords"));
  expect(screen.getByText(tb("listed.noPrice"))).toBeTruthy();
  await type("smart tv", "0");
  // What was wrong is no longer said while it's put right.
  expect(screen.queryByTestId("ask-words-error")).toBeNull();
  await press("ask-go");
  expect(screen.getByText(tb("listed.noPrice"))).toBeTruthy();
  await type("smart tv", "1000000001");
  await press("ask-go");
  expect(screen.getByTestId("ask")).toBeTruthy();
  expect(sent("POST", SEARCH)).toHaveLength(0);
});

test("a refused « Chercher » puts the focus on what to correct, the product before the price, and on each press (ux §03, T51)", async () => {
  signIn();
  await open();
  const { focus } = TextInput.prototype as unknown as { focus: jest.Mock };
  const focused = () =>
    focus.mock.contexts.map((field) => (field as { props: { testID?: string } }).props.testID ?? "?");
  focus.mockClear();
  await press("ask-go");
  expect(focused()).toEqual(["ask-words"]);
  await press("ask-go");
  expect(focused()).toEqual(["ask-words", "ask-words"]);
  await type("smart tv", "");
  await press("ask-go");
  expect(focused()).toEqual(["ask-words", "ask-words", "ask-price"]);
  // Heard with its field, not only drawn beside it.
  expect(screen.getByTestId("ask-price").props.accessibilityHint).toBe(tb("listed.noPrice"));
});

test("without zones, the page asks for them, and says none", async () => {
  signIn();
  world.profile = { ...ben(), zones: [] };
  await open();
  expect(within(screen.getByTestId("ask-zones")).getByText(tb("listed.chooseZones"))).toBeTruthy();
});

test("Android's Back keeps what was typed, not yet searched; coming back opens it filled in", async () => {
  signIn();
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await type("ventilateur", "20000");
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("POST", SEARCH)).toHaveLength(0);
  expect(await kept()).toMatchObject({ tag: TAG, draft: { words: "ventilateur", price: "20000", chosen: null } });

  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  expect(value("ask-words")).toBe("ventilateur");
  expect(value("ask-price")).toBe("20\u202f000");
  // There's something to read: the keyboard stays down.
  expect((screen.getByTestId("ask-words").props as { autoFocus?: boolean }).autoFocus).toBe(false);
});

test("a page left empty keeps nothing", async () => {
  signIn();
  await saveDraft(TAG, { words: "ventilateur", price: "20000", chosen: null, keptAt: recently() });
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await type("", "");
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await kept()).toBeNull();
});

test("the same words at another price keep what the buyer said of the product; other words start afresh, in the same zones", async () => {
  signIn();
  const chosen = { kind: "family" as const, id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 };
  const terms = {
    entryId: TV_FAMILY.id,
    answers: {},
    condition: "new" as const,
    quantity: "2",
    budget: "300000",
    budgetFor: "2",
    warranty: "not_needed" as const,
    alternatives: true,
    description: "Pour le salon.",
    photoId: null,
  };
  await saveDraft(TAG, { words: "smart tv", chosen, terms, extraZones: [ouaga2000], keptAt: recently() });
  await open();
  // The price asked is for how many the request says.
  expect(value("ask-price")).toBe("300\u202f000");
  expect(screen.getByText(tb("compose.budgetFor", { count: "2" }))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("ask-price"), "280000");
  await press("ask-go");
  expect((await kept())?.draft).toMatchObject({
    chosen,
    terms: { quantity: "2", budget: "280000", budgetFor: "2", description: "Pour le salon." },
    extraZones: [ouaga2000],
  });
  expect(sent("POST", SEARCH)[0]?.body).toMatchObject({ quantity: 2, max_total_xof: 280_000 });

  await press("listed-edit");
  await type("ventilateur", "20000");
  await press("ask-go");
  const draft = (await kept())?.draft;
  expect(draft).toMatchObject({ words: "ventilateur", price: "20000", chosen: null, extraZones: [ouaga2000] });
  expect(draft).not.toHaveProperty("terms");
});

test("a family's models are one line away from the composer, and Garder toutes les marques keeps it", async () => {
  signIn();
  const chosen = { kind: "family" as const, id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 };
  await saveDraft(TAG, { words: "smart tv", price: "150000", chosen, keptAt: recently() });
  await open("/trouve-moi-ca/composer");
  await press("compose-choose-model");
  expect(await screen.findByTestId("find-family")).toBeTruthy();
  expect(screen.getByText(tb("find.precise"))).toBeTruthy();
  expect(await screen.findByTestId(`find-choose-${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByTestId(`find-choose-${TCL.id}`)).toBeTruthy();

  await press("find-keep-all");
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(await kept()).toMatchObject({ draft: { words: "smart tv", chosen } });
});

test("a model chosen among its family's is kept without a version: that list names none", async () => {
  signIn();
  await open(`/trouve-moi-ca/famille?id=${TV_FAMILY.id}`);
  await fireEvent.press(await screen.findByTestId(`find-choose-${TCL.id}`));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  const note = await kept();
  expect(note?.draft.chosen).toEqual({ kind: "variant", id: TCL.id, title: TCL.title });
});

test("a family without models yet says so, and still goes on with every brand", async () => {
  signIn();
  world.entries = [];
  await open(`/trouve-moi-ca/famille?id=${TV_FAMILY.id}`);
  expect(await screen.findByTestId("find-no-models")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("find-keep-all"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
});

test("a family no longer in the catalog, or an id that isn't a family, says so", async () => {
  signIn();
  await open(`/trouve-moi-ca/famille?id=${HISENSE.id}`);
  expect(await screen.findByTestId("find-family-gone")).toBeTruthy();
  expect(screen.queryByTestId("find-keep-all")).toBeNull();
});

test("an archived family says it's gone, though its models stay readable alone", async () => {
  signIn();
  world.families = [{ ...TV_FAMILY, status: "archived" }];
  await open(`/trouve-moi-ca/famille?id=${TV_FAMILY.id}`);
  expect(await screen.findByTestId("find-family-gone")).toBeTruthy();
  expect(screen.queryByTestId("find-keep-all")).toBeNull();
  expect(screen.queryByTestId(`find-choose-${HISENSE.id}`)).toBeNull();
});

test("a family the catalog answers NOT_FOUND for says it's gone", async () => {
  signIn();
  world.families = [];
  await open(`/trouve-moi-ca/famille?id=${TV_FAMILY.id}`);
  expect(await screen.findByTestId("find-family-gone")).toBeTruthy();
  expect(screen.queryByTestId("find-family-stopped")).toBeNull();
});

test("the draft is read only by the session that wrote it, never trusted when altered, and goes at sign-out", async () => {
  const at = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  await saveDraft("tag-a", { words: "smart tv", chosen: null, keptAt: at });
  expect(await readDraft("tag-a")).toEqual({ words: "smart tv", chosen: null, keptAt: at });
  // Another session's note is deleted, not read.
  expect(await readDraft("tag-b")).toBeNull();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();

  // A note the app didn't write: a chosen entry with an odd id, a title too long, words longer than a
  // guided message takes (Stage 2A: MOST_MESSAGE), a version under 1, a session with an odd id or
  // version; and one kept more than 7 days ago.
  const now = Date.now();
  const longAgo = new Date(now - (KEPT_DAYS * 24 + 1) * 60 * 60 * 1000).toISOString();
  const recent = new Date(now - 60 * 60 * 1000).toISOString();
  for (const draft of [
    { words: "tv", chosen: { kind: "variant", id: "../x", title: "TV" }, keptAt: recent },
    { words: "tv", chosen: { kind: "variant", id: "v1", title: "T".repeat(201) }, keptAt: recent },
    { words: "x".repeat(MOST_MESSAGE + 1), chosen: null, keptAt: recent },
    { words: "tv", chosen: { kind: "variant", id: "v1", title: "TV", version: 0 }, keptAt: recent },
    { words: "tv", chosen: null, keptAt: recent, guidance: { id: "../x", version: 1 } },
    { words: "tv", chosen: null, keptAt: recent, guidance: { id: "aig_1", version: 0 } },
    { words: "tv", chosen: null, keptAt: longAgo },
  ]) {
    await AsyncStorage.setItem(FIND_DRAFT, JSON.stringify({ tag: "tag-a", draft }));
    expect(await readDraft("tag-a")).toBeNull();
    expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  }

  await saveDraft("tag-a", { words: "smart tv", chosen: null, keptAt: at });
  await clearAccount();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});
