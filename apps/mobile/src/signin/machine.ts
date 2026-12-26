// B02's steps as a pure reducer (ux §04; spec §32; T21): the number, then the code. It holds what
// the screen shows and nothing the screen doesn't need: the code is dropped once it's sent, and no
// answer says whether the number has an account.
//
// A rate limit's wait is the server's (`retry_after_seconds`, T1): it's anchored on the phone when
// the refusal arrives and counted down from there, and nothing can be sent until it ends
// (`waitOver`). A refusal without a wait blocks nothing and invents none ("Réessaie plus tard.").
import type { Challenge } from "../session/api.ts";
import { toE164 } from "../ui/fields.ts";
import type { ServerAnchor } from "./clock.ts";

/** `incomplete`: fewer than six digits when "Vérifier mon code" is pressed. */
export type Failure = "invalid" | "incomplete" | "offline" | "rateLimited" | "unavailable";

/** What a refusal answered: sending the number, verifying the code, or asking for a new code.
 * "Réessayer" repeats it, and the panel says what was kept (handoff 2's F02 and F04). */
export type Action = "send" | "verify" | "resend";

type Shared = {
  phone: string;
  /** Submitting the number or the code. */
  busy: boolean;
  error: Failure | null;
  /** When a rate limit's wait ends, on the stopwatch (clock.ts); null when nothing waits. */
  blockedUntil: number | null;
  /** The phone's time of day (ms) when the last refusal arrived, for "Dernier essai", and what it answered;
   * null when the error shown came from no request. */
  failedAt: number | null;
  failedAction: Action | null;
};

export type State =
  | ({ step: "number" } & Shared)
  | ({
      step: "code";
      challenge: Challenge;
      anchor: ServerAnchor;
      code: string;
      /** Asking for a new code; apart from `busy` so the right button shows it. */
      resending: boolean;
      /** Reopened after the app was left mid-verification (B02 / Vérification interrompue). */
      resumed: boolean;
    } & Shared)
  | { step: "done" };

/** `at` and `receivedAt` are the stopwatch's (clock.ts); `failedAt` is the time of day. */
export type Event =
  | { type: "phone"; phone: string }
  | { type: "submitPhone"; at: number }
  /** The number the code went to comes with it: the field may not hold it by the time it lands. */
  | { type: "challenge"; phone: string; challenge: Challenge; receivedAt: number }
  /** A verification left halfway, reopened only if nothing has been typed or sent since launch. */
  | { type: "resume"; phone: string; challenge: Challenge; receivedAt: number }
  | { type: "failed"; failure: Failure; waitSeconds?: number | null | undefined; at: number; failedAt: number }
  | { type: "waitOver"; at: number }
  | { type: "code"; code: string }
  | { type: "submitCode"; at: number }
  | { type: "resend"; at: number }
  | { type: "changeNumber" }
  | { type: "signedIn" };

export const initial = (phone = ""): State => ({
  step: "number",
  phone,
  busy: false,
  error: null,
  blockedUntil: null,
  failedAt: null,
  failedAction: null,
});

/** No refusal on show: what typing, a new request or a local check leaves. */
const cleared = { failedAt: null, failedAction: null } as const;

/** A rate limit's wait hasn't been declared over: its message stays while the buyer types. */
const waiting = (state: State): boolean => state.step !== "done" && state.blockedUntil !== null;

/** Whether a rate limit's wait still runs at `at`. */
export const blocked = (state: State, at: number): boolean =>
  state.step !== "done" && state.blockedUntil !== null && at < state.blockedUntil;

export function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "phone":
      if (state.step !== "number" || state.busy) return state;
      return waiting(state)
        ? { ...state, phone: event.phone }
        : { ...state, phone: event.phone, error: null, ...cleared };
    case "submitPhone":
      if (state.step !== "number" || state.busy || blocked(state, event.at)) return state;
      return toE164(state.phone)
        ? { ...state, busy: true, error: null, ...cleared }
        : { ...state, error: "invalid", ...cleared };
    case "resume":
      if (state.step !== "number" || state.busy || state.phone !== "" || state.error !== null) return state;
      return { ...codeStep(event), resumed: true };
    case "challenge":
      if (state.step === "done") return state;
      return codeStep(event);
    case "failed": {
      if (state.step === "done") return state;
      const wait = event.failure === "rateLimited" && event.waitSeconds ? event.waitSeconds : 0;
      const action: Action = state.step === "number" ? "send" : state.resending ? "resend" : "verify";
      const settled = {
        ...state,
        busy: false,
        error: event.failure,
        blockedUntil: wait > 0 ? event.at + wait * 1000 : null,
        failedAt: event.failedAt,
        failedAction: action,
      };
      if (settled.step !== "code") return settled;
      return { ...settled, resending: false, code: event.failure === "invalid" ? "" : settled.code };
    }
    case "waitOver":
      if (state.step === "done" || state.blockedUntil === null || event.at < state.blockedUntil) return state;
      return state.error === "rateLimited"
        ? { ...state, blockedUntil: null, error: null, ...cleared }
        : { ...state, blockedUntil: null };
    case "code":
      if (state.step !== "code") return state;
      return waiting(state) ? { ...state, code: event.code } : { ...state, code: event.code, error: null, ...cleared };
    case "submitCode":
      if (state.step !== "code" || state.busy || state.resending || blocked(state, event.at)) return state;
      return state.code.length === 6
        ? { ...state, busy: true, error: null, ...cleared }
        : { ...state, error: "incomplete", ...cleared };
    case "resend":
      if (state.step !== "code" || state.busy || state.resending || blocked(state, event.at)) return state;
      return { ...state, resending: true, error: null, ...cleared };
    case "changeNumber":
      if (state.step !== "code" || state.busy || state.resending) return state;
      return {
        step: "number",
        phone: state.phone,
        busy: false,
        error: waiting(state) ? state.error : null,
        blockedUntil: state.blockedUntil,
        ...(waiting(state) ? { failedAt: state.failedAt, failedAction: state.failedAction } : cleared),
      };
    case "signedIn":
      return { step: "done" };
  }
}

function codeStep(event: {
  phone: string;
  challenge: Challenge;
  receivedAt: number;
}): Extract<State, { step: "code" }> {
  return {
    step: "code",
    phone: event.phone,
    challenge: event.challenge,
    anchor: { serverTime: event.challenge.server_time, receivedAt: event.receivedAt },
    code: "",
    busy: false,
    resending: false,
    error: null,
    blockedUntil: null,
    ...cleared,
    resumed: false,
  };
}

/** The failure an API refusal maps to: one message for a wrong or expired code (F06). */
export function failureOf(code: string | undefined): Failure {
  if (code === "CODE_INVALID" || code === "CODE_EXPIRED" || code === "INVALID_REQUEST") return "invalid";
  if (code === "RATE_LIMITED") return "rateLimited";
  return "unavailable";
}
