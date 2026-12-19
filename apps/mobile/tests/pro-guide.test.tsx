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

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetSelections } from "../src/pro/selection.ts";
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
  refusal,
  removeFakeApi,
  reply,
  selectionFoundTurn,
  selectionResolutionTurn,
  sent,
  session,
  TCL,
  world,
} from "./fake-api.ts";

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
  forgetSelections();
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
async function open({ on = true } = {}) {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = on;
  const router = await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  return router;
}

async function search(words: string, field = "products-guide-words") {
  await fireEvent.changeText(await screen.findByTestId(field), words);
  await fireEvent(screen.getByTestId(field), "submitEditing");
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const network = () => new TypeError("Network request failed");
const registrations = () => sent("POST", `/v1/branches/${BRANCH}/products`);

test("M07's search opens one session for the branch, and nothing is searched before the search key", async () => {
  await open();
  expect(sent("POST", CREATE)).toHaveLength(1);
  expect(sent("POST", CREATE)[0]?.body).toEqual({});
  expect(sent("POST", CREATE)[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(screen.getByTestId("products-guided")).toBeTruthy();
  expect(screen.getByText(tp("products.guide.field"))).toBeTruthy();
  expect(screen.getByTestId("products-guide-describe")).toHaveTextContent(tp("products.guide.describe"));
  expect(screen.getByText("Rôle · Propriétaire")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("products-guide-words"), "télé hisense");
  await settle(2_000);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(sent("GET", ENTRIES)).toHaveLength(0);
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

test("the search key sends the words as one message, at the version; the products are drawn and nothing is ticked or registered (T65, T67)", async () => {
  await open();
  await search("  télé hisense 43 smart ");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(1);
  expect(messages[0]?.ifMatch).toBe('"1"');
  expect(messages[0]?.body).toEqual({ text: "télé hisense 43 smart" });
  expect(sent("GET", ENTRIES)).toHaveLength(0);
  expect(screen.getByText(tp("products.search.title"))).toBeTruthy();
  for (const entry of [HISENSE, TCL]) {
    expect(screen.getByTestId(`products-result-${entry.id}`)).toBeTruthy();
    expect(screen.getByTestId(`products-sell-${entry.id}`).props.accessibilityState).toMatchObject({ checked: false });
  }
  expect(screen.getByTestId("products-selected")).toHaveTextContent("0 produit sélectionné");
  expect(registrations()).toHaveLength(0);
  // « Je vends ce produit » opens F06, where the shop chooses the condition, as a search's result.
  await press(`products-sell-${HISENSE.id}`);
  expect(screen.getByTestId("products-variant")).toBeTruthy();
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
  expect(screen.getByTestId(`products-result-${TCL.id}`)).toBeTruthy();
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
  expect(sent("GET", ENTRIES).map((call) => call.query)).toEqual(["?kind=variant&limit=10&q=hisense%2043"]);
  expect(await screen.findByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
});

test("a step of Trouve-moi ça's mode is never drawn on M07 (T66)", async () => {
  world.selection.next.push({ ...selectionFoundTurn(), step: guidanceStep("review", "review_request") });
  await open();
  await search("télé");
  expect(await screen.findByTestId("products-guide-unavailable")).toBeTruthy();
});

test("without AI, M07 searches the catalog as today with one line (T69)", async () => {
  await open({ on: false });
  expect(sent("POST", CREATE)).toHaveLength(1);
  expect(screen.getByTestId("products-search")).toBeTruthy();
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("products-search-field"), "hisense");
  await settle();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(await screen.findByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
});

test("turned off after the opening, the words go to the catalog's search with the line", async () => {
  await open();
  world.selection.on = false;
  await search("hisense");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
  expect(screen.getByTestId("products-search-field").props.value).toBe("hisense");
  await settle();
  expect(await screen.findByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
});

test("a route the server doesn't serve yet is unavailable too, as on dev before the api's slice 5", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  world.selection.on = true;
  reply(`POST ${CREATE}`, refusal(404, "NOT_FOUND"));
  await renderRouter(app, { initialUrl: SEARCH });
  await settle();
  expect(screen.getByTestId("products-guide-unavailable")).toBeTruthy();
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
  expect(screen.getByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();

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
  expect(screen.queryByTestId(`products-result-${HISENSE.id}`)).toBeNull();
  expect(screen.getByTestId("products-guide-words").props.value).toBe("télé hisense");
});

test("a session expired meanwhile: a new one, and the same words sent to it once", async () => {
  await open();
  if (world.selection.session) world.selection.session.status = "expired";
  await search("télé hisense");
  expect(sent("POST", CREATE)).toHaveLength(2);
  expect(sent("POST", `${CREATE}/aig_sel_2/messages`)).toHaveLength(1);
  expect(sent("POST", `${CREATE}/aig_sel_2/messages`)[0]?.body).toEqual({ text: "télé hisense" });
  expect(screen.getByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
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
  expect(screen.getByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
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
  expect(await screen.findByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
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

test("the microphone sits beside the words with its line in vous, only while the session offers voice", async () => {
  world.voice.on = true;
  await open();
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(screen.getByLabelText(tp("voice.mic"))).toBeTruthy();
  expect(screen.getByTestId("voice-notice")).toHaveTextContent(tp("voice.notice"));
});

test("a session without voice holds the microphone, with its line in vous", async () => {
  await open();
  expect(screen.getByTestId("voice-mic").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("voice-held-off")).toHaveTextContent(tp("voice.heldOff"));
  // Even reached, the microphone asks nothing of a session without voice.
  await press("voice-mic");
  expect(screen.queryByTestId("voice-consent")).toBeNull();
  expect(audio.permission.granted).toBe(true);
});

test("the consent in vous, then the recording on the branch's own paths; « Continuer » sends the transcript with its recording (T70)", async () => {
  world.voice.on = true;
  await open();
  await press("voice-mic");
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  expect(screen.getByText(tp("voice.consent1Sent"))).toBeTruthy();
  expect(screen.getByText(tp("voice.consent1Choice"))).toBeTruthy();
  // The branch stays named above the step's action, as F22 draws it.
  expect(screen.getAllByText("Maison Awa · Gounghin").length).toBeGreaterThan(0);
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
  expect(screen.getByTestId(`products-result-${HISENSE.id}`)).toBeTruthy();
  expect(HEARD).not.toBe("");
});
