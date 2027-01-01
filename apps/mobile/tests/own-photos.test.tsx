// A shop's own photos of a product it sells (ADR-104, ADR-105; docs/plans/stage-6-app-own-photos.md), over Expo Router's
// testing library, the fake API and the fake pickers (tests/setup.ts):
// - on the product's page of Espace Pro (M07): three at most, optional, nothing sent before the page is saved, each sent
//   once however many tries the save takes (T54), and its copy deleted once it's saved, taken away, refused or left (T14);
// - in Le Prix du Jour (B11): under that shop's price alone, apart from the catalog's and said as the shop's (T71).
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { Platform } from "react-native";

import { ownDetails, shopDetails, shopProductDetails } from "../src/api/shopDetails.ts";
import { tb, tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  follow,
  gounghin,
  held,
  holdDetails,
  installFakeApi,
  ownPhoto,
  pissy,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  world,
} from "./fake-api.ts";
import { CACHE, nextPhoto, refuseCamera, resetFiles } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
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
});
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const SAVES = `/v1/branches/${BRANCH}/product-saves`;
const PAGE = `/pro/produits/produit?id=${TCL.id}`;

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
  // « Vos photos et détails » is a line of the page until it's asked for (ADR-108).
  const told = screen.queryByTestId("products-told-open");
  if (told) await fireEvent.press(told);
}
async function openProduct(before: () => void = () => undefined) {
  addMerchant("Maison Awa", [gounghin], "approved");
  before();
  await open(`${PAGE}&etat=new`);
}
const openWith = (...ids: string[]) =>
  openProduct(() => {
    world.products.set(BRANCH, [registered(BRANCH, TCL)]);
    holdDetails(BRANCH, TCL.id, "new", { id: "det_awa", note: "Garantie 1 an.", photos: ids.map(ownPhoto) });
  });
async function press(testID: string, ms = 400) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle(ms);
}
/** The one box, then the camera or the phone's photos. */
async function from(way: "gallery" | "camera") {
  await press("products-own-add");
  await press(`products-own-${way}`, 1_000);
}
/** Picks `n` photos, each from the gallery; where their copies are. */
async function pick(...names: string[]) {
  const copies: string[] = [];
  for (const name of names) {
    copies.push(nextPhoto({ name: `${name}.jpg` }));
    await from("gallery");
  }
  return copies;
}
const details = () => sent("POST", SAVES).map((one) => (one.body as { details?: unknown }).details);
const uploads = () => sent("POST", "/v1/uploads");
const copies = () => [...files.keys()].filter((uri) => uri.startsWith(CACHE));
const shown = () => screen.queryAllByTestId(/^products-own-photo-\d$/u).length;

test("two photos go up at the page's one save, in order, and leave the phone", async () => {
  await openProduct();
  await pick("face", "dos");
  expect(shown()).toBe(2);
  expect(uploads()).toEqual([]);
  await press("products-save", 3_000);
  expect(uploads().map((one) => (one.body as { purpose: string }).purpose)).toEqual(["product_photo", "product_photo"]);
  expect(details()).toEqual([{ photo_upload_ids: ["upl_1", "upl_2"] }]);
  expect(copies()).toEqual([]);
});

test("three at most: nothing more can be added until one is taken away", async () => {
  await openProduct();
  const [first = ""] = await pick("un", "deux", "trois");
  expect(screen.queryByTestId("products-own-add")).toBeNull();
  await press("products-own-remove-1");
  expect(files.has(first)).toBe(false);
  expect(shown()).toBe(2);
  expect(screen.getByTestId("products-own-add")).toBeOnTheScreen();
});

test("those buyers see are on the page; one added keeps them and the note, a price alone says nothing of any", async () => {
  await openWith("upl_a", "upl_b");
  expect(shown()).toBe(2);
  await fireEvent.changeText(screen.getByTestId("products-price"), "125000");
  await press("products-save");
  await screen.unmount();
  await open(`${PAGE}&etat=new`);
  await pick("trois");
  await press("products-save", 3_000);
  expect(details()).toEqual([undefined, { note: "Garantie 1 an.", photo_upload_ids: ["upl_a", "upl_b", "upl_1"] }]);
});

test("a note changed alone leaves the photos as they are; taken away one by one, none is left", async () => {
  await openWith("upl_a");
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 2 ans.");
  await press("products-save");
  await screen.unmount();
  await open(`${PAGE}&etat=new`);
  expect(shown()).toBe(1);
  await press("products-own-remove-1");
  await press("products-save");
  expect(details()).toEqual([{ note: "Garantie 2 ans." }, { note: "Garantie 2 ans.", photo_upload_ids: [] }]);
});

test("a save whose answer was lost is tried again with the same photo, sent once (T54)", async () => {
  await openProduct();
  await pick("face");
  reply(`POST ${SAVES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save", 3_000);
  expect(shown()).toBe(1);
  await press("products-save", 3_000);
  expect(uploads()).toHaveLength(1);
  expect(details()).toEqual([{ photo_upload_ids: ["upl_1"] }, { photo_upload_ids: ["upl_1"] }]);
  const keys = sent("POST", SAVES).map((one) => one.key);
  expect(new Set(keys).size).toBe(1);
});

test("a file that isn't a photo, or a camera refused, is said under them; the rest stays", async () => {
  await openProduct();
  await pick("face");
  nextPhoto({ name: "anim.gif" });
  await from("gallery");
  expect(screen.getByTestId("products-own-error")).toHaveTextContent(tp("attach.errors.photoType"));
  refuseCamera();
  await from("camera");
  expect(screen.getByTestId("products-own-error")).toHaveTextContent(tp("attach.errors.camera"));
  expect(shown()).toBe(1);
});

test("the server's refusal of one photo is said under them, and only that one goes", async () => {
  await openProduct();
  await pick("face", "dos");
  reply(`POST ${SAVES}`, () => Promise.resolve(refusal(404, "NOT_FOUND", { param: "details.photo_upload_ids.0" })));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-own-error")).toHaveTextContent(tp("attach.errors.again"));
  expect(shown()).toBe(1);
  await press("products-save", 3_000);
  expect(details().at(-1)).toEqual({ photo_upload_ids: ["upl_2"] });
});

test("a photo the server is still checking stays, and the next press says no more of it", async () => {
  await openProduct();
  await pick("face");
  reply(
    `POST ${SAVES}`,
    () => Promise.resolve(refusal(409, "MEDIA_NOT_READY", { param: "details.photo_upload_ids.0" })),
    () => Promise.reject(new TypeError("Network request failed")),
  );
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-own-error")).toHaveTextContent(tp("attach.errors.slow"));
  expect(shown()).toBe(1);
  await press("products-save", 3_000);
  expect(screen.queryByTestId("products-own-error")).toBeNull();
  await press("products-save", 3_000);
  expect(details().at(-1)).toEqual({ photo_upload_ids: ["upl_1"] });
  expect(uploads()).toHaveLength(1);
});

test("the page left, its photos go; left once saved, they're sent first", async () => {
  await openProduct();
  await pick("face");
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await settle();
  expect(copies()).toEqual([]);

  await screen.unmount();
  await open(`${PAGE}&etat=new`);
  await pick("face", "dos");
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  await press("products-save");
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await act(slow.release);
  await settle(5_000);
  expect((details().at(-1) as { photo_upload_ids: string[] }).photo_upload_ids).toHaveLength(2);
  expect(copies()).toEqual([]);
});

test("a used one has none, and what was picked for a new one goes when used is chosen (ADR-104)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.products.set(BRANCH, [registered(BRANCH, TCL), registered(BRANCH, TCL, { condition: "used" })]);
  holdDetails(BRANCH, TCL.id, "new", { photos: [ownPhoto("upl_a")] });
  await open(PAGE);
  expect(screen.queryByTestId("products-own-photos")).toBeNull();
  await press("products-condition-new");
  await pick("un");
  expect(shown()).toBe(2);
  await press("products-condition-used");
  expect(screen.queryByTestId("products-own-photos")).toBeNull();
  expect(copies()).toEqual([]);
  await press("products-condition-new");
  expect(shown()).toBe(1);
});

test("« Neuf » gone from the page at a rereading takes its photos: the used one is saved without them", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.products.set(BRANCH, [registered(BRANCH, TCL)]);
  // From the search: it opens on the one condition sold.
  await open(PAGE);
  await pick("un");
  world.products.set(BRANCH, [registered(BRANCH, TCL, { version: 9 }), registered(BRANCH, TCL, { condition: "used" })]);
  await press("products-save");
  expect(screen.queryByTestId("products-own-photos")).toBeNull();
  await press("products-condition-used");
  expect(copies()).toEqual([]);
  await fireEvent.changeText(screen.getByTestId("products-note"), "Très bon état.");
  await press("products-save");
  expect(sent("POST", SAVES).at(-1)?.body).toMatchObject({ condition: "used", details: { note: "Très bon état." } });
  expect(details().at(-1)).toEqual({ note: "Très bon état." });
});

test("a photo the phone is still copying: nothing else is picked, and nothing saved without it", async () => {
  await openProduct();
  const queue = jest.requireMock<{ __queue: unknown[] }>("expo-image-picker").__queue;
  nextPhoto({ name: "face.jpg" });
  const picked = queue.pop();
  let arrive: () => void = () => undefined;
  queue.push(
    new Promise((resolve) => {
      arrive = () => {
        resolve(picked);
      };
    }),
  );
  await from("gallery");
  expect(screen.getByTestId("products-own-add")).toBeDisabled();
  await press("products-save");
  expect(sent("POST", SAVES)).toEqual([]);
  await act(() => {
    arrive();
  });
  await settle();
  expect(shown()).toBe(1);
  await press("products-save", 3_000);
  expect(details()).toEqual([{ photo_upload_ids: ["upl_1"] }]);
});

test("the camera opens once the sheet is gone on iOS, at once on Android, and never over a page left meanwhile", async () => {
  const camera = jest.requireMock<{ launchCameraAsync: jest.Mock }>("expo-image-picker").launchCameraAsync;
  camera.mockClear();
  await openProduct();
  await press("products-own-add");
  await press("products-own-camera", 300);
  expect(camera).not.toHaveBeenCalled();
  await settle(400);
  expect(camera).toHaveBeenCalledTimes(1);

  await press("products-own-add");
  await press("products-own-camera", 100);
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await settle(1_000);
  expect(camera).toHaveBeenCalledTimes(1);

  await screen.unmount();
  const phone = jest.replaceProperty(Platform, "OS", "android");
  await open(`${PAGE}&etat=new`);
  await press("products-own-add");
  await press("products-own-camera", 50);
  expect(camera).toHaveBeenCalledTimes(2);
  phone.restore();
});

test("the recording that can't go waits for the photo on its way: pressed again, the photo goes once", async () => {
  await openProduct();
  await press("products-voice-record");
  await press("products-voice-stop");
  await pick("face");
  const slow = held();
  reply("POST /v1/uploads", slow.reply);
  reply(`POST /v1/branches/${BRANCH}/recordings`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save", 3_000);
  // Still on its way: nothing can be changed, and a press does nothing.
  expect(screen.getByTestId("products-own-remove-1")).toBeDisabled();
  await press("products-save");
  expect(uploads()).toHaveLength(1);
  await act(slow.release);
  await settle(5_000);
  expect(details()).toEqual([]);
  await press("products-save", 5_000);
  expect(uploads()).toHaveLength(1);
  expect(details()).toEqual([{ recording_id: "rec_2", photo_upload_ids: ["upl_1"] }]);
});

test("a colleague's photo since, and these are one too many: said under them, and nothing goes", async () => {
  await openProduct(() => {
    world.products.set(BRANCH, [registered(BRANCH, TCL)]);
    holdDetails(BRANCH, TCL.id, "new", { photos: [ownPhoto("upl_a")] });
  });
  await pick("un", "deux");
  world.products.set(BRANCH, [registered(BRANCH, TCL, { version: 9 })]);
  holdDetails(BRANCH, TCL.id, "new", { photos: ["upl_a", "upl_b"].map(ownPhoto) });
  await press("products-save");
  expect(shown()).toBe(4);
  const sent = details().length;
  await press("products-save");
  expect(screen.getByTestId("products-own-error")).toHaveTextContent(tp("products.page.own.tooMany"));
  expect(details()).toHaveLength(sent);
});

test("what Mon Bro took off isn't shown again", async () => {
  await openProduct(() => {
    world.products.set(BRANCH, [registered(BRANCH, TCL)]);
    holdDetails(BRANCH, TCL.id, "new", { photos: [ownPhoto("upl_a")], taken_off_at: "2026-12-09T07:30:00.000Z" });
  });
  expect(shown()).toBe(0);
  expect(screen.getByTestId("products-details")).toHaveTextContent(
    new RegExp(tp("products.page.details.takenOff"), "u"),
  );
});

test("the words it took off with a photo, typed again without one, change nothing: the page says so", async () => {
  await openProduct(() => {
    world.products.set(BRANCH, [registered(BRANCH, TCL)]);
    const note = "Garantie 1 an.";
    holdDetails(BRANCH, TCL.id, "new", { note, photos: [ownPhoto("upl_a")], taken_off_at: "2026-12-09T07:30:00.000Z" });
  });
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 1 an.");
  await press("products-save");
  expect(screen.getByText(tp("products.page.details.sameWords"))).toBeOnTheScreen();
  expect(details()).toEqual([]);
});

const publicPhoto = (name: string) => {
  const { url, small_url, width, height } = ownPhoto(name);
  return { url, small_url, width, height };
};

test("buyers see them under that shop's price, as the shop's, and open one large", async () => {
  const at = { confirmedAt: "2026-12-09T07:40:00.000Z", amount: 125_000 };
  follow(TCL, [
    { ...at, shop: "Maison Awa", zone: gounghin, details: { id: "det_awa", photos: ["a", "b"].map(publicPhoto) } },
    { ...at, shop: "Alimentation Wend", zone: pissy },
  ]);
  await open(`/prix-du-jour/${TCL.id}`);
  const says = `day-says-qte_maison_awa_${TCL.id.toLowerCase()}`;
  expect(screen.getByTestId(says)).toHaveTextContent(new RegExp(tb("shopSays.photos"), "u"));
  expect(screen.getAllByTestId(new RegExp(`${says}-photo-\\d$`, "u"))).toHaveLength(2);
  expect(screen.getAllByTestId(/^day-says-.*-photo-\d$/u)).toHaveLength(2);
  const second = screen.getByTestId(`${says}-photo-2`);
  expect(second).toHaveProp(
    "accessibilityLabel",
    `${tb("find.photoNth", { n: 2, total: 2 })}. ${tb("shopSays.photoSpoken", { shop: "Maison Awa · Gounghin" })}`,
  );
  expect(screen.getByTestId(`${says}-photo-2-image`)).toHaveProp("source", { uri: publicPhoto("b").small_url });
  await press(`${says}-photo-2`);
  expect(screen.getByTestId(`${says}-photo-whole-box`)).toBeOnTheScreen();
});

test("photos alone are details; one without an address is left out", () => {
  const photos = [publicPhoto("a"), { ...publicPhoto("b"), url: "http://exemple.invalid/b.jpg" }];
  expect(shopProductDetails({ id: "det", photos }).details?.photos).toHaveLength(1);
  expect(shopProductDetails({ id: "det", photos: [] })).toEqual({});
});

test("a branch's own words, kept on the phone, and an offer's never take a photo, whatever the answer holds (T14)", () => {
  const said = { id: "det", note: "Garantie 1 an." };
  const own = { ...said, saved_at: "2026-12-09T07:30:00.000Z", photos: [ownPhoto("upl_a")] };
  expect(ownDetails(own)).toEqual(said);
  expect(shopDetails({ ...said, photos: [publicPhoto("a")] })).toEqual({ details: said });
});
