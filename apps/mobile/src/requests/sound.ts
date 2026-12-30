// A shop's recorded voice, played where it's shown (ADR-092; T52, T61, T63), with `expo-audio`, which Expo Go contains.
// The sound is loaded at the press, never before, and streamed: nothing of it is kept on the phone. One plays at a time on
// a page; a second press, its end, another page over this one or the app sent away stops it and lets its player go.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useOnline } from "../api/online.ts";
import { FailureError } from "../api/query.ts";

/** How long the sound may take to begin before the page says it can't be heard: about 120 KB on a weak connection. */
export const LOAD_MS = 20_000;

export type Sound = {
  /** The one that plays, by its id on the page, and the second it's at: null while it loads. */
  heard: { id: string; at: number | null } | null;
  /** The one that couldn't be heard, until the next press; `gone`: it's no longer there to hear. */
  failed: { id: string; gone: boolean } | null;
  /** Plays it, or stops it when it's the one that plays. `from`: the recording made here, by its file, or what asks the
   * server where a shop's is heard, at each press (T14, T52). */
  press: (id: string, from: string | (() => Promise<string>)) => void;
  stop: () => void;
};

export function useSound(): Sound {
  const [heard, setHeard] = useState<Sound["heard"]>(null);
  const [failed, setFailed] = useState<Sound["failed"]>(null);
  const online = useOnline();
  /** The one that plays: what a late answer of an earlier one is told from. */
  const held = useRef<{ id: string; player: AudioPlayer | null; wait: ReturnType<typeof setTimeout> | null } | null>(
    null,
  );

  const stop = useCallback(() => {
    const was = held.current;
    if (was === null) return;
    held.current = null;
    if (was.wait) clearTimeout(was.wait);
    try {
      was.player?.remove();
    } catch {
      // Released already.
    }
    setHeard(null);
  }, []);

  const press = useCallback(
    (id: string, from: string | (() => Promise<string>)) => {
      const again = held.current?.id === id;
      stop();
      setFailed(null);
      if (again) return;
      // What was recorded here plays without a connection; the rest can't be reached.
      if (!online && typeof from !== "string") {
        setFailed({ id, gone: false });
        return;
      }
      const mine: NonNullable<typeof held.current> = { id, player: null, wait: null };
      held.current = mine;
      setHeard({ id, at: null });
      const fail = (error?: unknown) => {
        if (held.current !== mine) return;
        stop();
        setFailed({ id, gone: error instanceof FailureError && error.failure.kind === "missing" });
      };
      mine.wait = setTimeout(() => {
        fail();
      }, LOAD_MS);
      void (async () => {
        let uri: string;
        try {
          uri = typeof from === "string" ? from : await from();
        } catch (error) {
          fail(error);
          return;
        }
        // Stopped meanwhile: a recording may have begun, and the phone's sound is its own now.
        if (held.current !== mine) return;
        // Heard with the phone on silent too, since it was asked for; other sounds come back after it.
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          interruptionMode: "duckOthers",
        }).catch(() => undefined);
        if (held.current !== mine) return;
        try {
          const player = createAudioPlayer({ uri }, { updateInterval: 250 });
          mine.player = player;
          player.addListener("playbackStatusUpdate", (status) => {
            if (held.current !== mine) return;
            if (status.error) fail();
            else if (status.didJustFinish) stop();
            else if (status.playing && status.isLoaded) {
              if (mine.wait) clearTimeout(mine.wait);
              mine.wait = null;
              setHeard({ id, at: status.currentTime });
            }
          });
          player.play();
        } catch {
          fail();
        }
      })();
    },
    [stop, online],
  );

  // Another page over this one, or this one left.
  useFocusEffect(useCallback(() => stop, [stop]));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") stop();
    });
    return () => {
      sub.remove();
    };
  }, [stop]);

  return { heard, failed, press, stop };
}
