// Who may read a Plan d'achat (spec §7, §8; T6, T7, T12, T16; docs/plans/stage-7-api.md section 3). Everyone, from its
// publication, for good: its id is random, and there's no draft. One Mon Bro removed is there for those who are in it
// alone; to anyone else it isn't there, exactly as one that never was. What a shop may read of a demand is the
// eligibility predicate's (./eligibility.ts; T65), and a plan's page says nothing of it.

import type postgres from "postgres";

type Tx = postgres.TransactionSql;
type Column = postgres.PendingQuery<postgres.Row[]>;

/** Whether everyone may read a plan in `state` (a column), as SQL. */
export const buyingPlanPublic = (tx: Tx, state: Column) => tx`(${state} <> 'removed')`;

/** Whether the account `userId` may read the plan `id`, in `state` (columns): as everyone, or because they're in it. */
export const buyingPlanSeenBy = (tx: Tx, plan: { readonly id: Column; readonly state: Column }, userId: string) => tx`(
  ${buyingPlanPublic(tx, plan.state)}
  OR EXISTS (SELECT 1 FROM app.buying_plan_member mine
             WHERE mine.buying_plan_id = ${plan.id} AND mine.user_id = ${userId} AND mine.left_at IS NULL))`;
