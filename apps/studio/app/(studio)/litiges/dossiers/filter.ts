// The support cases' queue filters (S04 / Dossiers; ux §19: preserve queue filters on Back): the
// state and the kind, as the queue's address and each case's carry them (`?etat=`, `?objet=`).
import { caseKindOf, caseStateOf, type CaseKind, type CaseState } from "../../../../src/cases.ts";

export interface QueueFilter {
  readonly state: CaseState | null;
  readonly kind: CaseKind | null;
}

/** The filters an address carries; anything else is no filter. */
export function filterOf(params: Readonly<Record<string, string | string[] | undefined>>): QueueFilter {
  return { state: caseStateOf(params["etat"]), kind: caseKindOf(params["objet"]) };
}

/** The filters as an address's query. */
export function fileQuery(filter: QueueFilter): URLSearchParams {
  const query = new URLSearchParams();
  if (filter.state !== null) query.set("etat", filter.state);
  if (filter.kind !== null) query.set("objet", filter.kind);
  return query;
}
