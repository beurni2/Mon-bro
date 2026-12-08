// Studio's overview (the contract's getStudioOverview; S01; spec §19, §32): the operator's roles,
// the market's shape, the queues and the API's environment (so Studio can say paid joins are
// simulated on `dev`, T44), for a Studio session holding a role the operation names. Until Stage 1's
// slices add them, no branch, proposal or verification exists, so those counts are zero.

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import { contractInstant } from "./time/instants.ts";

const ROLES = OPERATIONS.find((op) => op.id === "getStudioOverview")?.studioRoles ?? [];

export async function getStudioOverview(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const actor = request.authenticated?.actor ?? GUEST;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const decision = decide(actor, { action: "studio.call", roles: ROLES }, now);
    if (!decision.allowed) return { refusal: decision.refusal };
    const [counts] = await tx<{ active: number; inactive: number }[]>`
      SELECT count(*) FILTER (WHERE active)::int AS active, count(*) FILTER (WHERE NOT active)::int AS inactive
      FROM app.locality
    `;
    return { counts: counts ?? { active: 0, inactive: 0 }, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioOverview", {
    viewer_roles: actor.kind === "studio" ? [...actor.roles] : [],
    localities: answer.counts,
    active_branches: 0,
    queues: [
      { queue: "catalog_proposals", open: 0 },
      { queue: "verifications", open: 0 },
    ],
    environment: deps.environment,
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
