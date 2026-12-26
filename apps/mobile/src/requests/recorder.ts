// The phone's microphone for B05's voice (Stage 2A slice 4; ai §11.1; ADR-049; T14, T61, T70; FQ60;
// docs/plans/stage-2a-app-voice.md), through `expo-audio`, which Expo Go contains (apps/mobile/
// expo-go.json). One recording at a time, in mono at 16 kHz and about 32 kbit/s, AAC in MPEG-4 (the
// contract's `audio/mp4`), so 30 seconds weigh about 120 KB. The recorder writes its file into the
// app's cache (`Audio/` on Android, `ExpoAudio/` on iOS); what's kept of a recording is that copy's
// address, its size and its length, in the screen's memory only. `forgetRecording` deletes a copy
// once B05 is done with it (uploaded, refused, abandoned, or B05 left); `purgeRecordings` deletes both
// folders, and every copy the recorder gave since the app started, at sign-out and when the app
// starts, as `purgePicked` does for the pickers' (src/pro/picked.ts). Only the recorder's copies are
// ever deleted.
import {
  AudioQuality,
  getRecordingPermissionsAsync,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
  type RecordingStatus,
} from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import { useMemo, useRef } from "react";

import { stopwatch } from "../signin/clock.ts";

/** The recorder's folders in the app's cache: Android's, then iOS's. */
const FOLDERS = ["Audio", "ExpoAudio"] as const;

/** The longest recording, a little under the contract's 30 seconds (FQ60), so the recorder's own
 * measure never passes it: the screen counts down from 30 and stops here, as "Arrêter" does. */
export const LONGEST_MS = 29_500;
/** The recorder's own limit, past the screen's, so the screen's stop normally comes first; when the
 * recorder stops first (the screen's clock held up), the recording is kept all the same. */
export const RECORDER_LIMIT_MS = 29_900;

export const RECORDING: RecordingOptions = {
  extension: ".m4a",
  sampleRate: 16_000,
  numberOfChannels: 1,
  bitRate: 32_000,
  android: { outputFormat: "mpeg4", audioEncoder: "aac" },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: "audio/mp4", bitsPerSecond: 32_000 },
};

/** The copies the recorder gave since the app started, by address, in memory only. */
const given = new Set<string>();

function pathOf(uri: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(uri);
  } catch {
    return null;
  }
  if (!path.startsWith("file://") || path.split("/").includes("..")) return null;
  return path;
}

/** Whether a copy is the recorder's: one it gave since the app started, or one in its folders. */
export function isRecorderCopy(uri: string): boolean {
  const path = pathOf(uri);
  if (path === null) return false;
  if (given.has(uri)) return true;
  const cache = (pathOf(Paths.cache.uri) ?? "").replace(/\/?$/, "/");
  return cache !== "/" && FOLDERS.some((folder) => path.startsWith(`${cache}${folder}/`));
}

/** Deletes a recording's copy, if it's the recorder's; never throws. */
export function forgetRecording(uri: string | null | undefined): void {
  if (!uri || !isRecorderCopy(uri)) return;
  given.delete(uri);
  try {
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  } catch {
    // Already gone, or the system cleared the cache.
  }
}

/** Deletes every copy the recorder left: its folders in the app's cache, and any copy it gave
 * elsewhere since the app started. */
export function purgeRecordings(): void {
  for (const uri of [...given]) forgetRecording(uri);
  for (const folder of FOLDERS) {
    try {
      const directory = new Directory(Paths.cache, folder);
      if (directory.exists) directory.delete();
    } catch {
      // Nothing there, or already deleted.
    }
  }
}

/** The phone's permission for the microphone, asked only when it may still be asked; a refusal the
 * phone keeps is "denied" with no prompt, and its settings are the way back (B05 / Média refusé).
 * In Expo Go, the prompt's words are Expo Go's (docs/LIMITATIONS.md). */
export async function micPermission(): Promise<"granted" | "denied"> {
  try {
    const now = await getRecordingPermissionsAsync();
    if (now.granted) return "granted";
    if (!now.canAskAgain) return "denied";
    return (await requestRecordingPermissionsAsync()).granted ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

/** One recording as it stopped: its copy, its exact size and the recorder's measure of its length. */
export type Take = { uri: string; size: number; durationMs: number };

export type Recorder = {
  /** Prepares and starts; rejects when the phone can't record (B05 / Enregistrement interrompu). */
  start: () => Promise<void>;
  /** Stops and gives the copy, or null when nothing usable was recorded (its copy then deleted). */
  stop: () => Promise<Take | null>;
  /** Stops, if recording, and deletes whatever was recorded. */
  abandon: () => Promise<void>;
};

const stopQuietly = async (stop: () => Promise<void>) => {
  try {
    await stop();
  } catch {
    // Not recording, or already stopped by the recorder.
  }
};

/** The recorder's measure so far, or 0: it reads 0 once the recorder stopped by itself, and the
 * native object can't be read once B05 released it. */
const measureOf = (read: () => number) => {
  try {
    return read();
  } catch {
    return 0;
  }
};

/** The recorder for B05's screen, with `onStatus` told when it finishes or fails on its own (an
 * interruption, its limit). The copy's address and the start's time are kept here when it starts, so
 * a stop or an abandon never reads the native recorder for them after it was released (B05 left). */
export function useRecorder(onStatus: (status: RecordingStatus) => void): Recorder {
  const recorder = useAudioRecorder(RECORDING, onStatus);
  const current = useRef<{ uri: string | null; began: number | null }>({ uri: null, began: null });
  return useMemo(() => {
    const release = () => setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    const forget = () => {
      const kept = current.current;
      current.current = { uri: null, began: null };
      return kept;
    };
    return {
      start: async () => {
        forget();
        // The buyer's music or a video stops while they speak, so it isn't recorded with them.
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: "doNotMix" });
        await recorder.prepareToRecordAsync();
        const uri = recorder.uri;
        if (uri) given.add(uri);
        current.current = { uri, began: null };
        recorder.record({ forDuration: RECORDER_LIMIT_MS / 1000 });
        current.current = { uri, began: stopwatch() };
      },
      stop: async () => {
        const { uri, began } = forget();
        const measured = measureOf(() => recorder.getStatus().durationMillis);
        const stoppedAt = stopwatch();
        await stopQuietly(() => recorder.stop());
        await release();
        if (!uri) return null;
        // The recorder's own measure, or, once it stopped by itself (it then reads 0), the time
        // from its start to this stop on the stopwatch, never past its limit.
        const native = Math.max(
          measured,
          measureOf(() => recorder.getStatus().durationMillis),
        );
        const counted = began === null ? 0 : Math.min(RECORDER_LIMIT_MS, stoppedAt - began);
        const durationMs = Math.round(native > 0 ? native : counted);
        let size: number;
        try {
          size = new File(uri).size;
        } catch {
          size = 0;
        }
        if (size <= 0 || durationMs <= 0) {
          forgetRecording(uri);
          return null;
        }
        return { uri, size, durationMs };
      },
      abandon: async () => {
        const { uri } = forget();
        await stopQuietly(() => recorder.stop());
        await release();
        forgetRecording(uri);
      },
    };
  }, [recorder]);
}
