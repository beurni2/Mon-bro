// The period S13's measures are counted over, chosen among the API's (today, the last 7 days, this
// month, last month; AiUsagePeriod): a choice like a list's (./filters.tsx), which goes in the page's
// address (`?periode=`), so Back keeps it.
import { askedBy } from "../../src/live-search.ts";
import { t } from "../../src/page-strings.ts";
import { LiveForm } from "./live-form.tsx";
import { periodWords, PERIODS, type UsagePeriod } from "../../src/usage.ts";

export function PeriodChoice({ action, period }: { readonly action: string; readonly period: UsagePeriod }) {
  return (
    <LiveForm action={action} shown={askedBy([["periode", period]])} className="filters" aria-labelledby="period-label">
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
    </LiveForm>
  );
}
