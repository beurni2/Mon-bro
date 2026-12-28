"use client";
// Choosing the published product a decision names (cat §6.1 to §6.3): a search of the catalog, which
// answers as its words are typed (../use-live-search.ts), then the products to choose from, those the
// page knew first. In a decision's form (./submission-flow.tsx), whose first button is the search's:
// Enter in its field searches.
import { useState } from "react";

import { PAUSE_MS } from "../../../src/live-search.ts";
import { t } from "../../../src/strings.ts";
import type { ChoosingOutcome } from "../../../src/submission-decision.ts";
import { LiveStatus } from "../live-status.tsx";
import { SearchPress } from "../search-press.tsx";
import { useLiveSearch } from "../use-live-search.ts";
import type { Choice, Search } from "./submission-form.ts";

/** The products a form offers: those the page came with (close to the proposal's, or prepared for
 * it), then those its last search found that aren't among them. */
export interface Listed {
  readonly offered: readonly Choice[];
  readonly found: readonly Choice[];
}

export function EntryChoices({
  view,
  search,
  listed,
  chosen,
  error,
  pending,
  waits,
  onChoose,
}: {
  readonly view: ChoosingOutcome;
  readonly search: Search | undefined;
  readonly listed: Listed;
  readonly chosen: string;
  readonly error: string | null;
  readonly pending: boolean;
  /** Nothing is searched for now (../record-forms.ts `busy`). */
  readonly waits: boolean;
  readonly onChoose: (id: string) => void;
}) {
  const { offered, found } = listed;
  const [words, setWords] = useState(search?.q ?? "");
  const { press, onItsWay, offline } = useLiveSearch({
    words,
    onWords: setWords,
    searchable: words.trim() !== "" && !waits,
    pending,
    pause: PAUSE_MS,
    answer: search,
    searched: search?.q ?? "",
  });
  // What takes the focus when a product lacks or is chosen again: the one chosen, or the first.
  const all = [...offered, ...found];
  const focused = (all.find((choice) => choice.id === chosen) ?? all[0])?.id;
  // Said in words when a search gave nothing more to choose from.
  const nothing =
    search === undefined || found.length > 0
      ? null
      : search.results === null
        ? t("catalog.decide.searchFailed")
        : search.results.length === 0
          ? t("catalog.decide.none", { q: search.q })
          : t(offered.length === 0 ? "catalog.decide.allRefused" : "catalog.decide.allShown", { q: search.q });
  const group = (legend: string, choices: readonly Choice[], results: boolean) => (
    <fieldset className="choices" aria-describedby={`error-${view}-entry`}>
      <legend className="card-lead" {...(results ? { id: `results-${view}`, tabIndex: -1 } : {})}>
        {legend}
      </legend>
      {choices.map((choice) => (
        <label key={choice.id} className="choice helped">
          <input
            type="radio"
            {...(choice.id === focused ? { id: `field-${view}-entry` } : {})}
            name="entry"
            value={choice.id}
            aria-invalid={error !== null}
            checked={chosen === choice.id}
            onChange={() => {
              onChoose(choice.id);
            }}
          />
          <span>
            <span className="strong block">{choice.label}</span>
            {choice.kind === undefined && choice.line === "" ? null : (
              <span className="secondary block">
                {[choice.kind, choice.line].filter((part) => part !== undefined && part !== "").join("\u00A0· ")}
              </span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
  return (
    <>
      {view === "approve" && offered.length > 0 ? null : (
        <div className="search-row">
          <label htmlFor={`search-${view}`} className="card-lead">
            {t("catalog.decide.search")}
          </label>
          <input
            id={`search-${view}`}
            name="q"
            type="search"
            className="search-input"
            maxLength={100}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <SearchPress ref={press} name="step" value="search" shown={search?.results === null} disabled={pending}>
            {t("catalog.decide.searchButton")}
          </SearchPress>
          <LiveStatus pending={onItsWay} offline={offline}>
            {nothing ?? (found.length === 0 ? null : t("catalog.decide.found", { q: search?.q ?? "" }))}
          </LiveStatus>
        </div>
      )}
      {nothing === null ? null : (
        <p id={`results-${view}`} tabIndex={-1}>
          {nothing}
        </p>
      )}
      <p id={`error-${view}-entry`} className="field-error" role="alert">
        {error}
      </p>
      {offered.length === 0
        ? null
        : group(t(view === "approve" ? "catalog.decide.prepared" : "catalog.decide.near"), offered, false)}
      {found.length === 0 ? null : group(t("catalog.decide.found", { q: search?.q ?? "" }), found, true)}
    </>
  );
}
