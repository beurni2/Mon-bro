// B05 · Trouve-moi ça as a buyer uses it (docs/plans/stage-2-app-requests.md, part 4a), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the results are catalog entries alone, each photo labelled or the labelled placeholder (T66,
//   T71, FQ52); the search is sent when the buyer asks, with its words and at most 20 results;
// - a signed-in buyer's counts come from one `POST /v1/catalog/counts` of the page's ids, an entry
//   left out counting zero; a guest's search sends none and shows none (ai §7.3, T73);
// - choosing a model, or a family with "Garder toutes les marques", keeps it in the draft and opens
//   the composer (part 4b, tests/compose.test.tsx); coming back opens on the draft's words, searched
//   again;
// - offline, the words are kept on the phone with their time and nothing is sent; a failed search
//   says so, and "Réessayer" searches again; leaving by Android's Back keeps the words typed;
// - a count is drawn only as the server answered it for Mes zones: none for an entry it left out,
//   read again when Mes zones change, none once a refresh failed;
// - the draft is read only by the session that wrote it, for 7 days at most, and goes at sign-out.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { MOST_MESSAGE } from "../src/api/guidance.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { KEPT_DAYS, readDraft, saveDraft } from "../src/requests/draft.ts";
import { clearAccount, FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  held,
  HISENSE,
  installFakeApi,
  ouaga2000,
  pressBack,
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

test("a signed-in buyer's search shows one row per product of the catalog, each with its count in Mes zones", async () => {
  signIn();
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2, [TCL.id]: 0 };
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
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
  // Each product once, the whole row its target, heard with what it shows.
  const row = screen.getByTestId(`find-choose-${TV_FAMILY.id}`);
  expect(row.props.accessibilityRole).toBe("button");
  expect(within(row).getByText(TV_FAMILY.title)).toBeTruthy();
  expect(within(row).getByText(tb("compose.allBrands"))).toBeTruthy();
  expect(screen.getByText("Hisense 43″ Smart TV Wi-Fi")).toBeTruthy();
  expect(screen.getByText("TCL 43″ Smart TV Wi-Fi")).toBeTruthy();
  // No photo in the catalog, no empty frame; and what the title says isn't said again.
  expect(screen.queryByTestId(`find-photo-${HISENSE.id}`)).toBeNull();
  expect(screen.queryByText("Hisense")).toBeNull();

  // The counts: one read of the page's ids; zero as zero.
  const counts = sent("POST", "/v1/catalog/counts");
  expect(counts).toHaveLength(1);
  expect(counts[0]?.body).toEqual({ entry_ids: [TV_FAMILY.id, HISENSE.id, TCL.id] });
  expect(screen.getByTestId(`find-count-${TV_FAMILY.id}`).props.children).toBe(tb("find.modelCount", { count: 3 }));
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));
  expect(screen.getByTestId(`find-count-${TCL.id}`).props.children).toBe(tb("find.modelCountNone"));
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

test("an approved photo shows beside its product with its kind, on the results and the composer (T71)", async () => {
  signIn();
  const image = {
    id: "img_hisense",
    kind: "exact" as const,
    alt_text: "Téléviseur Hisense noir, de face",
    sizes: [160, 320, 640, 1200].map((width) => ({
      width,
      url: `https://storage.example/catalog/hisense/${String(width)}.webp`,
    })),
  };
  const shown = { ...image, id: "img_family", kind: "representative" as const, alt_text: "Téléviseur, de face" };
  world.entries = world.entries.map((one) => (one.id === HISENSE.id ? { ...one, image } : one));
  world.families = world.families.map((one) => (one.id === TV_FAMILY.id ? { ...one, image: shown } : one));
  await open();
  await search("smart tv");
  const spoken = tb("find.photoSpokenOf", { alt: image.alt_text, kind: tb("find.photoKind.exact") });
  const hidden = { includeHiddenElements: true };
  const row = within(screen.getByTestId(`find-choose-${HISENSE.id}`));
  expect(row.getByTestId(`find-photo-${HISENSE.id}`, hidden)).toBeTruthy();
  expect(row.getByText(tb("find.photoKind.exact"), hidden)).toBeTruthy();
  expect(String(screen.getByTestId(`find-choose-${HISENSE.id}`).props.accessibilityLabel)).toContain(spoken);
  expect(screen.queryByTestId(`find-photo-${TCL.id}`, hidden)).toBeNull();
  // A family's photo says it stands for its models.
  const ofFamily = screen.getByTestId(`find-choose-${TV_FAMILY.id}`);
  expect(within(ofFamily).getByText(tb("find.photoKind.representative"), hidden)).toBeTruthy();
  expect(String(ofFamily.props.accessibilityLabel)).toContain(
    tb("find.photoSpokenOf", { alt: shown.alt_text, kind: tb("find.photoKind.representative") }),
  );
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  const product = within(screen.getByTestId("compose-product"));
  expect(product.getByTestId(`find-photo-${HISENSE.id}`)).toBeTruthy();
  expect(product.getByLabelText(spoken)).toBeTruthy();
});

test("an entry the counts' answer leaves out draws no count", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open();
  await search("smart tv");
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(1);
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));
  expect(screen.queryByTestId(`find-count-${TV_FAMILY.id}`)).toBeNull();
  expect(screen.queryByTestId(`find-count-${TCL.id}`)).toBeNull();
});

test("the counts are read again when Mes zones change, and none is drawn once a refresh failed", async () => {
  signIn();
  world.counts = { [TV_FAMILY.id]: 3 };
  await open();
  await search("smart tv");
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(1);
  expect(screen.getByTestId(`find-count-${TV_FAMILY.id}`)).toBeTruthy();

  // Ben adds Ouaga 2000 elsewhere: the profile read again, the counts too, for the new zones.
  world.profile = { ...world.profile, zones: [...world.profile.zones, ouaga2000], version: 5 };
  world.counts = { [TV_FAMILY.id]: 4 };
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.me() });
  });
  await settle();
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(2);
  expect(screen.getByTestId(`find-count-${TV_FAMILY.id}`).props.children).toBe(tb("find.modelCount", { count: 4 }));

  // A refresh that fails leaves no number standing as if current.
  const failed = () => refusal(500, "INTERNAL");
  reply("POST /v1/catalog/counts", failed(), failed(), failed());
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.queryByTestId(`find-count-${TV_FAMILY.id}`)).toBeNull();
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
});

// The api lane's count limit (PR #144): 60 reads in 10 minutes per account, past which the counts
// answer 429 RATE_LIMITED with the server's wait, before anything is looked up.
const limited = (seconds?: number) =>
  refusal(429, "RATE_LIMITED", seconds === undefined ? {} : { retry_after_seconds: seconds });
const countReads = () => sent("POST", "/v1/catalog/counts").length;

test("under the count limit, a refresh keeps the counts read in the window, read again once the server's wait ends", async () => {
  signIn();
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2 };
  await open();
  await search("smart tv");
  expect(countReads()).toBe(1);

  reply("POST /v1/catalog/counts", limited(120));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(countReads()).toBe(2);
  expect(screen.getByTestId(`find-count-${TV_FAMILY.id}`).props.children).toBe(tb("find.modelCount", { count: 3 }));
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));

  // Nothing more is asked until the server's wait ends; then one read, whose counts are shown.
  world.counts = { [TV_FAMILY.id]: 5, [HISENSE.id]: 2 };
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100_000);
  });
  expect(countReads()).toBe(2);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20_000);
  });
  expect(countReads()).toBe(3);
  expect(screen.getByTestId(`find-count-${TV_FAMILY.id}`).props.children).toBe(tb("find.modelCount", { count: 5 }));
});

test("under the count limit, a new search shows the counts read in the window for the same entries, none for others", async () => {
  signIn();
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2, [TCL.id]: 1 };
  await open();
  await search("hisense");
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));

  reply("POST /v1/catalog/counts", limited(300));
  await search("smart tv");
  expect(countReads()).toBe(2);
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 2 }));
  // Never a guessed count: the family and TCL weren't counted before.
  expect(screen.queryByTestId(`find-count-${TV_FAMILY.id}`)).toBeNull();
  expect(screen.queryByTestId(`find-count-${TCL.id}`)).toBeNull();
});

test("under the count limit, counts read over 10 minutes before, or in other zones, aren't kept", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open();
  await search("hisense");
  expect(screen.getByTestId(`find-count-${HISENSE.id}`)).toBeTruthy();

  // Mes zones change and their read is refused: the count read for the zones before isn't theirs.
  world.profile = { ...world.profile, zones: [...world.profile.zones, ouaga2000], version: 5 };
  reply("POST /v1/catalog/counts", limited(60));
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.me() });
  });
  await settle();
  expect(countReads()).toBe(2);
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();

  // The wait ends: read again for these zones. Ten minutes later, a refused refresh keeps nothing.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(61_000);
  });
  expect(countReads()).toBe(3);
  expect(screen.getByTestId(`find-count-${HISENSE.id}`)).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10 * 60_000);
  });
  reply("POST /v1/catalog/counts", limited(60));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(countReads()).toBe(4);
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
});

test("a count refusal with no wait asks nothing more by itself, and the next search reads the counts", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2, [TCL.id]: 1 };
  await open();
  reply("POST /v1/catalog/counts", limited());
  await search("hisense");
  expect(countReads()).toBe(1);
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10 * 60_000);
  });
  expect(countReads()).toBe(1);

  await search("tcl");
  expect(countReads()).toBe(2);
  expect(screen.getByTestId(`find-count-${TCL.id}`).props.children).toBe(tb("find.modelCountOne"));
});

test("under the count limit, a kept count goes from the screen once its read is 10 minutes old, while B05 stays open", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open();
  await search("hisense");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(9 * 60_000);
  });
  reply("POST /v1/catalog/counts", limited(600));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(countReads()).toBe(2);
  expect(screen.getByTestId(`find-count-${HISENSE.id}`)).toBeTruthy();

  // A minute later the count read first is 10 minutes old: it goes, though the wait goes on.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  expect(countReads()).toBe(2);
});

test("under the count limit, no kept count is drawn while the read at the wait's end is under way", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open();
  await search("hisense");
  reply("POST /v1/catalog/counts", limited(60));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(screen.getByTestId(`find-count-${HISENSE.id}`)).toBeTruthy();

  const read = held();
  reply("POST /v1/catalog/counts", read.reply);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  expect(countReads()).toBe(3);
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  world.counts = { [HISENSE.id]: 5 };
  await read.release();
  await settle();
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 5 }));
});

test("under the count limit, back on B05 an hour later, no kept count is drawn while the read is under way, nor the old one after", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await search("hisense");
  reply("POST /v1/catalog/counts", limited(600));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(screen.getByTestId(`find-count-${HISENSE.id}`)).toBeTruthy();
  expect(await pressBack()).toBe(true);
  await settle();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60 * 60_000);
  });
  // Left, B05 asked nothing when its wait ended.
  expect(countReads()).toBe(2);

  let answer: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    answer = resolve;
  });
  reply("POST /v1/catalog/counts", () => gate.then(() => limited(600)));
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  expect(await screen.findByTestId(`find-choose-${HISENSE.id}`)).toBeTruthy();
  expect(countReads()).toBe(3);
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  await act(async () => {
    answer();
    await gate;
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
});

test("under the count limit, the wait's read goes with the search it was for and with B05 left", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2, [TCL.id]: 1 };
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await search("hisense");
  reply("POST /v1/catalog/counts", limited(300));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(countReads()).toBe(2);
  // A new search, answered: the refused read's wait asks nothing when it ends.
  await search("tcl");
  expect(countReads()).toBe(3);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400_000);
  });
  expect(countReads()).toBe(3);

  reply("POST /v1/catalog/counts", limited(300));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(countReads()).toBe(4);
  // B05 left: nothing is asked when the wait ends.
  expect(await pressBack()).toBe(true);
  await settle();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400_000);
  });
  expect(countReads()).toBe(4);
});

test("under the count limit, B05 under the composer reads nothing until it's shown again, then reads once the wait has ended", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await search("hisense");
  reply("POST /v1/catalog/counts", limited(300));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(countReads()).toBe(2);
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400_000);
  });
  expect(countReads()).toBe(2);

  world.counts = { [HISENSE.id]: 4 };
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(countReads()).toBe(3);
  expect(screen.getByTestId(`find-count-${HISENSE.id}`).props.children).toBe(tb("find.modelCount", { count: 4 }));
});

test("the phone's clock set back while B05 is under the composer: its counts are read again after the server's wait, not an hour on (T1)", async () => {
  signIn();
  world.counts = { [HISENSE.id]: 2 };
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await search("hisense");
  reply("POST /v1/catalog/counts", limited(300));
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: ["counts"] });
    await jest.advanceTimersByTimeAsync(1000);
  });
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  jest.setSystemTime(Date.now() - 3_600_000);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(countReads()).toBe(2);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(301_000);
  });
  expect(countReads()).toBe(3);
});

test("a guest's search sends no count and shows none", async () => {
  world.counts = { [TV_FAMILY.id]: 3, [HISENSE.id]: 2 };
  await open();
  await search("smart tv");
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(0);
  expect(screen.queryByTestId(`find-count-${TV_FAMILY.id}`)).toBeNull();
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  expect(await kept()).toMatchObject({ tag: "guest", draft: { words: "smart tv" } });
});

test("« Rechercher » sends the words as the keyboard's key does, held while the search is read (handoff 4's part 3, F01 to F03)", async () => {
  await open();
  await fireEvent.changeText(await screen.findByTestId("find-words"), "smart tv");
  const read = held();
  reply("GET /v1/catalog/entries", read.reply);
  await fireEvent.press(screen.getByTestId("find-words-search"));
  await settle();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  expect(screen.getByTestId("find-words-search").props.accessibilityState).toMatchObject({ disabled: true });
  // The keyboard's key is held with it (part 3's decision 1): other words wait for the answer.
  await fireEvent.changeText(screen.getByTestId("find-words"), "tcl");
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  await read.release();
  await settle();
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
  expect(screen.getByTestId("find-words-search").props.accessibilityState).toMatchObject({ disabled: false });
});

test("a full page of 20 results asks for more words; fewer ask nothing (handoff 4's part 3)", async () => {
  world.entries = [
    ...world.entries,
    ...Array.from({ length: 20 }, (_, index) => ({ ...HISENSE, id: `${HISENSE.id}_${String(index)}` })),
  ];
  await open();
  await search("smart tv");
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  expect(screen.getByTestId("find-capped")).toBeTruthy();
  const capped = within(screen.getByTestId("find-capped"));
  expect(capped.getByText(tb("find.cappedTitle", { count: 20 }))).toBeTruthy();
  expect(capped.getByText(tb("find.cappedBody"))).toBeTruthy();
  await search("tcl");
  expect(screen.getByTestId(`find-choose-${TCL.id}`)).toBeTruthy();
  expect(screen.queryByTestId("find-capped")).toBeNull();
});

test("a model chosen from the results is kept in the draft with its version, and the composer opens", async () => {
  signIn();
  await open();
  await search("smart tv");
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(await kept()).toMatchObject({
    tag: TAG,
    draft: { words: "smart tv", chosen: { kind: "variant", id: HISENSE.id, title: HISENSE.title, version: 1 } },
  });
});

test("a choice opens one composer, and Continuer keeps the product and its fields over words typed after the search", async () => {
  signIn();
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await search("smart tv");
  await fireEvent.changeText(screen.getByTestId("find-words"), "autre chose");
  // Two quick taps on the same button.
  const choice = screen.getByTestId(`find-choose-${HISENSE.id}`);
  await fireEvent.press(choice);
  await fireEvent.press(choice);
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  // One composer: back from it is B05 again, whose choice opens it once more.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  await fireEvent.press(await screen.findByTestId("compose-precise"));
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Pour le salon.");
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "150000");
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(await screen.findByTestId("preview")).toBeTruthy();
  expect(await kept()).toMatchObject({
    tag: TAG,
    draft: { chosen: { id: HISENSE.id }, terms: { description: "Pour le salon.", budget: "150000" } },
  });
});

test("a family chosen opens the composer at once; its models are one line away, and Garder toutes les marques keeps it", async () => {
  signIn();
  await open();
  await search("smart tv");
  await fireEvent.press(screen.getByTestId(`find-choose-${TV_FAMILY.id}`));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(await kept()).toMatchObject({
    draft: { words: "smart tv", chosen: { kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 } },
  });
  await fireEvent.press(screen.getByTestId("compose-choose-model"));
  await settle();
  expect(await screen.findByTestId("find-family")).toBeTruthy();
  expect(screen.getByText(tb("find.precise"))).toBeTruthy();
  expect(await screen.findByTestId(`find-choose-${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByTestId(`find-choose-${TCL.id}`)).toBeTruthy();
  // The family's page counts nothing.
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(1);

  await fireEvent.press(screen.getByTestId("find-keep-all"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(await kept()).toMatchObject({
    draft: { words: "smart tv", chosen: { kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 } },
  });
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

test("Android's Back keeps the words typed, not yet searched", async () => {
  signIn();
  await open("/accueil");
  await act(() => {
    navigation.push("/trouve-moi-ca");
  });
  await settle();
  await fireEvent.changeText(await screen.findByTestId("find-words"), "ventilateur");
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);
  expect(await kept()).toMatchObject({ tag: TAG, draft: { words: "ventilateur", chosen: null } });
});

test("coming back opens on the draft's words, searched again", async () => {
  signIn();
  await saveDraft(TAG, { words: "smart tv", chosen: null, keptAt: new Date(Date.now() - 60_000).toISOString() });
  await open();
  expect(screen.getByTestId("find-words").props.value).toBe("smart tv");
  // There's something to read: the keyboard stays down.
  expect(screen.getByTestId("find-words").props.autoFocus).toBe(false);
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(1);
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
});

test("offline, the words are kept with their time and nothing is sent; Réessayer searches once online", async () => {
  signIn();
  await open();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await search("smart tv");
  expect(screen.getByTestId("find-offline")).toBeTruthy();
  expect(screen.getByText(tb("find.offlineTitle"))).toBeTruthy();
  expect(screen.getByText(tb("find.offlineBody"))).toBeTruthy();
  expect(screen.getByText(tb("find.offlineLater"))).toBeTruthy();
  expect(sent("GET", "/v1/catalog/entries")).toHaveLength(0);
  const note = await kept();
  expect(note?.draft.words).toBe("smart tv");
  const keptAt = new Date(String(note?.draft.keptAt));
  // The kept time, in branch time, and in full to a screen reader (T4).
  const line = screen.getByTestId("find-kept-at");
  expect(line.props.children).toBe(tb("find.keptAt", { date: formatDateTime(keptAt, { now: new Date() }) }));
  expect(line.props.accessibilityLabel).toBe(tb("find.keptAt", { date: formatFullDateTime(keptAt) }));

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
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
});

test("offline with words the phone couldn't keep, the panel claims nothing kept", async () => {
  signIn();
  await open();
  await act(() => {
    onlineManager.setOnline(false);
  });
  jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("full"));
  await search("smart tv");
  expect(screen.getByTestId("find-offline")).toBeTruthy();
  expect(screen.queryByText(tb("find.offlineTitle"))).toBeNull();
  expect(screen.getByText(tb("find.familyOfflineTitle"))).toBeTruthy();
  expect(screen.queryByTestId("find-kept-at")).toBeNull();
  expect(await kept()).toBeNull();
  await act(() => {
    onlineManager.setOnline(true);
  });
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
  expect(screen.getByTestId(`find-choose-${TV_FAMILY.id}`)).toBeTruthy();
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
