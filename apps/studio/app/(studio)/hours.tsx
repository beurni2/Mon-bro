// A branch's week: "Lundi au samedi · 8 h – 18 h", then "Dimanche · Fermé" (src/verification.ts `week`).
// A shop's page and a price to check there show it (S03, S05).
import { t } from "../../src/page-strings.ts";
import { week, type OpeningHours, type SameDays } from "../../src/verification.ts";
import { Lines } from "./facts.tsx";

/** Words inside a sentence keep no capital of their own. */
const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** "Dimanche", "Samedi et dimanche", "Lundi au samedi". */
function daysWords([first, ...others]: SameDays["days"]): string {
  const from = t(`verification.day.${first}`);
  const last = others.at(-1);
  if (last === undefined) return from;
  const to = lower(t(`verification.day.${last}`));
  return t(others.length === 1 ? "verification.dossier.twoDays" : "verification.dossier.days", { from, to });
}

export function Hours({ hours }: { readonly hours: readonly OpeningHours[] }) {
  if (hours.length === 0) return t("verification.dossier.noHours");
  return (
    <Lines
      lines={week(hours).map(({ days, periods }) =>
        t("verification.dossier.dayHours", {
          days: daysWords(days),
          hours:
            periods.length === 0
              ? t("verification.dossier.closed")
              : periods.map(([opens, closes]) => t("verification.dossier.period", { opens, closes })).join(", "),
        }),
      )}
    />
  );
}
