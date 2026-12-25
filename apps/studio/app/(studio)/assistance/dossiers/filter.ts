// The support cases' queue as its address says it, and each case's, so the way back finds it as it was
// (studio §3.3; src/areas.ts `keeps`): the state and the kind chosen (`?etat=`, `?objet=`) and the
// page (`?curseur=`, the API's cursor, opaque to Studio).
import { caseKindOf, caseStateOf, type CaseKind, type CaseState } from "../../../../src/cases.ts";

export interface QueueFilter {
  readonly state: CaseState | null;
  readonly kind: CaseKind | null;
}

/** The filters an address carries; anything else is no filter. */
export function filterOf(params: Readonly<Record<string, string | string[] | undefined>>): QueueFilter {
  return { state: caseStateOf(params["etat"]), kind: caseKindOf(params["objet"]) };
}

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
export function cursorOf(params: Readonly<Record<string, string | string[] | undefined>>): string | null {
  const value = params["curseur"];
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

const QUEUE = "/assistance/dossiers";

function withQuery(path: string, filter: QueueFilter, cursor: string | null): string {
  const query = new URLSearchParams();
  if (filter.state !== null) query.set("etat", filter.state);
  if (filter.kind !== null) query.set("objet", filter.kind);
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** The queue's address for its filters and a page. */
export const queueHref = (filter: QueueFilter, cursor: string | null = null): string =>
  withQuery(QUEUE, filter, cursor);

/** A case's address, carrying the queue's filters and page. */
export const caseHref = (id: string, filter: QueueFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}`, filter, cursor);

/** The page that decides a case about what a shop supplied (S07), from the same place. */
export const decideHref = (id: string, filter: QueueFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}/decider`, filter, cursor);

/** The page that says who bears a payment the partner took back (S07), from the same place. */
export const correctHref = (id: string, filter: QueueFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}/corriger`, filter, cursor);

/** The page that attaches a proof to a case about money (S07), from the same place. */
export const proofHref = (id: string, filter: QueueFilter, cursor: string | null): string =>
  withQuery(`${QUEUE}/${encodeURIComponent(id)}/preuve`, filter, cursor);
