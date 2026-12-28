// Who bears a payment the partner took back, once what the sale still held covered what it could (the contract's
// StudioCaseMoney.correction_options and corrections; spec §12, §16, §17; S07, M19; F10, F14; T1, T9, T24, T34, T38 to T43;
// FQ127, FQ128; ADR-057, ADR-077; docs/plans/stage-4-corrections.md section 5): its shop, out of its share while the
// partner holds it, else as a debt, and never for more than it had; or nobody, and it's lost. One person proposes it on the
// case the server opened (./money-recovery.ts), with the words its shop will read, and another approves exactly that
// (./money/correction-records.ts). ./studio-corrections.ts serves both.
//
// What the shop couldn't bear stays on the case, for another correction. What it then owes is followed as after a dispute's
// decision, in a case of its own, until the partner says that it's back.

import { posting } from "@monbro/domain/money";
import type postgres from "postgres";
import type { Actor } from "./authz/actor.ts";
import { openDebtCase } from "./money-recovery.ts";
import {
  correctionsOf,
  decided,
  keepProposed,
  mayPropose,
  NOTHING_TO_CORRECT,
  optionsOf,
  outdate,
  proposalOf,
  standing,
  type Correcting,
  type CorrectionKind,
  type Effect,
  type HeldCorrection,
  type Offer,
  type Proposal,
  type Said,
} from "./money/correction-records.ts";
import { lockSubject } from "./money/difference-subjects.ts";
import { heldOf, post } from "./money/journal.ts";
import { coversMore } from "./money/own-funds.ts";
import { bornByShare } from "./money/payment-word.ts";
import type { Partner } from "./money/payments.ts";
import { unsurePayout } from "./money/payouts.ts";
import { reasonsOf, saleMoney, withReason } from "./money/shares.ts";
import { keptOf, makeDebt } from "./money/shop-debts.ts";
import { branchOf } from "./reservations.ts";
import { decideSide, sideOf, writeToSide } from "./shop-side.ts";
import { addEvent, bumpCase, bumpFollowing } from "./support-cases.ts";
import type { Clock, ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** Those a case has. */
export type CaseCorrectionKind = Extract<CorrectionKind, "shop_bears" | "loss">;

/** The payment taken back that a case is about, while it goes on. */
interface TakenBack extends Partner {
  readonly debit_id: string;
  readonly payment: { readonly id: string; readonly reference: string };
  /** The sale that debit paid for; none for a second debit, or one nobody asked for: no shop had anything of it. */
  readonly sale: ({ readonly id: string; readonly reference: string } & Parameters<typeof branchOf>[0]) | null;
  /** Whether a statement of the partner's has it taken back, or two people settled that it was. */
  readonly on_statement: boolean;
  readonly settled: boolean;
  /** Whether a difference about that payment is open, or the partner is asked about it again: its word comes first. */
  readonly unsure: boolean;
  /** A refund of it still owed: it may give its buyer some of that money again, or none, and then it covers a part. */
  readonly refund: { readonly id: string; readonly reference: string } | null;
  readonly proposal: Proposal | null;
}
async function takenBack(tx: Tx, caseId: string): Promise<TakenBack | undefined> {
  const [row] = await tx<TakenBack[]>`
    SELECT d.provider, d.environment, d.simulated, p.debit_id, json_build_object('id', p.id, 'reference', p.reference) AS payment,
           (SELECT json_build_object('id', o.id, 'reference', o.reference, 'branch_id', b.id, 'merchant_id', b.merchant_id,
                                     'branch_name', o.branch_name, 'zone_id', o.zone_id, 'zone_name', o.zone_name)
            FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.paid_by = p.debit_id) AS sale,
           EXISTS (SELECT 1 FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
                   WHERE l.kind = 'reversal' AND l.provider_reference = d.provider_reference AND s.compared_at IS NOT NULL
                     AND s.provider = d.provider AND s.environment = d.environment) AS on_statement,
           EXISTS (SELECT 1 FROM app.difference f JOIN app.correction k ON k.difference_id = f.id AND k.state = 'approved'
                   WHERE f.payment_id = p.id AND f.movement = 'taken_back' AND k.kind = 'keep_ours') AS settled,
           EXISTS (SELECT 1 FROM app.payment a WHERE a.id = coalesce(p.repeats, p.id) AND a.ask_since IS NOT NULL)
             OR EXISTS (SELECT 1 FROM app.difference f WHERE f.payment_id = p.id AND f.settled_at IS NULL) AS unsure,
           (SELECT json_build_object('id', r.id, 'reference', r.reference) FROM app.refund r
            WHERE r.debit_id = p.debit_id AND r.state IN ('due', 'submitted', 'exception')
            ORDER BY r.owed_since, r.id COLLATE "C" LIMIT 1) AS refund,
           ${proposalOf(tx, { case: caseId })} AS proposal
    FROM app.support_case its JOIN app.payment p ON p.id = its.payment_id JOIN app.debit d ON d.id = p.debit_id
    WHERE its.id = ${caseId} AND its.kind = 'money_recovery' AND its.debt_id IS NULL AND its.state <> 'resolved'
  `;
  return row;
}

/**
 * What two people may do about the payment taken back that a case is about. Nothing on any other case, nor before the
 * statement of its day has it, since a message can still be taken back. While something else comes first, what was
 * proposed stands, as long as it would still do the same.
 */
export async function correctingCase(tx: Tx, caseId: string, now: ServerNow): Promise<Correcting> {
  const its = await takenBack(tx, caseId);
  if (its === undefined) return NOTHING_TO_CORRECT;
  const held = await heldOf(tx, its.debit_id);
  const left = held.reversals_to_allocate ?? 0;
  if (left === 0) return NOTHING_TO_CORRECT;
  if (!(its.on_statement || its.settled)) return { ...NOTHING_TO_CORRECT, waitsFor: itsOwnWord(its) };
  const waitsFor = itsOwnWord(its) ?? (await comesFirst(tx, its));
  // What's still its buyer's covers what was taken back first, so nobody knows yet what's left to bear.
  const { unexplained_funds: nobodys = 0, customer_funds_pending: pending = 0, buyer_refund_payable: owed = 0 } = held;
  if (Math.max(nobodys, 0) + pending + owed > 0) return { ...NOTHING_TO_CORRECT, waitsFor };
  const share = (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0);
  const kept = its.sale === null ? 0 : await keptOf(tx, its.debit_id);
  const offers: Offer[] = [];
  if (share > 0 || kept > (held.merchant_receivable ?? 0)) {
    const lines = posting(held, { kind: "taken_back_borne_by_shop", kept });
    const owes = lines.find(({ account }) => account === "merchant_receivable")?.amount ?? 0;
    const bears = lines.reduce((sum, { side, amount }) => (side === "debit" ? sum + amount : sum), 0);
    offers.push(
      offer("shop_bears", left, { shop_loses_xof: bears - owes, shop_owes_xof: owes, left_xof: left - bears }),
    );
  }
  const frees = share === 0 || its.sale === null ? [] : [await freed(tx, its, its.sale, share, left, now)];
  offers.push(offer("loss", left, { lost_xof: left, frees }));
  return { offers, waitsFor, proposed: standing(its.proposal, offers) };
}

/** The payment itself, while its own last word may still be that it stands. */
const itsOwnWord = ({ unsure, payment }: TakenBack): Correcting["waitsFor"] =>
  unsure ? { kind: "payment", ...payment } : null;

/**
 * Whose the money is, and where, is certain first: a refund still owed; then a payout with its shop's share, as long as
 * it's in doubt whether it was made (ADR-077; S12).
 */
async function comesFirst(tx: Tx, { sale, refund }: TakenBack): Promise<Correcting["waitsFor"]> {
  if (refund !== null) return { kind: "refund", ...refund };
  if (sale === null) return null;
  const payout = await unsurePayout(tx, sale.id);
  return payout === null ? null : { kind: "payout", ...payout };
}

const offer = (kind: CaseCorrectionKind, amount: number, effect: Partial<Effect>): Offer => ({
  kind,
  effect: {
    amount_xof: amount,
    refund_xof: 0,
    shop_loses_xof: 0,
    shop_owes_xof: 0,
    lost_xof: 0,
    left_xof: 0,
    frees: [],
    ...effect,
  },
  needs_proof: false,
});

/**
 * The sale whose share its shop keeps, with what still holds it once that payment doesn't: its money left the partner, so
 * it waits until Mon Bro has put enough there for the `lost` it then bears too (FQ149).
 */
async function freed(
  tx: Tx,
  partner: Partner,
  sale: NonNullable<TakenBack["sale"]>,
  share: number,
  lost: number,
  now: ServerNow,
): Promise<Effect["frees"][number]> {
  const { own_holds: own, shop_holds: shops } = await saleMoney(tx, sale.id, now);
  const others = reasonsOf([...own, ...shops]).filter((reason) => reason !== "payment_reversed");
  return {
    sale_id: sale.id,
    reference: sale.reference,
    branch: branchOf(sale),
    share_xof: share,
    still_held_by: (await coversMore(tx, partner, lost)) ? others : withReason(others, "loss_to_cover"),
  };
}

/** What `viewer` reads of it on the case's money (the contract's StudioCaseMoney): the options, and every one proposed. */
export async function caseCorrections(
  tx: Tx,
  caseId: string,
  viewer: Actor,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const may = await correctingCase(tx, caseId, now);
  const { options, waits } = optionsOf(may);
  return {
    correction_options: options,
    ...waits,
    corrections: await correctionsOf(tx, { case: caseId }, may, viewer, now),
  };
}

/** Whether what its shop didn't bear is lost: a second correction of the case said so. */
export async function restIsLost(tx: Tx, caseId: string): Promise<boolean> {
  const [lost] = await tx`
    SELECT 1 FROM app.correction WHERE case_id = ${caseId} AND kind = 'loss' AND state = 'approved'
  `;
  return lost !== undefined;
}

/** Those of these cases about which one that still does what was shown waits for another person. */
export async function casesCorrectionWaits(
  tx: Tx,
  caseIds: readonly string[],
  now: ServerNow,
): Promise<readonly string[]> {
  const asked = await tx<{ id: string }[]>`
    SELECT case_id AS id FROM app.correction WHERE case_id = ANY (${[...caseIds]}) AND state = 'proposed'
  `;
  const waiting: string[] = [];
  for (const { id } of asked) if ((await correctingCase(tx, id, now)).proposed !== null) waiting.push(id);
  return waiting;
}

/**
 * Locks what decides about the payment a case is about, as the partner's own words do, after the case and its order
 * (ADR-077). A case about none has nothing more to lock.
 */
export async function lockTakenBack(tx: Tx, clock: Clock, caseId: string): Promise<void> {
  const [of] = await tx<(Partner & { id: string; asked: boolean })[]>`
    SELECT p.provider, p.environment, p.simulated, coalesce(p.repeats, p.id) AS id, p.order_id IS NOT NULL AS asked
    FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id WHERE c.id = ${caseId}
  `;
  if (of !== undefined) await lockSubject(tx, clock, of, { kind: "payment", id: of.id, asked: of.asked });
}

/**
 * Proposes who bears it, as `now` offers it: false when it doesn't, or while another waits. The case and what it's about
 * are locked, and the clock read after (T1). It moves nothing, and its shop reads nothing of it.
 */
export async function proposeForCase(
  tx: Tx,
  caseId: string,
  kind: CaseCorrectionKind,
  by: Said & { readonly shopMessage: string },
  now: ServerNow,
): Promise<boolean> {
  const chosen = mayPropose(await correctingCase(tx, caseId, now), kind);
  if (chosen === null) return false;
  // One that no longer holds ends first.
  await outdate(tx, { case: caseId }, now);
  await keepProposed(tx, { case: caseId }, chosen, by, now);
  return true;
}

/** Refuses one: nothing moves, and another may be proposed. */
export async function refuseForCase(
  tx: Tx,
  caseId: string,
  its: HeldCorrection,
  by: Said,
  now: ServerNow,
): Promise<void> {
  await decided(tx, its, "refused", by, now);
  await bumpCase(tx, caseId, now);
}

/**
 * Applies one that a second person approved, exactly as it was shown (T40, T43): its entry is posted, once; the case says
 * who bears the payment, and its shop reads it; what it then owes has a case of its own. The case ends, unless some is
 * left to bear.
 */
export async function approveForCase(
  tx: Tx,
  caseId: string,
  its: HeldCorrection,
  by: Said,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const about = await takenBack(tx, caseId);
  if (about === undefined || its.shop_message === null) throw new Error("case-corrections: a case without its payment");
  const { debit_id: debitId, on_statement: stated } = about;
  const { shop_loses_xof: loses, shop_owes_xof: owes, left_xof: left } = its.effect;
  const bears = its.kind === "shop_bears";
  const event = bears
    ? ({ kind: "taken_back_borne_by_shop", kept: await keptOf(tx, debitId) } as const)
    : ({ kind: "taken_back_lost" } as const);
  await post(tx, debitId, event, { id: its.id, happenedAt: now.epochMicroseconds }, now);
  await decided(tx, its, "approved", by, now, stated);

  const { operatorId } = by;
  const words = { message: its.shop_message, operatorId, requestId };
  const side = await sideOf(tx, caseId);
  // Its shop already read that it bears what it could: what becomes of the rest is said beside that.
  const said = side?.outcome === "loss_to_shop" ? side.outcome : bears ? "loss_to_shop" : "loss_not_to_shop";
  const again = side !== undefined && side.outcome !== null;
  if (again) {
    await writeToSide(tx, side, { text: its.shop_message, question: false, operatorId, requestId }, now);
    // Read, and moved, in the case of what the shop owes as well.
    await bumpFollowing(tx, caseId, now);
  } else if (side !== undefined) await decideSide(tx, side, { outcome: said, notPaidXof: loses }, words, now);
  if (left > 0) await bumpCase(tx, caseId, now, tx`decision = ${said}`);
  else {
    await addEvent(tx, caseId, { kind: "resolved", text: its.shop_message, photos: 0, operatorId }, now);
    await bumpCase(
      tx,
      caseId,
      now,
      tx`state = 'resolved', outcome = 'closed', decision = ${said}, resolution_message = ${its.shop_message},
         resolution_reason = ${its.reference}, resolved_by = ${operatorId},
         resolved_at = ${pgInstant(now.epochMicroseconds)}`,
    );
  }
  if (owes > 0) await openDebtCase(tx, await makeDebt(tx, { debitId, owedXof: owes, caseId }, now), now);
  await bornByShare(tx, debitId, now);
}
