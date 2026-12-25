// The contract's instants and days, checked strictly: an instant is UTC, to the second, with up to
// three digits of milliseconds and `Z` (packages/contracts `instant`), and a real one, as the domain's
// dates parse it (packages/domain format/date.ts): a value these accept never makes `formatDateTime`
// throw, so an answer with an impossible time shows a page's unavailable state rather than an error.
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/u;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

/** The year, month and day survive Date.UTC: no 30 February, no day 0. */
function realDay(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    month >= 1 &&
    month <= 12 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** A UTC instant as the contract writes one: "2026-12-02T08:40:00Z", "2026-12-02T08:40:00.250Z". */
export function isInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = INSTANT.exec(value);
  if (match === null) return false;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return hour <= 23 && minute <= 59 && second <= 59 && realDay(year, month, day);
}

/** Whether an instant has come, by the server's clock (T1): a price's end, a date promised. */
export const isPast = (instant: string, serverTime: string): boolean => Date.parse(serverTime) >= Date.parse(instant);

/** A calendar day as the contract writes one: "2026-12-16". */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = DAY.exec(value);
  if (match === null) return false;
  const [year, month, day] = match.slice(1, 4).map(Number) as [number, number, number];
  return realDay(year, month, day);
}
