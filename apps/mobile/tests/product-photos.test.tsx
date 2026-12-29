// A product's photos on its own page, 1 to 5 of them, the main one first (docs/plans/stage-6-app-product-photos.md;
// ux §03; T52, T71): a pack's prices (B11), a Plan d'offre (B16), a search being written (B06) and the product a shop
// is about to say it sells (M07). One stays beside the product's name; several are in a row under it. A press opens
// one large, and « Photo suivante » goes round them. A list and a card keep the main one, and don't open it.
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { AccessibilityInfo, Dimensions, StyleSheet, type ViewStyle } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb, tp } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft } from "../src/requests/draft.ts";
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
  "the product a shop checks": async (entry: Entry) => {
    world.entries = world.entries.map((one) => (one.id === entry.id ? entry : one));
    addMerchant("Maison Awa", [gounghin], "approved");
    signIn();
    await renderRouter(app, { initialUrl: "/pro/boutique/produits/recherche" });
    await settle();
    await press(`products-sell-${entry.id}`);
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
  test("four photos are in a row under the name, each with its number, its words and its kind; one opens large, the next ones after it, round to the first", async () => {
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

  test("one photo stays beside the name, without a number, and opens large with no other to go to", async () => {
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

test("a photo that can't be loaded says so in its place and to a reader; large, it can be tried again", async () => {
  const { photos } = await PAGES["a pack's prices"](pictured(3));
  await fireEvent(small(`${photos}-2`), "error", { nativeEvent: { error: "HTTP 404" } });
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
  const box = () => StyleSheet.flatten(small(`${photos}-1`).props.style as ViewStyle);
  expect(box()).toMatchObject({ width: 80, height: 80 });
  expect(smallAddress(`${photos}-1`)).toBe(at(1, 320));
  await act(() => {
    phone(2);
  });
  expect(box()).toMatchObject({ width: 160, height: 160 });
  expect(smallAddress(`${photos}-1`)).toBe(at(1, 320));
});

test.each(["a Plan d'offre", "a pack's prices"] as const)(
  "%s: they're large, side by side, each loaded as the row comes near it (ADR-086, ADR-088, T52)",
  async (page) => {
    const { photos } = await PAGES[page](pictured(4));
    const row = within(screen.getByTestId(photos));
    const loaded = () =>
      [1, 2, 3, 4].filter((n) => (small(`${photos}-${String(n)}`).props as { source?: unknown }).source !== undefined);
    for (const n of [1, 2, 3, 4]) {
      const image = row.getByTestId(`${photos}-${String(n)}-image`);
      expect(StyleSheet.flatten(image.props.style as ViewStyle)).toMatchObject({ width: "100%" });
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
