// The shop's recorded words about one of its products, on that product's page (ADR-092; T14, T51, T54, T63;
// docs/plans/stage-6-app-product-details.md): recorded with B05's recorder, listened to, recorded again or taken away.
// - Nothing leaves the phone before the page is saved: « Enregistrer » sends the recording, then the product.
// - What was recorded is a copy in the app's cache, deleted once it's saved, replaced, taken away, or the page left
//   (src/requests/recorder.ts). The one the shop had stays until another is kept.
// - A call, another app or another page while it records stops it, and nothing of it is kept.
import type { RecordingStatus } from "expo-audio";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Linking } from "react-native";

import { newCommand } from "../api/commands.ts";
import { newProgress, type LocalFile, type Progress } from "../api/uploads.ts";
import { tp } from "../copy/index.ts";
import { forgetRecording, LONGEST_MS, micPermission, useRecorder } from "../requests/recorder.ts";
import { stopwatch } from "../signin/clock.ts";

/** The longest message, in seconds, as the page counts it. */
export const MOST_SECONDS = Math.ceil(LONGEST_MS / 1000);
/** Shorter than this, nothing was said. The server refuses a file under a second, and it measures a little less than the
 * press: what it would refuse is said here, at once. */
const SHORTEST_MS = 1_500;
/** Seconds left when a screen reader says so, and how long it's given to speak before the microphone opens (B05's). */
const SAY_LEFT_AT = 10;
const SAY_FIRST_MS = 2_500;

/** What was recorded on this page, not saved yet: its file, and how far its sending went (T54). */
export type OwnTake = { file: LocalFile; seconds: number; progress: Progress };
export type VoiceTrouble = "refused" | "interrupted" | "notStarted" | "short";

export type OwnVoice = {
  /** What a save would change: a new recording, « taken away », or nothing. */
  change: OwnTake | "removed" | null;
  /** While it records: the seconds gone; null before the microphone opened (a screen reader still speaking). */
  recording: { passed: number | null } | null;
  trouble: VoiceTrouble | null;
  start: () => void;
  stop: () => void;
  /** `had`: buyers hear one already, which goes with the save; without it, only what was recorded here goes. */
  remove: (had: boolean) => void;
  /** Back to what the shop had: another condition is another product, or it's saved. */
  reset: () => void;
  openSettings: () => void;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useOwnVoice(): OwnVoice {
  const [change, setChange] = useState<OwnVoice["change"]>(null);
  const [recording, setRecording] = useState<OwnVoice["recording"]>(null);
  const [trouble, setTrouble] = useState<VoiceTrouble | null>(null);
  /** The file kept, for the page's end. */
  const file = useRef<string | null>(null);
  /** Each press and each stop is a turn: what an earlier one was waiting for does nothing any more. */
  const turn = useRef(0);
  const asking = useRef(false);
  const began = useRef<number | null>(null);
  const saidLeft = useRef(false);
  /** « Arrêter » was pressed, or the time ended, and the file isn't whole yet: a second press waits with the first. */
  const stopping = useRef(false);

  const keep = useCallback((next: OwnVoice["change"]) => {
    const uri = next !== null && next !== "removed" ? next.file.uri : null;
    if (file.current !== uri) forgetRecording(file.current);
    file.current = uri;
    setChange(next);
  }, []);

  /** The recorder ended by itself, or a call took the microphone. */
  const latest = useRef<{ finish: () => void; interrupt: () => void }>({
    finish: () => undefined,
    interrupt: () => undefined,
  });
  const onStatus = useCallback((status: RecordingStatus) => {
    if (began.current === null) return;
    if (status.hasError) latest.current.interrupt();
    else if (status.isFinished) latest.current.finish();
  }, []);
  const recorder = useRecorder(onStatus);

  /** Ends whatever records or is about to: nothing of it is kept. */
  const drop = useCallback(() => {
    turn.current += 1;
    asking.current = false;
    if (began.current === null) {
      setRecording(null);
      return;
    }
    began.current = null;
    setRecording(null);
    void recorder.abandon();
  }, [recorder]);

  const finish = async () => {
    if (began.current === null) return;
    const at = (turn.current += 1);
    began.current = null;
    stopping.current = true;
    const take = await recorder.stop().finally(() => {
      stopping.current = false;
    });
    if (at !== turn.current) {
      forgetRecording(take?.uri);
      return;
    }
    setRecording(null);
    if (take === null || take.durationMs < SHORTEST_MS) {
      forgetRecording(take?.uri);
      setTrouble(take === null ? "interrupted" : "short");
      return;
    }
    AccessibilityInfo.announceForAccessibility(tp("voice.a11y.stopped"));
    keep({
      file: { uri: take.uri, size: take.size, type: "audio/mp4", key: newCommand().key },
      seconds: Math.min(MOST_SECONDS, Math.max(1, Math.round(take.durationMs / 1000))),
      progress: newProgress(),
    });
  };

  const interrupt = () => {
    drop();
    setTrouble("interrupted");
  };

  const start = async () => {
    // One permission at a time, and one recording.
    if (asking.current || began.current !== null || stopping.current) return;
    const at = (turn.current += 1);
    asking.current = true;
    setTrouble(null);
    try {
      const allowed = await micPermission();
      if (at !== turn.current) return;
      if (allowed === "denied") {
        setTrouble("refused");
        return;
      }
      const reader = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
      if (at !== turn.current) return;
      setRecording({ passed: null });
      if (reader) {
        // It has said everything before anything is recorded.
        AccessibilityInfo.announceForAccessibility(tp("voice.a11y.starting"));
        await sleep(SAY_FIRST_MS);
        if (at !== turn.current) return;
      }
      try {
        await recorder.start();
      } catch {
        if (at !== turn.current) return;
        setRecording(null);
        setTrouble("notStarted");
        void recorder.abandon();
        return;
      }
      if (at !== turn.current) {
        await recorder.abandon();
        return;
      }
      began.current = stopwatch();
      saidLeft.current = false;
      // Sent away while the recorder prepared; iOS reads « inactive » while its own prompt closes.
      if (AppState.currentState === "background") {
        interrupt();
        return;
      }
      setRecording({ passed: 0 });
    } finally {
      if (at === turn.current) asking.current = false;
    }
  };

  useEffect(() => {
    latest.current = { finish: () => void finish(), interrupt };
  });

  // The seconds gone, and the end at 30, by the page's own clock.
  const running = recording !== null && recording.passed !== null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (began.current === null) return;
      const elapsed = stopwatch() - began.current;
      if (elapsed >= LONGEST_MS) {
        latest.current.finish();
        return;
      }
      if (elapsed >= LONGEST_MS - SAY_LEFT_AT * 1000 && !saidLeft.current) {
        saidLeft.current = true;
        AccessibilityInfo.announceForAccessibility(tp("voice.a11y.left"));
      }
      const passed = Math.floor(elapsed / 1000);
      setRecording((held) => (held === null || held.passed === passed ? held : { passed }));
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [running]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && began.current !== null) latest.current.interrupt();
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Another page over this one: nothing records under it, and nothing starts there.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused && (asking.current || began.current !== null)) latest.current.interrupt();
  }, [focused]);

  // The page left: its recording goes with it.
  useEffect(
    () => () => {
      turn.current += 1;
      began.current = null;
      forgetRecording(file.current);
      file.current = null;
      void recorder.abandon();
    },
    [recorder],
  );

  return {
    change,
    recording,
    trouble,
    start: () => void start(),
    // Before the microphone opened there's nothing to keep.
    stop: () => {
      if (stopping.current) return;
      if (began.current === null) drop();
      else void finish();
    },
    remove: (had) => {
      drop();
      setTrouble(null);
      keep(had ? "removed" : null);
    },
    reset: () => {
      drop();
      setTrouble(null);
      keep(null);
    },
    openSettings: () => {
      void Linking.openSettings().catch(() => undefined);
    },
  };
}
