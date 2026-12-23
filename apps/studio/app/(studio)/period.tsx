// The period S13's measures are counted over, chosen among the API's (today, the last 7 days, this
// month, last month; AiUsagePeriod), with "Afficher", sent as the page's address (`?periode=`), with no
// script, so Back keeps the choice. Under its section's title on Catalogue et demande, a choice like a
// list's (./filters.tsx); at the title's right on Usage IA, last in the page's head (globals.css), until
// slice 7 rebuilds that page.
import { t } from "../../src/strings.ts";
import { periodWords, PERIODS, type UsagePeriod } from "../../src/usage.ts";

export function PeriodChoice({
  action,
  period,
  className,
}: {
  readonly action: string;
  readonly period: UsagePeriod;
  readonly className: "filters" | "filters head-action";
}) {
  return (
    <form method="get" action={action} className={className} aria-labelledby="period-label">
      <label className="filter">
        <span id="period-label" className="secondary">
          {t("usage.period.label")}
        </span>
        <select name="periode" className="select-input" defaultValue={period}>
          {PERIODS.map((choice) => (
            <option key={choice} value={choice}>
              {periodWords(choice)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="secondary-button">
        {t("usage.period.show")}
      </button>
    </form>
  );
}
