// B05's voice and B29 / Transcription vocale (Stage 2A slice 4; docs/plans/stage-2a-app-voice.md §4),
// over Expo Router's testing library, the fake API's voice (tests/fake-api.ts) and a fake microphone
// (tests/setup.ts's `expo-audio`):
// - ai §11.1's order: the microphone, the phone's permission, the consent once per account, then up
//   to 30 seconds; declining or refusing records nothing and keeps typing (T69);
// - the recording goes as an upload does (T15): its own signed URL, the exact bytes and headers, no
//   token; its copy is deleted once uploaded, after a failure the buyer leaves, when B05 closes
//   (ADR-060);
// - the transcript is the buyer's alone, editable, and goes nowhere before "Continuer", which sends
//   it as a message (T70, ai §18.2's voice item); a retry never transcribes twice (T54);
// - offline or switched off, the form shows no microphone, and one that stops under the person's hand says
//   why; nothing is recorded or sent.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo, AppState, Linking } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { forgetRecording, isRecorderCopy, purgeRecordings } from "../src/requests/recorder.ts";
import {
  app,
  ben,
  held,
  HEARD,
  installFakeApi,
  pressBack,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const Files = jest.requireMock<{ __files: Map<string, { size: number; head: number[] }> }>("expo-file-system");
type Audio = {
  permission: { granted: boolean; canAskAgain: boolean };
  answer: boolean;
  asked: number;
  size: number;
  duration: number | null;
  failStart: boolean;
  waitAnswer: boolean;
  answerNow: (() => void) | null;
  started: number;
  made: number;
  listeners: unknown[];
  finish: () => void;
  fail: () => void;
};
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
  Object.assign(audio, {
    permission: { granted: true, canAskAgain: true },
    answer: true,
    asked: 0,
    size: 4_000,
    duration: 5_000,
    failStart: false,
    waitAnswer: false,
    answerNow: null,
    started: 0,
    listeners: [],
  });
  Files.__files.clear();
});
afterEach(() => {
  removeFakeApi();
  jest.restoreAllMocks();
});
afterAll(() => {
  queryClient.clear();
});

const RECORDINGS = "/v1/intent-guidance/aig_1/recordings";
const TRANSCRIBE = "/v1/intent-guidance/aig_1/recordings/rec_1/transcription";
const MESSAGES = "/v1/intent-guidance/aig_1/messages";
const CONSENT = "/v1/me/voice-consent";

function signIn({ consented = false } = {}) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  world.guidance.on = true;
  world.voice.on = true;
  if (consented) world.voice.consent = { state: "given", given_version: 1, given_at: "2026-12-02T10:05:00Z" };
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url = "/trouve-moi-ca") {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

/** The microphone, through the permission and the consent, to the recording. */
async function record() {
  await press("voice-mic");
  if (screen.queryByTestId("voice-consent")) await press("voice-accept");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
}
/** A screen reader's announcement before a recording, with time to spare. */
const SAY = 3_000;
/** The one way back a voice step draws: its chevron, or while recording the dock's button under
 * « Arrêter », with no chevron (handoff 4's part 1 F13; an iPhone has no back button). */
async function back(label: "voice.abandonBack" | "voice.transcriptBack" | "voice.writeBack") {
  const ways = screen.getAllByLabelText(tb(label));
  expect(ways).toHaveLength(1);
  for (const way of ways) await fireEvent.press(way);
  await settle();
}

const recordings = () => [...Files.__files.keys()].filter((uri) => uri.includes("/Audio/"));
const declared = () => (sent("POST", RECORDINGS)[0]?.body as { duration_ms?: number } | undefined)?.duration_ms ?? 0;
const puts = () => world.calls.filter((call) => call.host === STORAGE);

test("a guest has no microphone", async () => {
  world.voice.on = true;
  world.guidance.on = true;
  await open();
  expect(screen.getByTestId("ask-words")).toBeTruthy();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
});

test("the microphone sits beside the words, with its line", async () => {
  signIn();
  await open();
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(screen.getByLabelText(tb("voice.mic"))).toBeTruthy();
  expect(screen.getByTestId("voice-notice")).toHaveTextContent(tb("voice.notice"));
  // Nothing is asked of the phone, nor sent, before the microphone is pressed.
  expect(audio.asked).toBe(0);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
});

test("the first recording asks the phone, then the consent once; declining records nothing", async () => {
  signIn();
  audio.permission = { granted: false, canAskAgain: true };
  await open();
  await press("voice-mic");
  expect(audio.asked).toBe(1);
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  for (const key of [
    "voice.consent1Sent",
    "voice.consent1Purpose",
    "voice.consent1Deleted",
    "voice.consent1Provider",
    "voice.consent1Choice",
  ] as const)
    expect(screen.getByText(tb(key))).toBeTruthy();
  await press("voice-write");
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(audio.started).toBe(0);
  expect(sent("POST", CONSENT)).toHaveLength(0);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
});

test("accepting gives the consent for the words shown, then records; a later recording asks nothing", async () => {
  signIn();
  await open();
  await press("voice-mic");
  await press("voice-accept");
  expect(sent("POST", CONSENT)).toHaveLength(1);
  expect(sent("POST", CONSENT)[0]?.body).toEqual({ disclosure_version: 1 });
  expect(sent("POST", CONSENT)[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(audio.started).toBe(1);
  // No chevron while recording: « Abandonner et supprimer cet enregistrement » sits under « Arrêter »,
  // and Android's Back does the same (F13).
  expect(screen.getByTestId("voice-back")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.queryByTestId("voice-recording")).toBeNull();
  expect(recordings()).toEqual([]);
  await press("voice-mic");
  expect(screen.queryByTestId("voice-consent")).toBeNull();
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(sent("POST", CONSENT)).toHaveLength(1);
});

test("the phone's refusal keeps typing, with its settings; nothing is recorded", async () => {
  signIn({ consented: true });
  audio.permission = { granted: false, canAskAgain: false };
  const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  await open();
  await press("voice-mic");
  expect(audio.asked).toBe(0);
  expect(screen.getByTestId("voice-refused")).toHaveTextContent(tb("voice.refused"), { exact: false });
  // « Ouvrir les réglages » is a button under the line, and the hint gives way to it (F11).
  expect(screen.getByTestId("voice-settings").props.accessibilityRole).toBe("button");
  expect(screen.queryByTestId("guide-describe")).toBeNull();
  await press("voice-settings");
  expect(settings).toHaveBeenCalledTimes(1);
  expect(audio.started).toBe(0);
  expect(sent("POST", CONSENT)).toHaveLength(0);
  expect(screen.getByTestId("ask-words")).toBeTruthy();
});

test("Arrêter sends the recording as an upload, and the editable transcript goes nowhere before Continuer", async () => {
  signIn({ consented: true });
  await open();
  await record();
  expect(screen.getByTestId("voice-left")).toHaveTextContent("0:30");
  // A timer, as part 1's F13 marks it, never a heading; read on demand, never announced each second.
  expect(screen.getByTestId("voice-left").props.accessibilityRole).toBe("timer");
  await settle(5_000);
  expect(screen.getByTestId("voice-left")).toHaveTextContent("0:25");
  await press("voice-stop");
  expect(sent("POST", RECORDINGS)).toHaveLength(1);
  expect(sent("POST", RECORDINGS)[0]?.body).toEqual({
    content_type: "audio/mp4",
    byte_size: 4_000,
    duration_ms: 5_000,
  });
  // One PUT of the exact bytes with exactly the ticket's headers: no token, no cookie (T15).
  expect(puts()).toHaveLength(1);
  expect(puts()[0]?.bytes).toBe(4_000);
  expect(puts()[0]?.headers).toEqual({ "Content-Type": "audio/mp4", "Cache-Control": "no-store" });
  expect(sent("POST", TRANSCRIBE)).toHaveLength(1);
  // The copy went once uploaded (ADR-060).
  expect(recordings()).toEqual([]);
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
  expect(screen.getByTestId("voice-text").props.value).toBe(HEARD);
  // Nothing sent, nothing on the phone's storage, before "Continuer" (T70).
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  const stored = JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()));
  expect(stored).not.toContain(HEARD);
  await fireEvent.changeText(screen.getByTestId("voice-text"), "télé 43 pouces wifi");
  await press("voice-go");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  // The transcript names the recording it came from, even corrected: the buyer read it and kept it
  // (GuidanceMessageCreate's `recording_id`, T70; sent since Stage 2A slice 5).
  expect(sent("POST", MESSAGES)[0]?.body).toEqual({ text: "télé 43 pouces wifi", recording_id: "rec_1" });
  // What was said is guided from here on, its words there to correct.
  expect(screen.getByTestId("find-words").props.value).toBe("télé 43 pouces wifi");
});

test("Recommencer and Back on the transcript send nothing", async () => {
  signIn({ consented: true });
  await open();
  await record();
  await press("voice-stop");
  await back("voice.transcriptBack");
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  await record();
  await press("voice-stop");
  await press("voice-again");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  await back("voice.abandonBack");
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(recordings()).toEqual([]);
});

test("the recording stops by itself under 30 seconds, as Arrêter stops it, and the time left is said once", async () => {
  signIn({ consented: true });
  audio.duration = null;
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await open();
  await record();
  said.mockClear();
  await settle(28_400);
  expect(screen.getByTestId("voice-left").props.accessibilityLabel).toBe(tb("voice.leftSpokenOne"));
  await settle(1_200);
  expect(said.mock.calls.filter(([text]) => text === tb("voice.a11y.left"))).toHaveLength(1);
  expect(said.mock.calls.filter(([text]) => text === tb("voice.a11y.stopped"))).toHaveLength(1);
  expect(sent("POST", RECORDINGS)).toHaveLength(1);
  // The recording's whole length, under the contract's 30 seconds.
  expect(declared()).toBeGreaterThanOrEqual(29_400);
  expect(declared()).toBeLessThan(30_000);
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
});

test("the phone's clock set back while recording neither lengthens the recording nor loses it (T1)", async () => {
  signIn({ consented: true });
  audio.duration = null;
  await open();
  await record();
  await settle(10_000);
  jest.setSystemTime(Date.now() - 3_600_000);
  await settle(18_400);
  expect(screen.getByTestId("voice-left").props.accessibilityLabel).toBe(tb("voice.leftSpokenOne"));
  await settle(1_200);
  expect(sent("POST", RECORDINGS)).toHaveLength(1);
  expect(declared()).toBeGreaterThanOrEqual(29_400);
  expect(declared()).toBeLessThan(30_000);
});

test("the recorder stopping by itself keeps the recording, measured by the phone's clock", async () => {
  signIn({ consented: true });
  audio.duration = null;
  await open();
  await record();
  await settle(12_000);
  // As on a phone, the recorder then measures 0: the length comes from its start to its stop.
  await act(async () => {
    audio.finish();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
  expect(declared()).toBeGreaterThanOrEqual(12_000);
  expect(declared()).toBeLessThan(13_000);
  expect(recordings()).toEqual([]);
});

test("with a screen reader on, the recording starts only after its announcement", async () => {
  signIn({ consented: true });
  // React Native's jest preset makes this a mock already, which restoreAllMocks leaves as set: once only.
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValueOnce(true);
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await open();
  await press("voice-mic");
  // The recording's screen first, still, then the words, and only then the microphone.
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(screen.getByTestId("voice-left")).toHaveTextContent("0:30");
  expect(said).toHaveBeenCalledWith(tb("voice.a11y.starting"));
  expect(audio.started).toBe(0);
  await settle(SAY);
  expect(audio.started).toBe(1);
});

test("Arrêter before the microphone opens records nothing", async () => {
  signIn({ consented: true });
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValueOnce(true);
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await open();
  await press("voice-mic");
  await press("voice-stop");
  await settle(SAY);
  expect(audio.started).toBe(0);
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
});

test("a second press of the microphone while the phone asks waits for the first", async () => {
  signIn();
  audio.permission = { granted: false, canAskAgain: true };
  audio.waitAnswer = true;
  await open();
  await fireEvent.press(screen.getByTestId("voice-mic"));
  await fireEvent.press(screen.getByTestId("voice-mic"));
  await settle();
  expect(audio.asked).toBe(1);
  await act(async () => {
    audio.answerNow?.();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
});

test("unclear speech says so; Recommencer records again and Écrire plutôt goes back to typing", async () => {
  signIn({ consented: true });
  world.voice.heard = ["AUDIO_UNCLEAR"];
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.unclear"));
  // Said on iOS too, where a live region says nothing (T51).
  expect(said.mock.calls.filter(([text]) => text === tb("voice.unclear"))).toHaveLength(1);
  expect(recordings()).toEqual([]);
  await press("voice-again");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  await back("voice.abandonBack");
  await record();
  world.voice.heard = ["AUDIO_UNCLEAR"];
  await press("voice-stop");
  await press("voice-write");
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
});

test("the keyboard doesn't come up over someone who chose to speak, then stopped", async () => {
  signIn({ consented: true });
  await open();
  expect(screen.getByTestId("ask-words").props.autoFocus).toBe(true);
  await record();
  await back("voice.abandonBack");
  expect(screen.getByTestId("ask-words").props.autoFocus).toBe(false);
});

test("a lost transcription is asked again under the same key, with no second upload", async () => {
  signIn({ consented: true });
  reply(`POST ${TRANSCRIBE}`, new TypeError("Network request failed"));
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-failed")).toBeTruthy();
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.failed"));
  await press("voice-retry");
  expect(sent("POST", RECORDINGS)).toHaveLength(1);
  expect(puts()).toHaveLength(1);
  expect(sent("POST", TRANSCRIBE)).toHaveLength(2);
  expect(sent("POST", TRANSCRIBE)[1]?.key).toBe(sent("POST", TRANSCRIBE)[0]?.key);
  expect(screen.getByTestId("voice-text").props.value).toBe(HEARD);
});

test("a failed upload keeps the copy for Réessayer, under the same key; Écrire plutôt deletes it", async () => {
  signIn({ consented: true });
  reply(`PUT ${STORAGE}`, new TypeError("Network request failed"));
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-failed")).toBeTruthy();
  expect(recordings()).toHaveLength(1);
  await press("voice-retry");
  expect(sent("POST", RECORDINGS)).toHaveLength(2);
  expect(sent("POST", RECORDINGS)[1]?.key).toBe(sent("POST", RECORDINGS)[0]?.key);
  expect(screen.getByTestId("voice-transcript")).toBeTruthy();
  expect(recordings()).toEqual([]);

  // Another one fails, and the buyer goes back to typing: its copy goes.
  await back("voice.transcriptBack");
  reply(`PUT ${STORAGE}`, new TypeError("Network request failed"));
  await record();
  await press("voice-stop");
  expect(recordings()).toHaveLength(1);
  await press("voice-write");
  expect(recordings()).toEqual([]);
});

test("an upload whose answer was lost after the file arrived asks only for the transcript", async () => {
  signIn({ consented: true });
  // Storage keeps the bytes; the answer never reaches the phone.
  reply(`PUT ${STORAGE}`, async (put) => {
    put();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-failed")).toBeTruthy();
  await press("voice-retry");
  // The same key: the server says the file arrived (STATE_CONFLICT), so no second upload.
  expect(sent("POST", RECORDINGS)).toHaveLength(2);
  expect(sent("POST", RECORDINGS)[1]?.key).toBe(sent("POST", RECORDINGS)[0]?.key);
  expect(puts()).toHaveLength(1);
  expect(sent("POST", TRANSCRIBE)).toHaveLength(1);
  expect(screen.getByTestId("voice-text").props.value).toBe(HEARD);
  expect(recordings()).toEqual([]);
});

test("a recording the server finds too long offers another, with nothing transcribed", async () => {
  signIn({ consented: true });
  audio.duration = 31_000;
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.failedAgain"));
  expect(screen.getByTestId("voice-again")).toBeTruthy();
  // The stop draws the field, its line and the way on, with no zones (F18).
  expect(screen.queryByTestId("find-zones")).toBeNull();
  expect(puts()).toHaveLength(0);
  expect(sent("POST", TRANSCRIBE)).toHaveLength(0);
  expect(recordings()).toEqual([]);
});

test("the app sent away while recording stops it and deletes it; nothing is sent", async () => {
  signIn({ consented: true });
  const changes: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    changes.push(listener as (state: string) => void);
    return { remove: () => undefined };
  });
  await open();
  await record();
  await act(async () => {
    for (const change of changes) change("background");
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.interrupted"));
  expect(recordings()).toEqual([]);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
});

test("the recorder failing is an interrupted recording", async () => {
  signIn({ consented: true });
  await open();
  await record();
  await act(async () => {
    audio.fail();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("voice-interrupted")).toBeTruthy();
  expect(recordings()).toEqual([]);
});

test("Annuler stops what's on its way: no upload after the ticket, no transcription after the upload", async () => {
  signIn({ consented: true });
  const ticket = held();
  reply(`POST ${RECORDINGS}`, ticket.reply);
  await open();
  await record();
  await press("voice-stop");
  await press("voice-cancel");
  await ticket.release();
  await settle();
  expect(puts()).toHaveLength(0);
  expect(sent("POST", TRANSCRIBE)).toHaveLength(0);

  const upload = held();
  reply(`PUT ${STORAGE}`, upload.reply);
  await record();
  await press("voice-stop");
  expect(puts()).toHaveLength(1);
  await press("voice-cancel");
  await upload.release();
  await settle(10_000);
  expect(sent("POST", TRANSCRIBE)).toHaveLength(0);
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(recordings()).toEqual([]);
});

test("Annuler drops a transcription that comes late, and its copy goes", async () => {
  signIn({ consented: true });
  const late = held();
  reply(`POST ${TRANSCRIBE}`, late.reply);
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-sending")).toBeTruthy();
  // No chevron while the transcript is awaited: « Annuler » is the way back (F14).
  expect(screen.queryByLabelText(tb("voice.cancelBack"))).toBeNull();
  expect(screen.queryByLabelText(tb("find.back"))).toBeNull();
  await press("voice-cancel");
  await late.release();
  await settle();
  expect(screen.queryByTestId("voice-transcript")).toBeNull();
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
  expect(recordings()).toEqual([]);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
});

test("a consent withdrawn meanwhile asks again; voice switched off holds the microphone", async () => {
  signIn({ consented: true });
  world.voice.heard = ["VOICE_CONSENT_REQUIRED"];
  await open();
  await record();
  world.voice.consent = { state: "withdrawn", given_version: 1, given_at: "2026-12-02T10:05:00Z" };
  await press("voice-stop");
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  await press("voice-write");
  expect(screen.getByTestId("voice-mic")).toBeTruthy();

  world.voice.consent = { state: "given", given_version: 1, given_at: "2026-12-02T10:05:00Z" };
  world.voice.heard = ["AI_UNAVAILABLE"];
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("voice-held-off")).toHaveTextContent(tb("voice.heldOff"));
  expect(said.mock.calls.filter(([text]) => text === tb("voice.heldOff"))).toHaveLength(1);
  expect(
    (screen.getByTestId("voice-mic").props as { accessibilityState?: { disabled?: boolean } }).accessibilityState,
  ).toMatchObject({ disabled: true });
});

test("a disclosure this app has no words for shows no microphone; no consent is asked blind", async () => {
  signIn();
  world.voice.disclosure = 2;
  await open();
  await settle();
  expect(screen.getByTestId("ask")).toBeTruthy();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
  expect(screen.queryByTestId("voice-consent")).toBeNull();
  expect(sent("POST", CONSENT)).toHaveLength(0);
  expect(audio.started).toBe(0);
});

test("offline, the form shows no microphone; one already used says why it stopped, and nothing is asked", async () => {
  signIn({ consented: true });
  await open();
  const offline = (off: boolean) =>
    act(async () => {
      onlineManager.setOnline(!off);
      await jest.advanceTimersByTimeAsync(400);
    });
  await offline(true);
  expect(screen.getByTestId("ask-words")).toBeTruthy();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
  await offline(false);
  await record();
  await back("voice.abandonBack");
  await offline(true);
  expect(screen.getByTestId("voice-held-offline")).toHaveTextContent(tb("voice.heldOffline"));
  const started = audio.started;
  await fireEvent.press(screen.getByTestId("voice-mic"));
  await settle();
  expect(audio.asked).toBe(0);
  expect(audio.started).toBe(started);
});

test("a session without voice shows no microphone: the words are typed", async () => {
  signIn();
  world.voice.on = false;
  await open();
  expect(screen.getByTestId("ask-words")).toBeTruthy();
  expect(screen.queryByTestId("voice-mic")).toBeNull();
  expect(screen.queryByTestId("voice-held-off")).toBeNull();
});

test("leaving B05 while recording deletes the recording", async () => {
  signIn({ consented: true });
  await open();
  await record();
  // The recorder's file exists from its preparation, as on a phone.
  expect(recordings()).toHaveLength(1);
  await screen.unmount();
  await settle();
  expect(recordings()).toEqual([]);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
});

/** Another page over B05, then back to it. */
const over = async (move: () => void) => {
  await act(() => {
    move();
  });
  await settle();
};

test("a page opened over B05 while the microphone's press is decided: nothing is recorded under it", async () => {
  signIn({ consented: true });
  await open();
  const reading = held();
  reply(`GET ${CONSENT}`, reading.reply);
  await press("voice-mic");
  await over(() => {
    navigation.push("/mes-zones");
  });
  await reading.release();
  await settle();
  expect(audio.started).toBe(0);
  expect(recordings()).toEqual([]);
  await over(() => {
    navigation.back();
  });
  // The next press records.
  await press("voice-mic");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
});

test("a page opened over a recording ends it, deletes it, and says nothing over that page", async () => {
  signIn({ consented: true });
  await open();
  await record();
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await over(() => {
    navigation.push("/mes-zones");
  });
  expect(recordings()).toEqual([]);
  await settle(31_000);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
  expect(said).not.toHaveBeenCalled();
  await over(() => {
    navigation.back();
  });
  expect(screen.getByTestId("voice-mic")).toBeTruthy();
});

test("only the recorder's copies are ever deleted, and sign-out's purge takes its folder", () => {
  const ours = "file:///data/app/cache/Audio/recording-9.m4a";
  const theirs = "file:///data/app/files/notes.m4a";
  Files.__files.set(ours, { size: 10, head: [] });
  Files.__files.set(theirs, { size: 10, head: [] });
  expect(isRecorderCopy(ours)).toBe(true);
  expect(isRecorderCopy(theirs)).toBe(false);
  expect(isRecorderCopy("file:///data/app/cache/Audio/../files/notes.m4a")).toBe(false);
  forgetRecording(theirs);
  expect(Files.__files.has(theirs)).toBe(true);
  Files.__files.set("file:///data/app/cache/ExpoAudio/recording-1.m4a", { size: 10, head: [] });
  purgeRecordings();
  expect([...Files.__files.keys()]).toEqual([theirs]);
});

test("Mes préférences shows the consent and withdraws it once, under its key", async () => {
  signIn({ consented: true });
  // The consent's own year, whatever the day the tests run: a date of another one shows its year (FQ29).
  jest.useFakeTimers({ now: Date.parse("2026-12-09T08:00:00Z") });
  await open("/moi/preferences");
  expect(screen.getByTestId("settings-voice-given")).toHaveTextContent(tb("voice.given"), { exact: false });
  expect(screen.getByText(/Donné le 2 décembre à 10/u)).toBeTruthy();
  const slow = held();
  reply(`POST ${CONSENT}/withdrawal`, slow.reply);
  await fireEvent.press(screen.getByTestId("settings-voice-withdraw"));
  await fireEvent.press(screen.getByTestId("settings-voice-withdraw"));
  await settle();
  await slow.release();
  await settle();
  expect(sent("POST", `${CONSENT}/withdrawal`)).toHaveLength(1);
  expect(screen.getByTestId("settings-voice-none")).toHaveTextContent(tb("voice.none"), { exact: false });
  expect(world.voice.consent.state).toBe("withdrawn");
});

test("a consent given for an earlier disclosure still shows, and can be withdrawn", async () => {
  signIn({ consented: true });
  world.voice.disclosure = 2;
  await open("/moi/preferences");
  expect(screen.getByTestId("settings-voice-given")).toBeTruthy();
  expect(screen.getByTestId("settings-voice-earlier")).toHaveTextContent(tb("voice.noneBody"));
  await press("settings-voice-withdraw");
  expect(sent("POST", `${CONSENT}/withdrawal`)).toHaveLength(1);
  expect(screen.getByTestId("settings-voice-none")).toBeTruthy();
});

test("a lost withdrawal says so, and Retirer mon accord sends the same key again", async () => {
  signIn({ consented: true });
  reply(`POST ${CONSENT}/withdrawal`, new TypeError("Network request failed"));
  await open("/moi/preferences");
  await press("settings-voice-withdraw");
  expect(screen.getByTestId("settings-voice-failed")).toBeTruthy();
  await press("settings-voice-withdraw");
  const tries = sent("POST", `${CONSENT}/withdrawal`);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(screen.getByTestId("settings-voice-none")).toBeTruthy();
});

test("a session expired meanwhile is B05 / Session expirée", async () => {
  signIn({ consented: true });
  world.voice.heard = ["SESSION_EXPIRED"];
  await open();
  await record();
  await press("voice-stop");
  expect(screen.getByTestId("guide-expired")).toBeTruthy();
});
