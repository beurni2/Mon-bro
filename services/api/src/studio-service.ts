// Réglages, Technique, Service (the contract's getStudioServiceHealth; spec §33; T1, T6, T9, T13): what Mon Bro should
// have done by itself and hasn't (./late-work.ts), by what a buyer or a shop misses. For administrators alone. Counts
// and times, never a name, an id or an error's words, so it leaves no line in the trail, as the overview doesn't.

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { lateWork } from "./late-work.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant } from "./time/instants.ts";

export async function getStudioServiceHealth(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioServiceHealth", now);
    return "refusal" in operator ? operator : { late: await lateWork(tx, now), now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioServiceHealth", {
    late: answer.late.map(({ work, waiting, since }) => ({ work, waiting, since: contractInstant(since) })),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
