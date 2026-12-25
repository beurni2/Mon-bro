// S09's « Vérifier le statut » on Studio's server (spec §15, §27; ux §19; studio §9.2; T6, T7, T34, T41), run by
// the page's server action (./actions.ts) for its form (./check.tsx): the API asks the partner about this very
// payment. It never starts another and sends nothing, so it carries no key and nothing is ever left in doubt:
// pressed twice, it asks twice at most, and the API holds it to one question every 15 seconds.
// The page says what came of it from the answer's own `reply`, and reads the payment again (`reread`), so what
// it shows of the payment is what the API holds, never what the answer to a press said.
import { call, type PaymentCheckBody } from "../../../../../src/api.ts";
import { pickAsked, type Asked } from "../../../../../src/payments.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

export type Ending =
  | ({ readonly kind: "asked" } & Asked)
  /** The API didn't answer, or not in words Studio reads: the partner may have been asked. */
  | { readonly kind: "noAnswer" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface CheckState {
  readonly last?: Ending;
}

export const UNASKED: CheckState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: CheckState; readonly reread: boolean };

const next = (last: Ending, reread = false): Outcome => ({ ended: false, state: { last }, reread });

/** Asks the partner where `payment` stands. */
export async function ask(payment: string, token: string, mock: string | undefined): Promise<Outcome> {
  const result = await call<PaymentCheckBody>("checkStudioPayment", {
    method: "post",
    path: `/v1/studio/payments/${encodeURIComponent(payment)}/checks`,
    token,
    mock,
  });
  if (result.ok) {
    const asked = pickAsked(result.data);
    return asked === null ? next({ kind: "noAnswer" }, true) : next({ kind: "asked", ...asked }, true);
  }
  if (result.kind === "unreachable") return next({ kind: "noAnswer" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return next({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "NOT_FOUND":
      return next({ kind: "gone" });
    default:
      return next({ kind: "refused", reference });
  }
}
