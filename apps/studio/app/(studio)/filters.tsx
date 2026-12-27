// A list's choices (studio §4.4, "Search/filter bar"; docs/plans/studio-redesign.md, section 3), on
// one row above it: each a labelled select, then "Afficher", and "Effacer les filtres" once one is
// set. They go in the list's address, so a page of the list is its own link and works before the
// page's scripts run. Below 768 points they open under one line, which says what is chosen: the list
// comes first on a phone. What the list's own address says already (where another list was, for its way
// back) goes along with them. A list that is searched has its words first (studio §14.3), labelled with
// what they're looked for in, and shown on a phone too.
import Link from "next/link";

import { t } from "../../src/page-strings.ts";
import { Icon } from "../icons.tsx";

export interface Filter {
  /** The address's parameter. */
  readonly name: string;
  readonly label: string;
  /** The value shown; "" for the list's own choice, the first of `choices`. */
  readonly value: string;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
}

/** The words a list is searched by. */
export interface Search {
  /** The address's parameter. */
  readonly name: string;
  /** What the words are looked for in. */
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
}

export function Filters({
  list,
  search,
  filters,
  none = false,
}: {
  /** The list as it starts: where the choices are sent, and what clears them. */
  readonly list: string;
  readonly search?: Search;
  readonly filters: readonly Filter[];
  /** Nothing matches: the list says so and offers to clear them itself (./empty.tsx). */
  readonly none?: boolean;
}) {
  const words = search?.value ?? "";
  const set = words !== "" || filters.some((filter) => filter.value !== "");
  const chosen = filters.flatMap(({ value, choices }) =>
    value === "" ? [] : choices.filter((choice) => choice.value === value).map((choice) => choice.label.trim()),
  );
  const selects = filters.map((filter) => (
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
  ));
  const field =
    search === undefined ? null : (
      <label className="filter filter-search">
        <span className="secondary">{search.label}</span>
        <input
          name={search.name}
          type="search"
          className="text-input"
          maxLength={search.maxLength}
          defaultValue={words}
        />
      </label>
    );
  const ends = (
    <>
      <button type="submit" className="secondary-button">
        {t(search === undefined ? "filters.show" : "filters.search")}
      </button>
      {set && !none ? (
        <Link className="link-button" href={list} prefetch={false}>
          {t("filters.clear")}
        </Link>
      ) : null}
    </>
  );
  // A form's choices take the place of its address's query, so what that says is sent with them.
  const [action = list, query] = list.split("?");
  const kept = [...new URLSearchParams(query)].map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
  // Keyed by what it shows, so its choices follow the address when a link changes it.
  const attributes = {
    method: "get",
    action,
    className: "filters",
    "aria-label": t(search === undefined ? "filters.label" : "filters.searchLabel"),
    ...(search === undefined ? {} : { role: "search" }),
  } as const;
  const key = [words, ...chosen].join(" ");
  const line = (
    <summary>
      <span>
        {t("filters.open")}
        {chosen.length === 0 ? null : <span className="secondary"> · {chosen.join(" · ")}</span>}
      </span>
      <Icon name="chevron" />
    </summary>
  );
  // Two forms, one shown at a time: a closed `details` can't be forced open by a style everywhere.
  return (
    <>
      <div className="filters-wide">
        <form key={key} {...attributes}>
          {kept}
          {field}
          {selects}
          {ends}
        </form>
      </div>
      {field === null ? (
        <details className="filters-narrow">
          {line}
          <form key={key} {...attributes}>
            {kept}
            {selects}
            {ends}
          </form>
        </details>
      ) : (
        <div className="filters-narrow">
          <form key={key} {...attributes}>
            {kept}
            {field}
            <details className="filters-narrow">
              {line}
              <div className="filters">{selects}</div>
            </details>
            {ends}
          </form>
        </div>
      )}
    </>
  );
}
