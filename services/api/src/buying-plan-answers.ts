// A shop's answer to a Plan d'achat (spec §7, §8, §13; P02, P07; T7, T24, T31, T54, T65; ADR-111, ADR-112; FQ185;
// docs/plans/stage-7-api.md sections 4 and 7): a row that says which Plan d'offre answers which Plan d'achat, and since
// when. It changes neither. Both ways of giving one ask the same here: a new offer, under its publication's locks
// (./branch-campaigns.ts), and one that runs already (./branch-buying-plans.ts). The database keeps what it can of it too
// (db/migrations/0122).

import type postgres from "postgres";
import { buyingPlanMatches } from "./authz/eligibility.ts";
import { outbox, type Refusing } from "./command.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** Takes the plan's lock, which a closure and every other answer wait for, and whoever joins (T24, ADR-112). */
export async function lockBuyingPlan(tx: Tx, id: string): Promise<void> {
  await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR NO KEY UPDATE`;
}

/** Whether an offer of the branch's, open or about to open, answers the plan already: an address gives one at a time. */
export async function answered(tx: Tx, branchId: string, id: string, now: ServerNow): Promise<boolean> {
  const own =
    await tx`SELECT 1 FROM app.buying_plan_answers(${id}, ${pgInstant(now.epochMicroseconds)}) a WHERE a.branch_id = ${branchId}`;
  return own.length > 0;
}

/**
 * Why the branch can't answer the plan with a new offer of its product `registrationId` (publishBranchCampaign), naming
 * `buying_plan_id`: NOT_FOUND for a plan that isn't there for it, or wants something else, whatever the reason (T7, T65);
 * STATE_CONFLICT once it answers it. Undefined when it can.
 */
export async function answerRefused(
  tx: Tx,
  branchId: string,
  { id, registrationId }: { readonly id: string; readonly registrationId: string },
  now: ServerNow,
): Promise<Refusing> {
  const facts = { param: "buying_plan_id" };
  const matches = await buyingPlanMatches(tx, branchId, id, pgInstant(now.epochMicroseconds));
  if (!matches.includes(registrationId)) return { refusal: "NOT_FOUND", facts };
  return (await answered(tx, branchId, id, now)) ? { refusal: "STATE_CONFLICT", facts } : undefined;
}

/** Writes that the offer answers the plan from now, whose locks are held, with its event. */
export async function answerWith(
  tx: Tx,
  given: { readonly id: string; readonly campaignId: string; readonly branchId: string; readonly personId: string },
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const { id, campaignId, branchId, personId } = given;
  await tx`
    INSERT INTO app.buying_plan_proposal (buying_plan_id, campaign_id, answered_by, answered_at)
    VALUES (${id}, ${campaignId}, ${personId}, ${pgInstant(now.epochMicroseconds)})`;
  await outbox(tx, {
    type: "buying_plan.answered",
    aggregateType: "buying_plan",
    aggregateId: id,
    // An answer changes nothing of the plan: it's still as it was published.
    aggregateVersion: 1,
    requestId,
    now,
    payload: { buying_plan_id: id, campaign_id: campaignId, branch_id: branchId },
  });
}
