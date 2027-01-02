// Studio's overview (the contract's getStudioOverview; S01; spec §19, §32): the operator's own name and
// roles, the market's shape, the queues and the API's environment (so Studio can say paid joins are
// simulated on `dev`, T44), for a Studio session holding a role the operation names. The branches
// count those in an open zone (slice 4); the verifications queue counts those waiting for Studio's
// decision (slice 5v), and the branch checks queue the addresses added since that wait for theirs (FQ146); the
// catalog proposals queue counts the missing products waiting for S02's decision, shops' proposals (slice 6) and
// buyers' suggestions (slice 2d); the support cases queue counts the cases not resolved (S04, slice 8); the
// reported requests (S05, one per request), reviews and thread messages count those Studio hasn't decided (none is
// decided before slice 8's part 3). An operator gets only the queues their roles may list: another's count is left
// out, never given as 0 (T6, T9; docs/plans/stage-2-overview-queues.md). From Stage 2A, the month's AI spending line
// once it crossed 50 %, for admin and finance alone (FQ98; ./studio-ai.ts `spendingLine`). From Stage 4, « Finances »
// for the same two (./studio-payments.ts `financeWork`), once the environment has a payment partner: with the count of
// the cases about money for whoever reads no other, since « Dossiers » counts them all for the others. And for
// administrators alone, since when something Mon Bro does by itself has been late (./late-work.ts).

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { lateSince } from "./late-work.ts";
import { priceDropsToLookAt } from "./price-drops.ts";
import { send } from "./respond.ts";
import { shopAppeals } from "./side-state.ts";
import { spendingLine } from "./studio-ai.ts";
import { financeWork } from "./studio-payments.ts";
import { readsEveryCase } from "./studio-support.ts";
import { contractInstant } from "./time/instants.ts";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];

export async function getStudioOverview(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const actor = request.authenticated?.actor ?? GUEST;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const decided = (operation: string) => decide(actor, { action: "studio.call", roles: rolesOf(operation) }, now);
    const decision = decided("getStudioOverview");
    if (!decision.allowed) return { refusal: decision.refusal };
    const [counts] = await tx<
      {
        active: number;
        inactive: number;
        branches: number;
        verifications: number;
        branch_checks: number;
        proposals: number;
        cases: number;
        intent_reports: number;
        review_reports: number;
        message_reports: number;
        details_reports: number;
        buying_plan_reports: number;
      }[]
    >`
      SELECT count(*) FILTER (WHERE active)::int AS active, count(*) FILTER (WHERE NOT active)::int AS inactive,
             (SELECT count(*)::int FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
              JOIN app.locality l ON l.id = z.locality_id WHERE z.active AND l.active) AS branches,
             (SELECT count(*)::int FROM app.verification WHERE status = 'submitted') AS verifications,
             (SELECT count(*)::int FROM app.branch_check WHERE state = 'submitted') AS branch_checks,
             (SELECT count(*)::int FROM app.catalog_proposal WHERE status = 'submitted')
               + (SELECT count(*)::int FROM app.catalog_suggestion WHERE status = 'submitted') AS proposals,
             (SELECT count(*)::int FROM app.support_case c WHERE c.state <> 'resolved' OR ${shopAppeals(tx)}) AS cases,
             (SELECT count(DISTINCT intent_id)::int FROM app.intent_report WHERE decision_id IS NULL) AS intent_reports,
             (SELECT count(*)::int FROM app.review_report WHERE decided_at IS NULL) AS review_reports,
             (SELECT count(*)::int FROM app.thread_message_report WHERE decided_at IS NULL) AS message_reports,
             (SELECT count(*)::int FROM app.product_details_report WHERE decided_at IS NULL) AS details_reports,
             (SELECT count(DISTINCT buying_plan_id)::int FROM app.buying_plan_report WHERE decision_id IS NULL)
               AS buying_plan_reports
      FROM app.locality
    `;
    const [viewer] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${actor.kind === "studio" ? actor.userId : null}`;
    const everyCase = readsEveryCase(request, now);
    return {
      viewerName: viewer?.display_name ?? undefined,
      counts: { active: counts?.active ?? 0, inactive: counts?.inactive ?? 0 },
      branches: counts?.branches ?? 0,
      // Each queue with the operation that lists it, whose roles alone may know its count (T6).
      queues: (
        [
          ["catalog_proposals", "listStudioCatalogSubmissions", counts?.proposals],
          ["verifications", "listStudioShops", counts?.verifications],
          ["branch_checks", "listStudioBranchChecks", counts?.branch_checks],
          ["support_cases", "listStudioSupportCases", counts?.cases],
          ["intent_reports", "listStudioIntentReports", counts?.intent_reports],
          ["review_reports", "listStudioReviewReports", counts?.review_reports],
          ["message_reports", "listStudioMessageReports", counts?.message_reports],
        ] as const
      ).flatMap(([queue, list, open]) =>
        // Finance lists the cases about money alone, so its count is « Finances »'s own (`financeWork`).
        decided(list).allowed && (queue !== "support_cases" || everyCase) ? [{ queue, open: open ?? 0 }] : [],
      ),
      aiSpending: await spendingLine(tx, actor, now),
      // Beside the queues, for who lists them.
      detailsReports: decided("listStudioDetailsReports").allowed ? (counts?.details_reports ?? 0) : undefined,
      planReports: decided("listStudioBuyingPlanReports").allowed ? (counts?.buying_plan_reports ?? 0) : undefined,
      priceDrops: decided("listStudioPriceDrops").allowed ? await priceDropsToLookAt(tx, now) : undefined,
      finance: decided("listStudioPaymentsToCheck").allowed ? await financeWork(tx, deps, now, !everyCase) : undefined,
      lateSince: decided("getStudioServiceHealth").allowed ? await lateSince(tx, now) : undefined,
      now,
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioOverview", {
    viewer_display_name: answer.viewerName,
    viewer_roles: actor.kind === "studio" ? [...actor.roles] : [],
    localities: answer.counts,
    active_branches: answer.branches,
    queues: answer.queues,
    environment: deps.environment,
    details_reports: answer.detailsReports,
    buying_plan_reports: answer.planReports,
    price_drops: answer.priceDrops,
    ai_spending: answer.aiSpending,
    finance: answer.finance,
    late_since: answer.lateSince === undefined ? undefined : contractInstant(answer.lateSince),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
