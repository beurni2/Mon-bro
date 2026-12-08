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

export type Failure = "invalid" | "offline" | "rateLimited" | "unavailable";

type Shared = {
  phone: string;
  /** Submitting the number or the code. */
  busy: boolean;
  error: Failure | null;
  /** The phone's clock (ms) when a rate limit's wait ends; null when nothing waits. */
  blockedUntil: number | null;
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

export type Event =
  | { type: "phone"; phone: string }
  | { type: "submitPhone"; at: number }
  | { type: "challenge"; challenge: Challenge; receivedAt: number; resumed?: boolean }
  | { type: "failed"; failure: Failure; waitSeconds?: number | null | undefined; at: number }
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
});

/** A rate limit's wait hasn't been declared over: its message stays while the buyer types. */
const waiting = (state: State): boolean => state.step !== "done" && state.blockedUntil !== null;

/** Whether a rate limit's wait still runs at `at`. */
export const blocked = (state: State, at: number): boolean =>
  state.step !== "done" && state.blockedUntil !== null && at < state.blockedUntil;

export function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "phone":
      if (state.step !== "number") return state;
      return { ...state, phone: event.phone, error: waiting(state) ? state.error : null };
    case "submitPhone":
      if (state.step !== "number" || state.busy || blocked(state, event.at)) return state;
      return toE164(state.phone) ? { ...state, busy: true, error: null } : { ...state, error: "invalid" };
    case "challenge":
      if (state.step === "done") return state;
      return {
        step: "code",
        phone: state.phone,
        challenge: event.challenge,
        anchor: { serverTime: event.challenge.server_time, receivedAt: event.receivedAt },
        code: "",
        busy: false,
        resending: false,
        error: null,
        blockedUntil: null,
        resumed: Boolean(event.resumed),
      };
    case "failed": {
      if (state.step === "done") return state;
      const wait = event.failure === "rateLimited" && event.waitSeconds ? event.waitSeconds : 0;
      const settled = {
        ...state,
        busy: false,
        error: event.failure,
        blockedUntil: wait > 0 ? event.at + wait * 1000 : null,
      };
      if (settled.step !== "code") return settled;
      return { ...settled, resending: false, code: event.failure === "invalid" ? "" : settled.code };
    }
    case "waitOver":
      if (state.step === "done" || state.blockedUntil === null || event.at < state.blockedUntil) return state;
      return { ...state, blockedUntil: null, error: state.error === "rateLimited" ? null : state.error };
    case "code":
      if (state.step !== "code") return state;
      return { ...state, code: event.code, error: waiting(state) ? state.error : null };
    case "submitCode":
      if (state.step !== "code" || state.busy || state.resending || state.code.length !== 6) return state;
      if (blocked(state, event.at)) return state;
      return { ...state, busy: true, error: null };
    case "resend":
      if (state.step !== "code" || state.busy || state.resending || blocked(state, event.at)) return state;
      return { ...state, resending: true, error: null };
    case "changeNumber":
      if (state.step !== "code" || state.busy || state.resending) return state;
      return {
        step: "number",
        phone: state.phone,
        busy: false,
        error: waiting(state) ? state.error : null,
        blockedUntil: state.blockedUntil,
      };
    case "signedIn":
      return { step: "done" };
  }
}

/** The failure an API refusal maps to: one message for a wrong or expired code (F06). */
export function failureOf(code: string | undefined): Failure {
  if (code === "CODE_INVALID" || code === "CODE_EXPIRED" || code === "INVALID_REQUEST") return "invalid";
  if (code === "RATE_LIMITED") return "rateLimited";
  return "unavailable";
}
