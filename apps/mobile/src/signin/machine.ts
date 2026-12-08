// B02's steps as a pure reducer (ux §04; spec §32; T21): the number, then the code. It holds what
// the screen shows and nothing the screen doesn't need: the code is dropped once it's sent, and no
// answer says whether the number has an account.
import type { Challenge } from "../session/api.ts";
import { toE164 } from "../ui/fields.ts";
import type { ServerAnchor } from "./clock.ts";

export type Failure = "invalid" | "offline" | "rateLimited" | "unavailable";

export type State =
  | { step: "number"; phone: string; busy: boolean; error: Failure | null; retryAfter: number | null }
  | {
      step: "code";
      phone: string;
      challenge: Challenge;
      anchor: ServerAnchor;
      code: string;
      busy: boolean;
      error: Failure | null;
      retryAfter: number | null;
      /** Reopened after the app was left mid-verification (B02 / Vérification interrompue). */
      resumed: boolean;
    }
  | { step: "done" };

export type Event =
  | { type: "phone"; phone: string }
  | { type: "submitPhone" }
  | { type: "challenge"; challenge: Challenge; receivedAt: number; resumed?: boolean }
  | { type: "failed"; failure: Failure; retryAfter?: number | null }
  | { type: "code"; code: string }
  | { type: "submitCode" }
  | { type: "resend" }
  | { type: "changeNumber" }
  | { type: "signedIn" };

export const initial = (phone = ""): State => ({ step: "number", phone, busy: false, error: null, retryAfter: null });

export function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "phone":
      return state.step === "number" ? { ...state, phone: event.phone, error: null } : state;
    case "submitPhone":
      if (state.step !== "number" || state.busy) return state;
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
        error: null,
        retryAfter: null,
        resumed: Boolean(event.resumed),
      };
    case "failed":
      if (state.step === "done") return state;
      return {
        ...state,
        busy: false,
        error: event.failure,
        retryAfter: event.retryAfter ?? null,
        ...(state.step === "code" && event.failure === "invalid" ? { code: "" } : {}),
      };
    case "code":
      return state.step === "code" ? { ...state, code: event.code, error: null } : state;
    case "submitCode":
      if (state.step !== "code" || state.busy || state.code.length !== 6) return state;
      return { ...state, busy: true, error: null };
    case "resend":
      return state.step === "code" && !state.busy ? { ...state, busy: true, error: null } : state;
    case "changeNumber":
      return state.step === "code" ? initial(state.phone) : state;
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
