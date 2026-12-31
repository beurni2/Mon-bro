// M07 / Recherche guidée (Stage 2A slice 5; docs/plans/stage-2a-app-pro-search.md section 4), over
// Expo Router's testing library, the fake API's Mes produits sessions (tests/fake-api.ts) and the
// fake microphone (tests/setup.ts's `expo-audio`):
// - the session opens for the active branch with M07's search, only for staff holding a catalog task
//   (T20), lives in the screen's memory alone and is discarded once as the search closes (T13, T14);
// - words go on the search key only, one message under one key across its retries (T54);
// - only the app's own words and the catalog's labels are drawn, and anything the session names
//   that the app can't check is M07 / Guidage indisponible with the catalog's search (T67, T69);
// - an answer ticks nothing and registers nothing (T65, T67);
// - voice in vous, on the branch's own recording paths, the transcript sent with its recording
//   (T70).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  guidanceStep,
  held,
  HEARD,
  HISENSE,
  installFakeApi,
  json,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  selectionFoundTurn,
  selectionResolutionTurn,
  sent,
  session,
  TCL,
  TV_FAMILY,
  world,
} from "./fake-api.ts";
import { proBranch, proMode } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
type Audio = { permission: { granted: boolean; canAskAgain: boolean }; size: number; duration: number | null };
const audio = jest.requireMock<{ __audio: Audio }>("expo-audio").__audio;

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(async () => {
  await installFakeApi();
  Object.assign(audio, { permission: { granted: true, canAskAgain: true }, size: 4_000, duration: 5_000 });
});
afterEach(() => {
  removeFakeApi();
  jest.restoreAllMocks();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const SEARCH = "/pro/boutique/produits/recherche";
const CREATE = `/v1/branches/${BRANCH}/product-guidance`;
const SESSION = `${CREATE}/aig_sel_1`;
const MESSAGES = `${SESSION}/messages`;
const ANSWERS = `${SESSION}/answers`;
const DISCARD = `${SESSION}/discard`;
const ENTRIES = "/v1/catalog/entries";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

/** Ben owns Maison Awa, approved, with one branch in Gounghin; the guidance serves unless told. */
async function open({ on = true, voice = true, zones = [gounghin] } = {}) {
  addMerchant("Maison Awa", zones, "approved");
  signIn();
  world.selection.on = on;
  world.voice.on = voice;
  const router = await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  return router;
}

/** Words to the guidance: said to the microphone on the catalogue's search (ADR-103), then typed in the guidance's field. */
async function search(words: string) {
  if (screen.queryByTestId("products-search")) {
    await press("voice-mic");
    if (screen.queryByTestId("voice-consent")) await press("voice-accept");
    await press("voice-stop");
    await fireEvent.changeText(screen.getByTestId("voice-text"), words);
    await press("voice-go");
    return;
  }
  await fireEvent.changeText(screen.getByTestId("products-guide-words"), words);
  await fireEvent(screen.getByTestId("products-guide-words"), "submitEditing");
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const network = () => new TypeError("Network request failed");
/** An answer held until `release()`, then refused as lost on the way. */
function heldLost(): { reply: () => Promise<Response>; release: () => Promise<void> } {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    reply: () => gate.then(() => Promise.reject(network())),
    release: async () => {
      await act(async () => {
        open();
        await gate;
      });
    },
  };
}
const registrations = () => sent("POST", `/v1/branches/${BRANCH}/product-saves`);

test("the catalogue is there at once, its field ready to type in; what's typed is searched as it's written and sent to no session (ADR-103)", async () => {
  await open();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guided")).toBeNull();
  expect(screen.getByTestId("products-search-field").props.autoFocus).toBe(true);
  expect(proMode()).toBe("Espace Pro · Propriétaire");
  for (const entry of [HISENSE, TCL]) expect(screen.getByTestId(`products-item-${entry.id}`)).toBeTruthy();
  // One session for the branch, for the microphone alone.
  expect(sent("POST", CREATE)).toHaveLength(1);
  expect(sent("POST", CREATE)[0]?.body).toEqual({});
  expect(sent("POST", CREATE)[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "hisense");
  await settle();
  expect(sent("GET", ENTRIES).map((call) => call.query)).toEqual([
    "?kind=variant&limit=10",
    "?kind=variant&limit=10&q=hisense",
  ]);
  expect(screen.queryByTestId(`products-item-${TCL.id}`)).toBeNull();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
});

test("while the session opens, the catalogue is there already", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = true;
  const on = held();
  reply(`POST ${CREATE}`, on.reply);
  await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  const field = screen.getByTestId("products-search-field");
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
  await fireEvent.changeText(field, "his");
  await on.release();
  await settle();
  // The same field, with what was typed: nothing takes its place under the shop's fingers.
  expect(screen.getByTestId("products-search-field")).toBe(field);
  expect(field.props.value).toBe("his");
});

test("a role without a catalog task never reaches the search, and opens no session (T20)", async () => {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: ["cashier"],
        capabilities: ["confirm_pickups"],
      },
    ],
    invitations: [],
  };
  signIn();
  world.selection.on = true;
  const router = await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  expect(router.getPathname()).toBe("/pro/boutique/produits");
  expect(world.calls.filter((call) => call.path.includes("/product-guidance"))).toHaveLength(0);
});

test("what is said goes as one message, at the version; the products are drawn and nothing is ticked or registered (T65, T67)", async () => {
  await open();
  await search("  télé hisense 43 smart ");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(1);
  expect(messages[0]?.ifMatch).toBe('"1"');
  expect(messages[0]?.body).toEqual({ text: "télé hisense 43 smart", recording_id: "rec_1" });
  expect(screen.getByText(tp("products.find.title"))).toBeTruthy();
  for (const entry of [HISENSE, TCL]) {
    expect(screen.getByTestId(`products-item-${entry.id}`)).toBeTruthy();
  }
  expect(screen.queryAllByRole("checkbox")).toEqual([]);
  expect(registrations()).toHaveLength(0);
  // One pressed opens its own page, where the shop chooses the condition, as a search's result.
  await press(`products-item-${HISENSE.id}`);
  expect(screen.getByTestId("products-page-title")).toHaveTextContent(HISENSE.title);
  expect(registrations()).toHaveLength(0);
});

test("a question is drawn from the schema's own labels; a choice answers at once with no message, « Je ne sais pas » sends unknown", async () => {
  world.selection.next.push(selectionResolutionTurn());
  world.selection.afterTaps.push(selectionResolutionTurn());
  await open();
  await search("télé 43");
  expect(screen.getByTestId("products-guide-question")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.attribute", { label: "Résolution" }))).toBeTruthy();
  for (const label of ["HD", "Full HD", "4K", tp("products.guide.dontKnow")])
    expect(screen.getByText(label)).toBeTruthy();
  // The products found so far stay under the question.
  expect(screen.getByTestId(`products-item-${TCL.id}`)).toBeTruthy();
  await press("products-guide-option-full_hd");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  const taps = sent("POST", ANSWERS);
  expect(taps).toHaveLength(1);
  expect(taps[0]?.ifMatch).toBe('"2"');
  expect(taps[0]?.body).toEqual({ kind: "attribute", value: { type: "choice", key: "resolution", value: "full_hd" } });
  await press("products-guide-option-unknown");
  expect(sent("POST", ANSWERS)[1]?.body).toEqual({ kind: "unknown", key: "resolution" });
  expect(sent("POST", ANSWERS)[1]?.ifMatch).toBe('"3"');
  expect(registrations()).toHaveLength(0);
});

test("a choice the schema doesn't have, or a question of another mode, is Guidage indisponible with the catalog's search by the words (T67)", async () => {
  world.selection.next.push({
    ...selectionResolutionTurn(),
    step: guidanceStep("choose_value", "choose_attribute", {
      attribute_key: "resolution",
      option_values: ["hd", "uhd_8k"],
      skippable: true,
    }),
  });
  await open();
  await search("hisense 43");
  await settle();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.getByTestId("products-guide-unavailable")).toHaveTextContent(tp("products.guide.unavailable"));
  expect(screen.queryByText("uhd_8k")).toBeNull();
  // The words are searched at once, with no search of the whole catalog first.
  expect(sent("GET", ENTRIES).map((call) => call.query)).toEqual([
    "?kind=variant&limit=10",
    "?kind=variant&limit=10&q=hisense%2043",
  ]);
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a step of Trouve-moi ça's mode is never drawn on M07 (T66)", async () => {
  world.selection.next.push({ ...selectionFoundTurn(), step: guidanceStep("review", "review_request") });
  await open();
  await search("télé");
  expect(await screen.findByTestId("products-guide-unavailable")).toBeTruthy();
});

test("without AI, M07 searches the catalog and says nothing of it (T69, ADR-103)", async () => {
  await open({ on: false });
  expect(sent("POST", CREATE)).toHaveLength(1);
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "hisense");
  await settle();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a session's route the server doesn't have is the catalogue alone too", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = true;
  reply(`POST ${CREATE}`, refusal(404, "NOT_FOUND"));
  await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
});

/** A recording made on the catalogue's search, its transcription's answer lined up before. */
async function speak(answer: string) {
  world.voice.consent = { state: "given", given_version: 1, given_at: "2026-12-02T10:05:00Z" };
  world.voice.heard = [answer];
  await press("voice-mic");
  await press("voice-stop");
}

test("voice that stops under the shop's hand is told: the microphone held with its line, no keyboard over it (T51, T69)", async () => {
  await open();
  await speak("AI_UNAVAILABLE");
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.getByTestId("voice-held-off")).toHaveTextContent(tp("voice.heldOff"));
  expect(screen.getByTestId("voice-mic").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("products-search-field").props.autoFocus).toBe(false);
});

test("a session that ends before what was said comes back: said, seen and heard, until the microphone is pressed again", async () => {
  await open();
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await speak("SESSION_EXPIRED");
  expect(screen.getByTestId("products-voice-lost")).toHaveTextContent(tp("voice.failedAgain"));
  expect(heard.mock.calls.filter(([text]) => text === tp("voice.failedAgain"))).toHaveLength(1);
  expect(screen.getByTestId("products-search-field").props.autoFocus).toBe(false);
  await press("voice-mic");
  await press("voice-back");
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-voice-lost")).toBeNull();
});

test("words typed where a recording failed are the catalogue's to search, and an empty field goes back to it (ADR-103)", async () => {
  await open();
  await speak("AUDIO_UNCLEAR");
  expect(screen.getByTestId("voice-unclear")).toBeTruthy();
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  await speak("AUDIO_UNCLEAR");
  await fireEvent.changeText(screen.getByTestId("find-words"), "hisense");
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`products-item-${TCL.id}`)).toBeNull();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
});

test("turned off after the opening, the words go to the catalog's search with the line", async () => {
  await open();
  world.selection.on = false;
  await search("hisense");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  await settle();
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("offline at the opening, M07 is today's search without the line, and opens nothing", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = true;
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  await settle();
  onlineManager.setOnline(false);
  await act(() => {
    navigation.push(SEARCH);
  });
  await settle();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
  expect(sent("POST", CREATE)).toHaveLength(0);
  onlineManager.setOnline(true);
});

test("an opening whose answer is lost is today's search without the line", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = true;
  reply(`POST ${CREATE}`, network());
  await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
});

test("a lost answer says so; « Réessayer » sends the same words under the same key, and a double press sends once (T54)", async () => {
  await open();
  reply(`POST ${MESSAGES}`, network());
  await search("télé hisense");
  expect(screen.getByTestId("products-guide-interrupted")).toBeTruthy();
  expect(screen.getByTestId("products-guide-words").props.value).toBe("télé hisense");
  await press("products-guide-retry");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(messages[1]?.ifMatch).toBe(messages[0]?.ifMatch);
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();

  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await fireEvent.changeText(screen.getByTestId("products-guide-words"), "télé tcl");
  await fireEvent(screen.getByTestId("products-guide-words"), "submitEditing");
  await fireEvent(screen.getByTestId("products-guide-words"), "submitEditing");
  await settle();
  await on.release();
  await settle();
  expect(sent("POST", MESSAGES)).toHaveLength(3);
});

test("a lost tap says so, and « Réessayer » sends it again under its key", async () => {
  world.selection.next.push(selectionResolutionTurn());
  await open();
  await search("télé 43");
  reply(`POST ${ANSWERS}`, network());
  await press("products-guide-option-hd");
  expect(screen.getByTestId("products-guide-interrupted")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.tapTitle"))).toBeTruthy();
  await press("products-guide-retry");
  const taps = sent("POST", ANSWERS);
  expect(taps).toHaveLength(2);
  expect(taps[1]?.key).toBe(taps[0]?.key);
  expect(screen.queryByTestId("products-guide-interrupted")).toBeNull();
});

test("« Annuler » stops waiting, keeps the words, and drops the answer when it comes (T67)", async () => {
  await open();
  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await search("télé hisense");
  expect(screen.getByTestId("products-guide-waiting")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.waiting"))).toBeTruthy();
  await press("products-guide-cancel");
  await on.release();
  await settle();
  expect(screen.queryByTestId("products-guide-waiting")).toBeNull();
  expect(screen.queryByTestId(`products-item-${HISENSE.id}`)).toBeNull();
  expect(screen.getByTestId("products-guide-words").props.value).toBe("télé hisense");
});

test("a session expired meanwhile: a new one, and the same words sent to it once", async () => {
  await open();
  await search("télé");
  if (world.selection.session) world.selection.session.status = "expired";
  await search("télé hisense");
  expect(sent("POST", CREATE)).toHaveLength(2);
  expect(sent("POST", `${CREATE}/aig_sel_2/messages`)).toHaveLength(1);
  expect(sent("POST", `${CREATE}/aig_sel_2/messages`)[0]?.body).toEqual({ text: "télé hisense" });
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a message refused because the session moved on is read again and sent once more under the same key, at the version read", async () => {
  await open();
  if (world.selection.session) world.selection.session.version = 2;
  await search("télé hisense");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[0]?.ifMatch).toBe('"1"');
  expect(messages[1]?.ifMatch).toBe('"2"');
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(sent("GET", SESSION)).toHaveLength(1);
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("too many messages shows the server's wait and sends nothing more", async () => {
  await open();
  reply(`POST ${MESSAGES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 120 }));
  await search("télé hisense");
  expect(screen.getByTestId("products-guide-limited")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.limitedBody"))).toBeTruthy();
  expect(screen.getByText("Trop d’essais. Réessayez dans 02:00.")).toBeTruthy();
  expect(sent("POST", MESSAGES)).toHaveLength(1);
});

test("a session with no message left sends none: the words go to the catalog with the line", async () => {
  await open();
  if (world.selection.session) world.selection.session.messages_left = 0;
  if (world.selection.session) world.selection.session.version = 2;
  await search("hisense");
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  await settle();
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("leaving M07's search discards the session once; nothing of it reaches the phone's storage (T13, T14)", async () => {
  await open();
  await search("télé hisense");
  const saved = JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
  expect(saved).not.toContain("aig_sel_1");
  expect(saved).not.toContain("télé hisense");
  const stored = JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()));
  expect(stored).not.toContain("aig_sel_1");
  expect(stored).not.toContain("télé hisense");
  await act(() => {
    navigation.replace("/pro/boutique/produits");
  });
  await settle();
  expect(sent("POST", DISCARD)).toHaveLength(1);
  expect(world.selection.session?.status).toBe("discarded");
});

test("the microphone sits in the field with its line in vous, only while the session offers voice", async () => {
  await open();
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(screen.getByLabelText(tp("voice.mic"))).toBeTruthy();
  expect(screen.getByTestId("voice-notice")).toHaveTextContent(tp("voice.notice"));
});

test("a session without voice: no microphone and no line about it", async () => {
  await open({ voice: false });
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
  expect(screen.queryByTestId("voice-held-off")).toBeNull();
});

test("the consent in vous, then the recording on the branch's own paths; « Continuer » sends the transcript with its recording (T70)", async () => {
  world.voice.on = true;
  await open();
  await press("voice-mic");
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  expect(screen.getByText(tp("voice.consent1Sent"))).toBeTruthy();
  expect(screen.getByText(tp("voice.consent1Choice"))).toBeTruthy();
  // The branch stays named, in the header (T20).
  expect(proBranch()).toBe("Gounghin");
  await press("voice-accept");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(screen.getByText(tp("voice.recordingTitle"))).toBeTruthy();
  await press("voice-stop");
  expect(sent("POST", `${SESSION}/recordings`)).toHaveLength(1);
  expect(sent("POST", `${SESSION}/recordings/rec_1/transcription`)).toHaveLength(1);
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
  expect(screen.getByText(tp("voice.transcriptTitle"))).toBeTruthy();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  await fireEvent.changeText(screen.getByTestId("voice-text"), "télé hisense 43");
  await press("voice-go");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(sent("POST", MESSAGES)[0]?.body).toEqual({ text: "télé hisense 43", recording_id: "rec_1" });
  expect(screen.getByTestId("products-guide-words").props.value).toBe("télé hisense 43");
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
  expect(HEARD).not.toBe("");
});

test("other words sent while a message is on its way go once it's answered, and M07 never stays waiting (T54, T69)", async () => {
  await open();
  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await search("télé hisense");
  await search("télé tcl");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId("products-guide-waiting")).toBeTruthy();
  await on.release();
  await settle();
  const messages = sent("POST", MESSAGES);
  expect(messages.map((call) => call.body)).toEqual([
    { text: "télé hisense", recording_id: "rec_1" },
    { text: "télé tcl" },
  ]);
  expect(messages[1]?.ifMatch).toBe('"2"');
  expect(screen.queryByTestId("products-guide-waiting")).toBeNull();
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("« Annuler », then other words before the old answer: those words go once it comes", async () => {
  await open();
  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await search("télé hisense");
  await press("products-guide-cancel");
  await search("télé tcl");
  await on.release();
  await settle();
  expect(sent("POST", MESSAGES).map((call) => call.body)).toEqual([
    { text: "télé hisense", recording_id: "rec_1" },
    { text: "télé tcl" },
  ]);
  expect(screen.queryByTestId("products-guide-waiting")).toBeNull();
  expect(screen.getByTestId(`products-item-${TCL.id}`)).toBeTruthy();
});

test("« Annuler », then the same words once their answer came: that answer, with no second message", async () => {
  await open();
  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await search("télé hisense");
  await press("products-guide-cancel");
  await on.release();
  await settle();
  expect(screen.queryByTestId(`products-item-${HISENSE.id}`)).toBeNull();
  await search("télé hisense");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a session expired whose next one can't serve: Guidage indisponible with the words, never « Réessayer »", async () => {
  await open();
  await search("télé");
  if (world.selection.session) world.selection.session.status = "expired";
  const on = held();
  reply(`POST ${CREATE}`, on.reply);
  await search("hisense");
  expect(screen.getByTestId("products-guide-waiting")).toBeTruthy();
  world.selection.on = false;
  await on.release();
  await settle();
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-interrupted")).toBeNull();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  expect(sent("POST", CREATE)).toHaveLength(2);
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a session expired whose next one's answer is lost: the search with the words, opening nothing more", async () => {
  await open();
  await search("télé");
  if (world.selection.session) world.selection.session.status = "expired";
  const on = heldLost();
  reply(`POST ${CREATE}`, on.reply);
  await search("hisense");
  await on.release();
  await settle();
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  expect(sent("POST", CREATE)).toHaveLength(2);
});

test("a session naming another branch is taken as no answer: Guidage indisponible (T20)", async () => {
  await open();
  reply(`POST ${MESSAGES}`, () => {
    const now = world.selection.session;
    return Promise.resolve(
      json(201, { ...now, version: 2, branch: { ...now?.branch, id: "brn_mer_9_1" }, ...selectionFoundTurn() }),
    );
  });
  await search("hisense");
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  expect(screen.queryByTestId("products-guided")).toBeNull();
});

test("a step whose products are all families is the catalog's search by the words, never « Aucun produit trouvé » (T53)", async () => {
  world.selection.next.push({
    ...selectionFoundTurn(),
    step: guidanceStep("choose_product", "choose_product", { entry_ids: [TV_FAMILY.id] }),
    candidates: [{ entry: { ...TV_FAMILY }, registered: false }],
  });
  await open();
  await search("smart tv");
  expect(screen.queryByTestId("products-guide-none")).toBeNull();
  expect(screen.queryByTestId("products-guided")).toBeNull();
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  expect(sent("GET", ENTRIES).map((call) => call.query)).toEqual([
    "?kind=variant&limit=10",
    "?kind=variant&limit=10&q=smart%20tv",
  ]);
});

test("each value understood that waits for the shop is drawn « À confirmer », confirmed or removed by one tap (FQ99, T67, T70)", async () => {
  world.selection.next.push({
    ...selectionFoundTurn(),
    filters: {
      category: { category: { id: "cat_tv", name: "Téléviseurs" }, source: "inferred", confirmation_required: true },
      brand: { value: "Hisense", source: "explicit", confirmation_required: true },
      attributes: [
        {
          value: {
            type: "number",
            key: "ecran_pouces",
            label: "Écran",
            display: "43 pouces",
            on_card: true,
            value: 43,
          },
          source: "explicit",
          confirmation_required: false,
        },
      ],
      unknown_keys: [],
    },
  });
  await open();
  await search("télé hisense 43");
  expect(screen.getByTestId("products-guide-understood")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.understoodTitle"))).toBeTruthy();
  expect(screen.getByTestId("products-guide-pending-category")).toHaveTextContent(/Téléviseurs/u);
  expect(screen.getByTestId("products-guide-pending-brand")).toHaveTextContent(/Hisense/u);
  // Each waits with a dashed tag, as B05's F03 and M06's F27 draw it.
  expect(StyleSheet.flatten(screen.getByTestId("products-guide-tag-brand").props.style)).toMatchObject({
    borderStyle: "dashed",
  });
  // A value the shop typed and nothing waits on isn't asked again.
  expect(screen.queryByTestId("products-guide-pending-attribute-ecran_pouces")).toBeNull();
  // The products stay listed under them, nothing chosen (FQ99's default).
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByLabelText(tp("products.guide.confirmSpoken", { value: "Hisense" }))).toBeTruthy();
  await press("products-guide-confirm-brand");
  expect(sent("POST", ANSWERS)[0]?.body).toEqual({ kind: "brand", brand: "Hisense" });
  expect(sent("POST", ANSWERS)[0]?.ifMatch).toBe('"2"');
  // The next turn (the fake's default) has the category inferred again: removed this time.
  await press("products-guide-remove-category");
  expect(sent("POST", ANSWERS)[1]?.body).toEqual({ kind: "clear", field: "category" });
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(registrations()).toHaveLength(0);
});

test("a condition that may be skipped offers « Je ne sais pas », which removes the condition", async () => {
  world.selection.next.push({
    ...selectionResolutionTurn(),
    step: guidanceStep("choose_value", "choose_condition", { skippable: true }),
  });
  await open();
  await search("télé 43");
  expect(screen.getByText(tp("products.guide.condition"))).toBeTruthy();
  await press("products-guide-option-unknown");
  expect(sent("POST", ANSWERS)[0]?.body).toEqual({ kind: "clear", field: "condition" });
});

test("« Chercher moi-même dans le catalogue » is today's search by the words, with its filters and pages, and no line", async () => {
  await open();
  await search("hisense");
  await press("products-guide-browse");
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.queryByTestId("products-guide-unavailable")).toBeNull();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  // The words' products are what's looked at now, not the keyboard.
  expect(screen.getByTestId("products-search-field").props.autoFocus).toBe(false);
  expect(sent("GET", ENTRIES).map((call) => call.query)).toEqual([
    "?kind=variant&limit=10",
    "?kind=variant&limit=10&q=hisense",
  ]);
  expect(await screen.findByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a tap refused for good is the catalog's search, never « Réessayer » with the same refused body", async () => {
  world.selection.next.push(selectionResolutionTurn());
  await open();
  await search("télé 43");
  reply(`POST ${ANSWERS}`, refusal(422, "INVALID_REQUEST", { param: "value" }));
  await press("products-guide-option-hd");
  expect(screen.queryByTestId("products-guide-retry")).toBeNull();
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
});

test("a message refused while the session is still processed is read again every 2 seconds, then sent once more under the same key", async () => {
  await open();
  const live = world.selection.session;
  if (live) live.status = "understanding";
  reply(`POST ${MESSAGES}`, refusal(409, "STATE_CONFLICT"));
  reply(
    `GET ${SESSION}`,
    (next) => Promise.resolve(next()),
    (next) => {
      if (live) live.status = "awaiting_clarification";
      return Promise.resolve(next());
    },
  );
  await search("télé hisense");
  await settle(2_000);
  await settle(2_000);
  expect(sent("GET", SESSION)).toHaveLength(2);
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(screen.getByTestId(`products-item-${HISENSE.id}`)).toBeTruthy();
});

test("a session still processed after five reads stops with « Réessayer », sending nothing more", async () => {
  await open();
  const live = world.selection.session;
  if (live) live.status = "understanding";
  reply(`POST ${MESSAGES}`, refusal(409, "STATE_CONFLICT"));
  await search("télé hisense");
  for (let tries = 0; tries < 6; tries += 1) await settle(2_000);
  expect(sent("GET", SESSION)).toHaveLength(6);
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId("products-guide-interrupted")).toBeTruthy();
});

test("a branch switch discards the old branch's session once, and opens one for the new branch (T20)", async () => {
  await open({ zones: [gounghin, pissy] });
  await search("télé hisense");
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await settle();
  expect(sent("POST", DISCARD)).toHaveLength(1);
  await act(() => {
    navigation.push(SEARCH);
  });
  await settle();
  expect(sent("POST", DISCARD)).toHaveLength(1);
  expect(sent("POST", "/v1/branches/brn_mer_1_2/product-guidance")).toHaveLength(1);
  expect(screen.queryByTestId("products-guided")).toBeNull();
  expect(screen.getByTestId("products-search-field").props.value).toBe("");
});

test("a transcript whose session expired goes to the new session as words alone, without its recording (T70)", async () => {
  world.voice.on = true;
  await open();
  await press("voice-mic");
  await press("voice-accept");
  await press("voice-stop");
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
  if (world.selection.session) world.selection.session.status = "expired";
  await press("voice-go");
  expect(sent("POST", MESSAGES)[0]?.body).toMatchObject({ recording_id: "rec_1" });
  const fresh = sent("POST", `${CREATE}/aig_sel_2/messages`);
  expect(fresh).toHaveLength(1);
  expect(fresh[0]?.body).toEqual({ text: expect.any(String) as string });
});

test("on an iPhone, the recording and the transcript each have a way back in the dock, which sends nothing", async () => {
  world.voice.on = true;
  await open();
  await press("voice-mic");
  await press("voice-accept");
  expect(screen.getByTestId("voice-back")).toHaveTextContent(tp("voice.abandonBack"));
  await press("voice-back");
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(sent("POST", `${SESSION}/recordings`)).toHaveLength(0);
  await press("voice-mic");
  if (screen.queryByTestId("voice-accept")) await press("voice-accept");
  await press("voice-stop");
  expect(screen.getByTestId("voice-back")).toHaveTextContent(tp("voice.transcriptBack"));
  await press("voice-back");
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
});
