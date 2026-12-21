// The speech role's adapter (ai §2.2, §11.1, §17; ADR-047, ADR-049; T57, T68, T70): one interface a
// guidance session's transcription calls (../voice.ts), so a provider is reached only through its adapter
// and its keys stay on the server. It is given the recording's bytes and its length as the file states it,
// nothing else: no session, no account, no words (T68). French transcription only, never a translation or
// an answer (T70). Until slice 7c's Cloudflare adapter (`@cf/openai/whisper-large-v3-turbo`), every
// environment runs the test adapter, `fake` (./models.ts), deterministic and free: nothing a person says on
// `dev` reaches a live model (FQ93). Under test it plays a script first (a text, a failure, or a wait until
// the test releases it) and counts what it received, never keeping the audio.

import { modelFor, type ActiveModel } from "./models.ts";

/** How long the server waits for one transcription (ai §17.1's 5 s P95 after the upload, with room). */
export const SPEECH_TIMEOUT_MS = 15_000;

/** A call that didn't answer, by its outcome alone: never the provider's text (T13, T57). */
export class SpeechFailure extends Error {
  readonly outcome: "error" | "timeout";
  constructor(outcome: "error" | "timeout") {
    super(`ai: the speech model's call ended in ${outcome}`);
    this.outcome = outcome;
  }
}

/** What the transcription is given: the file's bytes, as received, and its length as the file states it. */
export interface SpeechCall {
  readonly audio: Uint8Array;
  readonly audioMs: number;
}

/** What the model heard, unchecked. */
export interface SpeechAnswer {
  readonly text: unknown;
}

export interface SpeechAdapter {
  readonly model: ActiveModel;
  /** Transcribes one recording in French, or throws SpeechFailure; `signal` aborts once the server stops waiting. */
  transcribe(call: SpeechCall, signal?: AbortSignal): Promise<SpeechAnswer>;
}

/** The most a transcript holds (the contract's VoiceTranscript.text). */
export const TRANSCRIPT_MAX = 500;

/**
 * What the model heard as the server keeps it: control characters as spaces, format marks (bidi, zero-width)
 * and lone surrogates out, its spaces folded, trimmed, cut at a word's end within
 * TRANSCRIPT_MAX characters (a single word longer than that, at TRANSCRIPT_MAX); null when nothing but
 * blanks or punctuation was heard (unclear speech, ai §11.2) or the answer isn't text.
 */
export function heardText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  // Format marks and lone surrogates out, control characters (a NUL the database would refuse) as spaces.
  const folded = text
    .normalize("NFC")
    .replace(/[\p{Cf}\p{Cs}]/gu, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(folded)) return null;
  // Characters as the database counts them (code points), so the stored transcript fits 0041's check.
  const chars = Array.from(folded);
  if (chars.length <= TRANSCRIPT_MAX) return folded;
  const cut = chars.slice(0, TRANSCRIPT_MAX + 1).join("");
  const end = cut.lastIndexOf(" ");
  return (end > 0 ? cut.slice(0, end) : chars.slice(0, TRANSCRIPT_MAX).join("")).trimEnd();
}

/**
 * `adapter`'s answer for `call`, or SpeechFailure: `timeout` after `ms`, whatever the adapter does
 * meanwhile, its signal aborted.
 */
export async function transcribeWithin(
  adapter: SpeechAdapter,
  call: SpeechCall,
  ms: number = SPEECH_TIMEOUT_MS,
): Promise<SpeechAnswer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new SpeechFailure("timeout"));
    }, ms);
  });
  try {
    return await Promise.race([adapter.transcribe(call, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The fake's shortest clear recording: anything shorter is heard as nothing (unclear speech). */
export const FAKE_CLEAR_MS = 1_000;

/**
 * What the fake hears in any other recording: words the fake language model reads into a category, a
 * number with its unit, a yes and a budget (./language.ts), so B05's voice can be tried on `dev`.
 */
export const FAKE_TRANSCRIPT = "Un téléviseur de 43 pouces avec wifi, maximum 150 000 F CFA";

/** A step of a test's script: a text heard, a failure, or a wait for the test, then a step. */
export type ScriptedSpeech =
  | { readonly text: unknown }
  | { readonly fail: "error" | "timeout" }
  | { readonly wait: Promise<void>; readonly then?: ScriptedSpeech };

export interface FakeSpeech extends SpeechAdapter {
  /** Each call's bytes' length and stated length, in order: never the audio itself. */
  readonly received: { readonly bytes: number; readonly audioMs: number }[];
  /** Answers the next calls from `steps`, in order, before the rule. */
  script(...steps: ScriptedSpeech[]): void;
}

/** The test adapter: the rule above, and under test a script and what it received. */
export function fakeSpeech(): FakeSpeech {
  const received: { bytes: number; audioMs: number }[] = [];
  const steps: ScriptedSpeech[] = [];
  const rule = (call: SpeechCall) => (call.audioMs < FAKE_CLEAR_MS ? "" : FAKE_TRANSCRIPT);
  const play = async (step: ScriptedSpeech, call: SpeechCall): Promise<unknown> => {
    if ("text" in step) return step.text;
    if ("fail" in step) throw new SpeechFailure(step.fail);
    await step.wait;
    return step.then === undefined ? rule(call) : play(step.then, call);
  };
  return {
    model: modelFor("speech"),
    received,
    script(...more) {
      steps.push(...more);
    },
    async transcribe(call) {
      received.push({ bytes: call.audio.length, audioMs: call.audioMs });
      const step = steps.shift();
      return { text: step === undefined ? rule(call) : await play(step, call) };
    },
  };
}
