// A list's choices (studio §4.4, "Search/filter bar"; docs/plans/studio-redesign.md, section 3), on
// one row above it: each a labelled select, and "Effacer les filtres" once one is set. The list follows
// them by itself, a choice at once and words as they're typed (./live-form.tsx; ADR-081). They go in the
// list's address, so a page of the list is its own link. Below 768 points they open under one line, which
// says what is chosen: the list comes first on a phone. What the list's own address says already (where
// another list was, for its way back) goes along with them. A list that is searched has its words first
// (studio §14.3), labelled with what they're looked for in, and shown on a phone too.
import Link from "next/link";

import { askedBy } from "../../src/live-search.ts";
import { t } from "../../src/page-strings.ts";
import { Icon } from "../icons.tsx";
import { LiveForm } from "./live-form.tsx";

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
  failed = false,
}: {
  /** The list as it starts: where the choices are sent, and what clears them. */
  readonly list: string;
  readonly search?: Search;
  readonly filters: readonly Filter[];
  /** Nothing matches: the list says so and offers to clear them itself (./empty.tsx). */
  readonly none?: boolean;
  /** The list couldn't be read: its own alert says so. */
  readonly failed?: boolean;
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
  const clear =
    set && !none ? (
      <Link className="link-button" href={list} prefetch={false}>
        {t("filters.clear")}
      </Link>
    ) : null;
  // A form's choices take the place of its address's query, so what that says is sent with them.
  const [action = list, query] = list.split("?");
  const from = [...new URLSearchParams(query)];
  const kept = from.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
  const attributes = {
    action,
    shown: askedBy([
      ...from,
      ...(search === undefined ? [] : [[search.name, words] as const]),
      ...filters.map(({ name, value }) => [name, value] as const),
    ]),
    says: failed ? "" : none ? t("filters.none") : null,
    className: "filters",
    "aria-label": t(search === undefined ? "filters.label" : "filters.searchLabel"),
    ...(search === undefined ? {} : { role: "search" as const }),
  } as const;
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
        <LiveForm {...attributes}>
          {kept}
          {field}
          {selects}
          {clear}
        </LiveForm>
      </div>
      {field === null ? (
        <details className="filters-narrow">
          {line}
          <LiveForm {...attributes}>
            {kept}
            {selects}
            {clear}
          </LiveForm>
        </details>
      ) : (
        <div className="filters-narrow">
          <LiveForm {...attributes}>
            {kept}
            {field}
            <details className="filters-narrow">
              {line}
              <div className="filters">{selects}</div>
            </details>
            {clear}
          </LiveForm>
        </div>
      )}
    </>
  );
}
