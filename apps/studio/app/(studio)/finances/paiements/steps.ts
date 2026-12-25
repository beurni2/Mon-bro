// S09 / Recherche on Studio's server (spec §19, §24; ux §19; studio §9.1; T6, T7, T13), run by the page's
// server action (./actions.ts) for its form (./search.tsx): the payments one whole reference names.
// - The reference goes in searchStudioPayments' body, never in an address, a cookie or a log; it carries no
//   key, since it changes nothing. The state the page gets back never holds what was typed: the field keeps
//   it in the browser.
// - Nothing found is an answer, apart from a failure, and says nothing of what else exists (T7).
// - Past its limit (60 searches in 10 minutes per operator), the search answers RATE_LIMITED with the
//   seconds to wait, which the page says. FORBIDDEN shows the refused state without signing out; 401 ends
//   the session.
import { formatDateTime } from "@monbro/domain/format";

import { call, type PaymentSearchResultBody } from "../../../../src/api.ts";
import { duration } from "../../../../src/format.ts";
import { pickFoundPayments, referenceOf, type FoundPayments } from "../../../../src/payments.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

export type SearchProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "throttled"; readonly wait: string };

export type SearchState =
  /** The payments to check, before any search. */
  | { readonly view: "start"; readonly invalid?: "empty" | "format"; readonly problem?: SearchProblem }
  | { readonly view: "found"; readonly found: FoundPayments; readonly at: string }
  | { readonly view: "refused"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export type Outcome = { readonly ended: true } | { readonly ended: false; readonly state: SearchState };

export const START: SearchState = { view: "start" };

/** A little more than the contract takes, so a reference too long is refused as such rather than cut. */
const KEPT = 200;

const stay = (state: SearchState): Outcome => ({ ended: false, state });
const failed = (problem: SearchProblem): Outcome => stay({ view: "start", problem });

/** Finds the payments the field's reference names. */
export async function search(typed: string, token: string, mock: string | undefined): Promise<Outcome> {
  const query = referenceOf(typed.slice(0, KEPT));
  if ("invalid" in query) return stay({ view: "start", invalid: query.invalid });
  const result = await call<PaymentSearchResultBody>("searchStudioPayments", {
    method: "post",
    path: "/v1/studio/payment-searches",
    body: query,
    token,
    mock,
  });
  if (result.ok) {
    const found = pickFoundPayments(result.data);
    if (found === null) return failed({ kind: "unreachable" });
    return stay({ view: "found", found, at: formatDateTime(found.serverTime, { now: found.serverTime }) });
  }
  if (result.kind === "unreachable") return failed({ kind: "unreachable" });
  const { code, request_id: reference, retry_after_seconds: wait } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return stay({ view: "refused", roles: await viewerRoles(), reference });
    case "INVALID_REQUEST":
      return stay({ view: "start", invalid: "format" });
    case "RATE_LIMITED": {
      // The window is 10 minutes: an answer without a wait Studio can read says that much at most.
      const seconds = typeof wait === "number" && Number.isInteger(wait) && wait >= 1 && wait <= 600 ? wait : 600;
      return failed({ kind: "throttled", wait: duration(seconds) });
    }
    default:
      return failed({ kind: "refused", reference });
  }
}
