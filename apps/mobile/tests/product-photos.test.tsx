// A product's photos on its own page, 1 to 5 of them, the main one first (docs/plans/stage-6-app-product-photos.md;
// ux §03; T52, T71): a pack's prices (B11), a Plan d'offre (B16), a search being written (B06) and the product a shop
// is about to say it sells (M07). One stays beside the product's name; several are in a row under it. A press opens
// one large, and « Photo suivante » goes round them. A list and a card keep the main one, and don't open it.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { AccessibilityInfo, Dimensions, PixelRatio, StyleSheet, type ImageStyle, type ViewStyle } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb, tp } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft } from "../src/requests/draft.ts";
import { frameOf, squareIn } from "../src/ui/CatalogPhoto.tsx";
import {
  addMerchant,
  app,
  ben,
  follow,
  gounghin,
  installFakeApi,
  offered,
  ouaga,
  removeFakeApi,
  session,
  TCL,
  type Entry,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const window = Dimensions.get("window");
/** A phone 390 points wide, at the text size it asks for. */
const phone = (fontScale = 1) => {
  Dimensions.set({ window: { ...window, width: 390, height: 844, fontScale } });
};
beforeEach(async () => {
  await installFakeApi();
  phone();
});
afterEach(() => {
  onlineManager.setOnline(true);
  Dimensions.set({ window });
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

/** A photo Studio approved, in the four sizes its public copies come in. */
const photo = (n: number, kind: "exact" | "representative" = "exact") => ({
  id: `img_${String(n)}`,
  kind,
  alt_text: `Vue ${String(n)}`,
  sizes: [160, 320, 640, 1200].map((width) => ({ width, url: at(n, width) })),
});
const at = (n: number, width: number) => `https://storage.example/img_${String(n)}/1/${String(width)}.jpg`;
/** A product with `count` photos, the last of several being of its like. */
const pictured = (count: number, entry: Entry = TCL): Entry => {
  const images = Array.from({ length: count }, (_, index) =>
    photo(index + 1, count > 1 && index === count - 1 ? "representative" : "exact"),
  );
  return { ...entry, ...(count === 0 ? {} : { image: images[0], images }) };
};

const signIn = () => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
};

type Page = {
  words: string;
  all: string;
  next: string;
  none: string;
  spoken: (alt: string, kind: "exact" | "representative") => string;
};
const buyer: Page = {
  words: tb("find.photoOne"),
  all: "4 photos. Touche une photo pour la voir en grand.",
  next: tb("find.photoNext"),
  none: tb("find.photoNone"),
  spoken: (alt, kind) => tb("find.photoSpokenOf", { alt, kind: tb(`find.photoKind.${kind}`) }),
};
const shop: Page = {
  words: tp("products.photoOne"),
  all: "4 photos. Touchez une photo pour la voir en grand.",
  next: tp("products.photoNext"),
  none: tp("products.photoNone"),
  spoken: (alt, kind) => tp("products.photoSpokenOf", { alt, kind: tp(`products.photoKind.${kind}`) }),
};
/** Each page about one product: opens it, and gives its photos' place, its words, and whether its frame keeps a
 * place for a photo there isn't. */
const PAGES = {
  "a pack's prices": async (entry: Entry) => {
    follow(entry, [{ shop: "Boutique A", zone: gounghin, amount: 15_000, confirmedAt: world.priceTime }]);
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: `/prix-du-jour/${entry.id}` });
    await settle();
    return { photos: `find-photo-${entry.id}`, framed: true, words: buyer };
  },
  "a Plan d'offre": async (entry: Entry) => {
    const plan = offered({ entry });
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: `/plans-d-offre/${plan.id}` });
    await settle();
    return { photos: `find-photo-${entry.id}`, framed: true, words: buyer };
  },
  "a plan its buyer reads signed in": async (entry: Entry) => {
    const plan = offered({ entry });
    signIn();
    await renderRouter(app, { initialUrl: `/plans-d-offre/${plan.id}` });
    await settle();
    return { photos: `find-photo-${entry.id}`, framed: true, words: buyer };
  },
  "a search being written": async (entry: Entry) => {
    world.entries = world.entries.map((one) => (one.id === entry.id ? entry : one));
    signIn();
    await saveDraft("tag-ben", {
      words: "tcl",
      chosen: { kind: "variant", id: entry.id, title: entry.title, version: 1 },
      keptAt: new Date(Date.now() - 60_000).toISOString(),
    });
    await renderRouter(app, { initialUrl: "/trouve-moi-ca/composer" });
    await settle();
    return { photos: `find-photo-${entry.id}`, framed: false, words: buyer };
  },
  "the product a shop adds": async (entry: Entry) => {
    world.entries = world.entries.map((one) => (one.id === entry.id ? entry : one));
    addMerchant("Maison Awa", [gounghin], "approved");
    signIn();
    await renderRouter(app, { initialUrl: `/pro/boutique/produits/produit?id=${entry.id}` });
    await settle();
    return { photos: `products-photo-${entry.id}`, framed: true, words: shop };
  },
};
const pages = Object.keys(PAGES) as (keyof typeof PAGES)[];

const label = (testID: string) => String(screen.getByTestId(testID).props.accessibilityLabel);
/** The image a photo's box draws. */
const small = (testID: string) => screen.getByTestId(`${testID}-image`, { includeHiddenElements: true });
const smallAddress = (testID: string) => (small(testID).props as { source: { uri: string } }).source.uri;
/** The large one, once its box is measured: a wide copy, which the phone may keep (T52). */
const large = async (testID: string) => {
  await fireEvent(screen.getByTestId(`${testID}-box`), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 325, height: 500 } },
  });
  const drawn = screen.getByTestId(`${testID}-image`).props as { source: { uri: string }[]; cachePolicy: string };
  expect(drawn.cachePolicy).toBe("disk");
  return drawn.source[0]?.uri;
};
/** Its address: as many pixels as a phone is wide. */
const wide = (n: number) => at(n, 1200);
const title = (testID: string) => within(screen.getByTestId(testID)).getByRole("header");

describe.each(pages)("%s", (page) => {
  test("four photos are in a row, each with its number, its words and its kind; one opens large, the next ones after it, round to the first", async () => {
    const { photos, words } = await PAGES[page](pictured(4));
    const row = screen.getByTestId(photos);
    expect(row.props.horizontal).toBe(true);
    const labels = [1, 2, 3, 4].map((n) => label(`${photos}-${String(n)}`));
    expect(labels).toEqual(
      [1, 2, 3, 4].map(
        (n) => `Photo ${String(n)} sur 4. ${words.spoken(`Vue ${String(n)}`, n === 4 ? "representative" : "exact")}`,
      ),
    );
    expect(screen.getByTestId(`${photos}-all`, { includeHiddenElements: true })).toHaveTextContent(words.all);
    // Small copies on the page; nothing large before it's asked for (T52).
    expect(JSON.stringify(screen.toJSON())).not.toContain(at(1, 1200));
    expect(screen.queryByTestId(`${photos}-whole`)).toBeNull();

    await press(`${photos}-2`);
    expect(title(`${photos}-whole`)).toHaveTextContent("Photo 2 sur 4");
    expect(await large(`${photos}-whole`)).toBe(wide(2));
    expect(JSON.stringify(screen.toJSON())).not.toContain(at(3, 1200));
    for (const n of [3, 4, 1]) {
      await press(`${photos}-whole-next`);
      expect(title(`${photos}-whole`)).toHaveTextContent(`Photo ${String(n)} sur 4`);
      expect(await large(`${photos}-whole`)).toBe(wide(n));
    }
    expect(screen.getByTestId(`${photos}-whole-next`)).toHaveTextContent(words.next);
    await press(`${photos}-whole-close`);
    expect(screen.queryByTestId(`${photos}-whole`)).toBeNull();
  });

  test("one photo stands alone, without a number, and opens large with no other to go to", async () => {
    const { photos, words } = await PAGES[page](pictured(1));
    expect(label(photos)).toBe(words.spoken("Vue 1", "exact"));
    expect(screen.getByTestId(photos).props.horizontal).toBeUndefined();
    await press(photos);
    expect(title(`${photos}-whole`)).toHaveTextContent(words.words);
    expect(await large(`${photos}-whole`)).toBe(wide(1));
    expect(screen.queryByTestId(`${photos}-whole-next`)).toBeNull();
  });

  test("with none, there's nothing to press, and « Pas de photo » where the frame has it", async () => {
    const { words, framed } = await PAGES[page](pictured(0));
    expect(screen.queryAllByLabelText(words.none).length).toBe(framed ? 1 : 0);
    expect(screen.queryAllByRole("imagebutton")).toEqual([]);
  });
});

test("on a line the main photo is part of the line: a press on it opens the product", async () => {
  const entry = pictured(4);
  offered({ entry });
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: "/bons-plans" });
  await settle();
  expect(smallAddress(`find-photo-${entry.id}`)).toContain("/img_1/");
  expect(screen.queryAllByRole("imagebutton", { includeHiddenElements: true })).toEqual([]);
  await fireEvent.press(screen.getByTestId(`find-photo-${entry.id}`, { includeHiddenElements: true }));
  await settle();
  expect(screen.getByTestId("plan")).toBeTruthy();
});

/** Whether a photo's box draws it, and one that couldn't be loaded. */
const drawn = (testID: string) => screen.queryByTestId(`${testID}-image`, { includeHiddenElements: true }) !== null;
const lost = (testID: string) => fireEvent(small(testID), "error", { nativeEvent: { error: "HTTP 404" } });
const later = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

test("a photo that couldn't be loaded is asked for again by itself, twice; then it says so, until the network is back", async () => {
  const { photos } = await PAGES["a pack's prices"](pictured(3));
  const second = `${photos}-2`;
  const says = () => screen.getByTestId(second).props.accessibilityLabel as string;
  for (const ms of [2_000, 6_000]) {
    const before = small(second);
    await lost(second);
    // Nothing said yet, and the same image until then.
    expect(says()).not.toContain(tb("find.photoFailed"));
    await later(ms - 1);
    expect(small(second)).toBe(before);
    await later(1);
    expect(small(second)).not.toBe(before);
    expect(smallAddress(second)).toBe(at(2, 640));
  }
  await lost(second);
  expect(says()).toContain(tb("find.photoFailed"));
  expect(drawn(second)).toBe(false);
  await later(60_000);
  expect(drawn(second)).toBe(false);
  // Offline, one that's there stays, and one lost isn't asked for.
  await act(() => {
    onlineManager.setOnline(false);
  });
  const first = small(`${photos}-1`);
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(small(`${photos}-1`)).toBe(first);
  expect(smallAddress(second)).toBe(at(2, 640));
  expect(says()).not.toContain(tb("find.photoFailed"));
});

test("a photo that can't be loaded says so in its place and to a reader; large, it can be tried again", async () => {
  const { photos } = await PAGES["a pack's prices"](pictured(3));
  // Offline there's nothing to wait for.
  await act(() => {
    onlineManager.setOnline(false);
  });
  await lost(`${photos}-2`);
  expect(screen.getByTestId(`${photos}-2`)).toHaveTextContent(tb("find.photoFailed"));
  expect(label(`${photos}-2`)).toContain(tb("find.photoFailed"));
  // The others stay.
  expect(smallAddress(`${photos}-1`)).toContain("/img_1/");
  await press(`${photos}-2`);
  await large(`${photos}-whole`);
  await fireEvent(screen.getByTestId(`${photos}-whole-image`), "error", { nativeEvent: { error: "HTTP 404" } });
  expect(screen.getByTestId(`${photos}-whole-retry`)).toBeTruthy();
  await press(`${photos}-whole-retry`);
  expect(await large(`${photos}-whole`)).toBe(wide(2));
});

test("the photo looked at stays the one shown when another goes or their order changes; withdrawn itself, the next has its place", async () => {
  const entry = pictured(4);
  const { photos } = await PAGES["a pack's prices"](entry);
  await press(`${photos}-3`);
  expect(title(`${photos}-whole`)).toHaveTextContent("Photo 3 sur 4");
  const change = async (...left: number[]) => {
    entry.images = left.map((n) => photo(n));
    entry.image = entry.images[0];
    await act(async () => {
      await queryClient.refetchQueries();
    });
    await settle();
  };
  await change(2, 3, 4);
  expect(title(`${photos}-whole`)).toHaveTextContent("Photo 2 sur 3");
  expect(await large(`${photos}-whole`)).toBe(wide(3));
  await change(4, 2, 3);
  expect(title(`${photos}-whole`)).toHaveTextContent("Photo 3 sur 3");
  expect(await large(`${photos}-whole`)).toBe(wide(3));
  await change(4, 2);
  expect(title(`${photos}-whole`)).toHaveTextContent("Photo 2 sur 2");
  expect(await large(`${photos}-whole`)).toBe(wide(2));
  // One left: it's the one shown, under the title of a photo alone, with none to go to; and alone on the page.
  await change(4);
  expect(title(`${photos}-whole`)).toHaveTextContent(buyer.words);
  expect(await large(`${photos}-whole`)).toBe(wide(4));
  expect(screen.queryByText(buyer.next)).toBeNull();
  expect(label(photos)).toBe(buyer.spoken("Vue 4", "exact"));
});

test("at large text the row's photos grow with their words, still from the small copies (T52)", async () => {
  const { photos } = await PAGES["a search being written"](pictured(3));
  const box = () => StyleSheet.flatten(screen.getByTestId(`${photos}-1`).props.style as ViewStyle);
  expect(box()).toMatchObject({ width: 126 });
  expect(smallAddress(`${photos}-1`)).toBe(at(1, 320));
  await act(() => {
    phone(2);
  });
  expect(box()).toMatchObject({ width: 184 });
  expect(smallAddress(`${photos}-1`)).toBe(at(1, 320));
});

test.each(["a Plan d'offre", "a pack's prices"] as const)(
  "%s: they're large, side by side, each loaded as the row comes near it (ADR-086, ADR-088, T52)",
  async (page) => {
    const { photos } = await PAGES[page](pictured(4));
    const row = within(screen.getByTestId(photos));
    // One that isn't to be loaded yet has no image: iOS takes an image without an address for one that couldn't be
    // loaded, and says « Photo non disponible » (found by the founder, 29 December 2026).
    const loaded = () => [1, 2, 3, 4].filter((n) => drawn(`${photos}-${String(n)}`));
    for (const n of [1, 2, 3, 4]) {
      const box = row.getByTestId(`${photos}-${String(n)}`);
      expect(StyleSheet.flatten(box.props.style as ViewStyle)).toMatchObject({ alignSelf: "stretch" });
      expect(box).not.toHaveTextContent(tb("find.photoFailed"));
      // One that isn't loaded yet has its place and its words, and opens.
      expect(label(`${photos}-${String(n)}`)).toContain(`Photo ${String(n)} sur 4`);
    }
    // The edge of the second is in view.
    expect(loaded()).toEqual([1, 2]);
    expect(smallAddress(`${photos}-1`)).toBe(at(1, 640));
    const step = screen.getByTestId(photos).props.snapToInterval as number;
    const slide = async (to: number) => {
      await fireEvent.scroll(screen.getByTestId(photos), {
        nativeEvent: {
          contentOffset: { x: to * step, y: 0 },
          contentSize: { width: 1, height: 1 },
          layoutMeasurement: { width: 1, height: 1 },
        },
      });
    };
    await slide(1);
    expect(loaded()).toEqual([1, 2, 3]);
    await slide(0);
    expect(loaded()).toEqual([1, 2, 3]);
    await slide(3);
    expect(loaded()).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3, 4].map((n) => smallAddress(`${photos}-${String(n)}`))).toEqual(
      [1, 2, 3, 4].map((n) => at(n, 640)),
    );
  },
);

/** A photo as the server sends it once it says its pixels. */
const measured = (entry: Entry, ...pixels: [number, number][]): Entry => {
  const images = pixels.map(([width, height], index) => ({ ...photo(index + 1), width, height }));
  return { ...entry, image: images[0], images };
};
const share = (value: unknown) => Number(String(value).replace("%", "")) / 100;

describe("the picture fills its frame, without the white of its square (cat §4.2)", () => {
  test.each([
    [1.6, 1.6],
    [1.6, 1.25],
    [1.6, 1],
    [1, 1.6],
    [0.75, 1.6],
    [0.75, 1],
    [3, 16 / 9],
    [0.2, 1],
  ])("a picture %f wide for its height, in a frame %f wide for its own", (shape, frame) => {
    const { width, height, left, top } = squareIn(frame, shape);
    // In the frame's widths: the square, then the picture in its middle, a twentieth of white on each side at least.
    const side = share(width);
    expect(share(height) / frame).toBeCloseTo(side, 3);
    expect(share(left) * 2 + side).toBeCloseTo(1, 3);
    expect(share(top) * 2 + share(height)).toBeCloseTo(1, 3);
    const across = side * 0.9 * Math.min(1, shape);
    const down = side * 0.9 * Math.min(1, 1 / shape) * frame;
    // One of its sides is the frame's, a hundredth over, and the other is inside: whole, and as large as it can be.
    expect(Math.max(across, down)).toBeCloseTo(1.01, 3);
    expect(across / (down / frame)).toBeCloseTo(shape, 2);
  });

  test("across a card or a page the frame takes the picture's own shape, neither too tall nor too flat", () => {
    expect(frameOf("card", 1.6)).toBe(1.6);
    expect(frameOf("card", 0.5)).toBe(4 / 3);
    expect(frameOf("card", 3)).toBe(16 / 9);
    expect(frameOf("tile", 1.6)).toBe(frameOf("tile", 0.5));
  });

  test("on a page, each picture by its own shape, all in the main one's frame", async () => {
    const { photos } = await PAGES["a Plan d'offre"](measured(TCL, [1600, 1000], [900, 1200]));
    const drawnAs = (n: number) => StyleSheet.flatten(small(`${photos}-${String(n)}`).props.style as ImageStyle);
    expect(drawnAs(1)).toMatchObject(squareIn(1.6, 1.6));
    expect(drawnAs(2)).toMatchObject(squareIn(1.6, 0.75));
  });

  test("in Espace Pro too", async () => {
    const { photos } = await PAGES["the product a shop adds"](measured(TCL, [1600, 1000]));
    expect(StyleSheet.flatten(small(photos).props.style as ImageStyle)).toMatchObject(squareIn(1.6, 1.6));
  });

  test("while the server doesn't say its shape, the whole square", async () => {
    const { photos } = await PAGES["a Plan d'offre"](pictured(1));
    expect(StyleSheet.flatten(small(photos).props.style as ImageStyle)).toMatchObject({
      width: "100%",
      height: "100%",
    });
  });
});

test("the copy is the phone's: sharp on three pixels a point, light on two (T52, T53)", async () => {
  const dense = jest.spyOn(PixelRatio, "getPixelSizeForLayoutSize");
  for (const [pixels, width] of [
    [2, 640],
    [3, 1200],
  ] as const) {
    dense.mockImplementation((points: number) => points * pixels);
    queryClient.clear();
    const { photos } = await PAGES["a Plan d'offre"](pictured(1));
    expect(smallAddress(photos)).toBe(at(1, width));
    await screen.unmount();
  }
  dense.mockRestore();
});

test("a reader hears the photo's number, then what it shows once it's there, and comes back to the one pressed", async () => {
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const { photos } = await PAGES["a Plan d'offre"](pictured(2));
  said.mockClear();
  await press(`${photos}-1`);
  await large(`${photos}-whole`);
  const loaded = () =>
    fireEvent(screen.getByTestId(`${photos}-whole-image`), "load", {
      nativeEvent: { cacheType: "none", source: { url: "", width: 1, height: 1 } },
    });
  await loaded();
  // The sheet's title, where the reader is, says its number.
  expect(said.mock.calls.flat()).toEqual([buyer.spoken("Vue 1", "exact")]);
  said.mockClear();
  await press(`${photos}-whole-next`);
  expect(said.mock.calls.flat()).toEqual(["Photo 2 sur 2"]);
  await large(`${photos}-whole`);
  await loaded();
  expect(said.mock.calls.flat()).toEqual(["Photo 2 sur 2", buyer.spoken("Vue 2", "representative")]);
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  await press(`${photos}-whole-close`);
  const [target, event] = focus.mock.calls.at(-1) ?? [];
  expect(event).toBe("focus");
  expect((target as { props?: { testID?: string } } | undefined)?.props?.testID).toBe(`${photos}-1`);
});
