// Spec §32's limits and the lifetimes of what sign-in hands out (docs/plans/stage-0-identity.md,
// "Limits and lifetimes"; ADR-008; T21). In milliseconds unless named otherwise.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const LIMITS = {
  /** A code's life. */
  codeLife: 10 * MINUTE,
  /** Between two codes for a number: the resend timer, the server's. */
  resendAfter: MINUTE,
  /** The window every count below is kept over, from its first event. */
  window: HOUR,
  codesPerNumber: 5,
  wrongTriesPerNumber: 5,
  codesPerInstallation: 10,
  /** A second factor's token. */
  secondFactorTokenLife: 10 * MINUTE,
  /** The enrolment window the staff-grant script opens. */
  enrollmentWindow: 12 * HOUR,
  /** Wrong second-factor codes an account may make, across sign-ins, before it's locked. */
  totpFailures: 5,
  accessLife: 15 * MINUTE,
  /** An app session's refresh token, renewed at each refresh. */
  appRefreshLife: 30 * 24 * HOUR,
  /** A Studio session, from its second factor, refresh or not. */
  studioSessionLife: 12 * HOUR,
  /** A refresh asked again this soon, by the same installation, gets the same answer even if the pair was used (ADR-080). */
  refreshRetry: 30_000,
} as const;
