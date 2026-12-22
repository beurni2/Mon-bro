// Waits in Studio's copy ("45 s", "2 min 05 s"). Dates come from the shared formatter,
// `formatDateTime` in `@monbro/domain/format` (T48; FQ29).
import { t } from "./strings.ts";

/** "45 s", "2 min 05 s" or "3 min", for a wait in whole seconds, each number held to its unit. */
export function duration(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  if (m === 0) return t("duration.seconds", { s });
  if (s === 0) return t("duration.minutesOnly", { m });
  return t("duration.minutes", { m, s: String(s).padStart(2, "0") });
}

/** "00:42", the time left on a countdown, in whole seconds. */
export function countdown(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return [Math.floor(whole / 60), whole % 60].map((part) => String(part).padStart(2, "0")).join(":");
}
