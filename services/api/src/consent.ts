// The shop's consent to register its proposed product on approval (cat §6.2; FQ54, FQ79; CAT-04;
// docs/plans/stage-2-submissions.md section 5): what an approval or a match does at the shop's branch,
// for Studio's decisions (./submissions.ts `decideCatalogSubmission`, and Stage 1's
// `decideCatalogProposal` in ./studio-catalog.ts, whose accept counts as described). Both lock the
// proposal first (ADR-053), share the variant next, and hold the consent giver's grants last, before the
// clock is sampled (./grants.ts), so a revocation under way is waited for, then seen (T1).

import type postgres from "postgres";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { namedEntries, registrable, registrationChanged } from "./branch-products.ts";
import type { RegistrationOutcome } from "./catalog.ts";
import { audit } from "./command.ts";
import { grantsOf } from "./grants.ts";
import { newId } from "./ids.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import type { Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

export interface Locked {
  readonly status: string;
  readonly version: number;
  readonly merchant_id: string;
  readonly branch_id: string;
  readonly proposer_id: string;
  readonly category_id: string;
  readonly condition: Condition;
  readonly consented: boolean;
}

/** The proposal, locked for its move (the first lock, ADR-053), or undefined when there's none. */
export async function lockProposal(tx: postgres.TransactionSql, proposalId: string): Promise<Locked | undefined> {
  const [row] = await tx<Locked[]>`
    SELECT status, version, merchant_id, branch_id, proposer_id, category_id, condition,
           consented_at IS NOT NULL AS consented
    FROM app.catalog_proposal WHERE id = ${proposalId} FOR UPDATE
  `;
  return row;
}

/**
 * What an approval or a match does at the shop's branch (cat §6.2; FQ54, FQ79; CAT-04), judged after the
 * caller's locks (the proposal, the variant shared, the giver's grants held before `now` was sampled):
 * the first term that fails, in order: no consent given; Studio didn't find it the product described;
 * the variant (a published variant, active, not archived: the caller checked) doesn't allow the
 * proposal's condition in its latest published version; the giver's grants no longer pass `decide`'s
 * `catalog.register` at the branch (a branch has no archived state, and a suspension blocks nothing
 * here: eligibility judges demand). Then the registration, active and confirmed now (a registration is
 * made confirmed at its own time, db/migrations/0018), or the one already there in that condition (active
 * or paused: Mes produits changes it), never a second (T59).
 */
export async function consentRegistration(
  tx: postgres.TransactionSql,
  proposal: Locked,
  decision: {
    readonly variantId: string;
    readonly asDescribed: boolean;
    readonly operatorId: string;
    readonly requestId: string;
    readonly now: ServerNow;
  },
): Promise<{ readonly outcome: RegistrationOutcome; readonly branchProductId: string | null }> {
  const refused = (outcome: RegistrationOutcome) => ({ outcome, branchProductId: null });
  if (!proposal.consented) return refused("no_consent");
  if (!decision.asDescribed) return refused("not_as_described");
  const named = (await namedEntries(tx, [decision.variantId])).get(decision.variantId);
  if (!registrable(named, proposal.condition)) return refused("condition_not_allowed");
  const giver: Person = {
    kind: "person",
    userId: proposal.proposer_id,
    grants: await grantsOf(tx, proposal.proposer_id, decision.now),
  };
  const branch = { id: proposal.branch_id, merchantId: proposal.merchant_id };
  if (!decide(giver, { action: "catalog.register", branch }, decision.now).allowed) return refused("not_authorized");
  const at = pgInstant(decision.now.epochMicroseconds);
  const id = newId("bpr");
  // The insert, or the registration in the way, shared so no batch removes it before the decision names
  // it (0020 refuses a removed one; the registration is the last lock, ADR-053). A batch removing it
  // meanwhile (it holds the variant shared too) is waited for; the row then no longer matches, and the
  // insert is tried again, and finds room.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const inserted = await tx<{ id: string }[]>`
      INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                      registered_at, updated_at, version)
      VALUES (${id}, ${proposal.branch_id}, ${decision.variantId}, ${proposal.condition}, 'active', 'unknown', ${at},
              ${at}, ${at}, 1)
      ON CONFLICT (branch_id, variant_id, condition) WHERE state <> 'removed' DO NOTHING
      RETURNING id
    `;
    if (inserted.length > 0) {
      await audit(tx, {
        actorId: decision.operatorId,
        action: "branch_product.register",
        targetType: "branch_product",
        targetId: id,
        reason: null,
        requestId: decision.requestId,
        now: decision.now,
      });
      await registrationChanged(
        tx,
        {
          id,
          branch_id: proposal.branch_id,
          variant_id: decision.variantId,
          condition: proposal.condition,
          state: "active",
          availability: "unknown",
          version: 1,
        },
        { requestId: decision.requestId, now: decision.now, made: true },
      );
      // A registration made active tells the branch of the open requests it is newly admitted to (T46).
      await dispatchNewlyAdmitted(tx, {
        branchIds: [proposal.branch_id],
        requestId: decision.requestId,
        now: decision.now,
      });
      return { outcome: "registered", branchProductId: id };
    }
    const [held] = await tx<{ id: string }[]>`
      SELECT id FROM app.branch_product
      WHERE branch_id = ${proposal.branch_id} AND variant_id = ${decision.variantId}
        AND condition = ${proposal.condition} AND state <> 'removed'
      FOR SHARE
    `;
    if (held !== undefined) return { outcome: "registered", branchProductId: held.id };
  }
  throw new Error("submissions: a registration in the way kept going missing");
}
