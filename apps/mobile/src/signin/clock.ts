// A wait the server gives is counted down on a stopwatch, never on the phone's time of day (T1). The
// resend's is `resend_available_at` read against the answer's own `server_time` (T21), counted from
// the moment the answer arrived.

let last = { passed: 0, wall: Date.now(), steady: performance.now() };

/** Milliseconds counted since the app opened, never backwards. Each reading adds what passed since the
 * one before, by the phone's time of day or by its steady clock, whichever counted more: the network
 * may set the time of day back while a wait runs, and the steady clock stops while the phone sleeps.
 * Set forward, the time of day ends a wait early, and the server still refuses what comes too soon.
 * Both ends of a wait are read here: beside a `Date.now()` this number means nothing. */
export function stopwatch(): number {
  const wall = Date.now();
  const steady = performance.now();
  last = { passed: last.passed + Math.max(0, wall - last.wall, steady - last.steady), wall, steady };
  return last.passed;
}

/** `receivedAt` is `stopwatch`'s. */
export type ServerAnchor = { serverTime: string; receivedAt: number };

/** Whole seconds left before `at`, never below zero. `now` is `stopwatch`'s. */
export function secondsUntil(at: string, anchor: ServerAnchor, now: number): number {
  const serverNow = Date.parse(anchor.serverTime) + (now - anchor.receivedAt);
  return Math.max(0, Math.ceil((Date.parse(at) - serverNow) / 1000));
}

/** "00:42", as handoff 1's F07 shows the wait. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Whole seconds left until `until`, never below zero. Both are `stopwatch`'s. */
export function secondsLeft(until: number | null, now: number): number {
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
