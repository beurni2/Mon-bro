// What a shop tells the buyers about its product, in writing or in its own voice (ADR-092; docs/plans/
// stage-6-app-product-details.md), over Expo Router's testing library, the fake API and the fake microphone and player
// (tests/setup.ts's `expo-audio`):
// - on the product's page of Espace Pro (M07): both optional, nothing sent before the page is saved, one recording sent
//   once however many tries the save takes (T54), and its copy deleted once it's saved, replaced, taken away or left;
// - a refused microphone, a recording interrupted or too short, one the server refuses: each said, and the rest of the page
//   stays as it was typed;
// - in Le Prix du Jour (B11): each shop's own, loaded at the press only (T52), one at a time.
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AppState, Dimensions, StyleSheet, type AppStateStatus, type StyleProp, type ViewStyle } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { plainNote, shopDetails } from "../src/api/shopDetails.ts";
import { tb, tp } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  addMerchant,
  app,
  ben,
  follow,
  gounghin,
  held,
  installFakeApi,
  ouaga,
  holdDetails,
  pissy,
  published,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  TCL,
  theirOffer,
  world,
} from "./fake-api.ts";
import { focus, focused } from "./focused.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
type Player = { source: { uri: string }; plays: boolean; removed: boolean; tell: (said: object) => void };
type Audio = {
  permission: { granted: boolean; canAskAgain: boolean };
  answer: boolean;
  size: number;
  duration: number | null;
  failStart: boolean;
  started: number;
  players: Player[];
  modes: boolean[];
  slowMode: boolean;
  modeNow: (() => void) | null;
  finish: () => void;
  fail: () => void;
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
  Object.assign(audio, {
    permission: { granted: true, canAskAgain: true },
    answer: true,
    size: 4_000,
    duration: 14_200,
    failStart: false,
    started: 0,
    players: [],
    modes: [],
    slowMode: false,
    modeNow: null,
  });
});
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const SAVES = `/v1/branches/${BRANCH}/product-saves`;
const PAGE = `/pro/produits/produit?id=${TCL.id}`;
const RECORDINGS = `/v1/branches/${BRANCH}/recordings`;
/** Where the fake says a shop's voice is heard, asked at each press. */
const heardAt = (id: string) => `https://${STORAGE}/voices/${id}.m4a?token=voice-sentinel`;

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
/** TCL's page, a product the shop doesn't sell yet, « Neuf » chosen. */
async function openProduct(before: () => void = () => undefined) {
  addMerchant("Maison Awa", [gounghin], "approved");
  before();
  await open(`${PAGE}&etat=new`);
}
async function press(testID: string, ms = 400) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle(ms);
}
const saves = () => sent("POST", SAVES).map((one) => one.body);
const uploads = () => sent("POST", RECORDINGS);
const recordings = () => [...files.keys()].filter((uri) => uri.includes("/Audio/"));
const label = (testID: string) => String(screen.getByTestId(testID).props.accessibilityLabel);

/** Speaks, then stops: 14 seconds kept. */
async function record() {
  await press("products-voice-record");
  await press("products-voice-stop");
}

test("nothing is said unless the shop says it: a save names no detail", async () => {
  await openProduct();
  expect(screen.getByTestId("products-details")).toBeOnTheScreen();
  await press("products-save");
  expect(saves()).toEqual([{ variant_id: TCL.id, condition: "new", expected_version: 0 }]);
});

test("a note and a recording go with the page's one save; nothing was sent before it", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), "  Garantie 1 an.  ");
  await record();
  expect(screen.getByTestId("products-voice")).toHaveTextContent(/Votre message.*14 s/u);
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
  expect(uploads()).toEqual([]);
  expect(recordings()).toHaveLength(1);

  await press("products-save", 3_000);
  expect(uploads().map((one) => one.body)).toEqual([{ content_type: "audio/mp4", byte_size: 4_000 }]);
  expect(saves()).toEqual([
    {
      variant_id: TCL.id,
      condition: "new",
      expected_version: 0,
      details: { note: "Garantie 1 an.", recording_id: "rec_1" },
    },
  ]);
  // The page is done: nothing of the recording stays on the phone.
  expect(recordings()).toEqual([]);
});

test("a save whose answer was lost is tried again with the same recording, sent once (T54)", async () => {
  await openProduct();
  await record();
  reply(`POST ${SAVES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-voice")).toBeOnTheScreen();
  await press("products-save", 3_000);
  expect(uploads()).toHaveLength(1);
  const [first, second] = sent("POST", SAVES);
  expect(first?.body).toMatchObject({ details: { recording_id: "rec_1" } });
  expect(second?.body).toEqual(first?.body);
  expect(second?.key).toBe(first?.key);
});

test("the shop listens to it, records it again, or takes it away; each copy goes with it", async () => {
  await openProduct();
  await record();
  const [first] = recordings();
  await press("products-voice");
  expect(audio.players.map((one) => one.source.uri)).toEqual([first]);
  await act(() => {
    audio.players[0]?.tell({ at: 7.4 });
  });
  expect(screen.getByTestId("products-voice")).toHaveTextContent(/7 s sur 14 s/u);
  // Recording again stops it; the first stays until the second is kept.
  await press("products-voice-again");
  expect(audio.players[0]?.removed).toBe(true);
  expect(recordings()).toContain(first);
  audio.duration = 8_600;
  await press("products-voice-stop");
  expect(recordings()).toHaveLength(1);
  expect(recordings()).not.toContain(first);
  expect(label("products-voice")).toBe("Votre message, 9 secondes");
  await press("products-voice-remove");
  expect(recordings()).toEqual([]);
  // Nobody hears it yet: there's nothing to take away at the save.
  expect(screen.getByTestId("products-voice-hint")).toHaveTextContent(tp("products.page.details.recordHint"));
  await press("products-save", 3_000);
  expect(uploads()).toEqual([]);
  expect(saves()).toEqual([{ variant_id: TCL.id, condition: "new", expected_version: 0 }]);
});

test("« Arrêter » pressed again while the file is ended keeps what was said", async () => {
  await openProduct();
  await press("products-voice-record");
  // A slow phone: its microphone takes a moment to close.
  audio.slowMode = true;
  await press("products-voice-stop");
  await press("products-voice-stop");
  await act(() => {
    audio.modeNow?.();
  });
  await settle();
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
  expect(recordings()).toHaveLength(1);
});

const photo = {
  id: "img_1",
  kind: "exact" as const,
  alt_text: "Le téléviseur, de face",
  sizes: [160, 320, 640, 1200].map((width) => ({ width, url: `https://${STORAGE}/img_1/1/${String(width)}.jpg` })),
};
test("a photo opened over the page ends the message, and keeps it", async () => {
  await openProduct(() => {
    world.entries = world.entries.map((one) => (one.id === TCL.id ? { ...one, image: photo, images: [photo] } : one));
  });
  await press("products-voice-record");
  await press(`products-photo-${TCL.id}`);
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
  expect(recordings()).toHaveLength(1);
});

test("the page left, its recording goes", async () => {
  await openProduct();
  await record();
  expect(recordings()).toHaveLength(1);
  await screen.unmount();
  expect(recordings()).toEqual([]);
});

test("thirty seconds end it by themselves, and it's kept", async () => {
  audio.duration = null;
  await openProduct();
  await press("products-voice-record");
  await settle(12_300);
  expect(screen.getByTestId("products-voice-at")).toHaveTextContent("12 s sur 30 s");
  // The page can't be saved under it: what's being said would be lost.
  await press("products-save");
  expect(saves()).toEqual([]);
  await settle(18_000);
  expect(screen.queryByTestId("products-voice-recording")).toBeNull();
  expect(label("products-voice")).toBe("Votre message, 30 secondes");
});

test("at large text the seconds stand under the words, which keep their line (T51)", async () => {
  const beside = (testID: string) => {
    const style = screen.getByTestId(testID).props.style as StyleProp<ViewStyle>;
    return StyleSheet.flatten(style)?.flexDirection === "row";
  };
  const window = Dimensions.get("window");
  for (const [fontScale, row] of [
    [1, true],
    [2, false],
  ] as const) {
    await act(() => {
      Dimensions.set({ window: { ...window, width: 390, fontScale } });
    });
    if (fontScale === 1) await openProduct();
    await press("products-voice-record");
    expect(beside("products-voice-recording-line")).toBe(row);
    await press("products-voice-stop");
    expect(beside("products-voice-line")).toBe(row);
    if (fontScale === 1) await press("products-voice-remove");
  }
  await act(() => {
    Dimensions.set({ window });
  });
});

test("too short, or not started: said, and nothing of it is kept", async () => {
  await openProduct();
  // The server measures the file, a little shorter than the press: under a second there, it would refuse it.
  for (const duration of [400, 1_300]) {
    audio.duration = duration;
    await record();
    expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.short"));
    expect(recordings()).toEqual([]);
  }

  audio.duration = 5_000;
  audio.failStart = true;
  await press("products-voice-record");
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.notStarted"));
  expect(uploads()).toEqual([]);
});

test("the app sent away while it records: the recording stops there, and nothing of it is kept", async () => {
  const heard: ((state: AppStateStatus) => void)[] = [];
  const still = { remove: () => undefined };
  const listening = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    heard.push(listener);
    return still;
  });
  await openProduct();
  await press("products-voice-record");
  await act(() => {
    for (const tell of heard) tell("inactive");
  });
  await settle();
  // Back in front, for the page and the tests after it.
  await act(() => {
    for (const tell of heard) tell("active");
  });
  listening.mockImplementation(() => still);
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.interrupted"));
  expect(screen.getByTestId("products-voice-record")).toBeOnTheScreen();
  expect(recordings()).toEqual([]);
});

test("a call takes the microphone: said, and nothing of it is kept", async () => {
  await openProduct();
  await press("products-voice-record");
  await act(() => {
    audio.fail();
  });
  await settle();
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.interrupted"));
  expect(recordings()).toEqual([]);
});

test("a refused microphone says so and leads to the phone's settings; the note still goes", async () => {
  audio.permission = { granted: false, canAskAgain: false };
  await openProduct();
  await press("products-voice-record");
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.refused"));
  expect(screen.getByTestId("products-voice-settings")).toBeOnTheScreen();
  expect(audio.started).toBe(0);
  await fireEvent.changeText(screen.getByTestId("products-note"), "Livraison à Gounghin.");
  await press("products-save");
  expect(saves()).toMatchObject([{ details: { note: "Livraison à Gounghin." } }]);
});

test("a recording the server refuses is said under it, and nothing else is saved without the shop's word", async () => {
  await openProduct();
  world.verdicts = ["type"];
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 1 an.");
  await record();
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.refusedFile"));
  expect(screen.getByTestId("products-note")).toHaveProp("value", "Garantie 1 an.");
  expect(screen.getByTestId("products-voice-record")).toBeOnTheScreen();
  expect(recordings()).toEqual([]);
  expect(saves()).toEqual([]);
});

test("a link or an e-mail address in the note is refused before anything is sent", async () => {
  await openProduct();
  for (const text of [
    "Écrivez-moi : awa@exemple.bf",
    "wa.me/22670000000",
    "Tout est sur www.awa-tele.com",
    "awa-tele.bf",
  ]) {
    await fireEvent.changeText(screen.getByTestId("products-note"), text);
    expect(screen.queryByText(tp("products.page.details.address"))).toBeNull();
    await press("products-save");
    expect(screen.getByText(tp("products.page.details.address"))).toBeOnTheScreen();
  }
  expect(saves()).toEqual([]);
  // A full stop typed without its space is no link.
  await fireEvent.changeText(screen.getByTestId("products-note"), "Bon état.Ci dessous les tailles");
  await press("products-save");
  expect(saves()).toMatchObject([{ details: { note: "Bon état.Ci dessous les tailles" } }]);
});

test("a note goes as buyers read it: its empty lines are one, and one that shows nothing isn't a note", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), " Garantie 1 an.\n\n\n\nSupport\u200B offert. ");
  await press("products-save");
  await open(`${PAGE}&etat=new`);
  expect(saves()).toMatchObject([{ details: { note: "Garantie 1 an.\n\nSupport offert." } }]);
  await fireEvent.changeText(screen.getByTestId("products-note"), "\u200B \n");
  await press("products-save");
  expect(saves()[1]).toMatchObject({ details: {} });
});

test("a phone number in the note is said, and stays as written (FQ157)", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), "Appelez le 70 12 34 56.");
  expect(screen.getByText(tp("products.page.details.phone"))).toBeOnTheScreen();
  await press("products-save");
  expect(details()).toEqual([{ note: "Appelez le 70 12 34 56." }]);
});

test("new or used holds while a save is on its way; chosen before it, the other starts with nothing said", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 1 an.");
  await record();
  await press("products-condition-used");
  expect(screen.getByTestId("products-note")).toHaveProp("value", "");
  expect(screen.queryByTestId("products-voice")).toBeNull();
  expect(recordings()).toEqual([]);

  await fireEvent.changeText(screen.getByTestId("products-note"), "Écran changé.");
  const slow = held("answer");
  reply(`POST ${SAVES}`, slow.reply);
  await press("products-save");
  await press("products-condition-new");
  expect(screen.getByTestId("products-note")).toHaveProp("value", "Écran changé.");
  await act(slow.release);
  await settle();
  expect(saves()).toMatchObject([{ condition: "used", details: { note: "Écran changé." } }]);
});

test("recording again after a save that stopped: the page no longer offers to send the one before", async () => {
  await openProduct();
  await record();
  reply(`POST ${SAVES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-save-stopped")).toBeOnTheScreen();
  await press("products-voice-again");
  expect(screen.queryByTestId("products-save-stopped")).toBeNull();
  await press("products-voice-stop");
  await press("products-save", 3_000);
  // Another recording: sent as its own.
  expect(uploads()).toHaveLength(2);
  expect(details().at(-1)).toEqual({ recording_id: "rec_2" });
});

test("the page left once the save was pressed: the message and the product still go", async () => {
  await openProduct();
  await record();
  const slow = held();
  reply(`POST ${RECORDINGS}`, slow.reply);
  await press("products-save");
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await act(slow.release);
  await settle(3_000);
  expect(details()).toEqual([{ recording_id: "rec_1" }]);
});

test("the page left, then the save doesn't go through: Mes produits says it isn't known to be saved", async () => {
  await openProduct();
  await record();
  const slow = held();
  reply(`POST ${RECORDINGS}`, slow.reply);
  reply(`POST ${SAVES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save");
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await act(slow.release);
  await settle(3_000);
  expect(screen.getByTestId("products-notice")).toHaveTextContent(tp("products.page.unsure", { title: TCL.title }));
});

test("the page left, then another branch chosen, while the message goes up: nothing is saved (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  await open(`${PAGE}&etat=new`);
  await record();
  const slow = held();
  reply(`POST ${RECORDINGS}`, slow.reply);
  await press("products-save");
  await act(() => {
    navigation.dismissTo("/pro/produits");
  });
  await settle();
  await act(() => {
    navigation.push("/pro/boutique/changer");
  });
  await press("switch-branch-brn_mer_1_2");
  if (screen.queryByTestId("switch-open")) await press("switch-open");
  await act(slow.release);
  await settle(3_000);
  expect(uploads()).toHaveLength(1);
  expect(world.calls.filter((one) => one.path.endsWith("/product-saves"))).toEqual([]);
});

test("another branch chosen while the message goes up: nothing is saved for either (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  await open(`${PAGE}&etat=new`);
  await record();
  const slow = held();
  reply(`POST ${RECORDINGS}`, slow.reply);
  await press("products-save");
  await act(() => {
    navigation.push("/pro/boutique/changer");
  });
  await press("switch-branch-brn_mer_1_2");
  if (screen.queryByTestId("switch-open")) await press("switch-open");
  await act(slow.release);
  await settle(3_000);
  expect(world.calls.filter((one) => one.path.endsWith("/product-saves"))).toEqual([]);
});

test("new or used changed after a save that stopped: nothing says what was typed is still there", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 1 an.");
  reply(`POST ${SAVES}`, () => Promise.reject(new TypeError("Network request failed")));
  await press("products-save");
  expect(screen.getByTestId("products-save-stopped")).toBeOnTheScreen();
  await press("products-condition-used");
  expect(screen.queryByTestId("products-save-stopped")).toBeNull();
});

/** The page of a product the shop sells already, with what it tells of it. */
async function openTold(told: Parameters<typeof holdDetails>[3]) {
  await openProduct(() => {
    world.products.set(BRANCH, [registered(BRANCH, TCL)]);
    holdDetails(BRANCH, TCL.id, "new", told);
  });
}
const TOLD = { id: "det_awa", note: "Garantie 1 an.", voice: { recording_id: "rec_kept", seconds: 14 } };
const details = () => saves().map((one) => (one as { details?: unknown }).details);

test("what buyers have already is on the page; a new note keeps the voice, a price alone says nothing of either", async () => {
  await openTold(TOLD);
  expect(screen.getByTestId("products-note")).toHaveProp("value", "Garantie 1 an.");
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
  // The shop hears its own as its buyers do.
  await press("products-voice");
  expect(audio.players.map((one) => one.source.uri)).toEqual([heardAt("det_awa")]);
  await fireEvent.changeText(screen.getByTestId("products-price"), "125000");
  await press("products-save");
  expect(details()).toEqual([undefined]);

  await screen.unmount();
  await open(`${PAGE}&etat=new`);
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 2 ans.");
  await press("products-save");
  expect(details()).toEqual([undefined, { note: "Garantie 2 ans.", recording_id: "rec_kept" }]);
});

test("taken away before new or used was chosen: only what was recorded here goes, never the message buyers hear", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  // Sold both ways: sold in one, the page opens on it (ADR-096).
  world.products.set(BRANCH, [registered(BRANCH, TCL), registered(BRANCH, TCL, { condition: "used" })]);
  holdDetails(BRANCH, TCL.id, "new", TOLD);
  await open(PAGE);
  await record();
  await press("products-voice-remove");
  await press("products-condition-new");
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
  await press("products-save");
  expect(details()).toEqual([undefined]);
});

test("an answer that comes once a recording began changes nothing of the phone's sound", async () => {
  await openTold(TOLD);
  const slow = held();
  reply("GET /v1/product-details/det_awa/recording", slow.reply);
  await press("products-voice");
  await press("products-voice-again");
  expect(audio.modes.at(-1)).toBe(true);
  await act(slow.release);
  await settle();
  expect(audio.modes.at(-1)).toBe(true);
  expect(audio.players).toEqual([]);
  await press("products-voice-stop");
  expect(label("products-voice")).toBe("Votre message, 14 secondes");
});

test("a message that couldn't be heard isn't said of the one recorded after it", async () => {
  await openTold(TOLD);
  await press("products-voice");
  await act(() => {
    audio.players[0]?.tell({ error: "404" });
  });
  expect(screen.getByTestId("products-voice-failed")).toHaveTextContent(tp("products.page.details.unheard"));
  await press("products-voice-again");
  await press("products-voice-stop");
  expect(screen.queryByTestId("products-voice-failed")).toBeNull();
});

test("a colleague's change meanwhile, or Mon Bro's: said under the note, what was typed stays", async () => {
  await openTold(TOLD);
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 2 ans.");
  holdDetails(BRANCH, TCL.id, "new", { ...TOLD, id: "det_next", note: "Garantie 6 mois." });
  reply(`POST ${SAVES}`, refusal(409, "VERSION_CONFLICT"));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-note")).toHaveProp("value", "Garantie 2 ans.");
  expect(screen.getByText(tp("products.page.details.moved"))).toBeOnTheScreen();

  holdDetails(BRANCH, TCL.id, "new", { ...TOLD, id: "det_next", taken_off_at: "2026-12-09T08:00:00.000Z" });
  reply(`POST ${SAVES}`, refusal(409, "VERSION_CONFLICT"));
  await press("products-save", 3_000);
  expect(screen.getByText(tp("products.page.details.takenOff"))).toBeOnTheScreen();
  expect(screen.getByTestId("products-note")).toHaveProp("value", "Garantie 2 ans.");
  // A number typed since is said beside it, never in its place.
  await fireEvent.changeText(screen.getByTestId("products-note"), "Appelez le 70 12 34 56.");
  expect(
    screen.getByText(`${tp("products.page.details.takenOff")} ${tp("products.page.details.phone")}`),
  ).toBeOnTheScreen();
});

test("the voice buyers hear goes with the save, said before it; then the note too: nothing is left", async () => {
  await openTold(TOLD);
  await press("products-voice-remove");
  expect(screen.getByTestId("products-voice-hint")).toHaveTextContent(tp("products.page.details.removed"));
  await press("products-save");
  expect(details()).toEqual([{ note: "Garantie 1 an." }]);

  await screen.unmount();
  await open(`${PAGE}&etat=new`);
  await fireEvent.changeText(screen.getByTestId("products-note"), "  ");
  await press("products-save");
  expect(details().at(-1)).toEqual({});
  expect(world.details.size).toBe(0);
});

test("what Mon Bro took off isn't shown again: the page says so, and starts empty", async () => {
  await openTold({ ...TOLD, taken_off_at: "2026-12-09T08:00:00.000Z" });
  expect(screen.getByTestId("products-note")).toHaveProp("value", "");
  expect(screen.getByText(tp("products.page.details.takenOff"))).toBeOnTheScreen();
  expect(screen.queryByTestId("products-voice")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("products-note"), "Livraison à Gounghin.");
  await press("products-save");
  expect(details()).toEqual([{ note: "Livraison à Gounghin." }]);
});

test("the words Mon Bro took off, typed again, aren't sent as if buyers would read them", async () => {
  await openTold({ id: "det_awa", note: TOLD.note, taken_off_at: "2026-12-09T08:00:00.000Z" });
  await fireEvent.changeText(screen.getByTestId("products-note"), `${TOLD.note} `);
  await press("products-save");
  expect(screen.getByText(tp("products.page.details.sameWords"))).toBeOnTheScreen();
  expect(saves()).toEqual([]);
  // With a recording beside them it's a change, and it goes.
  await record();
  await press("products-save", 3_000);
  expect(details()).toMatchObject([{ note: TOLD.note }]);
});

test("the server's own refusals: each under what it's about, the rest as typed", async () => {
  await openProduct();
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie 1 an.");
  await record();
  // Still checked when the product arrives: kept, and the same save goes again (T54).
  reply(`POST ${SAVES}`, refusal(409, "MEDIA_NOT_READY", { param: "details.recording_id" }));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.checking"));
  expect(recordings()).toHaveLength(1);
  reply(`POST ${SAVES}`, refusal(422, "INVALID_REQUEST", { param: "details.note" }));
  focus.mockClear();
  await press("products-save", 3_000);
  expect(screen.getByText(tp("products.page.details.address"))).toBeOnTheScreen();
  // The words refused take the focus, as when the page refuses them itself (ux §03).
  expect(focused()).toEqual(["products-note"]);
  // Gone since: only another recording can go.
  await fireEvent.changeText(screen.getByTestId("products-note"), "Garantie d’un an.");
  reply(`POST ${SAVES}`, refusal(404, "NOT_FOUND", { param: "details.recording_id" }));
  await press("products-save", 3_000);
  expect(screen.getByTestId("products-voice-trouble")).toHaveTextContent(tp("products.page.details.refusedFile"));
  expect(screen.getByTestId("products-voice-record")).toBeOnTheScreen();
  expect(recordings()).toEqual([]);
  expect(uploads()).toHaveLength(1);
});

/** Two shops' prices for the pack, each telling something about it. */
function twoShops() {
  const at = { confirmedAt: "2026-12-09T07:40:00.000Z" };
  return follow(TCL, [
    {
      ...at,
      shop: "Maison Awa",
      zone: gounghin,
      amount: 125_000,
      details: { id: "det_awa", note: "Garantie 1 an.", voice: { seconds: 14 } },
    },
    {
      ...at,
      shop: "Alimentation Wend",
      zone: pissy,
      amount: 126_000,
      details: { id: "det_wend", voice: { seconds: 1 } },
    },
    { ...at, shop: "Boutique A", zone: pissy, amount: 127_000 },
  ]);
}
const says = (shop: string) => `day-says-qte_${shop}_${TCL.id.toLowerCase()}`;

test("in Le Prix du Jour, each shop's words stand under its price, and its voice plays at the press alone (T52)", async () => {
  twoShops();
  await open(`/prix-du-jour/${TCL.id}`);
  // Said as the shop's own words, to the eye and aloud.
  expect(screen.getByTestId(`${says("maison_awa")}-note`)).toHaveTextContent(/Garantie 1 an\./u);
  expect(label(`${says("maison_awa")}-note`)).toBe("Maison Awa · Gounghin précise : Garantie 1 an.");
  expect(screen.queryByTestId(says("boutique_a"))).toBeNull();
  expect(label(`${says("maison_awa")}-voice`)).toBe("Écouter Maison Awa · Gounghin, 14 secondes");
  expect(label(`${says("alimentation_wend")}-voice`)).toBe("Écouter Alimentation Wend · Pissy, 1 seconde");
  expect(audio.players).toEqual([]);
  expect(world.calls.filter((one) => one.path.includes("/recording"))).toEqual([]);

  await press(`${says("maison_awa")}-voice`);
  expect(audio.players.map((one) => one.source.uri)).toEqual([heardAt("det_awa")]);
  expect(screen.getByTestId(`${says("maison_awa")}-voice`)).toHaveTextContent(/Chargement…/u);
  // Another shop's: one at a time.
  await press(`${says("alimentation_wend")}-voice`);
  expect(audio.players.map((one) => [one.plays, one.removed])).toEqual([
    [false, true],
    [true, false],
  ]);
  await act(() => {
    audio.players[1]?.tell({ done: true });
  });
  expect(audio.players[1]?.removed).toBe(true);
  expect(label(`${says("alimentation_wend")}-voice`)).toBe("Écouter Alimentation Wend · Pissy, 1 seconde");
});

test("a voice that can't be loaded says so, and the next press tries again", async () => {
  twoShops();
  await open(`/prix-du-jour/${TCL.id}`);
  const voice = `${says("maison_awa")}-voice`;
  await press(voice);
  await act(() => {
    audio.players[0]?.tell({ error: "404" });
  });
  expect(screen.getByTestId(`${voice}-failed`)).toHaveTextContent(tb("shopSays.unheard"));
  await press(voice);
  expect(screen.queryByTestId(`${voice}-failed`)).toBeNull();
  // Nothing comes of it: the page doesn't load for ever.
  await settle(20_500);
  expect(screen.getByTestId(`${voice}-failed`)).toBeOnTheScreen();
  expect(audio.players.every((one) => one.removed)).toBe(true);
});

test("a voice taken off since says so and keeps saying it; the page is read again at its next visit", async () => {
  twoShops();
  await open(`/prix-du-jour/${TCL.id}`);
  world.detailsGone.add("det_awa");
  const reads = () => world.calls.filter((one) => one.path === `/v1/daily-prices/${TCL.id}`).length;
  const before = reads();
  await press(`${says("maison_awa")}-voice`);
  expect(screen.getByTestId(`${says("maison_awa")}-voice-failed`)).toHaveTextContent(tb("shopSays.gone"));
  expect(audio.players).toEqual([]);
  expect(reads()).toBe(before);
  await screen.unmount();
  await open(`/prix-du-jour/${TCL.id}`);
  expect(reads()).toBeGreaterThan(before);
});

test("a buyer reports what a shop says, once, and is thanked (spec §19)", async () => {
  twoShops();
  await open(`/prix-du-jour/${TCL.id}`);
  const report = `${says("maison_awa")}-report`;
  expect(label(report)).toBe("Signaler les détails de Maison Awa · Gounghin");
  await press(report);
  await press(`${report}-reason-abusive`);
  await press(`${report}-send`);
  expect(sent("POST", "/v1/product-details/det_awa/reports").map((one) => one.body)).toEqual([{ reason: "abusive" }]);
  expect(screen.getByTestId(`${report}ed`)).toHaveTextContent(tb("shopSays.report.done"));
  expect(screen.getByTestId(`${report}-thanks`)).toBeOnTheScreen();
  // The other shop's keeps its own.
  expect(screen.getByTestId(`${says("alimentation_wend")}-report`)).toBeOnTheScreen();
});

test("the shop's own staff who report it are told it's theirs", async () => {
  twoShops();
  reply("POST /v1/product-details/det_awa/reports", refusal(403, "FORBIDDEN"));
  await open(`/prix-du-jour/${TCL.id}`);
  const report = `${says("maison_awa")}-report`;
  await press(report);
  await press(`${report}-reason-abusive`);
  await press(`${report}-send`);
  expect(screen.getByText(tb("shopSays.report.ownTitle"))).toBeOnTheScreen();
  expect(screen.getByText(tb("shopSays.report.ownBody"))).toBeOnTheScreen();
  expect(screen.queryByText(tb("thread.report.refusedTitle"))).toBeNull();
});

test("a guest hears it, and signs in before reporting it", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin, pissy] });
  twoShops();
  await renderRouter(app, { initialUrl: `/prix-du-jour/${TCL.id}` });
  await settle();
  await press(`${says("maison_awa")}-voice`);
  expect(audio.players.map((one) => one.source.uri)).toEqual([heardAt("det_awa")]);
  await press(`${says("maison_awa")}-report`);
  expect(screen).toHavePathname("/connexion");
  expect(screen).toHaveSearchParams({ next: `/prix-du-jour/${TCL.id}` });
  // The page left behind, its sound stops.
  expect(audio.players[0]?.removed).toBe(true);
  expect(sent("POST", "/v1/product-details/det_awa/reports")).toEqual([]);
});

test("a guest who signs in to report finds the same shops again, whatever the account's own zones (T19)", async () => {
  world.profile = { ...ben(), zones: [pissy] };
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  twoShops();
  await renderRouter(app, { initialUrl: `/prix-du-jour/${TCL.id}` });
  await settle();
  await press(`${says("maison_awa")}-report`);
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname(`/prix-du-jour/${TCL.id}`);
  expect(screen.getByTestId("day-zones")).toHaveTextContent(/Gounghin/u);
  await press(`${says("maison_awa")}-report`);
  expect(screen.getByTestId(`${says("maison_awa")}-report-send`)).toBeOnTheScreen();
});

test("a note is drawn as plain words: six lines at most, nothing that hides or piles up", () => {
  expect(plainNote("  Garantie 1 an. \n\n\n Livraison\u2028offerte ")).toBe("Garantie 1 an.\nLivraison\nofferte");
  expect(plainNote(Array.from({ length: 40 }, (_, line) => String(line)).join("\n")).split("\n")).toHaveLength(6);
  expect(plainNote("a\nb\nc\nd\ne\nf\ng")).toBe("a\nb\nc\nd\ne\nf g");
  expect(plainNote("prix \u202eF 5\u200b\u0007")).toBe("prix F 5");
  expect(plainNote("Garantie\t1 an\r\n")).toBe("Garantie 1 an");
  expect(plainNote(`e${"\u0301".repeat(30)}`)).toBe("e\u0301\u0301");
  // French as it's written, its no-break spaces and its accents.
  expect(plainNote("Prêt à l’emploi\u00a0: 2\u202f000 pièces")).toBe("Prêt à l’emploi\u00a0: 2\u202f000 pièces");
  expect(shopDetails({ id: "det_1", note: "\u200b\n" })).toEqual({});
});

test("on an offer, what its shop says of the product: heard at the press, reported, absent from the comparison", async () => {
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, {
    details: { id: "det_offer", note: "Support mural offert.", voice: { seconds: 9 } },
  });
  await open(`/recherches/${intent.id}/comparer`);
  expect(screen.queryByText("Support mural offert.")).toBeNull();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(screen.getByTestId("offer-says-note")).toHaveTextContent("Support mural offert.");
  expect(label("offer-says-voice")).toBe("Écouter Wend Électronique · Pissy, 9 secondes");
  expect(audio.players).toEqual([]);
  await press("offer-says-voice");
  expect(audio.players.map((one) => one.source.uri)).toEqual([heardAt("det_offer")]);
  await press("offer-says-report");
  await press("offer-says-report-reason-spam");
  await press("offer-says-report-send");
  expect(sent("POST", "/v1/product-details/det_offer/reports").map((one) => one.body)).toEqual([{ reason: "spam" }]);
  expect(screen.getByTestId("offer-says-reported")).toBeOnTheScreen();
});
