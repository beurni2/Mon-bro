// Who may use a shop's guidance session bound to its branch alone (T6, T7, T20, T66; ai §3.1, §19): Mes produits'
// search (./product-guidance.ts) and a plan's terms (./campaign-guidance.ts), each on its own mode's route. The private
// offer's session, bound to a lead too, asks more (./offer-guidance.ts).

import type { FastifyRequest } from "fastify";
import type postgres from "postgres";
import type { ShopMode } from "./authz/decide.ts";
import type { Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import type { Allowed, SessionPolicy } from "./guidance-messages.ts";
import { allowed, branchFacts } from "./pro.ts";

/**
 * The policy at the path's branch, on `mode`'s route (`guidance.branch`): a missing branch NOT_FOUND;
 * the branch's staff without the mode's task FORBIDDEN whatever the session; then, with `sessionId`, the
 * session as the database has it, its account, branch and mode, which never change
 * (`app.keep_ai_session`): another's, or none, NOT_FOUND alike (T7, T66). With `hold`, after the command's
 * locks: the caller's grants held, so a revocation under way is waited for, and the clock read after them
 * (./pro.ts `caller`; T1, T20, T54).
 */
export async function shopPolicy(
  mode: ShopMode,
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  sessionId: string | null,
  hold: boolean,
): Promise<Allowed> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) return { refusal: "NOT_FOUND" };
  const [row] =
    sessionId === null
      ? []
      : await tx<{ user_id: string; branch_id: string | null; mode: string }[]>`
          SELECT user_id, branch_id, mode FROM app.ai_session WHERE id = ${sessionId}`;
  const session =
    row === undefined ? {} : { session: { ownerId: row.user_id, branchId: row.branch_id ?? "", mode: row.mode } };
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "guidance.branch", branch, routeMode: mode, ...session },
    hold,
  );
  if ("refusal" in who) return who;
  return sessionId !== null && row === undefined ? { refusal: "NOT_FOUND" } : who;
}

/** `shopPolicy` before any lock, and for a replay: its refusal alone. */
export async function mayAtShop(
  mode: ShopMode,
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  sessionId: string | null,
): Promise<Refusing> {
  const who = await shopPolicy(mode, deps, tx, request, branchId, sessionId, false);
  return "refusal" in who ? who : undefined;
}

/** The path's branch and session, and the policy on them for this request, before and after the locks. */
export function shopPlace(
  mode: ShopMode,
  deps: Deps,
  request: FastifyRequest,
): { readonly sessionId: string; readonly policy: SessionPolicy } {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  return {
    sessionId,
    policy: {
      first: (tx) => mayAtShop(mode, deps, tx, request, branchId, sessionId),
      locked: (tx) => shopPolicy(mode, deps, tx, request, branchId, sessionId, true),
    },
  };
}
