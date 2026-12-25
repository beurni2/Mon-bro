// Espace Pro's Accueil (the contract's getBranchDashboard; M04; spec §18; T8, T13, T20, T65; FQ35;
// docs/plans/stage-2-reviews.md section 2): the active branch's counts, each only for a capability the
// caller holds there, absent otherwise (a count the caller can't act on is never sent as zero). All read in
// one transaction, at the clock of the read (T1). Counts only, naming no buyer, request or purchase.

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import type { Capability } from "./authz/capabilities.ts";
import { decide } from "./authz/decide.ts";
import { admittedIntents } from "./authz/eligibility.ts";
import { questionsWaiting } from "./branch-cases.ts";
import { packsAwaitingPrice } from "./branch-inquiries.ts";
import { pricesToConfirm } from "./branch-prices.ts";
import type { Deps } from "./deps.ts";
import { branchState, offerRows, requestOpen, standings } from "./offer-states.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { countBranchPickups } from "./purchases.ts";
import { lapsedUnits } from "./reservation-holds.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };

/**
 * The branch's counts (getBranchDashboard; M04), for any of its staff (`branch.read`; anyone else, and a
 * branch that isn't there, NOT_FOUND, T7), each for a capability the caller holds at the branch (T20):
 * - `confirm_pickups`: the purchases ready to hand over (M16's `ready` view: reserved, no case holding it,
 *   before its deadline) and those a case holds (its `on_hold` view);
 * - `adjust_stock`: the lines with uncovered units at the read, as M11 shows them (spec §9: what lapsed
 *   reservations hold covers first, ./stock.ts `listBranchStock`);
 * - `answer_requests`: the requests the eligibility predicate admits the branch to now (T65) on which it has
 *   sent no offer, and its offers that read `to_reconfirm` (T26);
 * - `confirm_prices`: the prices to confirm again (./branch-prices.ts `pricesToConfirm`), absent while none of
 *   the branch's prices can reach buyers; and the packs whose price a buyer waits for (./branch-inquiries.ts
 *   `packsAwaitingPrice`).
 * And Mon Bro's questions that wait for the shop, for whoever reads some of its cases (M19; `questionsWaiting`).
 */
export async function getBranchDashboard(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const branch = await branchFacts(tx, branchId);
    if (branch === null) {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : NOT_FOUND;
    }
    const who = await allowed(deps, tx, request, { action: "branch.read", branch }, false);
    if ("refusal" in who) return who;
    const holds = (capability: Capability) =>
      decide(who.person, { action: "branch.capability", branch, capability }, who.now).allowed;
    const at = pgInstant(who.now.epochMicroseconds);
    const counts: Record<string, number> = {};
    if (holds("confirm_pickups")) {
      const pickups = await countBranchPickups(tx, branchId, who.now);
      counts["pickups_due"] = pickups.ready;
      counts["on_hold"] = pickups.onHold;
    }
    if (holds("adjust_stock")) {
      const lapsed = lapsedUnits(
        tx,
        { branch: tx`s.branch_id`, variant: tx`s.variant_id`, condition: tx`s.condition` },
        at,
      );
      const [lines] = await tx<{ n: number }[]>`
        SELECT pg_catalog.count(*)::int4 AS n FROM app.branch_stock s
        WHERE s.branch_id = ${branchId} AND s.uncovered > ${lapsed}
      `;
      counts["stock_exceptions"] = lines?.n ?? 0;
    }
    if (holds("answer_requests")) {
      const admitted = (await admittedIntents(tx, branchId, at)).map((one) => one.intentId);
      const offered =
        admitted.length === 0
          ? []
          : await tx`
              SELECT DISTINCT intent_id FROM app.offer
              WHERE branch_id = ${branchId} AND intent_id = ANY (${admitted}::text[])
            `;
      counts["unanswered_leads"] = admitted.length - offered.length;
      // Only an offer stored sent, on terms older than the request's, can read `to_reconfirm`.
      const offers = await offerRows(
        tx,
        tx`o.branch_id = ${branchId} AND o.state = 'sent' AND ov.intent_revision < i.revision`,
        who.now,
      );
      const standing = await standings(
        tx,
        offers.filter((row) => requestOpen(row, who.now)),
      );
      counts["offers_to_reconfirm"] = offers.filter(
        (row) => branchState(row, who.now, standing.get(row.id)) === "to_reconfirm",
      ).length;
    }
    if (holds("confirm_prices")) {
      const expired = await pricesToConfirm(tx, branchId, who.now);
      if (expired !== null) counts["prices_to_confirm"] = expired;
      counts["price_inquiries"] = await packsAwaitingPrice(tx, branchId, who.now);
    }
    const questions = await questionsWaiting(tx, who.person, branch, who.now);
    if (questions !== null) counts["case_questions"] = questions;
    return {
      value: {
        branch: await readBranchRef(tx, branchId),
        ...counts,
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "BranchDashboard", answer.value);
}
