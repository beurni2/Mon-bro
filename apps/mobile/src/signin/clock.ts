// The resend timer is the server's (T1, T21): the wait is `resend_available_at` read against the
// answer's own `server_time`, then counted down on the phone's monotonic-enough clock from the
// moment the answer arrived. The phone's wall clock never decides when a code can be asked again.

export type ServerAnchor = { serverTime: string; receivedAt: number };

/** Whole seconds left before `at`, never below zero. `now` is the phone's clock in milliseconds. */
export function secondsUntil(at: string, anchor: ServerAnchor, now: number): number {
  const serverNow = Date.parse(anchor.serverTime) + (now - anchor.receivedAt);
  return Math.max(0, Math.ceil((Date.parse(at) - serverNow) / 1000));
}

/** "00:42", as handoff 1's F07 shows the wait. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Seconds left on a wait anchored at `until` on the phone's clock, never below zero. */
export function secondsLeft(until: number | null, now: number): number {
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
