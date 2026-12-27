// The cookies Studio's server keeps for a staff member's sign-in. Every one is HttpOnly, Secure,
// SameSite=Strict (but `reopened`, which says nothing of anyone) and host-only (`__Host-`), so the
// page's JavaScript never reads a token (the contract's Session schema), and each lasts no longer than
// what it holds. The sign-in steps, the page asked for and the session are sealed with Studio's key
// (src/seal.ts, src/cookies.ts); the readers below take what was sealed, once opened. Times are kept
// as the API gave them, with the moment Studio's server received them, so a wait is measured from the
// API's clock (T1), never from the browser's.
import type { SessionBody } from "./api.ts";

export const COOKIE = {
  /** This browser's installation id, which the API binds the refresh token to (ADR-008). */
  installation: "__Host-mb_installation",
  /** The SMS step: the challenge, the number it went to, and its times. */
  signIn: "__Host-mb_signin",
  /** The second factor's step: its token, the number's last two digits, and whether the account must enrol. */
  secondFactor: "__Host-mb_second_factor",
  /** The Studio session. */
  session: "__Host-mb_session",
  /** The page asked for before the sign-in, opened once it's done (src/asked.ts). */
  asked: "__Host-mb_asked",
  /** That a page a link from another site asked for has just been opened again from Studio itself (proxy.ts). */
  reopened: "__Host-mb_reopened",
  /** Tests only, in mock mode: the mock fixture to ask for, per operation (src/config.ts). */
  mock: "mb_mock",
} as const;

export const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

/** Received from the API at `received_at` (Studio's server's clock, in ms). */
interface Received {
  readonly server_time: string;
  readonly received_at: number;
}

export interface SignInState extends Received {
  readonly challenge_id: string;
  readonly phone: string;
  readonly phone_suffix: string;
  readonly expires_at: string;
  readonly resend_available_at: string;
}

export interface SecondFactorState extends Received {
  readonly token: string;
  /** The number's last two digits, for "Code envoyé au +226 •• •• •• 27" on this step (T13). */
  readonly phone_suffix: string;
  readonly enrollment_required: boolean;
  readonly expires_at: string;
}

export type SessionState = SessionBody & Pick<Received, "received_at">;

/** Seconds from now until `instant`, on the API's clock: the time left when it was received,
 * less the time Studio's server has measured since. Negative once it has passed. */
export function secondsUntil(instant: string, received: Received, now = Date.now()): number {
  const left = Date.parse(instant) - Date.parse(received.server_time);
  return (left - (now - received.received_at)) / 1000;
}

/** A cookie's max-age for something that stops at `instant`: at least one second. */
export function maxAgeUntil(instant: string, received: Received, now = Date.now()): number {
  return Math.max(1, Math.floor(secondsUntil(instant, received, now)));
}

function parse(value: string | undefined): Record<string, unknown> | null {
  if (value === undefined || value === "") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const strings = (record: Record<string, unknown>, keys: readonly string[]) =>
  keys.every((key) => typeof record[key] === "string" && record[key] !== "");

export function readSignIn(value: string | undefined): SignInState | null {
  const r = parse(value);
  if (!r || !strings(r, ["challenge_id", "phone", "phone_suffix", "expires_at", "resend_available_at", "server_time"]))
    return null;
  return typeof r["received_at"] === "number" ? (r as unknown as SignInState) : null;
}

export function readSecondFactor(value: string | undefined): SecondFactorState | null {
  const r = parse(value);
  if (!r || !strings(r, ["token", "phone_suffix", "expires_at", "server_time"])) return null;
  return typeof r["enrollment_required"] === "boolean" && typeof r["received_at"] === "number"
    ? (r as unknown as SecondFactorState)
    : null;
}

export function readSession(value: string | undefined): SessionState | null {
  const r = parse(value);
  if (!r || !strings(r, ["access_token", "access_expires_at", "refresh_token", "refresh_expires_at", "server_time"]))
    return null;
  return typeof r["received_at"] === "number" ? (r as unknown as SessionState) : null;
}

/** True when the access token has less than a minute left: refresh it first. */
export function needsRefresh(session: SessionState, now = Date.now()): boolean {
  return secondsUntil(session.access_expires_at, session, now) < 60;
}
