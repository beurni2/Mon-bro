// S11's « Vérifier le statut » on Studio's server (spec §15, §17, §19; studio §9.2; T6, T7, T34, T41), run by the
// page's server action (./actions.ts) for its form (./flow.tsx): the API asks the partner about this very payout, with
// the operator's reason (reconcileStudioPayout). It never makes another and carries no key: pressed twice, it asks
// twice at most, and the API holds it to one question every 15 seconds. The page says what came of it from the
// answer's own `reply`, and reads the payout again (`reread`), so what it shows is what the API holds.
import { call, type PayoutCheckBody } from "../../../../../src/api.ts";
import { cleanReason } from "../../../../../src/command.ts";
import { pickAskedPayout, type AskedPayout } from "../../../../../src/payouts.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

export type Ending =
  | ({ readonly kind: "asked" } & AskedPayout)
  | { readonly kind: "missing" }
  /** The API didn't answer, or not in words Studio reads: the partner may have been asked. */
  | { readonly kind: "noAnswer" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface AskState {
  /** The last press: the reason typed, and how it ended. */
  readonly last?: { readonly reason: string; readonly ending: Ending };
}
export const UNASKED: AskState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: AskState; readonly reread: boolean };

/** Asks the partner where `payout` stands. */
export async function ask(
  payout: string,
  typed: string,
  { token, mock }: { readonly token: string; readonly mock: string | undefined },
): Promise<Outcome> {
  const end = (ending: Ending, reread = false): Outcome => ({
    ended: false,
    state: { last: { reason: typed, ending } },
    reread,
  });
  const reason = cleanReason(typed);
  if (reason === null) return end({ kind: "missing" });
  const result = await call<PayoutCheckBody>("reconcileStudioPayout", {
    method: "post",
    path: `/v1/studio/payouts/${encodeURIComponent(payout)}/reconcile`,
    body: { reason },
    token,
    mock,
  });
  if (result.ok) {
    const asked = pickAskedPayout(result.data);
    return end(asked === null ? { kind: "noAnswer" } : { kind: "asked", ...asked }, true);
  }
  if (result.kind === "unreachable") return end({ kind: "noAnswer" });
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return end({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "NOT_FOUND":
      return end({ kind: "gone" });
    default:
      return end(
        code === "INVALID_REQUEST" && param === "reason" ? { kind: "missing" } : { kind: "refused", reference },
      );
  }
}
