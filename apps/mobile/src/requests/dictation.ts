// B05's voice, in ai §11.1's order (Stage 2A slice 4; ADR-049, ADR-060; T51, T61, T69, T70; FQ60,
// FQ96; docs/plans/stage-2a-app-voice.md): the microphone beside the words (B05 / Micro) → the
// phone's permission (B05 / Média refusé when refused) → the disclosure and the account's consent
// before a first recording (B05 / Consentement) → up to 30 seconds (B05 / Enregistrement) → the
// upload and the transcription (B05 / Transcription en cours) → the editable transcript (B05 /
// Transcription), which goes nowhere before "Continuer" sends it to the session as typed words go.
// The transcript lives in this hook's memory alone; once sent, it's the buyer's words, kept in the
// draft as typed words are (T70: its draft's life). Offline, or with voice switched off or stopped
// while the guidance is on (T69), the microphone is held with one line (B05 / Voix indisponible), and
// nothing is recorded or sent. Every answer carries the turn it was asked in: one that comes after
// "Annuler", "Écrire plutôt", Back or B05 closing is dropped, and its copy deleted. The recording's
// copy goes once uploaded, after a failure the buyer leaves, when B05 is left, at sign-out and when
// the app starts (src/requests/recorder.ts).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RecordingStatus } from "expo-audio";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, BackHandler, Linking } from "react-native";

import { newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { FailureError, retryable } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { VoiceConsentBody } from "../api/shapes.ts";
import {
  Cancelled,
  defaultDeps,
  giveVoiceConsent,
  knowsDisclosure,
  MOST_RECORDING_BYTES,
  newSent,
  transcribe,
  voiceConsentQuery,
  type Deps,
  type Recording,
  type Sent,
  type VoicePlace,
} from "../api/voice.ts";
import { tb } from "../copy/index.ts";
import { stopwatch } from "../signin/clock.ts";
import { forgetRecording, LONGEST_MS, micPermission, useRecorder, type Take } from "./recorder.ts";

/** What B05 draws of the voice. */
export type VoiceView =
  /** B05 as it is, with the microphone beside the words (B05 / Micro) or held (Voix indisponible). */
  | { kind: "idle" }
  /** B05 / Média refusé: the phone refused the microphone; typing stays, its settings are the way. */
  | { kind: "refused" }
  /** B05 / Consentement, for the disclosure whose words are shown; `failed` when the consent didn't go. */
  | { kind: "consent"; version: number; busy: boolean; failed: boolean }
  /** B05 / Enregistrement: whole seconds left, counted down from 30; `starting` while a screen reader
   * says it's about to start, nothing recorded yet. */
  | { kind: "recording"; left: number; starting: boolean }
  /** B05 / Transcription en cours. */
  | { kind: "sending" }
  /** B05 / Transcription: the transcript, editable, sent only by "Continuer", with the recording it
   * came from (T70). */
  | { kind: "transcript"; text: string; recordingId: string }
  /** B05 / Parole pas claire. */
  | { kind: "unclear" }
  /** B05 / Enregistrement interrompu: a call, the app sent away, the recorder failing. */
  | { kind: "interrupted" }
  /** B05 / Transcription impossible: `retry` when the same recording may go again, or, before anything was
   * recorded, the consent's read (`why` "consent") or the session's start ("start"). */
  | { kind: "failed"; retry: boolean; why: "transcription" | "consent" | "start" };

/** The microphone beside the words: offered, held with its reason, or not drawn. */
export type Mic = { kind: "ready" } | { kind: "held"; why: "offline" | "off" } | null;

const SECONDS = Math.ceil(LONGEST_MS / 1000);
/** The time left is said once, here, and at the stop: never each second (T51). */
const SAY_LEFT_AT = 10;
/** A screen reader's words before the recording starts, so its speech isn't recorded. */
const SAY_FIRST_MS = 2_500;

/** What the hook needs of a session: its id, and whether it offers voice now. B05's Trouve-moi ça
 * session and M07's Mes produits search both have them. */
export type VoiceSession = { id: string; voice_available: boolean };

/** The words the hook says itself, from the screen's own strings: tu on B05, vous on M07. */
export type VoiceSaid = "heldOff" | "a11y.stopped" | "a11y.starting" | "a11y.left";
const buyerSaid = (key: VoiceSaid) => tb(`voice.${key}`);

/** Where a transcript came from, sent with it as the person's words (`GuidanceMessageCreate`'s
 * `recording_id`, T70): the session's own recording. */
export type FromVoice = { recordingId: string; sessionId: string };

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** What `open` came to: a session, "off" when voice isn't available now, "failed" when trying again may do,
 * null when the page moved on. */
export type Opened<S> = S | "off" | "failed" | null;

export function useVoice<S extends VoiceSession>({
  send,
  online,
  session,
  open,
  place,
  say = buyerSaid,
  onHeard,
  onExpired,
  deps,
}: {
  send: Send;
  online: boolean;
  /** The session the screen draws, its last answer; null when the screen isn't guided. */
  session: S | null;
  /** B10 has no session before the microphone's press, which starts one. */
  open?: (() => Promise<Opened<S>>) | undefined;
  /** The session's own recording paths (`intentVoice`, `selectionVoice`, `dayVoice`). */
  place: VoicePlace;
  /** The words the hook says, in the screen's address; the buyer's by default. */
  say?: (key: VoiceSaid) => string;
  /** "Continuer": the transcript, as the person left it, goes to the session as their words. */
  onHeard: (text: string, from: FromVoice) => void;
  /** SESSION_EXPIRED meanwhile: B05 / Session expirée; a shop's session starts again. */
  onExpired: (session: S) => void;
  /** Tests' storage and clock; the phone's own otherwise. */
  deps?: Omit<Deps, "stored" | "cancel"> | undefined;
}) {
  const client = useQueryClient();
  const [view, setView] = useState<VoiceView>({ kind: "idle" });
  /** Voice answered AI_UNAVAILABLE for this session: held until another session. "" when none could be
   * started (`open`). */
  const [offFor, setOffFor] = useState<string | null>(null);
  const turn = useRef(0);
  /** The view as last shown, for the handlers between renders (`show` keeps it). */
  const viewRef = useRef(view);
  const sessionRef = useRef(session);
  /** The recording on its way, kept for "Réessayer" while B05 / Transcription impossible shows. */
  const pending = useRef<{ recording: Recording; sent: Sent; session: S } | null>(null);
  const startedAt = useRef<number | null>(null);
  const saidLeft = useRef(false);
  const stopping = useRef(false);
  const consentKey = useRef<{ version: number; key: string } | null>(null);
  /** The step on its way, aborted as the buyer leaves it: nothing more of it is sent (`transcribe`). */
  const cancel = useRef<AbortController | null>(null);
  /** The session the step shown began in: a step outlives no session (`write` when it changes). */
  const stepFor = useRef<string | null>(null);
  /** The press of the microphone still deciding (the session, the permission, the consent), by its turn: a
   * second waits. */
  const asking = useRef<number | null>(null);
  /** A session is being started for it (`open`): the page stays as it was. */
  const [opening, setOpening] = useState(false);
  /** The handlers as of the last render, for the recorder's and the system's callbacks. */
  const latest = useRef<{
    interrupt: () => Promise<void>;
    finish: () => Promise<void>;
    write: () => void;
    abandon: () => Promise<void>;
    say: (key: VoiceSaid) => string;
  }>({
    interrupt: () => Promise.resolve(),
    finish: () => Promise.resolve(),
    write: () => undefined,
    say,
    abandon: () => Promise.resolve(),
  });

  const consentQuery = voiceConsentQuery(send);
  const wanted = session !== null && session.voice_available && online;
  const consent = useQuery({ queryKey: keys.voiceConsent(), queryFn: consentQuery, enabled: wanted });
  const known = consent.data?.data;

  const show = (shown: VoiceView) => {
    viewRef.current = shown;
    setView(shown);
  };
  const halt = () => {
    cancel.current?.abort();
    cancel.current = null;
  };
  const next = () => {
    halt();
    turn.current += 1;
    return turn.current;
  };
  const failed = (retry: boolean, why: Extract<VoiceView, { kind: "failed" }>["why"] = "transcription") => {
    show({ kind: "failed", retry, why });
  };
  /** Voice held for this session (AI_UNAVAILABLE, or a disclosure the app has no words for), said
   * as it answers the buyer's press (T51). */
  const holdOff = (id: string | null) => {
    setOffFor(id ?? "");
    show({ kind: "idle" });
    AccessibilityInfo.announceForAccessibility(say("heldOff"));
  };
  const drop = () => {
    const held = pending.current;
    pending.current = null;
    forgetRecording(held?.recording.uri);
  };

  const onStatus = useCallback((status: RecordingStatus) => {
    if (viewRef.current.kind !== "recording" || stopping.current) return;
    if (status.hasError) void latest.current.interrupt();
    else if (status.isFinished) void latest.current.finish();
  }, []);
  const recorder = useRecorder(onStatus);

  const interrupt = async () => {
    next();
    startedAt.current = null;
    drop();
    await recorder.abandon();
    show({ kind: "interrupted" });
  };

  const deliver = async (at: number) => {
    const held = pending.current;
    if (!held) return;
    show({ kind: "sending" });
    const controller = new AbortController();
    cancel.current = controller;
    let heard;
    try {
      heard = await transcribe(send, place, held.session.id, held.recording, held.sent, {
        ...(deps ?? defaultDeps()),
        stored: () => {
          forgetRecording(held.recording.uri);
        },
        cancel: controller.signal,
      });
    } catch (error) {
      if (error instanceof Cancelled || at !== turn.current) return;
      const again = retryable(error) || (error instanceof FailureError && error.failure.kind === "rateLimited");
      if (!again) drop();
      failed(again);
      return;
    } finally {
      if (cancel.current === controller) cancel.current = null;
    }
    if (at !== turn.current) return;
    drop();
    if (heard.kind === "transcript") show({ kind: "transcript", text: heard.text, recordingId: heard.recordingId });
    else if (heard.kind === "unclear") show({ kind: "unclear" });
    else if (heard.kind === "off") holdOff(held.session.id);
    else if (heard.kind === "expired") {
      // B05 has a page for it; B10 says that the recording is gone, and starts another session.
      if (open) stepFor.current = null;
      show({ kind: open ? "interrupted" : "idle" });
      onExpired(held.session);
    } else if (heard.kind === "consent") {
      await askConsent(at);
    } else failed(false);
  };

  const finish = async () => {
    if (stopping.current || viewRef.current.kind !== "recording") return;
    stopping.current = true;
    const at = next();
    startedAt.current = null;
    const take: Take | null = await recorder.stop().finally(() => {
      stopping.current = false;
    });
    AccessibilityInfo.announceForAccessibility(say("a11y.stopped"));
    if (at !== turn.current) {
      forgetRecording(take?.uri);
      return;
    }
    const target = sessionRef.current;
    if (!take || !target || target.id !== stepFor.current) {
      forgetRecording(take?.uri);
      show({ kind: "interrupted" });
      return;
    }
    if (take.size > MOST_RECORDING_BYTES) {
      forgetRecording(take.uri);
      failed(false);
      return;
    }
    pending.current = {
      recording: { ...take, uploadKey: newCommand().key, transcribeKey: newCommand().key },
      sent: newSent(),
      session: target,
    };
    await deliver(at);
  };

  const record = async (at: number) => {
    saidLeft.current = false;
    const reader = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
    if (at !== turn.current) return;
    if (reader) {
      // The recording's screen first, still and silent, then the words, then the microphone: the
      // screen reader has said everything before anything is recorded.
      show({ kind: "recording", left: SECONDS, starting: true });
      AccessibilityInfo.announceForAccessibility(say("a11y.starting"));
      await sleep(SAY_FIRST_MS);
      if (at !== turn.current) return;
    }
    try {
      await recorder.start();
    } catch {
      if (at !== turn.current) return;
      await interrupt();
      return;
    }
    if (at !== turn.current) {
      await recorder.abandon();
      return;
    }
    // Sent away while the recorder prepared: nothing of it is kept. Only "background" counts here:
    // iOS reads "inactive" while its own permission prompt closes.
    if (AppState.currentState === "background") {
      await interrupt();
      return;
    }
    startedAt.current = stopwatch();
    show({ kind: "recording", left: SECONDS, starting: false });
  };

  /** The consent read afresh: recording, B05 / Consentement, or the microphone held. */
  async function askConsent(at: number) {
    let read: VoiceConsentBody;
    try {
      read = (await client.query({ queryKey: keys.voiceConsent(), queryFn: consentQuery, staleTime: 0, retry: false }))
        .data;
    } catch (error) {
      if (at !== turn.current) return;
      // Nothing was recorded: "Réessayer" asks again from the microphone.
      failed(retryable(error), "consent");
      return;
    }
    if (at !== turn.current) return;
    if (!knowsDisclosure(read)) {
      holdOff(sessionRef.current?.id ?? null);
      return;
    }
    if (read.current) await record(at);
    else show({ kind: "consent", version: read.disclosure_version, busy: false, failed: false });
  }

  /** The microphone pressed (and "Recommencer"). A second press while the first still decides
   * waits for it: the phone takes one permission request at a time. */
  const start = async () => {
    if (asking.current !== null) return;
    const at = next();
    drop();
    // The microphone is held then, and a press does nothing; nor does any other way in.
    if (!online) return;
    asking.current = at;
    try {
      let target: Opened<S> = sessionRef.current;
      if (!target && open) {
        // The page as it was while it starts, over « Réessayer » too.
        show({ kind: "idle" });
        setOpening(true);
        target = await open();
        if (at === turn.current) setOpening(false);
      }
      if (at !== turn.current || target === null) return;
      if (target === "failed") {
        failed(true, "start");
        return;
      }
      if (target === "off" || !target.voice_available) {
        if (open) holdOff(target === "off" ? null : target.id);
        return;
      }
      stepFor.current = target.id;
      const allowed = await micPermission();
      if (at !== turn.current) return;
      if (allowed === "denied") {
        show({ kind: "refused" });
        return;
      }
      await askConsent(at);
    } finally {
      if (asking.current === at) asking.current = null;
    }
  };

  /** "Accepter et enregistrer": consent for the words shown, then the recording. */
  const accept = async () => {
    const shown = viewRef.current;
    if (shown.kind !== "consent" || shown.busy) return;
    const at = next();
    if (consentKey.current?.version !== shown.version)
      consentKey.current = { version: shown.version, key: newCommand().key };
    show({ ...shown, busy: true, failed: false });
    let answer: Awaited<ReturnType<typeof giveVoiceConsent>>;
    try {
      answer = await giveVoiceConsent(send, consentKey.current.key, shown.version);
    } catch (error) {
      if (at !== turn.current) return;
      if (error instanceof FailureError && error.failure.kind === "stateConflict") {
        // Another disclosure came into force: read it, and show its words.
        consentKey.current = null;
        await askConsent(at);
        return;
      }
      if (!retryable(error)) consentKey.current = null;
      show({ ...shown, busy: false, failed: true });
      return;
    }
    consentKey.current = null;
    client.setQueryData(keys.voiceConsent(), answer);
    if (at !== turn.current) return;
    // Consent for the words shown, and those still in force: recording; otherwise the words in force
    // are read and shown, never echoed back unread.
    if (answer.data.current) await record(at);
    else await askConsent(at);
  };

  /** Back, "Écrire plutôt", "Annuler": B05 as it was, the words untouched, nothing sent. A session still
   * starting is no reason to hold the next press. */
  const write = () => {
    next();
    if (opening) asking.current = null;
    setOpening(false);
    startedAt.current = null;
    drop();
    if (viewRef.current.kind === "recording") void recorder.abandon();
    show({ kind: "idle" });
  };

  /** "Réessayer", on B05 / Transcription impossible alone: the same recording, under the same keys;
   * a second press finds the transcription already on its way. */
  const retry = () => {
    if (viewRef.current.kind !== "failed") return;
    if (!pending.current) {
      void start();
      return;
    }
    void deliver(next());
  };

  useEffect(() => {
    sessionRef.current = session;
    latest.current = { interrupt, finish, write, abandon: recorder.abandon, say };
  });

  // The countdown, while recording: the screen's own clock, stopped at 29.5 seconds as "Arrêter".
  const recording = view.kind === "recording";
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const from = startedAt.current;
      if (from === null) return;
      const elapsed = stopwatch() - from;
      if (elapsed >= LONGEST_MS) {
        void latest.current.finish();
        return;
      }
      const left = Math.max(1, Math.ceil((LONGEST_MS - elapsed) / 1000));
      if (left <= SAY_LEFT_AT && !saidLeft.current) {
        saidLeft.current = true;
        AccessibilityInfo.announceForAccessibility(latest.current.say("a11y.left"));
      }
      const now = viewRef.current;
      if (now.kind === "recording" && now.left !== left) show({ ...now, left });
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [recording]);

  // Sent away while recording (a call, another app): stopped and deleted.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && viewRef.current.kind === "recording") void latest.current.interrupt();
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Android's Back on a voice step: as its chevron, back to the words with nothing sent (and the
  // recording abandoned and deleted).
  const stepShown = view.kind !== "idle" && view.kind !== "refused";
  useEffect(() => {
    if (!stepShown) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current.write();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [stepShown]);

  // Another page opened over this one: nothing starts, records or speaks under it. A transcript waits to be read.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) return;
    if (asking.current !== null || ["consent", "recording", "sending"].includes(viewRef.current.kind))
      latest.current.write();
  }, [focused]);

  // A step outlives no session: signed out, the session expired and replaced, or B05 given over to
  // the catalog's search, the step ends as Back ends it, the recording abandoned and deleted.
  const sessionId = session?.id ?? null;
  useEffect(() => {
    const shown = viewRef.current.kind;
    if (shown === "idle" || shown === "refused" || stepFor.current === sessionId) return;
    latest.current.write();
  }, [sessionId]);

  // B05 left: anything recorded goes, nothing more is sent, and nothing late is drawn.
  useEffect(
    () => () => {
      cancel.current?.abort();
      turn.current += 1;
      const held = pending.current;
      pending.current = null;
      forgetRecording(held?.recording.uri);
      void latest.current.abandon();
    },
    [],
  );

  const unknownWords = known !== undefined && !knowsDisclosure(known);
  // A disclosure this app has no words for holds the microphone: consent is never asked blind.
  const mic: Mic =
    session === null && !open
      ? null
      : !online
        ? { kind: "held", why: "offline" }
        : session?.voice_available === false || offFor === (session?.id ?? "") || unknownWords
          ? { kind: "held", why: "off" }
          : { kind: "ready" };

  return {
    view,
    mic,
    /** None could be started at the microphone's last press (`open`). */
    off: offFor === "",
    /** Pressed, and its session is starting: `write` lets it go. */
    opening,
    start: () => void start(),
    accept: () => void accept(),
    /** "Arrêter": before the microphone opened (a screen reader still speaking), nothing to keep. */
    stop: () => {
      const shown = viewRef.current;
      if (shown.kind === "recording" && shown.starting) write();
      else void finish();
    },
    write,
    retry,
    edit: (text: string) => {
      const shown = viewRef.current;
      if (shown.kind === "transcript") show({ kind: "transcript", text, recordingId: shown.recordingId });
    },
    /** "Continuer" on B05 / Transcription. */
    go: () => {
      const shown = viewRef.current;
      if (shown.kind !== "transcript") return;
      const text = shown.text.trim();
      if (text === "") return;
      const from = { recordingId: shown.recordingId, sessionId: stepFor.current ?? "" };
      next();
      show({ kind: "idle" });
      onHeard(text, from);
    },
    openSettings: () => {
      void Linking.openSettings().catch(() => undefined);
    },
  };
}
