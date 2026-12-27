// The period S13's measures are counted over, chosen among the API's (today, the last 7 days, this
// month, last month; AiUsagePeriod), with "Afficher": a choice like a list's (./filters.tsx), sent as the
// page's address (`?periode=`) with no script, so Back keeps it.
import { t } from "../../src/page-strings.ts";
import { periodWords, PERIODS, type UsagePeriod } from "../../src/usage.ts";

export function PeriodChoice({ action, period }: { readonly action: string; readonly period: UsagePeriod }) {
  return (
    <form method="get" action={action} className="filters" aria-labelledby="period-label">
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
