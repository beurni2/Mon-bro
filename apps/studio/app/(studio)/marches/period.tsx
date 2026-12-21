// The period S13's measures are counted over, chosen among the API's (today, the last 7 days, this
// month, last month; AiUsagePeriod), as handoff 4's F11 draws it: a list at the title's right from 960
// points (the page head's action, globals.css), under the title's lines below. With "Afficher", sent as
// the page's address (`?periode=`), with no script, so Back keeps the choice; its label stays shown,
// where F11 names the list only for assistive technology. It goes last in the page's head.
import { t } from "../../../src/strings.ts";
import { periodWords, PERIODS, type UsagePeriod } from "../../../src/usage.ts";

export function PeriodChoice({ action, period }: { readonly action: string; readonly period: UsagePeriod }) {
  return (
    <form method="get" action={action} className="catalog-filters head-action" aria-labelledby="period-label">
      <label id="period-label" htmlFor="period" className="strong">
        {t("usage.period.label")}
      </label>
      <select id="period" name="periode" className="select-input" defaultValue={period}>
        {PERIODS.map((choice) => (
          <option key={choice} value={choice}>
            {periodWords(choice)}
          </option>
        ))}
      </select>
      <button type="submit" className="secondary-button">
        {t("usage.period.show")}
      </button>
    </form>
  );
}
