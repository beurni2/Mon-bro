// A list's choices (studio §4.4, "Search/filter bar"; docs/plans/studio-redesign.md, section 3), on
// one row above it: each a labelled select, then "Afficher", and "Effacer les filtres" once one is
// set. They go in the list's address, so a page of the list is its own link and works before the
// page's scripts run. Below 768 points they open under one line, which says what is chosen: the list
// comes first on a phone.
import Link from "next/link";

import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

export interface Filter {
  /** The address's parameter. */
  readonly name: string;
  readonly label: string;
  /** The value shown; "" for the list's own choice, the first of `choices`. */
  readonly value: string;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
}

export function Filters({
  list,
  filters,
  none = false,
}: {
  readonly list: string;
  readonly filters: readonly Filter[];
  /** Nothing matches: the list says so and offers to clear them itself (./empty.tsx). */
  readonly none?: boolean;
}) {
  const set = filters.some((filter) => filter.value !== "");
  const chosen = filters.flatMap(({ value, choices }) =>
    value === "" ? [] : choices.filter((choice) => choice.value === value).map((choice) => choice.label),
  );
  // Two forms, one shown at a time: a closed `details` can't be forced open by a style everywhere.
  const form = (
    // Keyed by what it shows, so its choices follow the address when a link changes it.
    <form key={chosen.join(" ")} method="get" action={list} className="filters" aria-label={t("filters.label")}>
      {filters.map((filter) => (
        <label key={filter.name} className="filter">
          <span className="secondary">{filter.label}</span>
          <select name={filter.name} className="select-input" defaultValue={filter.value}>
            {filter.choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button type="submit" className="secondary-button">
        {t("filters.show")}
      </button>
      {set && !none ? (
        <Link className="link-button" href={list} prefetch={false}>
          {t("filters.clear")}
        </Link>
      ) : null}
    </form>
  );
  return (
    <>
      <div className="filters-wide">{form}</div>
      <details className="filters-narrow">
        <summary>
          <span>
            {t("filters.open")}
            {chosen.length === 0 ? null : <span className="secondary"> · {chosen.join(" · ")}</span>}
          </span>
          <Icon name="chevron" />
        </summary>
        {form}
      </details>
    </>
  );
}
