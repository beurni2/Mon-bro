// What a shop shows and tells of itself (docs/plans/stage-6-app-shop-presentation.md), over Expo Router's testing library,
// the fake API and the fake pickers, microphone and player (tests/setup.ts):
// - « Fiche de la boutique » in Espace Pro (M20; its name, address and hours in storefront.test.tsx): all optional,
//   nothing sent before « Enregistrer », then one change of the branch (T54); a phone number, a link and an address refused; someone else's change shown, what was typed kept;
// - on the shop's page (B31): its words in quotation marks, its voice asked for at the press alone (T14, T52), and the way
//   to report them; nothing of either once the shop welcomes no buyer.
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb, tp } from "../src/copy/index.ts";
import { CACHE, nextPhoto, resetFiles } from "./files.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  held,
  photoOf,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  world,
  type OwnDetailsHeld,
} from "./fake-api.ts";
import { focus, focused } from "./focused.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
type Audio = {
  permission: { granted: boolean; canAskAgain: boolean };
  answer: boolean;
  size: number;
  duration: number | null;
  failStart: boolean;
  players: { source: { uri: string } }[];
};
const audio = jest.requireMock<{ __audio: Audio }>("expo-audio").__audio;
const files = jest.requireMock<{ __files: Map<string, unknown> }>("expo-file-system").__files;

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(async () => {
  await installFakeApi();
  resetFiles();
  Object.assign(audio, {
    permission: { granted: true, canAskAgain: true },
    answer: true,
    size: 4_000,
    duration: 14_200,
    failStart: false,
    players: [],
  });
});
afterEach(removeFakeApi);
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
beforeEach(() => {
  announce.mockClear();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const PATH = `/v1/branches/${BRANCH}`;
const SHOP = "/pro/boutique";
const SAID: OwnDetailsHeld = {
  id: "det_awa",
  note: "Électroménager neuf, garanti un an.",
  voice: { recording_id: "rec_kept", seconds: 14 },
  saved_at: "2026-12-09T07:00:00.000Z",
};

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
/** The fiche of Maison Awa, approved, opened from Boutique. */
async function openPage(more: { presentation?: OwnDetailsHeld; photos?: unknown[] } = {}) {
  addMerchant("Maison Awa", [gounghin], "approved");
  Object.assign(world.branches.get(BRANCH) ?? {}, more);
  await open(SHOP);
  await press("shop-way-fiche");
  if (screen.queryByTestId("products-voice-open")) await press("products-voice-open");
}
async function press(testID: string, ms = 400) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle(ms);
}
const type = (text: string) => fireEvent.changeText(screen.getByTestId("products-note"), text);
const patches = () => sent("PATCH", PATH);
const note = () => screen.getByTestId("products-note").props.value as unknown;

test("a photo, a few words and a voice go up at « Enregistrer », then the shop changes once", async () => {
  await openPage({ photos: [photoOf("old"), photoOf("inside")] });
  const copy = nextPhoto();
  await press("fiche-photo-choose");
  await type("  Électroménager neuf, garanti un an.  ");
  await press("products-voice-record");
  // While it records, only « Arrêter » ends it.
  expect(screen.getByTestId("fiche-save")).toBeDisabled();
  await press("products-voice-stop");
  expect(sent("POST", "/v1/uploads")).toEqual([]);
  expect(sent("POST", `${PATH}/recordings`)).toEqual([]);

  await press("fiche-save", 3_000);
  expect(patches().map(({ ifMatch, body }) => [ifMatch, body])).toEqual([
    [
      '"1"',
      {
        // Its new photo first, the ones after it kept.
        photo_upload_ids: ["upl_1", "pho_inside"],
        presentation: { note: "Électroménager neuf, garanti un an.", recording_id: "rec_2" },
      },
    ],
  ]);
  expect(screen).toHavePathname(SHOP);
  // Nothing of either stays on the phone.
  expect(files.has(copy)).toBe(false);
  expect([...files.keys()].filter((uri) => uri.startsWith(CACHE))).toEqual([]);
});

test("all of it is optional: nothing changed sends nothing", async () => {
  await openPage({ presentation: SAID });
  expect(note()).toBe(SAID.note);
  expect(screen.getByTestId("products-voice")).toHaveTextContent(/14 s/u);
  await press("fiche-save");
  expect(screen).toHavePathname(SHOP);
  expect(patches()).toEqual([]);
});

test("a phone number, a link and an address are refused on the page, and nothing is sent (T13)", async () => {
  await openPage();
  for (const [words, said] of [
    ["Appelez le 70 12 34 56.", tp("storefront.errors.noNumber")],
    ["Voir maison-awa.bf/promo", tp("products.page.details.address")],
    ["awa@example.com", tp("products.page.details.address")],
  ] as const) {
    await type(words);
    // Said at the press, not as it's typed.
    expect(screen.queryByText(said)).toBeNull();
    await press("fiche-save");
    expect(screen.getByText(said)).toBeOnTheScreen();
    expect(note()).toBe(words);
  }
  expect(patches()).toEqual([]);
  // Sizes, hours and amounts aren't numbers to call.
  const plain = "Écrans 32, 43, 50, 55 pouces dès 125 000 F. Ouvert 08:00-18:00.";
  await type(plain);
  await press("fiche-save", 3_000);
  expect(patches().map(({ body }) => body)).toEqual([{ presentation: { note: plain } }]);
});

test("words the server alone refuses: said under them, and they take the focus (ux §03)", async () => {
  await openPage();
  await type("Appelez-moi.");
  reply(`PATCH ${PATH}`, refusal(422, "INVALID_REQUEST", { param: "presentation.note" }));
  focus.mockClear();
  await press("fiche-save", 3_000);
  expect(screen.getByText(tp("storefront.errors.noNumber"))).toBeOnTheScreen();
  expect(note()).toBe("Appelez-moi.");
  expect(focused()).toEqual(["products-note"]);
});

test("the words change and the voice stays; the voice taken away leaves the words", async () => {
  await openPage({ presentation: SAID });
  await type("Garantie deux ans.");
  await press("fiche-save", 3_000);
  await press("shop-way-fiche");
  await press("products-voice-remove");
  await press("fiche-save", 3_000);
  expect(patches().map(({ body }) => body)).toEqual([
    { presentation: { note: "Garantie deux ans.", recording_id: "rec_kept" } },
    { presentation: { note: "Garantie deux ans." } },
  ]);
});

test("changed by someone else meanwhile: said, with what was typed here kept, then saved over it", async () => {
  await openPage({ presentation: SAID });
  await type("Garantie deux ans.");
  Object.assign(world.branches.get(BRANCH) ?? {}, {
    presentation: { ...SAID, id: "det_next", note: "Ouvert le dimanche." },
    version: 2,
  });
  await press("fiche-save", 3_000);
  expect(screen.getByText(tp("storefront.conflict"))).toBeOnTheScreen();
  expect(note()).toBe("Garantie deux ans.");
  await press("fiche-save", 3_000);
  expect(patches().map(({ ifMatch }) => ifMatch)).toEqual(['"1"', '"2"']);
  expect(world.branches.get(BRANCH)?.presentation?.note).toBe("Garantie deux ans.");
});

test("only the hours changed meanwhile: sent again by itself, the files gone up once", async () => {
  await openPage();
  nextPhoto();
  await press("fiche-photo-choose");
  Object.assign(world.branches.get(BRANCH) ?? {}, {
    hours: [{ day: "sunday", opens: "09:00", closes: "13:00" }],
    version: 2,
  });
  await press("fiche-save", 3_000);
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
  expect(patches().map(({ ifMatch }) => ifMatch)).toEqual(['"1"', '"2"']);
  expect(screen).toHavePathname(SHOP);
});

test("a save whose answer was lost: the next press finds it saved, and says no more (T54)", async () => {
  await openPage();
  await press("products-voice-record");
  await press("products-voice-stop");
  reply(`PATCH ${PATH}`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("fiche-save", 3_000);
  expect(screen.getByTestId("fiche-stopped")).toBeOnTheScreen();
  await press("fiche-retry", 3_000);
  expect(screen).toHavePathname(SHOP);
  expect(sent("POST", `${PATH}/recordings`)).toHaveLength(1);
  expect(world.branches.get(BRANCH)?.version).toBe(2);
});

test("taken off by Mon Bro: said, the page starts empty, and the same words alone aren't sent again", async () => {
  await openPage({
    presentation: { id: "det_awa", note: "Le moins cher !", saved_at: SAID.saved_at, taken_off_at: SAID.saved_at },
  });
  expect(note()).toBe("");
  expect(screen.getByText(tp("products.page.details.takenOff"))).toBeOnTheScreen();
  await type("Le moins cher !");
  await press("fiche-save");
  expect(screen.getByText(tp("products.page.details.sameWords"))).toBeOnTheScreen();
  expect(patches()).toEqual([]);
});

test("a file that isn't a photo is refused before anything is sent; words typed come back after leaving", async () => {
  await openPage();
  nextPhoto({ name: "logo.gif" });
  await press("fiche-photo-choose");
  expect(screen.getByTestId("fiche-photo-error")).toHaveTextContent(tp("attach.errors.photoType"));
  await type("Garantie deux ans.");
  await press("tab-boutique");
  await open(SHOP);
  await press("shop-way-fiche");
  expect(note()).toBe("Garantie deux ans.");
  expect(sent("POST", "/v1/uploads")).toEqual([]);
});

/** A photo, a few words and a voice, not saved yet. */
async function fill() {
  nextPhoto();
  await press("fiche-photo-choose");
  await type("Garantie deux ans.");
  await press("products-voice-record");
  await press("products-voice-stop");
}
const back = async () => {
  await act(() => {
    navigation.back();
  });
  await settle();
};

test("the page left while the photo goes up: the voice goes with it, and nothing is lost", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  await press("fiche-save");
  await back();
  expect(screen).toHavePathname(SHOP);
  await act(slow.release);
  await settle(3_000);
  expect(patches().map(({ body }) => body)).toEqual([
    {
      photo_upload_ids: [expect.stringMatching(/^upl_/u) as string],
      presentation: { note: "Garantie deux ans.", recording_id: expect.stringMatching(/^rec_/u) as string },
    },
  ]);
  expect(screen.queryByTestId("shop-unsure")).toBeNull();
});

test("the page left, then the save doesn't go through: Boutique says so until the page is opened again", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  reply(`PATCH ${PATH}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("fiche-save");
  await back();
  await act(slow.release);
  await settle(3_000);
  expect(screen.getByTestId("shop-unsure")).toHaveTextContent(tp("storefront.unsure"));
  await press("shop-way-fiche");
  expect(note()).toBe("Garantie deux ans.");
  expect(screen.getByTestId("fiche-unsure")).toHaveTextContent(tp("storefront.unsure"));
  await back();
  expect(screen.queryByTestId("shop-unsure")).toBeNull();
});

test("the page opened again, then the first save lost: saved since, neither page doubts it any more", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  reply(`PATCH ${PATH}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("fiche-save");
  await back();
  await press("shop-way-fiche");
  await act(slow.release);
  await settle(3_000);
  expect(screen.getByTestId("fiche-unsure")).toBeOnTheScreen();
  world.replies.delete(`PATCH ${PATH}`);
  await press("fiche-save", 3_000);
  expect(screen).toHavePathname(SHOP);
  expect(world.branches.get(BRANCH)?.version).toBe(2);
  expect(screen.queryByTestId("shop-unsure")).toBeNull();
});

test("a shop still being verified is told of a save in doubt too", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  reply(`PATCH ${PATH}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("fiche-save");
  const [merchant] = world.merchants.values();
  if (merchant) Object.assign(merchant.verification, { status: "submitted" });
  await back();
  await act(slow.release);
  await settle(3_000);
  await act(() => queryClient.invalidateQueries());
  await settle(3_000);
  expect(screen.queryByTestId("shop-menu")).toBeNull();
  expect(screen.getByTestId("shop-unsure")).toBeOnTheScreen();
});

test("an address typed and put back is no change: another phone's stays (T54)", async () => {
  await openPage();
  const address = world.branches.get(BRANCH)?.address ?? "";
  await act(() => fireEvent.changeText(screen.getByTestId("fiche-address"), `${address} bis`));
  await act(() => fireEvent.changeText(screen.getByTestId("fiche-address"), address));
  Object.assign(world.branches.get(BRANCH) ?? {}, { address: "Rue 7", version: 2 });
  await act(() => queryClient.invalidateQueries());
  await settle(3_000);
  expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
  await type("Ouvert le dimanche.");
  await press("fiche-save", 3_000);
  expect(patches().map(({ body }) => body)).toEqual([{ presentation: { note: "Ouvert le dimanche." } }]);
});

test("saved while another tab is in front: the page starts again from what the shop has, and can take it away", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  await press("fiche-save");
  await press("tab-ventes");
  await act(slow.release);
  await settle(3_000);
  await press("tab-boutique");
  expect(screen.getByTestId("fiche")).toBeOnTheScreen();
  expect(screen.queryByTestId("fiche-photo-remove")).toBeNull();
  // The recording's copy went with the save: what's heard here is what buyers hear.
  expect([...files.keys()].filter((uri) => uri.startsWith(CACHE))).toEqual([]);
  await press("products-voice-remove");
  await type("");
  await press("fiche-save", 3_000);
  expect(patches().at(-1)?.body).toEqual({ presentation: {} });
});

test("opened again while its save is still on its way: it goes on from what was saved, and can take it away", async () => {
  await openPage();
  await fill();
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  await press("fiche-save");
  await back();
  await press("shop-way-fiche");
  await act(slow.release);
  await settle(3_000);
  expect(note()).toBe("Garantie deux ans.");
  expect(screen.getByTestId("products-voice")).toBeOnTheScreen();
  expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
  await type("");
  await press("fiche-save", 3_000);
  expect(patches().at(-1)?.body).toEqual({ presentation: { recording_id: expect.stringMatching(/^rec_/u) as string } });
});

test("the shop changes while something here isn't saved: said at once, with what was typed kept", async () => {
  await openPage({ presentation: SAID });
  await type("Garantie deux ans.");
  await act(async () => {
    Object.assign(world.branches.get(BRANCH) ?? {}, {
      presentation: { ...SAID, id: "det_next", note: "Ouvert le dimanche." },
      version: 2,
    });
    await queryClient.refetchQueries({ queryKey: ["branch", BRANCH], exact: true });
  });
  await settle();
  expect(screen.getByText(tp("storefront.conflict"))).toBeOnTheScreen();
  expect(note()).toBe("Garantie deux ans.");
  await press("fiche-save", 3_000);
  expect(patches().map(({ ifMatch }) => ifMatch)).toEqual(['"2"']);
});

test("a refused photo is said though the voice lost the network; a refused voice is said again by each press", async () => {
  await openPage();
  await fill();
  reply("POST /v1/uploads", () => Promise.resolve(refusal(422, "INVALID_REQUEST", { param: "content_type" })));
  reply(`POST ${PATH}/recordings`, () => Promise.reject(new TypeError("Network request failed")));
  await press("fiche-save", 3_000);
  expect(screen.getByTestId("fiche-photo-error")).toBeOnTheScreen();
  expect(screen.queryByTestId("fiche-stopped")).toBeNull();
  await type("");
  reply(`POST ${PATH}/recordings`, () => Promise.resolve(refusal(422, "INVALID_REQUEST", { param: "byte_size" })));
  for (let presses = 0; presses < 2; presses += 1) {
    announce.mockClear();
    await press("fiche-save", 3_000);
    expect(announce).toHaveBeenCalledWith(tp("products.page.details.refusedFile"));
  }
  expect(patches()).toEqual([]);
});

test("a photo that couldn't go: said again by the next press, never a page that closes as if it had", async () => {
  await openPage();
  nextPhoto();
  await press("fiche-photo-choose");
  reply("POST /v1/uploads", () => Promise.resolve(refusal(422, "INVALID_REQUEST", { param: "content_type" })));
  await press("fiche-save", 3_000);
  for (let presses = 0; presses < 2; presses += 1) {
    expect(screen.getByTestId("fiche-photo-error")).toHaveTextContent(tp("attach.errors.photoType"));
    expect(announce).toHaveBeenCalledWith(tp("attach.errors.photoType"));
    announce.mockClear();
    await press("fiche-save");
  }
  expect(patches()).toEqual([]);
});

test("words saved whose answer was lost, the page opened again: nothing is said to have changed (T54)", async () => {
  await openPage({ presentation: SAID });
  await type("Garantie deux ans.");
  reply(`PATCH ${PATH}`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("fiche-save", 3_000);
  await back();
  await press("shop-way-fiche");
  expect(note()).toBe("Garantie deux ans.");
  expect(screen.queryByText(tp("products.page.details.moved"))).toBeNull();
  await press("fiche-save", 3_000);
  expect(patches()).toHaveLength(1);
});

const PUBLIC = "pub_awa";
/** Maison Awa's public page, for a buyer. */
function published(more: Record<string, unknown> = {}) {
  world.shops.set(PUBLIC, {
    storefront: {
      public_id: PUBLIC,
      business_name: "Maison Awa",
      name: "Maison Awa",
      locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
      zone: gounghin,
      address: "Avenue du marché",
      hours: [],
      photos: [],
      category_ids: [],
      standing: "verified",
      presentation: { id: "det_awa", note: "Garanti un an.", voice: { seconds: 14 } },
      ...more,
    },
    other_branches: [],
  });
}

test("on its page, its words in quotation marks and its voice, asked for at the press alone", async () => {
  published();
  await open(`/boutique/${PUBLIC}`);
  expect(screen.getByTestId("shop-says-note")).toHaveTextContent("« Garanti un an. »");
  expect(sent("GET", "/v1/product-details/det_awa/recording")).toEqual([]);
  await press("shop-says-voice");
  expect(audio.players.map((one) => one.source.uri)).toEqual([
    `https://${STORAGE}/voices/det_awa.m4a?token=voice-sentinel`,
  ]);
  await press("shop-says-report");
  expect(screen.getByText(tb("shopSays.report.question"))).toBeOnTheScreen();
});

test("a shop that welcomes no buyer for now, one that says nothing, one this version can't read: nothing said", async () => {
  for (const more of [{ standing: "closed" }, { presentation: undefined }, { presentation: { id: 7 } }]) {
    published(more);
    queryClient.clear();
    await open(`/boutique/${PUBLIC}`);
    expect(screen.getByTestId("shop")).toBeOnTheScreen();
    expect(screen.queryByTestId("shop-says")).toBeNull();
  }
});

test("the preview of a shop closed for now shows none of it, as its page", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.preview = {
    presentation: { id: "det_awa", note: "Garanti un an.", voice: { seconds: 14 } },
    photos: [photoOf("face")],
    standing: "closed",
  };
  await open("/pro/boutique/apercu");
  expect(screen.getByTestId("preview")).toBeOnTheScreen();
  expect(screen.queryByTestId("preview-says")).toBeNull();
  expect(screen.queryByTestId("shop-face-photo", { includeHiddenElements: true })).toBeNull();
});

test("the shop's own photo has a signed address: the phone keeps no copy of it (T14)", async () => {
  await openPage({ photos: [photoOf("face")] });
  world.preview = { photos: [photoOf("face")] };
  await back();
  await press("shop-way-fiche");
  const drawn = screen.getByTestId("shop-face-photo", { includeHiddenElements: true });
  expect(drawn.props.cachePolicy).toBe("none");
  const source = JSON.stringify(drawn.props.source);
  expect(source).toContain("face");
  // Read again, its address is signed afresh: the one drawn stays, so it doesn't come down again (T52).
  world.preview = { photos: [{ ...photoOf("face"), url: `${photoOf("face").url}?token=another` }] };
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: ["branch", BRANCH, "preview"], exact: true });
  });
  await settle();
  expect(JSON.stringify(screen.getByTestId("shop-face-photo", { includeHiddenElements: true }).props.source)).toBe(
    source,
  );
});

test("the preview shows its owner what buyers will read and hear", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.preview = { presentation: { id: "det_awa", note: "Garanti un an.", voice: { seconds: 14 } } };
  await open("/pro/boutique/apercu");
  expect(screen.getByTestId("preview-says-note")).toHaveTextContent("« Garanti un an. »");
  await press("preview-says-voice");
  expect(audio.players).toHaveLength(1);
});
