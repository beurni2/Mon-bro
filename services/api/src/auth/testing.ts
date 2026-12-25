// The sign-in's test doubles: fixed keys, and an SMS adapter that records what it would send, so a
// test can read the code a number was sent. Not exported from the package's main entry: only
// `@monbro/api/testing`.

import { randomBytes } from "node:crypto";
import type { Deps } from "../deps.ts";
import type { AuthConfig } from "./config.ts";
import { openSession, type Client, type IssuedSession } from "./sessions.ts";
import type { CodePurpose, SmsAdapter } from "./sms.ts";
import { newCode } from "./tokens.ts";
import { hotp, stepAt } from "./totp.ts";

export { seal } from "./seal.ts";
export { newSecret } from "./totp.ts";

/** A configuration with fresh random keys, and `dev`'s test numbers if given. */
export function testAuth(testCodes: Readonly<Record<string, string>> = {}): AuthConfig {
  return {
    sessionKey: randomBytes(32),
    totpKey: randomBytes(32),
    pickupKey: randomBytes(32),
    testCodes: new Map(Object.entries(testCodes)),
  };
}

export interface RecordingSms extends SmsAdapter {
  /** Every code sent, oldest first. */
  readonly sent: { readonly phone: string; readonly code: string; readonly purpose: CodePurpose }[];
  /** The last code sent to `phone`. */
  lastCode(phone: string): string | undefined;
}

export function recordingSms(config?: AuthConfig): RecordingSms {
  const sent: { phone: string; code: string; purpose: CodePurpose }[] = [];
  return {
    sent,
    codeFor: (phone) => config?.testCodes.get(phone) ?? newCode(),
    send(phone, code, purpose) {
      sent.push({ phone, code, purpose });
      return Promise.resolve();
    },
    lastCode: (phone) => sent.filter((entry) => entry.phone === phone).at(-1)?.code,
  };
}

/**
 * Opens a session for `userId` as the sign-in would, without a code: for the privacy matrix's
 * world, which needs a fresh session for each request.
 */
export function plantSession(
  deps: Pick<Deps, "sql" | "clock" | "auth">,
  userId: string,
  client: Client,
  installationId: string,
): Promise<IssuedSession> {
  return deps.sql.begin(async (tx) =>
    openSession(tx, deps, userId, client, installationId, await deps.clock.sample(tx)),
  );
}

/** The authenticator's code for `secret` at the instant `epochMicroseconds`. */
export function totpAt(secret: Uint8Array, epochMicroseconds: bigint): string {
  return hotp(secret, stepAt(epochMicroseconds));
}
