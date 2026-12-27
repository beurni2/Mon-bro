// Nouvelles adresses (S03; spec §18, §19; FQ146; T6, T7, T9), the parts that are rules rather than layout:
// the list's choice of state and its page, their address and the API's; an address's own, which carries
// them for the way back (src/areas.ts `keeps`); and whether its shop is let in, without which an address
// approved meets no buyer. What Studio decides of an address, and what it asks for, are
// src/verification.ts's, with a shop's file. The pages are app/(studio)/boutiques/adresses/;
// src/branch-checks.test.ts tests these.
import type { BranchCheckBody, BranchCheckPageBody } from "./api.ts";
import { cursorOf, joined } from "./submissions.ts";
import type { VerificationStatus } from "./verification.ts";

export type BranchCheck = BranchCheckBody;
export type BranchCheckSummary = BranchCheckPageBody["items"][number];
/** Where an address's check stands, once the shop has sent it. */
export type CheckState = Exclude<BranchCheck["state"], "to_send">;

/** The states the list is read by, in the order a reviewer works. */
export const CHECK_STATES: readonly CheckState[] = ["submitted", "needs_information", "approved", "rejected"];

export interface CheckPlace {
  readonly state: CheckState;
  readonly cursor: string | null;
}

/** Those that wait for Studio: the list as it opens. */
export const TO_EXAMINE: CheckPlace = { state: "submitted", cursor: null };

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** The list's state and page from an address (`?statut=&curseur=`): its own, or a record's. */
export function placeInChecks(params: Params): CheckPlace {
  return {
    state: CHECK_STATES.find((state) => state === params["statut"]) ?? TO_EXAMINE.state,
    cursor: cursorOf(params["curseur"]),
  };
}

const said = ({ state, cursor }: CheckPlace) =>
  [
    ["statut", state === TO_EXAMINE.state ? null : state],
    ["curseur", cursor],
  ] as const;

export const CHECKS = "/boutiques/adresses";

/** The list's address for a state and a page. */
export const checksHref = (at: CheckPlace): string => joined(CHECKS, said(at));

/** An address's own page, with where the list was. */
export const checkHref = (branch: string, at: CheckPlace): string =>
  joined(`${CHECKS}/${encodeURIComponent(branch)}`, said(at));

/** The API's path for a page of the list: listStudioBranchChecks. */
export const checksPath = ({ state, cursor }: CheckPlace): string =>
  joined("/v1/studio/branch-checks", [
    ["state", state],
    ["cursor", cursor],
  ]);

/** Studio let the shop in, with a restriction or without: only then do buyers meet its addresses. */
export const isLetIn = (status: VerificationStatus): boolean => status === "approved" || status === "restricted";
