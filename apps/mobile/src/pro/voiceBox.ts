// The voice's box on a page where a shop tells the buyers something in its own words: about a product (ADR-092;
// src/pro/ProductPageFlow.tsx), or about itself (src/pro/PresentationFlow.tsx). What it shows, from the recorder
// (src/pro/ownVoice.ts), and the recording a save sends: up at that press, never on its own (T14, T54, T63).
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { hearDetails } from "../api/shopDetails.ts";
import { sendRecording } from "../api/uploads.ts";
import { tp } from "../copy/index.ts";
import { useSound } from "../requests/sound.ts";
import type { OwnDetailsView } from "../screens/OwnDetails.tsx";
import { MOST_SECONDS, useOwnVoice } from "./ownVoice.ts";
import { failureOf } from "./StorefrontFlow.tsx";

/** `own`: what buyers read and hear now. `onTouched`: what « Réessayer » would send isn't what the page says any more. */
export function useVoiceBox(
  branchId: string,
  own: { id: string; voice?: { recordingId: string; seconds: number } } | undefined,
  onTouched: () => void,
) {
  const send = useApi();
  const voice = useOwnVoice();
  const sound = useSound();
  /** The recording couldn't go: refused, so it's gone from the page, or still being checked. */
  const [unsent, setUnsent] = useState<"refusedFile" | "checking" | null>(null);
  const had = own?.voice !== undefined;
  const { change } = voice;
  const take = change === "removed" ? null : change;

  /** Not a sound the server takes, or no longer there: only another recording can go. */
  function refuse() {
    voice.reset();
    setUnsent("refusedFile");
  }

  /** The recording a save names: the new one once it's up, else the one buyers hear, or none. Null when the new one
   * couldn't go, said under it. Throws what isn't about the file. */
  async function toSend(): Promise<{ id: string | null } | null> {
    if (take === null) return { id: change === null ? (own?.voice?.recordingId ?? null) : null };
    try {
      const sent = await sendRecording(send, take.file, branchId, take.progress);
      if (sent.kind === "ready") return { id: sent.uploadId };
      if (sent.kind === "slow") {
        setUnsent("checking");
        return null;
      }
    } catch (error) {
      if (failureOf(error).kind !== "invalid") throw error;
    }
    refuse();
    return null;
  }

  /** The message as the page has it: recorded here, or the one buyers hear. */
  const kept = take
    ? { id: take.file.key, from: take.file.uri, seconds: take.seconds }
    : change === null && own?.voice
      ? { id: own.id, from: () => hearDetails(send, own.id), seconds: own.voice.seconds }
      : null;

  /** `attempt`: the page's saves so far, which bring what stopped the last one into view. */
  const view = (attempt: number): OwnDetailsView["voice"] => ({
    kept: kept && {
      label: tp("products.page.details.voice"),
      stopSpoken: tp("products.page.details.stopVoice"),
      seconds: kept.seconds,
      heard: sound.heard?.id === kept.id ? sound.heard : null,
      failed:
        sound.failed?.id === kept.id ? tp(`products.page.details.${sound.failed.gone ? "gone" : "unheard"}`) : null,
      onPress: () => {
        sound.press(kept.id, kept.from);
      },
    },
    recording: voice.recording,
    most: MOST_SECONDS,
    removed: change === "removed" && had,
    trouble:
      unsent !== null
        ? tp(`products.page.details.${unsent}`)
        : voice.trouble && tp(`products.page.details.${voice.trouble}`),
    stopped: unsent === null ? null : attempt,
    onSettings: voice.trouble === "refused" ? voice.openSettings : null,
    onRecord: () => {
      sound.stop();
      setUnsent(null);
      onTouched();
      voice.start();
    },
    onStop: voice.stop,
    onRemove: () => {
      sound.stop();
      setUnsent(null);
      onTouched();
      voice.remove(had);
    },
  });

  return {
    view,
    toSend,
    refuse,
    /** Something was recorded or taken away since the page was read. */
    touched: change !== null,
    /** A new recording waits here for the save. */
    fresh: take !== null,
    /** The last one recorded couldn't go, and none has taken its place. */
    refused: unsent === "refusedFile",
    /** A save would change what buyers hear. */
    changed: change === "removed" ? had : take !== null,
    recording: voice.recording !== null,
    /** The save is on its way: what plays stops, and what stopped the last one is no longer said. */
    leaves: () => {
      setUnsent(null);
      sound.stop();
    },
    stillChecking: () => {
      setUnsent("checking");
    },
    /** Saved, its copy on the phone goes; or another product's page now. */
    clear: () => {
      sound.stop();
      voice.reset();
      setUnsent(null);
    },
  };
}
