// What the tests use beside the package's main entry (`@monbro/api/testing`): the fake clock, and the
// sign-in's doubles (fixed keys, a recording SMS adapter, a planted session, a TOTP code).
export { fakeClock, type FakeClock } from "./time/testing.ts";
export { newSecret, plantSession, recordingSms, seal, testAuth, totpAt, type RecordingSms } from "./auth/testing.ts";
export type { AuthConfig } from "./auth/config.ts";
export type { Client, IssuedSession } from "./auth/sessions.ts";
