// The attempts the eligibility predicate refused (cat §13.3's "denied eligibility attempts"; T6, T7, T65;
// db/migrations/0044; docs/plans/stage-2a-studio-ai.md section 4): a branch's staff naming, in any operation,
// an open request that the predicate doesn't admit their branch to. A branch's on a request counts once a
// day, however often its app asks, under a keyed hash: what's kept names neither, nor the person.
//
// Such an operation answers NOT_FOUND, exactly as for a request that isn't there (T7), or STATE_CONFLICT to a
// branch that offered on it while it was admitted. So the count starts from the answer alone, and everything
// that could tell a real request from a guess is asked after the answer is sent (./after-reply.ts): counting
// adds nothing to the time it takes. What's asked is the policy and the predicate themselves (./authz/),
// never a copy of them: a person without the branch's `answer_requests`, a request closed or expired, and one
// the branch is admitted to count nothing.

import type { FastifyRequest } from "fastify";
import { keyedHash } from "./auth/tokens.ts";
import { admittedIntents } from "./authz/eligibility.ts";
import type { Deps } from "./deps.ts";
import { mayAnswer } from "./leads.ts";
import { dayOf, pgInstant } from "./time/instants.ts";

/** The id `name` names in the request's path, else in its body. */
function named(request: FastifyRequest, name: "branch_id" | "intent_id"): string | undefined {
  for (const part of [request.params, request.body]) {
    const value: unknown =
      part !== null && typeof part === "object" ? (part as Readonly<Record<string, unknown>>)[name] : undefined;
    if (typeof value === "string") return value;
  }
  return undefined;
}

/** The branch and the request a caller's request names, when it names both: what the predicate may refuse. */
export function leadNamed(
  request: FastifyRequest,
): { readonly branchId: string; readonly intentId: string } | undefined {
  const branchId = named(request, "branch_id");
  const intentId = named(request, "intent_id");
  return branchId === undefined || intentId === undefined ? undefined : { branchId, intentId };
}

/** Counts the attempt if the predicate refuses it: called after a NOT_FOUND or a conflict is sent. */
export async function countDenial(
  deps: Deps,
  request: FastifyRequest,
  lead: { readonly branchId: string; readonly intentId: string },
): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const who = await mayAnswer(deps, tx, request, lead.branchId, false);
    if ("refusal" in who) return;
    const at = pgInstant(who.now.epochMicroseconds);
    const [open] = await tx`
      SELECT 1 FROM app.intent i
      WHERE i.id = ${lead.intentId} AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) = 'active'`;
    if (open === undefined) return;
    if ((await admittedIntents(tx, lead.branchId, at, [lead.intentId])).length > 0) return;
    const day = dayOf(who.now.epochMicroseconds);
    const attempt = keyedHash(deps.auth.sessionKey, "eligibility-denial", day, lead.branchId, lead.intentId);
    await tx`
      INSERT INTO app.eligibility_denial (day, attempt) VALUES (${day}::date, ${attempt}) ON CONFLICT DO NOTHING`;
  });
}
