// Dates and durations in Studio's copy. TEMPORARY: T48 puts French formatting in packages/domain,
// shared by every app. The api lane's open PR #7 adds it there (`@monbro/domain/format`); until it
// merges, `formatDateTime` here gives the same text as that PR's function of the same name, with
// FQ29's default: "4 décembre à 18 h" on the hour, "2 décembre à 08:40" otherwise, "1er" for the
// first of the month, and the year only when it isn't the server's current year. Once PR #7 is on
// main, this function goes and its callers import the shared one (docs/PROGRESS.md, web lane).
import { t } from "./strings.ts";

/** Branch time: Burkina Faso's one zone, UTC+0 with no daylight saving time. */
const parts = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Ouagadougou",
  year: "numeric",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

function branchTime(instant: string) {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) throw new Error(`not an instant: ${instant}`);
  const all = parts.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => all.find((part) => part.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: get("minute"),
  };
}

/** "4 décembre à 18 h", "2 décembre à 08:40", "1er janvier 2027 à 0 h" (T48; FQ29). `now` is the
 * server's time (T1), which decides whether the year shows. */
export function formatDateTime(instant: string, { now }: { readonly now: string }): string {
  const at = branchTime(instant);
  const day = at.day === 1 ? "1er" : String(at.day);
  const year = at.year === branchTime(now).year ? "" : `\u00a0${at.year}`;
  const time = at.minute === "00" ? `${String(at.hour)}\u00a0h` : `${String(at.hour).padStart(2, "0")}:${at.minute}`;
  return `${day}\u00a0${at.month}${year} à ${time}`;
}

/** "45 s", "2 min 05 s" or "3 min", for a wait in whole seconds, each number held to its unit. */
export function duration(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  if (m === 0) return t("duration.seconds", { s });
  if (s === 0) return t("duration.minutesOnly", { m });
  return t("duration.minutes", { m, s: String(s).padStart(2, "0") });
}
