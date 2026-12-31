// A shop's side of a case (the contract's BranchCase, and StudioCaseShop's half of it; spec §17, §19; M19, S07; T9, T14,
// T20, T42; FQ128; docs/plans/stage-4-disputes.md): its own record, apart from its buyer's, so nothing a customer wrote
// can reach a shop from here, and nothing a shop answered its customer. ./branch-cases.ts serves it to the shop;
// ./studio-support.ts and ./studio-cases.ts write to it for Mon Bro.
//
// The support case's lock, first of all (ADR-057), decides for both: this row changes only behind it.

import type postgres from "postgres";
import { versionNumbered, type VersionJson } from "./catalog-entries.ts";
import { outbox } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { drawReference, REFERENCE_DRAWS } from "./intents.ts";
import { leftWith, payoutStateAt, type PayoutState } from "./money/payouts.ts";
import { instantOf, us, type Sql } from "./money/reads.ts";
import { heldForShop } from "./money/shares.ts";
import { branchDebt, debtColumns, type OwedRow } from "./money/shop-debts.ts";
import { readBranchRef } from "./reservations.ts";
import { sideHolds, sideOwes, sideWaits } from "./side-state.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The contract's BranchCaseKind. */
export type SideKind = "dispute" | "sale" | "payout" | "restriction" | "payment_taken_back" | "not_collected";
export type SideState = "open" | "in_review" | "resolved" | "appealed";
/** How it ended: what was decided about the shop's money (FQ128), or `closed` for one that decided nothing about it. */
export type SideOutcome = "closed" | CaseDecision | Bearer;
type StepKind =
  "opened" | "taken" | "question" | "message" | "answer" | "decided" | "reopened" | "appealed" | "appeal_answered";

/** The two ends of a case about a problem with a shop (FQ128); the second alone, for a purchase nobody collected (T43). */
export type CaseDecision = "supplied_as_agreed" | "given_back";
/** Those of a payment the partner took back, once two people settled who bears it (FQ127; ./case-corrections.ts). */
export type Bearer = "loss_to_shop" | "loss_not_to_shop";

/** What a buyer may report about the shop: a case about one of these has its side, and holds its money (T42). */
export const SHOP_PROBLEMS = ["not_supplied", "asked_more", "defective", "different"] as const;
export type ShopProblem = (typeof SHOP_PROBLEMS)[number];
export const aboutShop = (problem: string | null): problem is ShopProblem =>
  problem !== null && (SHOP_PROBLEMS as readonly string[]).includes(problem);

/** How long a shop has to answer a question (FQ128). */
const ANSWER_MS = 48 * 3_600_000;

/** The next step's place in a case: one count for both sides, so Studio reads them in the order they happened. */
export const nextStep = (tx: Tx, caseId: string) => tx`(
  SELECT 1 + coalesce(max(step.position), 0) FROM (
    SELECT position FROM app.support_case_event WHERE case_id = ${caseId}
    UNION ALL
    SELECT e.position FROM app.branch_case_event e JOIN app.branch_case b ON b.id = e.branch_case_id
    WHERE b.case_id = ${caseId}
  ) step)`;

// ---- What's written.

/** A side as its case's lock found it. */
export interface HeldSide {
  readonly id: string;
  readonly caseId: string;
  readonly merchantId: string;
  /** The sale it's about; none for a payout or a restriction. */
  readonly orderId: string | null;
  readonly state: SideState;
  readonly askedAt: bigint | null;
  readonly answeredAt: bigint | null;
  /** What was decided last: kept while a case found supplied as agreed is looked at again. */
  readonly outcome: SideOutcome | null;
  readonly decidedAt: bigint | null;
  /** Whether its shop still owes what it had been paid for that sale: its case then goes on, decided as it is (FQ128). */
  readonly owes: boolean;
  readonly version: number;
}

/**
 * The case whose shop's side Studio reads, and writes to, in `caseId`: its own; or, in the one that follows what a shop
 * owes, the case that was decided, since that shop reads one case alone (docs/plans/stage-4-paid-decisions.md section 5).
 */
export async function sideCaseOf(tx: Tx, caseId: string): Promise<string> {
  const [decided] = await tx<{ id: string }[]>`
    SELECT s.decided_case_id AS id FROM app.support_case c JOIN app.shop_debt s ON s.id = c.debt_id WHERE c.id = ${caseId}
  `;
  return decided?.id ?? caseId;
}

/** The shop's side of a case whose lock is held, or none. */
export async function sideOf(tx: Tx, caseId: string): Promise<HeldSide | undefined> {
  const [row] = await tx<
    {
      id: string;
      merchant_id: string;
      order_id: string | null;
      state: SideState;
      asked_us: string | null;
      answered_us: string | null;
      outcome: SideOutcome | null;
      decided_us: string | null;
      owes: boolean;
      version: number;
    }[]
  >`
    SELECT id, merchant_id, order_id, state, ${us(tx, tx`asked_at`)} AS asked_us, ${us(tx, tx`answered_at`)} AS answered_us,
           outcome, ${us(tx, tx`decided_at`)} AS decided_us, ${sideOwes(tx)} AS owes, version
    FROM app.branch_case b WHERE case_id = ${caseId}
  `;
  return (
    row && {
      id: row.id,
      caseId,
      merchantId: row.merchant_id,
      orderId: row.order_id,
      state: row.state,
      askedAt: fromMicros(row.asked_us),
      answeredAt: fromMicros(row.answered_us),
      outcome: row.outcome,
      decidedAt: fromMicros(row.decided_us),
      owes: row.owes,
      version: row.version,
    }
  );
}

/** Whether the shop may write in its case: until it's resolved, and after it while it owes what that decision gave back. */
export const mayAdd = ({ state, owes }: Pick<HeldSide, "state" | "owes">): boolean => state !== "resolved" || owes;

/** Whether a question waits for the shop's answer: a decision ends the wait for one asked before it, for good. */
export const waitsForShop = (
  side: Pick<HeldSide, "state" | "askedAt" | "answeredAt" | "decidedAt" | "owes">,
): boolean =>
  mayAdd(side) &&
  side.askedAt !== null &&
  side.answeredAt === null &&
  (side.decidedAt === null || side.askedAt > side.decidedAt);

/**
 * What giving the money back still waits for (spec §17; FQ128): the shop to be asked, or its answer to the last question,
 * for two days at most. A question that a decision cut short is asked again.
 */
export function backWaitsFor(side: HeldSide, now: ServerNow): "shop_question" | "shop_answer" | null {
  const { askedAt, answeredAt, decidedAt } = side;
  if (askedAt === null) return "shop_question";
  if (answeredAt !== null) return null;
  const answerBy = later(askedAt, ANSWER_MS);
  if (waitsForShop(side)) return now.epochMicroseconds < answerBy ? "shop_answer" : null;
  return decidedAt !== null && decidedAt >= answerBy ? null : "shop_question";
}

/** One step of the shop's side; its place. `by` is the operator, or whoever acted at the shop. */
async function addStep(
  tx: Tx,
  side: Pick<HeldSide, "id" | "caseId">,
  step: {
    readonly kind: StepKind;
    readonly text: string | null;
    readonly photos?: number;
    readonly operatorId?: string | undefined;
    readonly staffId?: string;
  },
  now: ServerNow,
): Promise<number> {
  const [row] = await tx<{ position: number }[]>`
    INSERT INTO app.branch_case_event (branch_case_id, position, kind, at, text, photos, operator_id, staff_id)
    VALUES (${side.id}, ${nextStep(tx, side.caseId)}, ${step.kind}, ${pgInstant(now.epochMicroseconds)}, ${step.text},
            ${step.photos ?? 0}, ${step.operatorId ?? null}, ${step.staffId ?? null})
    RETURNING position
  `;
  if (row === undefined) throw new Error("shop-side: a step wasn't added");
  return row.position;
}

/** Attaches the shop's photos to its side, after those it has, under the step that added them. */
async function attach(
  tx: Tx,
  side: Pick<HeldSide, "id" | "merchantId">,
  ids: readonly string[],
  step: number,
  at: string,
) {
  if (ids.length === 0) return;
  await tx`
    INSERT INTO app.branch_case_photo (upload_id, merchant_id, branch_case_id, position, event_position, attached_at)
    SELECT photo.id, ${side.merchantId}, ${side.id}, photo.place + (
             SELECT coalesce(max(p.position), 0) FROM app.branch_case_photo p WHERE p.branch_case_id = ${side.id}
           ), ${step}, ${at}
    FROM unnest(${[...ids]}::text[]) WITH ORDINALITY AS photo (id, place)
  `;
}

const told = (
  tx: Tx,
  event: "opened" | "asked" | "updated" | "resolved",
  sideId: string,
  version: number,
  requestId: string,
  now: ServerNow,
) =>
  outbox(tx, {
    type: `branch_case.${event}`,
    aggregateType: "branch_case",
    aggregateId: sideId,
    aggregateVersion: version,
    requestId,
    now,
    payload: { branch_case_id: sideId },
  });

/** What a shop's side is opened about, and by whom: nobody it's told of, for one a buyer's case or the server opens. */
export interface NewSide {
  readonly caseId: string;
  readonly branch: { readonly id: string; readonly merchantId: string };
  readonly kind: SideKind;
  readonly orderId: string | null;
  readonly payoutId?: string | null;
  readonly shops?: { readonly staffId: string; readonly statement: string; readonly photoIds: readonly string[] };
}

/** Opens a shop's side, with its first step, under a reference of its own; its id. */
export async function openSide(tx: Tx, side: NewSide, requestId: string, now: ServerNow): Promise<string> {
  const id = newId("bca");
  const at = pgInstant(now.epochMicroseconds);
  const { caseId, branch, shops } = side;
  let made = false;
  for (let draw = 0; !made && draw < REFERENCE_DRAWS; draw += 1) {
    const rows = await tx`
      INSERT INTO app.branch_case ${tx({
        id,
        reference: drawReference(),
        case_id: caseId,
        merchant_id: branch.merchantId,
        branch_id: branch.id,
        kind: side.kind,
        order_id: side.orderId,
        payout_id: side.payoutId ?? null,
        state: "open",
        version: 1,
        opened_at: at,
        updated_at: at,
      })}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    made = rows.length > 0;
  }
  if (!made) throw new Error("shop-side: no free reference after every draw");
  const held = { id, caseId, merchantId: branch.merchantId };
  const step = await addStep(
    tx,
    held,
    shops === undefined
      ? { kind: "opened", text: null }
      : { kind: "opened", text: shops.statement, photos: shops.photoIds.length, staffId: shops.staffId },
    now,
  );
  if (shops === undefined) await told(tx, "opened", id, 1, requestId, now);
  else await attach(tx, held, shops.photoIds, step, at);
  return id;
}

/** Writes what changes on a side as its case's lock found it; its version. */
async function change(
  tx: Tx,
  side: HeldSide,
  columns: Record<string, string | number | null>,
  now: ServerNow,
): Promise<number> {
  const version = side.version + 1;
  const moved = await tx`
    UPDATE app.branch_case SET ${tx({ ...columns, version, updated_at: pgInstant(now.epochMicroseconds) })}
    WHERE id = ${side.id} AND version = ${side.version}
  `;
  if (moved.count !== 1) throw new Error("shop-side: the shop's case moved since it was read");
  return version;
}

/** Someone at Mon Bro took the case, or the shop's appeal, which waits still. */
export async function takeSide(tx: Tx, side: HeldSide, operatorId: string, now: ServerNow): Promise<void> {
  await addStep(tx, side, { kind: "taken", text: null, operatorId }, now);
  await change(tx, side, side.state === "open" ? { state: "in_review" } : {}, now);
}

/** Mon Bro writes to the shop; a question starts its two days (FQ128). */
export async function writeToSide(
  tx: Tx,
  side: HeldSide,
  words: { readonly text: string; readonly question: boolean; readonly operatorId: string; readonly requestId: string },
  now: ServerNow,
): Promise<void> {
  const { text, question, operatorId, requestId } = words;
  await addStep(tx, side, { kind: question ? "question" : "message", text, operatorId }, now);
  const asked = question ? { asked_at: pgInstant(now.epochMicroseconds), answered_at: null } : {};
  const version = await change(tx, side, asked, now);
  await told(tx, question ? "asked" : "updated", side.id, version, requestId, now);
}

/** The shop answers, or adds to its case: the question that waits, its time passed or not, has its answer. */
export async function answerFromSide(
  tx: Tx,
  side: HeldSide,
  words: { readonly text: string | null; readonly photoIds: readonly string[]; readonly staffId: string },
  now: ServerNow,
): Promise<void> {
  const { text, photoIds, staffId } = words;
  const at = pgInstant(now.epochMicroseconds);
  const step = await addStep(tx, side, { kind: "answer", text, photos: photoIds.length, staffId }, now);
  await attach(tx, side, photoIds, step, at);
  await change(tx, side, waitsForShop(side) ? { answered_at: at } : {}, now);
}

/** What Mon Bro writes to the shop as it ends the case, and who: nobody, for one the server ends. */
interface Words {
  readonly message: string;
  readonly operatorId?: string | undefined;
  readonly requestId: string;
}

/** The case ended: how, what the shop reads of it, and the share it won't be paid, if it loses one. */
export async function decideSide(
  tx: Tx,
  side: HeldSide,
  { outcome, notPaidXof = 0 }: { readonly outcome: SideOutcome; readonly notPaidXof?: number },
  words: Words,
  now: ServerNow,
): Promise<void> {
  await addStep(tx, side, { kind: "decided", text: words.message, operatorId: words.operatorId }, now);
  const decided = {
    state: "resolved",
    outcome,
    decided_at: pgInstant(now.epochMicroseconds),
    not_paid_xof: notPaidXof === 0 ? null : notPaidXof,
  };
  await told(tx, "resolved", side.id, await change(tx, side, decided, now), words.requestId, now);
}

/** Mon Bro looks again at a sale it decided for the shop, which isn't told why (T9). Whether it holds: ./side-state.ts. */
export async function reopenSide(tx: Tx, side: HeldSide, requestId: string, now: ServerNow): Promise<void> {
  await addStep(tx, side, { kind: "reopened", text: null }, now);
  await told(tx, "updated", side.id, await change(tx, side, { state: "in_review" }, now), requestId, now);
}

/** Looked at again, the decision stands: the shop reads it a second time, in the same words and of the same day. */
export async function keepSide(tx: Tx, side: HeldSide, by: Omit<Words, "message">, now: ServerNow): Promise<void> {
  const [last] = await tx<{ text: string }[]>`
    SELECT text FROM app.branch_case_event WHERE branch_case_id = ${side.id} AND kind = 'decided'
    ORDER BY position DESC LIMIT 1
  `;
  if (last === undefined) throw new Error("shop-side: a decision without its words");
  await addStep(tx, side, { kind: "decided", text: last.text, operatorId: by.operatorId }, now);
  await told(tx, "resolved", side.id, await change(tx, side, { state: "resolved" }, now), by.requestId, now);
}

/** All that the shop owed is back at the partner: its case reads so, and there's nothing more to write in it. */
export async function paidBackSide(tx: Tx, side: HeldSide, requestId: string, now: ServerNow): Promise<void> {
  await told(tx, "updated", side.id, await change(tx, side, {}, now), requestId, now);
}

/** Whether the shop may contest: a decision by which it loses its sale's money, and once (FQ128). */
const mayAppeal = (state: SideState, outcome: SideOutcome | null, appealed: boolean): boolean =>
  state === "resolved" && (outcome === "given_back" || outcome === "loss_to_shop") && !appealed;

/** « Contester cette décision »: false when there's none to contest, or it was contested already. It moves no money. */
export async function appealSide(
  tx: Tx,
  side: HeldSide,
  words: { readonly statement: string; readonly staffId: string },
  now: ServerNow,
): Promise<boolean> {
  const [before] = await tx`
    SELECT 1 FROM app.branch_case_event WHERE branch_case_id = ${side.id} AND kind = 'appealed'
  `;
  if (!mayAppeal(side.state, side.outcome, before !== undefined)) return false;
  await addStep(tx, side, { kind: "appealed", text: words.statement, staffId: words.staffId }, now);
  await change(tx, side, { state: "appealed" }, now);
  return true;
}

/** Mon Bro answers the shop's appeal, and its case reads resolved again, the decision unchanged (FQ128). */
export async function answerSideAppeal(tx: Tx, side: HeldSide, words: Words, now: ServerNow): Promise<void> {
  await addStep(tx, side, { kind: "appeal_answered", text: words.message, operatorId: words.operatorId }, now);
  await told(tx, "updated", side.id, await change(tx, side, { state: "resolved" }, now), words.requestId, now);
}

// ---- What's read.

interface SideRow {
  readonly id: string;
  readonly case_id: string;
  readonly reference: string;
  readonly kind: SideKind;
  readonly state: SideState;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly problem: string | null;
  readonly asked_us: string | null;
  readonly answered_us: string | null;
  readonly question: string | null;
  /** Whether it waits for its answer. */
  readonly waits: boolean;
  /** Whether it holds its sale's money. */
  readonly holds: boolean;
  /** What its decision left the shop to give back, back since or not. */
  readonly debt: OwedRow | null;
  /** Whether it goes on, decided as it is, for that. */
  readonly owes: boolean;
  readonly outcome: SideOutcome | null;
  readonly decided_us: string | null;
  readonly decision: string | null;
  readonly not_paid_xof: number | null;
  /** The shop's appeal and its answer, each with its time. */
  readonly appeal: string | null;
  readonly appealed_us: string | null;
  readonly appeal_answer: string | null;
  readonly appeal_answered_us: string | null;
  readonly statement: string | null;
  readonly opened_us: string;
  readonly updated_us: string;
  /** Null for one about no sale, with all that follows. */
  readonly order_id: string | null;
  readonly order_reference: string;
  readonly order_state: "open" | "successful" | "failed" | "cancelled";
  readonly simulated: boolean | null;
  readonly condition: "new" | "used";
  /** How many pieces it's of: a plan may let its buyer take several (ADR-095). */
  readonly quantity: number;
  readonly due_now_xof: number;
  readonly final_price_xof: number | null;
  readonly paid_by: string | null;
  readonly handed_over_us: string | null;
  readonly product: VersionJson;
  /** Null for one about no payout, with what it reads as now. */
  readonly payout_id: string | null;
  readonly payout_reference: string;
  readonly payout_state: PayoutState;
  readonly payout_xof: number;
}

/**
 * What the case blocks of its sale: a dispute's, or a payment's taken back until it's settled who bears it. Of several at
 * once, one alone says so, since it's the same money (M19): the first dispute opened. Nothing once a payout left with it
 * (F14).
 */
const blocks = (tx: Tx) => tx`((${sideHolds(tx)} OR (b.kind = 'payment_taken_back' AND b.outcome IS NULL))
  AND NOT EXISTS (SELECT 1 FROM app.branch_case d WHERE d.order_id = b.order_id AND d.id <> b.id AND ${sideHolds(tx, tx`d`)}
                    AND (b.kind <> 'dispute' OR (d.opened_at, d.id COLLATE "C") < (b.opened_at, b.id COLLATE "C")))
  AND NOT EXISTS (SELECT 1 FROM ${leftWith(tx, tx`b.order_id`)}))`;

/** The words of the side's last step of `kind`: only this side's own (T9). */
const lastWords = (tx: Tx, kind: StepKind) =>
  tx`(SELECT e.text FROM app.branch_case_event e WHERE e.branch_case_id = b.id AND e.kind = ${kind}
      ORDER BY e.position DESC LIMIT 1)`;
/** And when it was. */
const lastAt = (tx: Tx, kind: StepKind) =>
  us(tx, tx`(SELECT max(e.at) FROM app.branch_case_event e WHERE e.branch_case_id = b.id AND e.kind = ${kind})`);

/**
 * The sides `rest` selects (a fragment after `WHERE`, on `b`, with its order and limit). Of the support case it reads one
 * word alone: the problem, in our words.
 */
export function sideRows(tx: Tx, rest: Sql, now: ServerNow) {
  return tx<SideRow[]>`
    SELECT b.id, b.case_id, b.reference, b.kind, b.state, b.branch_id, b.merchant_id,
           c.problem, ${us(tx, tx`b.asked_at`)} AS asked_us, ${us(tx, tx`b.answered_at`)} AS answered_us,
           ${lastWords(tx, "question")} AS question, ${sideWaits(tx)} AS waits, ${sideOwes(tx)} AS owes,
           ${blocks(tx)} AS holds,
           (SELECT row_to_json(its) FROM (SELECT ${debtColumns(tx)}, o.reference AS sale_reference
                                          FROM app.shop_debt s WHERE s.decided_case_id = b.case_id) its) AS debt, b.outcome, ${us(tx, tx`b.decided_at`)} AS decided_us,
           ${lastWords(tx, "decided")} AS decision, b.not_paid_xof::float8 AS not_paid_xof,
           ${lastWords(tx, "opened")} AS statement,
           ${lastWords(tx, "appealed")} AS appeal, ${lastAt(tx, "appealed")} AS appealed_us,
           ${lastWords(tx, "appeal_answered")} AS appeal_answer, ${lastAt(tx, "appeal_answered")} AS appeal_answered_us,
           ${us(tx, tx`b.opened_at`)} AS opened_us, ${us(tx, tx`b.updated_at`)} AS updated_us,
           o.id AS order_id, o.reference AS order_reference, o.state AS order_state,
           coalesce((SELECT p.simulated FROM app.payment p WHERE p.order_id = o.id ORDER BY p.started_at, p.id LIMIT 1),
                    p.simulated) AS simulated,
           o.condition, COALESCE((SELECT r.quantity FROM app.participation r WHERE r.order_id = o.id), 1) AS quantity,
           o.due_now_xof::int4 AS due_now_xof, o.final_price_xof::int4 AS final_price_xof, o.paid_by,
           ${us(tx, tx`o.handed_over_at`)} AS handed_over_us, accepted.version AS product,
           p.id AS payout_id, p.reference AS payout_reference, p.amount_xof::float8 AS payout_xof,
           ${payoutStateAt(tx, pgInstant(now.epochMicroseconds))} AS payout_state
    FROM app.branch_case b
    JOIN app.support_case c ON c.id = b.case_id
    LEFT JOIN app.paid_order o ON o.id = b.order_id
    LEFT JOIN app.payout p ON p.id = b.payout_id
    LEFT JOIN LATERAL (${versionNumbered(tx, tx`o.variant_id`, tx`o.catalog_version`)}) accepted ON true
    WHERE ${rest}
  `;
}

/**
 * What the partner holds of the sale's price for its shop: nothing before a final price, nor once it went back to the
 * buyer.
 */
const shareAt = async (tx: Tx, row: SideRow): Promise<number> => (row.order_id === null ? 0 : heldForShop(tx, row));

/** The sale a case is about, as its shop sold it (the contract's BranchCaseSale): nothing of its customer's (T9). */
function saleOf(row: SideRow, share: number): Record<string, unknown> {
  const { final_price_xof: price, handed_over_us: collected } = row;
  const rest = price === null ? 0 : Math.max(price - row.due_now_xof, 0);
  return {
    sale_id: row.order_id,
    reference: row.order_reference,
    product_title: row.product.title,
    condition: row.condition,
    quantity: row.quantity,
    ...(price === null ? {} : { final_price_xof: price }),
    ...(share === 0 ? {} : { share_xof: share }),
    ...(collected === null || rest === 0 ? {} : { at_counter_xof: rest }),
    ...(collected === null ? {} : { collected_at: instantOf(collected) }),
  };
}

/** The payout a case is about, as it reads now (the contract's BranchCasePayout); nothing for any other. */
const payoutOf = (row: SideRow): Record<string, unknown> =>
  row.payout_id === null
    ? {}
    : {
        payout: {
          payout_id: row.payout_id,
          reference: row.payout_reference,
          state: row.payout_state,
          amount_xof: row.payout_xof,
        },
      };

/** Mon Bro's last question to the shop, and whether it still waits (the contract's BranchCaseQuestion). */
function questionOf(row: SideRow, now: ServerNow): Record<string, unknown> | null {
  const asked = fromMicros(row.asked_us);
  if (asked === null) return null;
  const answered = fromMicros(row.answered_us);
  const answerBy = later(asked, ANSWER_MS);
  return {
    text: row.question,
    asked_at: contractInstant(asked),
    answer_by: contractInstant(answerBy),
    waits: row.waits,
    late: row.waits && now.epochMicroseconds >= answerBy,
    ...(answered === null ? {} : { answered_at: contractInstant(answered) }),
  };
}

/** A side in the shop's list (the contract's BranchCaseSummary). */
export async function sideSummary(
  tx: Tx,
  deps: Pick<Deps, "partner">,
  row: SideRow,
  branch: Awaited<ReturnType<typeof readBranchRef>>,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const question = questionOf(row, now);
  const share = await shareAt(tx, row);
  // What the case blocks now: its sale's share, or what's left of it (T42).
  const held = row.holds ? share : 0;
  return {
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    state: row.state,
    branch,
    simulated: row.simulated ?? deps.partner?.simulated ?? false,
    ...(row.problem === null ? {} : { problem: row.problem }),
    ...(row.order_id === null ? {} : { sale: saleOf(row, share) }),
    ...payoutOf(row),
    ...(held === 0 ? {} : { held_xof: held }),
    ...(row.debt === null ? {} : { debt: branchDebt(row.debt) }),
    ...(question === null ? {} : { question }),
    opened_at: instantOf(row.opened_us),
    updated_at: instantOf(row.updated_us),
  };
}

/** How it ended, for its shop: nothing while it's looked at again, since that decision may not stand (FQ128). */
function decisionOf(row: SideRow): Record<string, unknown> {
  if (row.decided_us === null || row.state === "in_review") return {};
  return {
    decision: {
      outcome: row.outcome,
      message: row.decision,
      decided_at: instantOf(row.decided_us),
      ...(row.not_paid_xof === null ? {} : { not_paid_xof: row.not_paid_xof }),
    },
  };
}

/** The shop's appeal, and its answer once given (the contract's BranchCaseAppealView). */
const appealOf = (row: SideRow): Record<string, unknown> =>
  row.appealed_us === null
    ? {}
    : {
        appeal: {
          statement: row.appeal,
          sent_at: instantOf(row.appealed_us),
          ...(row.appeal_answered_us === null
            ? {}
            : { answer: row.appeal_answer, answered_at: instantOf(row.appeal_answered_us) }),
        },
      };

/** The shop's own photos, in order, as PrivatePhoto stubs: their URLs are signed after the commit (T14). */
async function photosOf(tx: Tx, sideId: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT upload_id AS id FROM app.branch_case_photo WHERE branch_case_id = ${sideId} ORDER BY position
  `;
  return rows.map(({ id }) => ({ id }));
}

/** A side as its shop reads it (the contract's BranchCase), its evidence unsigned: never with who acted. */
export async function branchCase(
  tx: Tx,
  deps: Pick<Deps, "partner">,
  sideId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await sideRows(tx, tx`b.id = ${sideId}`, now);
  if (row === undefined) throw new Error("shop-side: a shop's case went missing in its own transaction");
  const steps = await tx<{ kind: StepKind; at_us: string; text: string | null; photos: number }[]>`
    SELECT kind, ${us(tx, tx`at`)} AS at_us, text, photos FROM app.branch_case_event
    WHERE branch_case_id = ${sideId} ORDER BY position
  `;
  return {
    ...(await sideSummary(tx, deps, row, await readBranchRef(tx, row.branch_id), now)),
    ...(row.statement === null ? {} : { statement: row.statement }),
    evidence: await photosOf(tx, sideId),
    history: steps.map((step) => ({
      kind: step.kind,
      at: instantOf(step.at_us),
      ...(step.text === null ? {} : { text: step.text }),
      ...(step.photos === 0 ? {} : { photos: step.photos }),
    })),
    ...decisionOf(row),
    ...appealOf(row),
    can_add: mayAdd(row),
    can_appeal: mayAppeal(row.state, row.outcome, row.appealed_us !== null),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/**
 * The shop's side as Studio reads it beside the buyer's (the contract's StudioCaseShop), its evidence unsigned. In the
 * case that `follows` what the shop owes, it's the one of the case decided: only what was asked since then, and before
 * its own end, is said here, and its appeal isn't, since it's answered where it was made.
 */
export async function shopOfCase(
  tx: Tx,
  deps: Pick<Deps, "partner">,
  caseId: string,
  now: ServerNow,
  follows?: { readonly endedAt: bigint | null },
): Promise<Record<string, unknown> | null> {
  const [row] = await sideRows(tx, tx`b.case_id = ${caseId}`, now);
  if (row === undefined) return null;
  const [asked, decided] = [fromMicros(row.asked_us), fromMicros(row.decided_us)];
  const asksForDebt =
    asked !== null && decided !== null && asked > decided && (follows?.endedAt == null || asked <= follows.endedAt);
  const question = follows === undefined || asksForDebt ? questionOf(row, now) : null;
  return {
    branch: await readBranchRef(tx, row.branch_id),
    simulated: row.simulated ?? deps.partner?.simulated ?? false,
    reference: row.reference,
    // For a case about a payment, the sale is its order's, in `money`.
    ...(row.kind === "sale" ? { sale: saleOf(row, await shareAt(tx, row)) } : {}),
    ...payoutOf(row),
    ...(question === null ? {} : { question }),
    evidence: await photosOf(tx, row.id),
    ...(follows === undefined ? appealOf(row) : {}),
  };
}
