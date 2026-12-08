// The SMS adapter (ADR-008; docs/TECH-DESIGN.md section 6). No provider is approved yet (FQ11), so
// the only adapter that runs is `dev`'s: its listed test numbers have fixed codes, which the
// founder knows, and nothing is sent to anyone; any other number gets a random code that's never
// sent, with the same answer (T21). `prod` has no adapter until FQ11, and refuses to start without
// one (server.ts). An adapter is given the number and the code only; it never logs either (T13).

import type { AuthConfig } from "./config.ts";
import { newCode } from "./tokens.ts";

export interface SmsAdapter {
  /** The code to send to `phone`: a listed test number's fixed one, or a fresh random one. */
  codeFor(phone: string): string;
  /** Sends `code` to `phone`, after the code is stored. */
  send(phone: string, code: string): Promise<void>;
}

/** `dev`'s adapter: test numbers only, and nothing ever leaves. */
export function devTestNumbers(config: AuthConfig): SmsAdapter {
  return {
    codeFor: (phone) => config.testCodes.get(phone) ?? newCode(),
    send: () => Promise.resolve(),
  };
}
