// Reading and writing Studio's cookies from server actions and server components (src/session.ts
// says what each holds).
import { randomUUID } from "node:crypto";

import { cookies } from "next/headers";

import type { CodeChallengeBody, SessionBody } from "./api.ts";
import {
  COOKIE,
  COOKIE_OPTIONS,
  maxAgeUntil,
  readSecondFactor,
  readSession,
  readSignIn,
  type SecondFactorState,
  type SessionState,
  type SignInState,
} from "./session.ts";

const YEAR = 365 * 24 * 60 * 60;

type Jar = Awaited<ReturnType<typeof cookies>>;

/** Expires a cookie. A `__Host-` cookie is only replaced by one with the same Secure and Path
 * attributes, so it's overwritten with them rather than deleted bare. */
function drop(jar: Jar, name: string): void {
  jar.set(name, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}

/** This browser's installation id, made on its first sign-in. */
export async function installationId(): Promise<string> {
  const jar = await cookies();
  const known = jar.get(COOKIE.installation)?.value;
  if (known !== undefined && /^[0-9a-f-]{36}$/u.test(known)) return known;
  const made = randomUUID();
  jar.set(COOKIE.installation, made, { ...COOKIE_OPTIONS, maxAge: YEAR });
  return made;
}

export async function mockCookie(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE.mock)?.value;
}

export async function signInState(): Promise<SignInState | null> {
  return readSignIn((await cookies()).get(COOKIE.signIn)?.value);
}

export async function secondFactorState(): Promise<SecondFactorState | null> {
  return readSecondFactor((await cookies()).get(COOKIE.secondFactor)?.value);
}

export async function sessionState(): Promise<SessionState | null> {
  return readSession((await cookies()).get(COOKIE.session)?.value);
}

export async function keepSignIn(phone: string, challenge: CodeChallengeBody): Promise<void> {
  const state: SignInState = {
    challenge_id: challenge.challenge_id,
    phone,
    phone_suffix: challenge.phone_suffix,
    expires_at: challenge.expires_at,
    resend_available_at: challenge.resend_available_at,
    server_time: challenge.server_time,
    received_at: Date.now(),
  };
  const jar = await cookies();
  drop(jar, COOKIE.secondFactor);
  jar.set(COOKIE.signIn, JSON.stringify(state), { ...COOKIE_OPTIONS, maxAge: maxAgeUntil(state.expires_at, state) });
}

export async function keepSecondFactor(step: Omit<SecondFactorState, "received_at">): Promise<void> {
  const state: SecondFactorState = { ...step, received_at: Date.now() };
  const jar = await cookies();
  drop(jar, COOKIE.signIn);
  jar.set(COOKIE.secondFactor, JSON.stringify(state), {
    ...COOKIE_OPTIONS,
    maxAge: maxAgeUntil(state.expires_at, state),
  });
}

/** Keeps a session until its refresh token expires; the sign-in steps' cookies go. */
export async function keepSession(session: SessionBody): Promise<void> {
  const state: SessionState = { ...session, received_at: Date.now() };
  const jar = await cookies();
  drop(jar, COOKIE.signIn);
  drop(jar, COOKIE.secondFactor);
  jar.set(COOKIE.session, JSON.stringify(state), {
    ...COOKIE_OPTIONS,
    maxAge: maxAgeUntil(state.refresh_expires_at, state),
  });
}

/** Forgets every sign-in step and the session (the installation id stays). */
export async function forgetSignIn(): Promise<void> {
  const jar = await cookies();
  drop(jar, COOKIE.signIn);
  drop(jar, COOKIE.secondFactor);
  drop(jar, COOKIE.session);
}
