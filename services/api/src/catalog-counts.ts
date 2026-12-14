// How many branches registered each catalog entry, for the buyer choosing what to ask for (the
// contract's countCatalogRegistrations; B05, B07; ai §7.3; cat §8.1; T7, T65, T73;
// docs/plans/stage-2-registrations.md section 6). A read of the caller's own: their Mes zones (zones
// they chose that are no longer active count nothing, as the predicate reads them) and the active zones
// a request would add. The counts are the eligibility predicate's own, through its one caller
// (./authz/eligibility.ts `registrationCounts`): no term is re-implemented here (T6). They name no
// branch, price, stock or quote (T73), and an id that names no published entry counts zero (T7). Each
// account may read them only so often (./read-limits.ts, `catalog_counts`), so one account can't poll a
// zone's counts: the read takes its turn first, in a short transaction of its own, before anything it
// asks is looked up; the counts follow in a second one, so one account's reads at once wait only on each
// other's turns, never on each other's counts, and hold the pool no longer than they would unlimited.

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import { registrationCounts } from "./authz/eligibility.ts";
import type { Deps } from "./deps.ts";
import { ownAccount } from "./me.ts";
import { takeRead } from "./read-limits.ts";
import { send } from "./respond.ts";
import { contractInstant } from "./time/instants.ts";

export async function countCatalogRegistrations(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { entry_ids: string[]; extra_zone_ids?: string[] };
  const turn = await deps.sql.begin(async (tx) => {
    const own = await ownAccount(deps, tx, request);
    if ("refusal" in own) return own;
    const read = await takeRead(deps, tx, own.userId, "catalog_counts");
    return "refusal" in read ? read : { userId: own.userId };
  });
  if ("refusal" in turn) return problem(reply, turn.refusal, "facts" in turn ? turn.facts : undefined);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const extras = body.extra_zone_ids ?? [];
    if (extras.length > 0) {
      // An added zone must be open now, its locality too (spec §28's extra zones; the contract's
      // ZONE_NOT_ACTIVE): one that isn't, or isn't there, answers the same.
      const open = await tx<{ id: string }[]>`
        SELECT z.id FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
        WHERE z.id = ANY (${extras}::text[]) AND z.active AND l.active`;
      if (open.length !== extras.length) return { notActive: true as const };
    }
    const mine = await tx<{ zone_id: string }[]>`SELECT zone_id FROM app.buyer_zone WHERE user_id = ${turn.userId}`;
    const zones = [...new Set([...mine.map((row) => row.zone_id), ...extras])];
    const counts = await registrationCounts(tx, body.entry_ids, zones);
    return { counts, now };
  });
  if ("notActive" in answer) return problem(reply, "ZONE_NOT_ACTIVE", { param: "extra_zone_ids" });
  return send(reply, 200, "self", "CatalogCounts", {
    items: answer.counts.map((count) => ({ entry_id: count.entryId, registrations: count.registrations })),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
