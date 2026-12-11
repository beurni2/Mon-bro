// B05 · Trouve-moi ça as a buyer uses it (docs/plans/stage-2-app-requests.md, part 4a), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the results are catalog entries alone, each photo labelled or the labelled placeholder (T66,
//   T71, FQ52); the search is sent when the buyer asks, with its words and at most 20 results;
// - a signed-in buyer's counts come from one `POST /v1/catalog/counts` of the page's ids, an entry
//   left out counting zero; a guest's search sends none and shows none (ai §7.3, T73);
// - choosing a model, or a family with "Garder toutes les marques", keeps it in the draft; coming
//   back opens on the draft's words, searched again;
// - offline, the words are kept on the phone with their time and nothing is sent; a failed search
//   says so, and "Réessayer" searches again;
// - the draft is read only by the session that wrote it, and goes at sign-out.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { readDraft, saveDraft } from "../src/requests/draft.ts";
import { clearAccount, FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  HISENSE,
  installFakeApi,
  refusal,
  removeFakeApi,
  reply,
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

async function search(words: string) {
  await fireEvent.changeText(await screen.findByTestId("find-words"), words);
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
}

const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: Record<string, unknown> });
};

const representative = tb("find.photoNoneSpoken", { kind: tb("find.photoKind.representative") });
const exact = tb("find.photoNoneSpoken", { kind: tb("find.photoKind.exact") });

test("a signed-in buyer's search shows the catalog's family and models, each photo labelled, counted once in Mes zones", async () => {
  signIn();
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2 };
  await open();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);
  await search("  smart tv 43 ");

  // One search, with the words and the page's size, not sent before the buyer asked.
  const searches = sent("GET", "/v1/catalog/entries");
  expect(searches).toHaveLength(1);
  const query = new URLSearchParams(searches[0]?.query);
  expect(query.get("q")).toBe("smart tv 43");
  expect(query.get("limit")).toBe("20");
  expect(query.get("kind")).toBeNull();

  expect(screen.getByText(tb("find.choose"))).toBeTruthy();
  expect(screen.getByTestId(`find-family-${TV_FAMILY.id}`)).toBeTruthy();
  expect(screen.getByText(tb("find.family"))).toBeTruthy();
  expect(screen.getByText(tb("find.allBrands"))).toBeTruthy();
  expect(screen.getByLabelText(representative)).toBeTruthy();
  expect(screen.getAllByLabelText(exact)).toHaveLength(2);
  expect(screen.getByText("Hisense 43″ Smart TV Wi-Fi")).toBeTruthy();
  expect(screen.getByText("TCL 43″ Smart TV Wi-Fi")).toBeTruthy();
  expect(screen.getByLabelText(`${tb("find.brand")}, Hisense`)).toBeTruthy();

  // The counts: one read of the page's ids; an entry the answer leaves out counts zero.
  const counts = sent("POST", "/v1/catalog/counts");
  expect(counts).toHaveLength(1);
  expect(counts[0]?.body).toEqual({ entry_ids: [TV_FAMILY.id, HISENSE.id, TCL.id] });
  expect(screen.getByText(tb("find.countFamily", { count: 3 }))).toBeTruthy();
  expect(screen.getByText(tb("find.countNote"))).toBeTruthy();
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));
  expect(screen.getByTestId(`find-count-${TCL.id}`).props.children).toBe(tb("find.modelCountNone"));
  expect(screen.getByText(tb("find.notAdded"))).toBeTruthy();
  expect(screen.getByTestId("find-zones")).toBeTruthy();

  // Catalog entries alone: no price, no shop, no plan, and nothing read but the search and counts.
  expect(screen.queryByText(/F\sCFA/)).toBeNull();
  const reads = new Set(world.calls.map((call) => call.path));
  expect([...reads].filter((path) => path.startsWith("/v1/catalog")).sort()).toEqual([
    "/v1/catalog/counts",
    "/v1/catalog/entries",
  ]);
  expect([...reads].some((path) => /offers|plans|branches|prices|intents/.test(path))).toBe(false);

  // The search is kept in Trouve-moi ça's draft, under this session.
  expect(await kept()).toMatchObject({ tag: TAG, draft: { words: "smart tv 43", chosen: null } });
});

test("a guest's search sends no count and shows none", async () => {
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2 };
  await open();
  await search("smart tv");
  expect(screen.getByTestId(`find-family-${TV_FAMILY.id}`)).toBeTruthy();
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(0);
  expect(screen.queryByTestId(`find-count-${TV_FAMILY.id}`)).toBeNull();
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  expect(screen.queryByText(tb("find.notAdded"))).toBeNull();
  expect(await kept()).toMatchObject({ tag: "guest", draft: { words: "smart tv" } });
});

test("a model chosen from the results is kept in the draft with its version, and Trouve-moi ça closes", async () => {
  signIn();
  await open();
  await search("smart tv");
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(await kept()).toMatchObject({
    tag: TAG,
    draft: { words: "smart tv", chosen: { kind: "variant", id: HISENSE.id, title: HISENSE.title, version: 1 } },
  });
});

test("Modèle à préciser shows the family's models and what it fixes; Garder toutes les marques keeps the family", async () => {
  signIn();
  await open();
  await search("smart tv");
  await fireEvent.press(screen.getByTestId(`find-see-${TV_FAMILY.id}`));
  await settle();
  expect(await screen.findByTestId("find-family")).toBeTruthy();
  expect(screen.getByText(tb("find.precise"))).toBeTruthy();
  expect(screen.getByTestId(`find-model-${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByTestId(`find-model-${TCL.id}`)).toBeTruthy();
  const family = within(screen.getByTestId("find-family-card"));
  expect(family.getByLabelText(`Smart TV, ${tb("find.required")}`)).toBeTruthy();
  expect(family.getByLabelText(`Wi-Fi, ${tb("find.required")}`)).toBeTruthy();
  expect(family.getByLabelText("Écran, 43 pouces")).toBeTruthy();
  expect(within(screen.getByTestId(`find-model-${HISENSE.id}`)).getByLabelText("Smart TV, Oui")).toBeTruthy();
  expect(screen.getByText(tb("find.keepChoice"))).toBeTruthy();
  // The family's page counts nothing: its frame draws no count.
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(1);

  await fireEvent.press(screen.getByTestId("find-keep-all"));
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(await kept()).toMatchObject({
    draft: { words: "smart tv", chosen: { kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 } },
  });
});

test("a model chosen on Modèle à préciser is kept without a version: its family's list names none", async () => {
  signIn();
  await open();
  await search("smart tv");
  await fireEvent.press(screen.getByTestId(`find-see-${TV_FAMILY.id}`));
  await settle();
  await fireEvent.press(await screen.findByTestId(`find-choose-${TCL.id}`));
  await settle();
  const note = await kept();
  expect(note?.draft.chosen).toEqual({ kind: "variant", id: TCL.id, title: TCL.title });
});

test("a family no longer in the catalog, or an id that isn't a family, says so", async () => {
  signIn();
  await open(`/trouve-moi-ca/famille?id=${HISENSE.id}`);
  expect(await screen.findByTestId("find-family-gone")).toBeTruthy();
  expect(screen.queryByTestId("find-keep-all")).toBeNull();
});

test("coming back opens on the draft's words, searched again", async () => {
  signIn();
  await saveDraft(TAG, { words: "smart tv", chosen: null, keptAt: "2026-12-09T07:00:00.000Z" });
  await open();
  expect(screen.getByTestId("find-words").props.value).toBe("smart tv");
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  expect(screen.getByTestId(`find-family-${TV_FAMILY.id}`)).toBeTruthy();
});

test("offline, the words are kept with their time and nothing is sent; Réessayer searches once online", async () => {
  signIn();
  await open();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await search("smart tv");
  expect(screen.getByTestId("find-offline")).toBeTruthy();
  expect(screen.getByText(tb("find.offlineBody"))).toBeTruthy();
  expect(screen.getByText(tb("find.offlineLater"))).toBeTruthy();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);
  const note = await kept();
  expect(note?.draft.words).toBe("smart tv");
  expect(Number.isNaN(Date.parse(String(note?.draft.keptAt)))).toBe(false);

  // Réessayer while still offline sends nothing; the search goes once the phone is online.
  await fireEvent.press(screen.getByTestId("find-retry"));
  await settle();
  expect(screen.getByTestId("find-offline")).toBeTruthy();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.queryByTestId("find-offline")).toBeNull();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  expect(screen.getByTestId(`find-family-${TV_FAMILY.id}`)).toBeTruthy();
});

test("a search that fails says so, and Réessayer searches again", async () => {
  const failed = () => refusal(500, "INTERNAL");
  reply("GET /v1/catalog/entries", failed(), failed(), failed());
  signIn();
  await open();
  await search("smart tv");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.getByTestId("find-failed")).toBeTruthy();
  expect(screen.getByText(tb("find.failedTitle"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("find-retry"));
  await settle();
  expect(screen.queryByTestId("find-failed")).toBeNull();
  expect(screen.getByTestId(`find-family-${TV_FAMILY.id}`)).toBeTruthy();
});

test("no match: Aucun produit trouvé, and Garder mon brouillon keeps the words and closes", async () => {
  signIn();
  await open();
  await search("riz parfumé");
  expect(screen.getByText(tb("find.noneTitle"))).toBeTruthy();
  expect(screen.getByTestId("find-none").props.children).toBe(tb("find.noneBody"));
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(0);
  await fireEvent.press(screen.getByTestId("find-keep-draft"));
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(await kept()).toMatchObject({ draft: { words: "riz parfumé", chosen: null } });
});

test("the draft is read only by the session that wrote it, never trusted when altered, and goes at sign-out", async () => {
  await saveDraft("tag-a", { words: "smart tv", chosen: null, keptAt: "2026-12-09T07:00:00.000Z" });
  expect(await readDraft("tag-a")).toEqual({ words: "smart tv", chosen: null, keptAt: "2026-12-09T07:00:00.000Z" });
  // Another session's note is deleted, not read.
  expect(await readDraft("tag-b")).toBeNull();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();

  // A note the app didn't write: a chosen entry with an odd id, a URL that isn't https, words too long.
  for (const draft of [
    { words: "tv", chosen: { kind: "variant", id: "../x", title: "TV" }, keptAt: "2026-12-09T07:00:00.000Z" },
    {
      words: "tv",
      chosen: { kind: "variant", id: "v1", title: "TV", image: { kind: "exact", alt: "", url: "http://x" } },
      keptAt: "2026-12-09T07:00:00.000Z",
    },
    { words: "x".repeat(101), chosen: null, keptAt: "2026-12-09T07:00:00.000Z" },
    { words: "tv", chosen: { kind: "variant", id: "v1", title: "TV", version: 0 }, keptAt: "2026-12-09T07:00:00.000Z" },
  ]) {
    await AsyncStorage.setItem(FIND_DRAFT, JSON.stringify({ tag: "tag-a", draft }));
    expect(await readDraft("tag-a")).toBeNull();
    expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  }

  await saveDraft("tag-a", { words: "smart tv", chosen: null, keptAt: "2026-12-09T07:00:00.000Z" });
  await clearAccount();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});
