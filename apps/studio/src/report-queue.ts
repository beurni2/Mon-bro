// The queues of reports the contract lists by state alone (S04 / Messages signalés, Détails de boutiques signalés;
// ux §19: preserve queue filters on Back): the choice an address carries, "À examiner" unless it says otherwise, the
// addresses of a queue and of a report that keep it, and what the API is asked. src/message-reports.test.ts and
// src/details-reports.test.ts test it.
import type { ReportState } from "./review-reports.ts";

export type StateFilter = ReportState | "all";

export const DEFAULT_STATE: StateFilter = "open";

/** The filter an address carries (`?etat=decided`, `?etat=tous`); anything else is the default. */
export function stateFilterOf(params: Readonly<Record<string, string | string[] | undefined>>): StateFilter {
  const etat = params["etat"];
  return etat === "decided" ? "decided" : etat === "tous" ? "all" : "open";
}

/** The filter as the address says it; "" for the default, which it leaves out. */
export const stateFilterValue = (filter: StateFilter): "" | "decided" | "tous" =>
  filter === "decided" ? "decided" : filter === "all" ? "tous" : "";

/** The address of a queue (`path`) for its filter and a page. */
export function queueHref(path: string, filter: StateFilter, cursor: string | null): string {
  const query = new URLSearchParams();
  const etat = stateFilterValue(filter);
  if (etat !== "") query.set("etat", etat);
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** A report's address, carrying the queue's filter and page, so its way back finds the queue as it was. */
export const reportHref = (path: string, id: string, filter: StateFilter, cursor: string | null): string =>
  queueHref(`${path}/${encodeURIComponent(id)}`, filter, cursor);

/** The filter and the page as the contract's query (`state`, `cursor`). */
export function stateApiQuery(filter: StateFilter, cursor: string | null): URLSearchParams {
  const query = new URLSearchParams();
  if (filter !== "all") query.set("state", filter);
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}
