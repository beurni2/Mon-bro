// Dates and durations in Studio's copy: in Ouagadougou's time, with the day and the hour (T48:
// "4 décembre à 18 h"). TEMPORARY: T48 puts French formatting in packages/domain, shared by
// every app; this file goes once the api lane adds it there (docs/PROGRESS.md, web lane's needs).
import { t } from "./strings.ts";

const parts = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Ouagadougou",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2 décembre à 8 h 40", or "4 décembre à 18 h" on the hour. */
export function dayAndHour(instant: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) throw new Error(`not an instant: ${instant}`);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.formatToParts(date).find((p) => p.type === type)?.value;
  const hour = String(Number(get("hour")));
  const minute = get("minute") ?? "00";
  const time = minute === "00" ? `${hour}\u00a0h` : `${hour}\u00a0h\u00a0${minute}`;
  return `${get("day") ?? ""}\u00a0${get("month") ?? ""} à ${time}`;
}

/** "45 s", "2 min 05 s" or "3 min", for a wait in whole seconds. */
export function duration(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  if (m === 0) return t("duration.seconds", { s });
  if (s === 0) return t("duration.minutesOnly", { m });
  return t("duration.minutes", { m, s: String(s).padStart(2, "0") });
}
