// The time windows (T1 to T3, T31; spec §4, §6, §10.2, §11, §12). Pure: nothing here reads a clock
// (eslint.config.js refuses one here). `now` is always an argument, the server's time as the time
// module samples it, after the command's locks (T1): a `ServerTime`, which the API's `ServerNow`
// is, so a stored instant can't stand in for it, nor can the arguments be swapped. Instants are
// whole epoch microseconds, Postgres's precision and the time module's, so a boundary is exact to
// the microsecond.
//
// Every window is half-open: it starts at its first instant and has ended at its last (T3).

const MICROSECONDS_PER_HOUR = 3_600_000_000n;

/** A retail price is current for 24 hours after its confirmation (T2, spec §6). */
export const QUOTE_LIFETIME = 24n * MICROSECONDS_PER_HOUR;

/**
 * A request is active for seven days after it's published, the V1 default (spec §4). Branch time
 * is Africa/Ouagadougou, UTC+0 with no daylight saving time, so seven days of 24 hours is also a
 * calendar week there.
 */
export const REQUEST_LIFETIME = 7n * 24n * MICROSECONDS_PER_HOUR;

/** A half-open window of instants: `open ≤ t < close` (T3). */
export interface Window {
  readonly open: bigint;
  readonly close: bigint;
}

/** The server's time, as the time module samples it (`services/api/src/time/clock.ts` `ServerNow`). */
export interface ServerTime {
  readonly epochMicroseconds: bigint;
}

function instant(value: bigint, name: string): bigint {
  if (typeof value !== "bigint") {
    throw new TypeError(`time: ${name} is an instant in whole epoch microseconds (a bigint)`);
  }
  return value;
}

function serverTime(now: ServerTime): bigint {
  const value: unknown = now;
  if (typeof value !== "object" || value === null) {
    throw new TypeError("time: now is the server's time, a ServerTime");
  }
  return instant(now.epochMicroseconds, "now");
}

/** Whether `now` lies in `window`: `open ≤ now < close` (T3). */
export function isWithin(window: Window, now: ServerTime): boolean {
  const open = instant(window.open, "open");
  const close = instant(window.close, "close");
  const at = serverTime(now);
  return open <= at && at < close;
}

/** When a retail price confirmed at `confirmedAt` stops being current (T2). */
export function quoteExpiresAt(confirmedAt: bigint): bigint {
  return instant(confirmedAt, "confirmedAt") + QUOTE_LIFETIME;
}

/** Whether a retail price confirmed at `confirmedAt` is current: `confirmedAt ≤ now < confirmedAt + 24 h` (T2). */
export function quoteIsCurrent(confirmedAt: bigint, now: ServerTime): boolean {
  return isWithin({ open: confirmedAt, close: quoteExpiresAt(confirmedAt) }, now);
}

/**
 * A request's expiry, seven days from `from` (spec §4): its publication, whose expiry the request
 * snapshots, or an extension, which renews the window from the server's time then.
 */
export function requestExpiresAt(from: bigint): bigint {
  return instant(from, "from") + REQUEST_LIFETIME;
}

/** Whether a request whose stored expiry is `expiresAt` is still active: until it, never at it (spec §4, T3). */
export function requestIsActive(expiresAt: bigint, now: ServerTime): boolean {
  return serverTime(now) < instant(expiresAt, "expiresAt");
}

/** Whether a buyer may still cancel: before the cutoff, never at it (T3, spec §12). */
export function mayCancel(cutoff: bigint, now: ServerTime): boolean {
  return serverTime(now) < instant(cutoff, "cutoff");
}

/**
 * Whether a hold belongs in the close's cutoff roster: still owned at the close, so its expiry is
 * strictly later than the closing instant (spec §12, step 1). A hold that expires at the close has
 * already gone.
 */
export function inCutoffRoster(holdExpiresAt: bigint, close: bigint): boolean {
  return instant(holdExpiresAt, "holdExpiresAt") > instant(close, "close");
}

/** A campaign's instants, as its terms set them (T31, spec §10.2). */
export interface CampaignTimes {
  readonly open: bigint;
  readonly close: bigint;
  readonly cancellationCutoff: bigint;
  readonly pickupStart: bigint;
  readonly pickupEnd: bigint;
}

/** One way a campaign's instants break T31: a stable `code`, and a `detail` in plain English. */
export interface TimesProblem {
  readonly code: string;
  readonly detail: string;
}

/**
 * What's wrong with a campaign's terms as to time; empty when nothing is (T31, spec §10.2, §12): it
 * opens before it closes; its cancellation cutoff lies in `[open, close]`; and its pickup period
 * starts no earlier than the close plus the verification window (`verificationWindow`, in
 * microseconds, agreed with the partner: ten minutes in the test fixture, spec §12 step 3), and
 * ends after it starts. That checks the terms when they're published, nothing more: a close worker
 * that wakes late finalizes later (T3), so Stage 6's pickup and handover check the stored close,
 * never the time alone.
 */
export function campaignTimeProblems(times: CampaignTimes, verificationWindow: bigint): TimesProblem[] {
  const open = instant(times.open, "open");
  const close = instant(times.close, "close");
  const cutoff = instant(times.cancellationCutoff, "cancellationCutoff");
  const pickupStart = instant(times.pickupStart, "pickupStart");
  const pickupEnd = instant(times.pickupEnd, "pickupEnd");
  if (instant(verificationWindow, "verificationWindow") <= 0n) {
    throw new RangeError("time: the verification window is a positive length of time");
  }
  const problems: TimesProblem[] = [];
  if (!(open < close)) problems.push({ code: "close", detail: "the campaign must open before it closes" });
  if (!(open <= cutoff && cutoff <= close)) {
    problems.push({ code: "cutoff", detail: "the cancellation cutoff must lie between the opening and the close" });
  }
  if (!(pickupStart >= close + verificationWindow)) {
    problems.push({ code: "pickup.start", detail: "the pickup must start after the close's verification window" });
  }
  if (!(pickupEnd > pickupStart)) problems.push({ code: "pickup.end", detail: "the pickup must end after it starts" });
  return problems;
}
