// The time windows (T1 to T3, T31; spec §4, §6, §10.2, §11, §12). Pure: nothing here reads a clock.
// `now` is always an argument, the server's time as the time module samples it, after the
// command's locks (T1). Instants are whole epoch microseconds, Postgres's precision and the time
// module's (`ServerNow.epochMicroseconds`), so a boundary is exact to the microsecond.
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

function instant(value: bigint, name: string): bigint {
  if (typeof value !== "bigint") {
    throw new TypeError(`time: ${name} is an instant in whole epoch microseconds (a bigint)`);
  }
  return value;
}

/** Whether `now` lies in `window`: `open ≤ now < close` (T3). */
export function isWithin(window: Window, now: bigint): boolean {
  return instant(window.open, "open") <= instant(now, "now") && now < instant(window.close, "close");
}

/** When a retail price confirmed at `confirmedAt` stops being current (T2). */
export function quoteExpiresAt(confirmedAt: bigint): bigint {
  return instant(confirmedAt, "confirmedAt") + QUOTE_LIFETIME;
}

/** Whether a retail price confirmed at `confirmedAt` is current: `confirmedAt ≤ now < confirmedAt + 24 h` (T2). */
export function quoteIsCurrent(confirmedAt: bigint, now: bigint): boolean {
  return isWithin({ open: confirmedAt, close: quoteExpiresAt(confirmedAt) }, now);
}

/** When a request published at `publishedAt` expires, unless it's extended (spec §4). */
export function requestExpiresAt(publishedAt: bigint): bigint {
  return instant(publishedAt, "publishedAt") + REQUEST_LIFETIME;
}

/** Whether a request published at `publishedAt` is still in its seven days (spec §4). */
export function requestIsActive(publishedAt: bigint, now: bigint): boolean {
  return isWithin({ open: publishedAt, close: requestExpiresAt(publishedAt) }, now);
}

/** Whether a buyer may still cancel: before the cutoff, never at it (T3, spec §12). */
export function mayCancel(cutoff: bigint, now: bigint): boolean {
  return instant(now, "now") < instant(cutoff, "cutoff");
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
}

/**
 * What's wrong with a campaign's instants, in plain words; empty when nothing is (T31, spec §10.2):
 * it opens before it closes, its cancellation cutoff lies in `[open, close]`, and the pickup
 * follows the close.
 */
export function campaignTimeProblems(times: CampaignTimes): string[] {
  const open = instant(times.open, "open");
  const close = instant(times.close, "close");
  const cutoff = instant(times.cancellationCutoff, "cancellationCutoff");
  const pickup = instant(times.pickupStart, "pickupStart");
  const problems: string[] = [];
  if (!(open < close)) problems.push("the campaign must open before it closes");
  if (!(open <= cutoff && cutoff <= close)) {
    problems.push("the cancellation cutoff must lie between the opening and the close");
  }
  if (!(close < pickup)) problems.push("the pickup must start after the close");
  return problems;
}
