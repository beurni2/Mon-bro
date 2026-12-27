// A private photo on a page (T14, T52; docs/plans/app-photos.md): its small copy loads with the page, the
// whole one only when it's opened, in the buyer's offer and in the shop's request. Reading the page again
// loads neither again; one that couldn't be loaded is tried again, at its newest address. Nothing of either
// is cached, or reaches the phone's storage.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo, ScrollView, StyleSheet, type ViewStyle } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, tp } from "../src/copy/index.ts";
import {
  addLead,
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  published,
  registered,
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

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};

const STORAGE = "https://photos.example";
type Photo = { id: string; url: string; small_url?: string; url_expires_at: string };
/** A photo as an answer signs it, its addresses good for an hour from `at`. */
const signed = (n: number, turn = 1, at = world.intentTime): Photo => ({
  id: `pho_${String(n)}`,
  url: `${STORAGE}/${String(n)}.jpg?token=sentinel-${String(turn)}`,
  small_url: `${STORAGE}/${String(n)}-small.jpg?token=sentinel-${String(turn)}`,
  url_expires_at: new Date(Date.parse(at) + 3_600_000).toISOString(),
});
/** The server's clock moved on, for the buyer's answers and the shop's. */
const later = (minutes: number) => {
  world.intentTime = new Date(Date.parse(world.intentTime) + minutes * 60_000).toISOString();
  for (const leads of world.leads.values()) for (const lead of leads) lead.server_time = world.intentTime;
};

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

type Opened = {
  on: { id: string; photos: Photo[] };
  /** The testID of its `n`th photo. */
  image: (n: number) => string;
  key: readonly unknown[];
  path: string;
};
/** The two pages that show one, each with its photos, its image's testID and what reads it again. */
const PAGES = {
  "the buyer's offer": async (photos: Photo[]): Promise<Opened> => {
    signIn();
    const intent = published({ offers_received: 1 });
    const offer = theirOffer(intent, { photos });
    await renderRouter(app, { initialUrl: `/recherches/${intent.id}/offre?offre=${offer.id}` });
    await settle();
    return {
      on: offer as typeof offer & { photos: Photo[] },
      image: (n: number) => `offer-photo-pho_${String(n)}`,
      key: keys.theirOffer(offer.id),
      path: `/v1/offers/${offer.id}`,
    };
  },
  "the shop's request": async (photos: Photo[]): Promise<Opened> => {
    signIn();
    addMerchant("Maison Awa", [gounghin], "approved");
    registered("brn_mer_1_1", TCL);
    const lead = addLead("brn_mer_1_1", { photos });
    await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${lead.id}` });
    await settle();
    return {
      on: lead,
      image: (n: number) => `lead-photo-pho_${String(n)}`,
      key: keys.branch("brn_mer_1_1", "lead", lead.id),
      path: `/v1/branches/brn_mer_1_1/leads/${lead.id}`,
    };
  },
};
const pages = Object.keys(PAGES) as (keyof typeof PAGES)[];

const source = (testID: string) => (screen.getByTestId(testID).props as { source: { uri: string }[] }).source[0]?.uri;
/** Every address the page draws, in its images or anywhere else. */
const drawn = () => JSON.stringify(screen.toJSON());
const happens = (testID: string, name: "load" | "error") =>
  fireEvent(screen.getByTestId(testID), name, {
    nativeEvent:
      name === "error" ? { error: "HTTP 400" } : { cacheType: "none", source: { url: "", width: 1, height: 1 } },
  });
/** The page read again, `minutes` later, each photo signed anew. */
const readAgain = async (one: Opened, turn: number, minutes = 1) => {
  later(minutes);
  one.on.photos = one.on.photos.map((_, index) => signed(index + 1, turn));
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: one.key });
  });
};
/** What a small photo opens, once its box is measured. */
const openWhole = async (image: string) => {
  await press(`${image}-open`);
  await fireEvent(screen.getByTestId(`${image}-whole-box`), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 325, height: 500 } },
  });
  return `${image}-whole`;
};
const online = (yes: boolean) =>
  act(() => {
    onlineManager.setOnline(yes);
  });
const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");

describe.each(pages)("%s", (page) => {
  const words =
    page === "the buyer's offer"
      ? {
          line: tb("compare.itemPhotosLine"),
          label: tb("compare.itemPhoto"),
          spoken: tb("compare.itemPhotoSpoken"),
          second: tb("compare.itemPhotoSpokenOf", { n: 2, total: 2 }),
          hint: tb("compare.itemPhotoHint"),
          failed: tb("find.photoFailed"),
          loading: tb("prefs.loading"),
        }
      : {
          line: tp("leads.photoLine"),
          label: tp("leads.photoPrivate"),
          spoken: tp("leads.photoSpoken"),
          second: tp("leads.photoSpokenOf", { n: 2, total: 2 }),
          hint: tp("leads.photoHint"),
          failed: tp("products.photoFailed"),
          loading: tp("loading"),
        };

  test("the small photos load with the page, the whole one only once it's opened", async () => {
    const { image } = await PAGES[page]([signed(1), signed(2)]);
    for (const n of [1, 2]) {
      expect(source(image(n))).toBe(signed(n).small_url);
      // Never cached, in memory or on disk (T14).
      expect(screen.getByTestId(image(n)).props.cachePolicy).toBe("none");
    }
    expect(drawn()).not.toContain(signed(1).url);
    expect(drawn()).not.toContain(signed(2).url);

    const whole = await openWhole(image(2));
    expect(source(`${whole}-image`)).toBe(signed(2).url);
    expect(screen.getByTestId(`${whole}-image`).props.cachePolicy).toBe("none");
    expect(drawn()).not.toContain(signed(1).url);

    focus.mockClear();
    await press(`${whole}-close`);
    expect(screen.queryByTestId(`${whole}-image`)).toBeNull();
    // A reader is back on the photo it opened.
    const [target, event] = focus.mock.calls.at(-1) ?? [];
    expect(event).toBe("focus");
    expect((target as { props?: { testID?: string } } | undefined)?.props?.testID).toBe(`${image(2)}-open`);
  });

  test("how to see one larger is said on the page and to a screen reader, each by its place", async () => {
    const { image } = await PAGES[page]([signed(1), signed(2)]);
    expect(screen.getByText(words.line)).toBeTruthy();
    expect(screen.getByTestId(`${image(2)}-open`).props).toMatchObject({
      accessibilityRole: "imagebutton",
      accessibilityLabel: words.second,
      accessibilityHint: words.hint,
    });
  });

  test("a small photo has its label until it has loaded, and says when it can't be", async () => {
    const { image } = await PAGES[page]([signed(1)]);
    const box = `${image(1)}-open`;
    expect(screen.getByText(words.label)).toBeTruthy();
    expect(screen.queryByText(words.failed)).toBeNull();
    // Nothing of the image is drawn over the label before it has loaded.
    expect(StyleSheet.flatten(screen.getByTestId(image(1)).props.style as ViewStyle)?.backgroundColor).toBeUndefined();
    await happens(image(1), "load");
    expect(screen.queryByText(words.label)).toBeNull();
    expect(screen.getByTestId(box).props.accessibilityLabel).toBe(words.spoken);

    await happens(image(1), "error");
    expect(screen.getByText(words.label)).toBeTruthy();
    expect(screen.getByText(words.failed)).toBeTruthy();
    expect(screen.getByTestId(box).props.accessibilityLabel).toBe(`${words.spoken}. ${words.failed}`);
  });

  test("a photo with no small copy shows the whole one", async () => {
    const old = signed(1);
    delete old.small_url;
    const { image } = await PAGES[page]([old]);
    expect(source(image(1))).toBe(old.url);
  });

  test("read again, no photo is loaded again, whatever its new address: loading, or loaded", async () => {
    const one = await PAGES[page]([signed(1)]);
    const whole = await openWhole(one.image(1));
    await readAgain(one, 2);
    expect(source(one.image(1))).toBe(signed(1).small_url);
    expect(source(`${whole}-image`)).toBe(signed(1).url);
    await happens(one.image(1), "load");
    await happens(`${whole}-image`, "load");
    await readAgain(one, 3, 90);
    expect(source(one.image(1))).toBe(signed(1).small_url);
    expect(source(`${whole}-image`)).toBe(signed(1).url);
  });

  test("one whose address ended is loaded at the newest at once", async () => {
    const one = await PAGES[page]([signed(1)]);
    await readAgain(one, 2, 61);
    await happens(one.image(1), "error");
    expect(source(one.image(1))).toBe(signed(1, 2).small_url);
    expect(screen.queryByText(words.failed)).toBeNull();
  });

  test("one that couldn't be loaded is tried again with the next answer, then when the network is back", async () => {
    const one = await PAGES[page]([signed(1)]);
    await happens(one.image(1), "error");
    expect(screen.queryByTestId(one.image(1))).toBeNull();
    await readAgain(one, 2);
    expect(source(one.image(1))).toBe(signed(1, 2).small_url);
    await happens(one.image(1), "error");
    expect(screen.queryByTestId(one.image(1))).toBeNull();
    // Without a network it isn't tried.
    await online(false);
    expect(screen.queryByTestId(one.image(1))).toBeNull();
    await online(true);
    expect(source(one.image(1))).toBe(signed(1, 2).small_url);
    // Loaded at last, it stays at that address.
    await happens(one.image(1), "load");
    await readAgain(one, 3);
    expect(source(one.image(1))).toBe(signed(1, 2).small_url);
  });

  test("while it's tried again, a newer answer doesn't start it over", async () => {
    const one = await PAGES[page]([signed(1)]);
    await happens(one.image(1), "error");
    await online(false);
    await online(true);
    await readAgain(one, 2);
    expect(source(one.image(1))).toBe(signed(1).small_url);
  });

  test("one that never answers can be tried again: with the next answer, or by « Réessayer »", async () => {
    const one = await PAGES[page]([signed(1)]);
    const whole = await openWhole(one.image(1));
    const first = [screen.getByTestId(one.image(1)), screen.getByTestId(`${whole}-image`)];
    await act(() => jest.advanceTimersByTimeAsync(29_000));
    expect(screen.queryByTestId(`${whole}-retry`)).toBeNull();
    await act(() => jest.advanceTimersByTimeAsync(2_000));
    // Still loading, and said so: it may only be slow.
    expect(screen.getByTestId(`${whole}-image`)).toBe(first[1]);
    expect(screen.getByText(words.loading)).toBeTruthy();
    await press(`${whole}-retry`);
    expect(screen.getByTestId(`${whole}-image`)).not.toBe(first[1]);
    await readAgain(one, 2);
    expect(source(one.image(1))).toBe(signed(1, 2).small_url);
    expect(screen.getByTestId(one.image(1))).not.toBe(first[0]);
  });

  test("a photo that takes another's place starts at its own address", async () => {
    const one = await PAGES[page]([signed(1), signed(2)]);
    await happens(one.image(1), "load");
    one.on.photos = [signed(2, 2)];
    later(1);
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: one.key });
    });
    expect(screen.queryByTestId(one.image(1))).toBeNull();
    // The second was there already: it stays as it was.
    expect(source(one.image(2))).toBe(signed(2).small_url);
    expect(drawn()).not.toContain(signed(1).small_url);
  });

  test("a photo that can't be loaded reads the page again only when it's asked to", async () => {
    const one = await PAGES[page]([signed(1)]);
    const reads = () => sent("GET", one.path).length;
    const whole = await openWhole(one.image(1));
    const before = reads();
    await happens(one.image(1), "error");
    await happens(`${whole}-image`, "error");
    await settle();
    expect(reads()).toBe(before);
    await press(`${whole}-retry`);
    expect(reads()).toBe(before + 1);
  });

  test("Android's back closes the open photo", async () => {
    const { image } = await PAGES[page]([signed(1)]);
    const whole = await openWhole(image(1));
    await fireEvent(screen.getByTestId(`${whole}-window`), "requestClose");
    expect(screen.queryByTestId(`${whole}-image`)).toBeNull();
  });

  test("« Réessayer » reads the page again and tries at once, then at the new address", async () => {
    const one = await PAGES[page]([signed(1)]);
    const whole = await openWhole(one.image(1));
    said.mockClear();
    await happens(`${whole}-image`, "error");
    expect(said).toHaveBeenCalledWith(words.failed);
    expect(screen.queryByTestId(`${whole}-image`)).toBeNull();
    later(61);
    one.on.photos = [signed(1, 2)];
    const reading = held();
    reply(`GET ${one.path}`, reading.reply);
    await press(`${whole}-retry`);
    // At once, with what it has; the button stays, held, for a reader whose focus is on it.
    expect(source(`${whole}-image`)).toBe(signed(1).url);
    expect(screen.getByTestId(`${whole}-retry`).props.accessibilityState).toMatchObject({ busy: true });
    await reading.release();
    await settle();
    await happens(`${whole}-image`, "error");
    expect(source(`${whole}-image`)).toBe(signed(1, 2).url);
    said.mockClear();
    await happens(`${whole}-image`, "load");
    expect(said).toHaveBeenCalledWith(words.spoken);
    expect(screen.queryByTestId(`${whole}-retry`)).toBeNull();
  });

  test("no address of a photo reaches the phone's storage (T14)", async () => {
    const { image } = await PAGES[page]([signed(1)]);
    said.mockClear();
    const whole = await openWhole(image(1));
    await happens(`${whole}-image`, "load");
    expect(drawn()).toContain("sentinel-");
    expect(persisted()).not.toContain("sentinel-");
    // Nor anything a screen reader hears.
    const heard = [...drawn().matchAll(/"accessibility(?:Label|Hint)":"([^"]*)"/gu)].map(([, words]) => words);
    expect(heard).toContain(words.spoken);
    expect([...heard, ...said.mock.calls.map(([one]) => one)].join("\n")).not.toContain("https://");
  });
});

test("the open photo says it's loading, under nothing, then shows larger where it's pressed, and whole again", async () => {
  const { image } = await PAGES["the buyer's offer"]([signed(1)]);
  const whole = await openWhole(image(1));
  expect(screen.getByText(tb("prefs.loading"))).toBeTruthy();
  const picture = () => screen.getByTestId(`${whole}-image`).props.style as ViewStyle;
  /** The size it's laid out at, which is never the one that changes. */
  const laid = () =>
    StyleSheet.flatten(screen.getByTestId(`${whole}-image`).parent?.props.style as ViewStyle | undefined)?.width;
  expect(StyleSheet.flatten(picture())?.backgroundColor).toBeUndefined();
  const larger = () => screen.getByTestId(`${whole}-larger`);
  /** Whether it moves under the finger: until it's larger, the sheet does. */
  const moves = () =>
    ["across", "down"].map((way) => screen.getByTestId(`${whole}-${way}`).props.scrollEnabled as boolean);
  /** What it's moved to once its new size is laid out. */
  const movedTo = async () => {
    const { scrollTo } = ScrollView.prototype as unknown as { scrollTo: jest.Mock };
    scrollTo.mockClear();
    for (const way of ["across", "down"]) await fireEvent(screen.getByTestId(`${whole}-${way}`), "contentSizeChange");
    return scrollTo.mock.calls.map(([to]: unknown[]) => to);
  };
  const size = () => StyleSheet.flatten(larger().props.style as ViewStyle)?.width;
  // Nothing to look at yet.
  await fireEvent.press(larger(), { nativeEvent: { locationX: 100, locationY: 80 } });
  expect(size()).toBe(322);

  await happens(`${whole}-image`, "load");
  expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  expect(screen.getByText(tb("compare.itemPhotoLarger"))).toBeTruthy();
  const before = JSON.stringify(picture());
  expect(laid()).toBe(322 * 2.5);
  await fireEvent.press(larger(), { nativeEvent: { locationX: 100, locationY: 80 } });
  expect(size()).toBe(322 * 2.5);
  // The image itself doesn't change, or it would load again.
  expect(JSON.stringify(picture())).toBe(before);
  expect(laid()).toBe(322 * 2.5);
  expect(source(`${whole}-image`)).toBe(signed(1).url);
  expect(screen.getByText(tb("compare.itemPhotoWhole"))).toBeTruthy();
  expect(moves()).toEqual([true, true]);
  const { height } = StyleSheet.flatten(screen.getByTestId(`${whole}-box`).props.style as ViewStyle) ?? {};
  expect(await movedTo()).toEqual([
    { x: 100 * 2.5 - 322 / 2, animated: false },
    { y: 80 * 2.5 - Number(height) / 2, animated: false },
  ]);
  await fireEvent.press(larger(), { nativeEvent: { locationX: 10, locationY: 10 } });
  expect(size()).toBe(322);
  expect(moves()).toEqual([false, false]);
  // A screen reader's press has no place: the middle.
  await fireEvent.press(larger(), { nativeEvent: { locationX: undefined, locationY: undefined } });
  expect(await movedTo()).toEqual([
    { x: 161 * 2.5 - 161, animated: false },
    { y: (Number(height) / 2) * 1.5, animated: false },
  ]);
});

test("one that didn't come leaves its place to « Réessayer » and « Fermer », and takes it back once it's there", async () => {
  const { image } = await PAGES["the buyer's offer"]([signed(1)]);
  const whole = await openWhole(image(1));
  const tall = () =>
    Number((StyleSheet.flatten(screen.getByTestId(`${whole}-box`).props.style as ViewStyle) ?? {}).height);
  const full = tall();
  expect(full).toBeGreaterThan(220);
  await happens(`${whole}-image`, "error");
  expect(tall()).toBe(220);
  // Tried again: the button doesn't move while it is.
  await press(`${whole}-retry`);
  expect(tall()).toBe(220);
  await act(() => jest.advanceTimersByTimeAsync(31_000));
  expect(tall()).toBe(220);
  await happens(`${whole}-image`, "load");
  expect(tall()).toBe(full);
});

test("one lost while it's larger is whole again once « Réessayer » has brought it back", async () => {
  const { image } = await PAGES["the buyer's offer"]([signed(1)]);
  const whole = await openWhole(image(1));
  await happens(`${whole}-image`, "load");
  await press(`${whole}-larger`);
  await happens(`${whole}-image`, "error");
  await press(`${whole}-retry`);
  await happens(`${whole}-image`, "load");
  expect(screen.getByText(tb("compare.itemPhotoLarger"))).toBeTruthy();
});

test("an offer declined keeps its photos as they are", async () => {
  const { image } = await PAGES["the buyer's offer"]([signed(1)]);
  await happens(image(1), "load");
  await press("offer-decline");
  await press("offer-decline-confirm");
  expect(await screen.findByText(tb("compare.declinedBody"))).toBeTruthy();
  expect(source(image(1))).toBe(signed(1).small_url);
});
