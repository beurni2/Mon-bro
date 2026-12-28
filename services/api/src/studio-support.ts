// Studio's cases (the contract's listStudioSupportCases, getStudioSupportCase, updateStudioSupportCase and
// resolveStudioSupportCase; S04, S07; spec §14, §17, §19, §32; FQ71 to FQ73, FQ128; ADR-057; T7, T8, T9, T13, T14, T22,
// T24, T42, T46, T54; docs/plans/stage-2-support.md section 2, docs/plans/stage-4-disputes.md).
//
// Support and admin read every case, its account masked (its reference and the number's last two digits,
// T13), its subject's states and amounts but never the code (T13) or a budget (T8), every step with the
// operator who acted, and its evidence through URLs signed for the operator, each signing audited (spec
// §32). Support and admin take a case, note it (internal, never the buyer's) and write to its buyer; only an
// admin resolves it or answers its appeal (FQ71, FQ72). Resolving a pickup problem ends its hold once: lifted
// with a new deadline (FQ73), or the reservation cancelled, released once (T22, T23). Finance reads, takes, notes and
// writes in the cases about money alone (`decide`'s `case.studio`): any other is missing to it (spec §32).
//
// About a payment, a case has its money by our references (./money/case-money.ts) and, about the shop, that shop's side
// (./shop-side.ts), which moves with it. ./studio-cases.ts writes to the shop and gives the buyer a date;
// ./studio-decisions.ts decides about its money and answers its appeal.
//
// Locks (T24, ADR-057): the case `FOR UPDATE` first; then, for a resolution that ends a hold, the request
// `FOR NO KEY UPDATE`, the variant `FOR SHARE`, the line `FOR UPDATE` and the reservation `FOR NO KEY
// UPDATE` (ADR-042, as a cancellation takes them); the clock after them (T1).

import { HOLD_LIFETIME, holdDeadline, type OpeningPeriod } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST, type Actor } from "./authz/actor.ts";
import { decide, MONEY_CASES, type Refusal } from "./authz/decide.ts";
import { caseCorrections, casesCorrectionWaits, restIsLost } from "./case-corrections.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lockIntentOf } from "./intents.ts";
import { jobAt } from "./jobs.ts";
import { caseMoney, paymentOfCase } from "./money/case-money.ts";
import { holdStill } from "./money/payment-reads.ts";
import { moneyOfCase, ownMoney, partOf, yourPart } from "./money/whose.ts";
import { operatorOf } from "./operators.ts";
import { saidOf } from "./purchase-cases.ts";
import { endHold, idsOf, releaseLapsed, type Held } from "./reservation-holds.ts";
import { readBranchRef, reservationAt } from "./reservations.ts";
import { send } from "./respond.ts";
import {
  aboutShop,
  decideSide,
  keepSide,
  shopOfCase,
  sideCaseOf,
  sideOf,
  takeSide,
  waitsForShop,
  type HeldSide,
} from "./shop-side.ts";
import { shopAppeals, sideWaits } from "./side-state.ts";
import { opensProofs, proofsOf, signProofs } from "./studio-proofs.ts";
import { lockLine, lockVariants } from "./stock-ledger.ts";
import { studioActor } from "./studio-verification.ts";
import {
  addEvent,
  appealOf,
  bumpCase,
  caseRow,
  caseRows,
  evidenceOf,
  historyOf,
  holdsHandover,
  instantOf,
  lockCaseAndOrder,
  nextNewsOf,
  signEvidence,
  studioState,
  subjectOf,
  type CaseKind,
  type CaseOutcome,
  type CaseRow,
  type LockedCase,
  type LockedWithOrder,
} from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** Every kind of case there is (support_case_kind_check). */
const KINDS: readonly CaseKind[] = [
  "pickup_problem",
  "purchase_problem",
  "payment_problem",
  "account_recovery",
  "deletion_request",
  "other",
  "shop_sale",
  "shop_payout",
  "shop_restriction",
  "money_recovery",
  "purchase_not_collected",
  "purchase_not_supplied",
];

/**
 * The account as a case shows it: masked (the contract's StudioCaseAccount; T13). A case without a buyer has none, nor
 * has a sample buyer's of `dev`, who has no number (./ops/sample-buyers.ts): Studio opens no account without one.
 */
const accountOf = (row: CaseRow) =>
  row.user_id === null || row.phone_suffix === null
    ? {}
    : { account: { account_id: row.user_id, reference: row.account_reference, phone_suffix: row.phone_suffix } };

/**
 * The case as its reader in Studio reads it (the contract's StudioSupportCase; S04, S07), its evidence unsigned, and the
 * shop's. What was done through its account is for whoever opens accounts (S04), so never finance's (spec §32). The
 * caller holds its order still, if it has one, and sampled the clock after (T1, ADR-077).
 */
export async function studioCase(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage" | "partner">,
  request: FastifyRequest,
  caseId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const row = await caseRow(tx, caseId);
  if (row === undefined) throw new Error("studio-support: a case went missing in its own transaction");
  const { subject, money: bought } = await subjectOf(tx, row, now, true);
  const money = await caseMoney(tx, deps, row, mayCorrect(request, now), now);
  const paid = bought ?? (await paymentOfCase(tx, row, now))?.money ?? null;
  const its = await sideCaseOf(tx, caseId);
  const follows = its === caseId ? undefined : { endedAt: fromMicros(row.resolved_us) };
  const viewer = viewerOf(request);
  const part = MONEY_CASES.includes(row.kind) ? await partOf(tx, viewer, await moneyOfCase(tx, caseId), now) : null;
  // Who bears a payment taken back is for finance and administration to read, and to settle (FQ127).
  const corrections =
    row.kind === "money_recovery" && follows === undefined && mayCorrect(request, now)
      ? await caseCorrections(tx, caseId, { actor: viewer, hasPart: part !== null }, now)
      : {};
  const side = await sideOf(tx, its);
  const proofs = await proofsOf(tx, caseId);
  return {
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    state: row.studio_state,
    opened_by: row.opened_by,
    ...accountOf(row),
    ...(subject === null ? {} : { subject }),
    ...(money === null ? {} : { money: { ...money, ...corrections } }),
    ...(row.kind === "purchase_not_supplied" && row.payment_id !== null
      ? { not_supplied: await saidOf(tx, row.payment_id) }
      : {}),
    ...(side === undefined
      ? {}
      : { shop: await shopOfCase(tx, deps, its, now, follows), can_ask_shop: mayAsk(side, its !== caseId) }),
    ...(row.statement === null ? {} : { statement: row.statement }),
    evidence: await evidenceOf(tx, caseId),
    ...(proofs.length === 0 ? {} : { proofs }),
    ...nextNewsOf(row),
    ...(money === null ? {} : { can_decide: mayDecide(row) }),
    ...yourPart(part),
    on_hold: row.on_hold,
    ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
    history: await historyOf(
      tx,
      caseId,
      "refusal" in studioActor(request, "openStudioAccount", now) ? "studio" : "studio_accounts",
    ),
    ...(row.outcome === null || row.resolution_reason === null || row.resolved_by === null
      ? {}
      : {
          resolution: {
            outcome: row.outcome,
            ...(row.decision === null ? {} : { decision: row.decision }),
            ...(row.decision === "loss_to_shop" && (await restIsLost(tx, caseId)) ? { rest_lost: true } : {}),
            // One about money to get back says it in `message`.
            ...(row.decision === null || row.kind === "money_recovery" ? {} : await toShop(tx, caseId)),
            ...(row.product === null ? {} : { product: row.product }),
            // None for one that nobody outside Studio reads the end of.
            ...(row.resolution_message === null ? {} : { message: row.resolution_message }),
            reason: row.resolution_reason,
            by: operatorOf(row.resolved_by, row.resolver_name),
            decided_at: instantOf(row.resolved_us),
            ...(row.new_deadline_us === null ? {} : { new_deadline: instantOf(row.new_deadline_us) }),
            ...(paid === null ? {} : { money: paid }),
          },
        }),
    ...appealOf(row),
    version: row.version,
    opened_at: instantOf(row.opened_us),
    updated_at: instantOf(row.updated_us),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/**
 * Whether a decision about the shop's money is open (StudioSupportCase.can_decide; FQ128): a problem with the shop that
 * nothing decided, or that was found supplied as agreed and that its buyer contests, and no decision waits there; or a
 * purchase nobody collected, that nothing else decides (FQ135).
 */
export const mayDecide = ({
  kind,
  problem,
  state,
  decision,
  decision_waits: waits,
  decided_elsewhere: elsewhere,
}: Pick<
  LockedWithOrder,
  "kind" | "problem" | "state" | "decision" | "decision_waits" | "decided_elsewhere"
>): boolean => {
  if (kind === "purchase_not_collected") return (state === "open" || state === "in_review") && !elsewhere;
  const undecided =
    state === "open" || state === "in_review" || (state === "appealed" && decision === "supplied_as_agreed");
  return !waits && aboutShop(problem) && undecided;
};

/** What a case's money says of who bears a payment taken back, for whoever may settle it (`caseCorrections`). */
const CORRECTING: ReadonlySet<string> = new Set(["correction_options", "options_wait_for", "corrections"]);
/** Whether the caller may read and settle who bears a payment taken back. */
const mayCorrect = (request: FastifyRequest, now: ServerNow): boolean =>
  !("refusal" in studioActor(request, "proposeStudioCaseCorrection", now));
/** Whoever asks, as the authorization module knows them. */
export const viewerOf = (request: FastifyRequest): Actor => request.authenticated?.actor ?? GUEST;

/** What the shop reads of a decision, beside what its buyer does. */
async function toShop(tx: postgres.TransactionSql, caseId: string): Promise<{ readonly shop_message: string }> {
  const [last] = await tx<{ text: string }[]>`
    SELECT e.text FROM app.branch_case_event e JOIN app.branch_case b ON b.id = e.branch_case_id
    WHERE b.case_id = ${caseId} AND e.kind = 'decided' ORDER BY e.position DESC LIMIT 1
  `;
  if (last === undefined) throw new Error("studio-support: a decision without its words to the shop");
  return { shop_message: last.text };
}

/**
 * Whether the shop may be written to now, so that it can answer, and no question waits: from its own case while that
 * goes on, or, when this one `follows` what it owes, while it does (./side-state.ts `sideOwes`).
 */
export const mayAsk = (side: HeldSide, follows: boolean): boolean =>
  (follows ? side.owes : side.state !== "resolved") && !waitsForShop(side);

/** The policy on a Studio operation about one case, by its kind (`studio.call`, then `case.studio`). */
export function caseOperator(
  request: FastifyRequest,
  operationId: string,
  kind: string,
  now: ServerNow,
): { readonly userId: string } | { readonly refusal: Refusal } {
  const operator = studioActor(request, operationId, now);
  if ("refusal" in operator) return operator;
  const decision = decide(request.authenticated?.actor ?? GUEST, { action: "case.studio", kind }, now);
  return decision.allowed ? operator : { refusal: decision.refusal };
}

/**
 * The policy on a step on a case, under its lock: `caseOperator`'s, and one about money is another person's than whoever has
 * a part in it (FQ150), who still reads it.
 */
export async function caseActor(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  operationId: string,
  caseId: string,
  { kind }: Pick<LockedCase, "kind">,
  now: ServerNow,
) {
  const operator = caseOperator(request, operationId, kind, now);
  if ("refusal" in operator || !MONEY_CASES.includes(kind)) return operator;
  return (await ownMoney(tx, viewerOf(request), await moneyOfCase(tx, caseId), "case_id", now)) ?? operator;
}

/** The kinds of case the caller reads. */
const kindsRead = (request: FastifyRequest, now: ServerNow): readonly CaseKind[] =>
  KINDS.filter((kind) => decide(request.authenticated?.actor ?? GUEST, { action: "case.studio", kind }, now).allowed);

/** Whether the caller reads every kind, so that one count holds them all (getStudioOverview). */
export const readsEveryCase = (request: FastifyRequest, now: ServerNow): boolean =>
  kindsRead(request, now).length === KINDS.length;

/**
 * The policy on a case before anything is locked, so nobody waits behind one they don't read: missing, to whoever
 * doesn't read its kind too (T7).
 */
export async function foundCase(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  operationId: string,
  caseId: string,
  now: ServerNow,
) {
  const operator = studioActor(request, operationId, now);
  if ("refusal" in operator) return operator;
  const [found] = await tx<{ kind: CaseKind }[]>`SELECT kind FROM app.support_case WHERE id = ${caseId}`;
  return found === undefined ? { refusal: "NOT_FOUND" as const } : caseOperator(request, operationId, found.kind, now);
}

/** The files of a part of the answer: its buyer's photos or its shop's (`evidence`), or its proofs. */
const filesIn = (part: unknown, field: "evidence" | "proofs"): readonly Record<string, unknown>[] => {
  const files = (part as Readonly<Record<string, unknown>> | undefined)?.[field];
  return Array.isArray(files) ? (files as Record<string, unknown>[]) : [];
};

/**
 * Signs a Studio answer's evidence URLs for its operator, and its proofs' for who opens them (T14), after the
 * transaction, once the read is in the audit trail (spec §32's restricted evidence download): no URL is signed that the
 * trail doesn't hold.
 */
export function finishForOperator(deps: Deps, request: FastifyRequest, operationId: string, caseId: string) {
  return async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const out = structuredClone(answer) as Record<string, unknown>;
    // A receipt kept what its caller read of who bears a payment taken back: one who's no longer finance doesn't (FQ127).
    const money = Object.entries((out["money"] as Record<string, unknown> | undefined) ?? {});
    if (money.some(([field]) => CORRECTING.has(field))) {
      const now = await deps.sql.begin((tx) => deps.clock.sample(tx));
      if (!mayCorrect(request, now))
        out["money"] = Object.fromEntries(money.filter(([field]) => !CORRECTING.has(field)));
    }
    const sides = [out, out["shop"] as Record<string, unknown> | undefined].filter(
      (side) => side !== undefined && filesIn(side, "evidence").length > 0,
    );
    const proofs = filesIn(out, "proofs");
    if (sides.length > 0 || proofs.length > 0) {
      const read = await deps.sql.begin(async (tx) => {
        const now = await deps.clock.sample(tx);
        const operator = studioActor(request, operationId, now);
        if ("refusal" in operator) throw new Error("studio-support: the operator lost the role mid-answer");
        const opened = opensProofs(request, now) ? proofs : [];
        const reading = {
          actorId: operator.userId,
          targetType: "support_case",
          targetId: caseId,
          reason: null,
        } as const;
        const at = { requestId: request.id, now };
        if (sides.length > 0) await audit(tx, { ...reading, action: "support_case.evidence_read", ...at });
        // Said apart: support, who isn't given a proof's file, reads a case's photos too.
        if (opened.length > 0) await audit(tx, { ...reading, action: "support_case.proof_read", ...at });
        return { opened, now };
      });
      for (const side of sides) await signEvidence(deps, side as Record<string, unknown>);
      if (read.opened.length > 0) await signProofs(deps, read.opened, read.now);
    }
    return out;
  };
}

// ---- The queue.

/** The queue's groups in its order, by their mark in a cursor: held, waiting, resolved. */
const GROUPS = ["h", "w", "r"] as const;

/** Holds first, then the cases waiting (an appeal too), then the resolved; the oldest opened first, then id. */
const QUEUE_ORDER = (tx: postgres.TransactionSql) => tx`
  (CASE WHEN ${holdsHandover(tx)} THEN 0
        WHEN c.resolved_at IS NULL OR c.state = 'appealed' OR ${shopAppeals(tx)} THEN 1 ELSE 2 END),
  (EXTRACT(EPOCH FROM c.opened_at) * 1000000)::int8, c.id COLLATE "C"`;

/**
 * A row's place in the queue as this page saw it: its group, and its id, which gives when it opened. Neither its
 * id nor that time ever changes, so the next page starts there wherever the case has gone since: one resolved
 * meanwhile would otherwise skip every case still waiting. The contract's cursor is opaque.
 */
const cursorOf = ({ id, on_hold: held, studio_state: state, resolved_us: resolved }: CaseRow) =>
  `${GROUPS[held ? 0 : resolved === null || state === "appealed" ? 1 : 2]}.${id}`;

/** What a case about money is about, as the queue says it (S07): the product, the branch, and what it waits for. */
async function moneyLines(tx: postgres.TransactionSql, ids: readonly string[]) {
  // One that follows what a shop owes has that shop's side from the case decided, and waits for it while it goes on.
  const rows = await tx<
    { id: string; title: string | null; branch_id: string | null; simulated: boolean | null; waits: boolean | null }[]
  >`
    SELECT c.id, accepted.title, coalesce(b.branch_id, o.branch_id) AS branch_id,
           CASE WHEN b.id IS NOT NULL
                THEN CASE WHEN c.debt_id IS NULL THEN b.state ELSE c.state END <> 'resolved' AND ${sideWaits(tx)} END AS waits,
           coalesce(p.simulated, (SELECT first.simulated FROM app.payment first WHERE first.order_id = o.id
                                  ORDER BY first.started_at, first.id LIMIT 1), y.simulated) AS simulated
    FROM app.support_case c
    LEFT JOIN app.shop_debt owed ON owed.id = c.debt_id
    LEFT JOIN app.branch_case b ON b.case_id = coalesce(owed.decided_case_id, c.id)
    LEFT JOIN app.payout y ON y.id = b.payout_id
    LEFT JOIN app.payment p ON p.id = c.payment_id
    LEFT JOIN app.paid_order o ON o.id = coalesce(b.order_id, p.order_id)
    LEFT JOIN app.catalog_version accepted ON accepted.entry_id = o.variant_id AND accepted.number = o.catalog_version
    -- One about a debit nobody asked for has a payment, and no branch.
    WHERE c.id = ANY (${[...ids]}) AND (coalesce(b.branch_id, o.branch_id) IS NOT NULL OR p.id IS NOT NULL)
  `;
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Whether the case `c` is about a payment or a purchase of the plan `campaignId` (S06), as SQL: a payment of one of its
 * places, or what that place became. A shop's own case is about the sale (`branch_case`), Mon Bro's about the payment.
 */
const aboutPlan = (tx: postgres.TransactionSql, campaignId: string) => tx`
  EXISTS (SELECT 1 FROM app.participation its
          WHERE its.campaign_id = ${campaignId}
            AND (its.order_id = (SELECT p.order_id FROM app.payment p WHERE p.id = c.payment_id)
                 OR its.order_id = (SELECT side.order_id FROM app.branch_case side WHERE side.case_id = c.id)
                 OR EXISTS (SELECT 1 FROM app.reservation kept LEFT JOIN app.purchase bought ON bought.reservation_id = kept.id
                            WHERE kept.participation_id = its.id AND (kept.id = c.reservation_id OR bought.id = c.purchase_id))))`;

/**
 * The queue (listStudioSupportCases; S04, S07): holds first, then the cases waiting, the oldest first, then id; one
 * state's or kind's when asked; each account masked (T13). Finance's holds the cases about money alone (FQ71).
 */
export async function listStudioSupportCases(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as {
    state?: string;
    kind?: string;
    campaign_id?: string;
    cursor?: string;
    limit?: number;
  };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioSupportCases", now);
    if ("refusal" in operator) return operator;
    const order = QUEUE_ORDER(tx);
    let after: postgres.PendingQuery<postgres.Row[]> = tx`true`;
    if (query.cursor !== undefined) {
      const [mark = "", id = "", ...more] = query.cursor.split(".");
      const group = GROUPS.findIndex((one) => one === mark);
      if (group < 0 || !ID.test(id) || more.length > 0) return { invalid: "cursor" };
      const [from] = await tx`
        SELECT 1 FROM app.support_case WHERE id = ${id} AND kind = ANY (${[...kindsRead(request, now)]})
      `;
      if (from === undefined) return { invalid: "cursor" };
      after = tx`(${order}) > (SELECT ${group}::int, (EXTRACT(EPOCH FROM o.opened_at) * 1000000)::int8, o.id COLLATE "C"
                               FROM app.support_case o WHERE o.id = ${id})`;
    }
    const plan = query.campaign_id === undefined ? tx`true` : aboutPlan(tx, query.campaign_id);
    const rows = await caseRows(
      tx,
      tx`c.kind = ANY (${[...kindsRead(request, now)]}) AND ${plan}
         AND (${query.state ?? null}::text IS NULL OR ${studioState(tx)} = ${query.state ?? null})
         AND (${query.kind ?? null}::text IS NULL OR c.kind = ${query.kind ?? null}) AND ${after}
         ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const ids = shown.map(({ id }) => id);
    const lines = await moneyLines(tx, ids);
    const corrected = mayCorrect(request, now) ? await casesCorrectionWaits(tx, ids, now) : [];
    const items = [];
    for (const row of shown) {
      const { subject } = await subjectOf(tx, row, now, true);
      const line = lines.get(row.id);
      const title = subject?.["title"] ?? line?.title ?? null;
      items.push({
        id: row.id,
        reference: row.reference,
        kind: row.kind,
        ...(row.problem === null ? {} : { problem: row.problem }),
        state: row.studio_state,
        opened_by: row.opened_by,
        ...accountOf(row),
        ...(line?.branch_id == null ? {} : { branch: await readBranchRef(tx, line.branch_id) }),
        ...(title === null ? {} : { subject_title: title }),
        ...(line === undefined || line.simulated === null ? {} : { simulated: line.simulated }),
        ...(line === undefined || line.waits === null ? {} : { waits_for_shop: line.waits }),
        ...(corrected.includes(row.id) ? { correction_waits: true } : {}),
        ...nextNewsOf(row),
        on_hold: row.on_hold,
        ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
        opened_at: instantOf(row.opened_us),
        updated_at: instantOf(row.updated_us),
      });
    }
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioSupportCasePage", answer.page);
}

/** One case (getStudioSupportCase; S04, S07), its evidence signed for the operator and audited. */
export async function getStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const [about] = await tx<{ payment_id: string | null; order_id: string | null }[]>`
      SELECT c.payment_id, b.order_id
      FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id WHERE c.id = ${caseId}
    `;
    // What a step on it locks (`lockCaseAndOrder`), held still while its page is read.
    if (about?.payment_id != null) await holdStill(tx, about.payment_id);
    else if (about?.order_id != null) await tx`SELECT 1 FROM app.paid_order WHERE id = ${about.order_id} FOR SHARE`;
    const now = await deps.clock.sample(tx);
    const operator = await foundCase(tx, request, "getStudioSupportCase", caseId, now);
    if ("refusal" in operator) return operator;
    return { value: await studioCase(tx, deps, request, caseId, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const out = await finishForOperator(deps, request, "getStudioSupportCase", caseId)(answer.value);
  return send(reply, 200, "studio", "StudioSupportCase", out);
}

// ---- Steps.

type Action =
  | { readonly action: "take" }
  | { readonly action: "note"; readonly text: string }
  | { readonly action: "message"; readonly text: string };

type Decision =
  | { readonly action: "resolve"; readonly outcome: CaseOutcome; readonly message?: string; readonly reason: string }
  | { readonly action: "answer_appeal"; readonly message: string; readonly reason: string };

function studioRefusal(deps: Deps, request: FastifyRequest, operationId: string, caseId: string) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = await foundCase(tx, request, operationId, caseId, await deps.clock.sample(tx));
    return "refusal" in operator ? operator : undefined;
  };
}

/** The receipt of a Studio step on a case, or the refusal to answer at once when there's no key. */
export async function studioReceipt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  caseId: string,
) {
  const refusal = studioRefusal(deps, request, operationId, caseId);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return { answered: await problem(reply, refused.refusal) };
    return { answered: await problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" }) };
  }
  const actor = request.authenticated?.actor;
  return {
    receipt: {
      callerId: actor?.kind === "studio" ? actor.userId : "",
      operationId,
      key,
      hash: requestHash(request.method, request.url, request.body),
      mayReplay: refusal,
    },
  };
}

/**
 * One step on a case (updateStudioSupportCase; S04; spec §17, §19), for support and admin, as one command
 * (T54): the receipt; the case `FOR UPDATE` (NOT_FOUND if there's none); the clock and the policy after it
 * (T1); `If-Match` (missing INVALID_REQUEST, stale VERSION_CONFLICT). Take: an open case reads in_review,
 * assigned to the operator; an appealed one stays appealed, assigned to them, and only the side whose appeal
 * waits reads that someone has it (T9); any other STATE_CONFLICT. A
 * note, internal, in any state: never the buyer's. A message to the buyer while not resolved, on a case its
 * buyer opened, else STATE_CONFLICT. Each one version up, in the history with the operator and in the audit
 * trail (never the words, which the history keeps); a step the buyer reads has its event with ids only (T46),
 * a case Studio opened none.
 */
export async function updateStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Action;
  const operationId = "updateStudioSupportCase";
  const prepared = await studioReceipt(deps, request, reply, operationId, caseId);
  if ("answered" in prepared) return prepared.answered;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(
    deps,
    reply,
    prepared.receipt,
    async (tx): Promise<Outcome> => {
      const first = await foundCase(tx, request, operationId, caseId, await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const locked = await lockCaseAndOrder(tx, caseId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      const now = await deps.clock.sample(tx);
      const operator = await caseActor(tx, request, operationId, caseId, locked, now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      let version: number;
      /** Whether its buyer reads the step. */
      let read = locked.opened_by === "buyer" && body.action !== "note";
      if (body.action === "take") {
        const side = await sideOf(tx, caseId);
        const waits = locked.state === "open" || locked.state === "appealed";
        const shops = side?.state === "open" || side?.state === "appealed" ? side : undefined;
        if (!waits && shops === undefined) return { refusal: "STATE_CONFLICT" };
        read &&= waits;
        if (waits)
          await addEvent(tx, caseId, { kind: "taken", text: null, photos: 0, operatorId: operator.userId }, now);
        version = await bumpCase(
          tx,
          caseId,
          now,
          tx`assignee_id = ${operator.userId}, state = ${locked.state === "open" ? "in_review" : locked.state}`,
        );
        if (shops !== undefined) await takeSide(tx, shops, operator.userId, now);
      } else if (body.action === "note") {
        await addEvent(tx, caseId, { kind: "note", text: body.text, photos: 0, operatorId: operator.userId }, now);
        version = await bumpCase(tx, caseId, now);
      } else {
        // Words to the buyer while the case isn't resolved; one Studio or a shop opened has no buyer to write to.
        if (locked.state === "resolved" || locked.opened_by !== "buyer") return { refusal: "STATE_CONFLICT" };
        await addEvent(
          tx,
          caseId,
          { kind: "support_message", text: body.text, photos: 0, operatorId: operator.userId },
          now,
        );
        version = await bumpCase(tx, caseId, now);
      }
      await audit(tx, {
        actorId: operator.userId,
        action: `support_case.${body.action}`,
        targetType: "support_case",
        targetId: caseId,
        reason: null,
        requestId: request.id,
        now,
      });
      // A step the buyer reads tells them (ids only); a note, a step for a shop's appeal, or any on a case without a
      // buyer, nobody.
      if (read) {
        await outbox(tx, {
          type: "support_case.updated",
          aggregateType: "support_case",
          aggregateId: caseId,
          aggregateVersion: version,
          requestId: request.id,
          now,
          payload: { case_id: caseId },
        });
      }
      const value = await studioCase(tx, deps, request, caseId, now);
      return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
    },
    finishForOperator(deps, request, operationId, caseId),
  );
}

/** What a held reservation's lock read gives: its request, line and the hours it was reserved with. */
interface HeldFacts {
  readonly reservation_id: string;
  /** Null for one made at a price, which has no request (ADR-072). */
  readonly intent_id: string | null;
  readonly variant_id: string;
  readonly branch_id: string;
  readonly condition: "new" | "used";
  readonly pickup_hours: OpeningPeriod[];
  readonly hold_left_us: string;
}

/**
 * Decides a case (resolveStudioSupportCase; S04; spec §14, §17, §19; FQ71 to FQ73), for admin, as one
 * command (T54): the receipt; the case `FOR UPDATE` (NOT_FOUND if there's none); for a pickup problem not
 * resolved, its request and reservation in ADR-042's order (ADR-057), with the variant and the line between
 * them for reservation_cancelled, which releases the units; the clock and the
 * policy after them (T1); `If-Match` (missing INVALID_REQUEST, stale VERSION_CONFLICT). Resolve: an open or
 * in-review case, else STATE_CONFLICT; a case holding its reservation now with hold_lifted or
 * reservation_cancelled, one holding nothing with closed, else INVALID_REQUEST naming `outcome`.
 * hold_lifted: the reservation's deadline becomes the time left when the hold began, counted from now, and
 * never less than FQ47's window from now (FQ73), moved to the end of the branch's next opening period if
 * it would fall while the branch is closed (FQ47), the lapse due then; reservation_cancelled: the
 * reservation released once (`endHold`, reading `resolved`, its code void, its purchase cancelled) and its
 * request active again, as a cancellation leaves it. Answer an appeal: an appealed case, else
 * STATE_CONFLICT; it reads resolved again with the answer, the resolution as it was (FQ72). Each in the
 * history and the audit trail with the internal reason, and its events with ids only (T46), a case Studio
 * opened none.
 */
export async function resolveStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Decision;
  const operationId = "resolveStudioSupportCase";
  const prepared = await studioReceipt(deps, request, reply, operationId, caseId);
  if ("answered" in prepared) return prepared.answered;
  const { receipt } = prepared;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = studioActor(request, operationId, await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const locked = await lockCaseAndOrder(tx, caseId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      // A pickup problem not resolved may still hold its reservation: its locks, in ADR-042's order; the
      // variant and the line only for a cancellation, which releases the units.
      const cancelling = body.action === "resolve" && body.outcome === "reservation_cancelled";
      const [facts] = await tx<HeldFacts[]>`
        SELECT r.id AS reservation_id, r.intent_id, r.variant_id, r.branch_id, r.condition, r.pickup_hours,
               (EXTRACT(EPOCH FROM c.hold_left) * 1000000)::int8::text AS hold_left_us
        FROM app.support_case c JOIN app.reservation r ON r.id = c.reservation_id
        WHERE c.id = ${caseId} AND c.kind = 'pickup_problem' AND c.resolved_at IS NULL
      `;
      if (facts !== undefined) {
        await lockIntentOf(tx, facts.intent_id);
        if (cancelling) await lockVariants(tx, [facts.variant_id], "share");
      }
      const line =
        facts === undefined || !cancelling
          ? undefined
          : await lockLine(tx, { branchId: facts.branch_id, variantId: facts.variant_id, condition: facts.condition });
      const held = facts === undefined ? undefined : await reservationAt(tx, facts.reservation_id, true);
      const now = await deps.clock.sample(tx);
      const operator = await caseActor(tx, request, operationId, caseId, locked, now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      const at = pgInstant(now.epochMicroseconds);

      if (body.action === "answer_appeal") {
        if (locked.state !== "appealed" || locked.decision_waits) return { refusal: "STATE_CONFLICT" };
        await addEvent(
          tx,
          caseId,
          { kind: "appeal_answered", text: body.message, photos: 0, operatorId: operator.userId },
          now,
        );
        const version = await bumpCase(
          tx,
          caseId,
          now,
          tx`state = 'resolved', appeal_answer = ${body.message}, appeal_reason = ${body.reason},
             answered_by = ${operator.userId}, answered_at = ${at}, next_news_at = NULL`,
        );
        // A sale found supplied as agreed stays so: its money is no longer held, and its shop reads that again (FQ128).
        const kept = locked.decision === "supplied_as_agreed" ? await sideOf(tx, caseId) : undefined;
        if (kept !== undefined) await keepSide(tx, kept, { operatorId: operator.userId, requestId: request.id }, now);
        await decided(
          tx,
          request,
          operator.userId,
          locked,
          caseId,
          "support_case.answer_appeal",
          body.reason,
          version,
          now,
        );
        const value = await studioCase(tx, deps, request, caseId, now);
        return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
      }

      if (locked.state !== "open" && locked.state !== "in_review") return { refusal: "STATE_CONFLICT" };
      // About the shop of a payment, it's decided instead, as previewed (./studio-decisions.ts; FQ128); money to get back
      // ends by itself (./money-recovery.ts); and what nobody collected, either way (./purchase-cases.ts).
      if (aboutShop(locked.problem) || locked.kind === "money_recovery" || locked.kind === "purchase_not_collected")
        return { refusal: "STATE_CONFLICT" };
      // What the shop couldn't supply is closed for Studio alone: nobody else reads it (FQ140).
      const { message = null } = body;
      if ((locked.kind === "purchase_not_supplied") !== (message === null))
        return { refusal: "INVALID_REQUEST", facts: { param: "message" } };
      const holding = held !== undefined && held.stored === "reserved" && held.on_hold;
      const fits = holding ? body.outcome !== "closed" : body.outcome === "closed";
      if (!fits) return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
      let newDeadline: bigint | null = null;
      if (holding && facts !== undefined) {
        if (body.outcome === "hold_lifted") {
          // FQ73's default: the time that was left when the hold began, counted again from now, and never
          // less than FQ47's window from now; as FQ47 has it, never an instant the branch is closed by its
          // hours, but the end of its next opening period then (`holdDeadline` from `now + beyond`, so from
          // now plus the greater of the time left and the 24 hours).
          const left = fromMicros(facts.hold_left_us) ?? 0n;
          const beyond = left > HOLD_LIFETIME ? left - HOLD_LIFETIME : 0n;
          newDeadline = holdDeadline(now.epochMicroseconds + beyond, facts.pickup_hours);
          await liftHold(tx, held, newDeadline, request.id, now);
        } else {
          if (line === undefined) throw new Error("studio-support: a cancellation's line wasn't locked");
          const released = await releaseLapsed(tx, line, now);
          await endHold(tx, released, held, { state: "resolved", key: receipt.key, requestId: request.id }, now);
          // Open again, unless Studio removed the request since the reservation, which it kept (FQ74).
          if (facts.intent_id !== null) {
            await tx`
              UPDATE app.intent
              SET state = CASE WHEN state = 'removed' THEN state ELSE 'active' END, reserved_until = NULL,
                  version = version + 1, updated_at = ${at}
              WHERE id = ${facts.intent_id}
            `;
          }
        }
      }
      await addEvent(tx, caseId, { kind: "resolved", text: message, photos: 0, operatorId: operator.userId }, now);
      const version = await bumpCase(
        tx,
        caseId,
        now,
        tx`state = 'resolved', outcome = ${body.outcome}, resolution_message = ${message},
           resolution_reason = ${body.reason}, resolved_by = ${operator.userId}, resolved_at = ${at},
           new_deadline = ${newDeadline === null ? null : pgInstant(newDeadline)}, next_news_at = NULL`,
      );
      // The shop's own case: what it reads is what's written here.
      const side = await sideOf(tx, caseId);
      const by = { operatorId: operator.userId, requestId: request.id };
      if (side !== undefined && message !== null)
        await decideSide(tx, side, { outcome: "closed" }, { message, ...by }, now);
      await decided(tx, request, operator.userId, locked, caseId, "support_case.resolve", body.reason, version, now);
      const value = await studioCase(tx, deps, request, caseId, now);
      return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
    },
    finishForOperator(deps, request, operationId, caseId),
  );
}

/**
 * A decision's audit row, with its internal reason, and its event with ids only (T46, T55); none for a case Studio or a
 * shop opened, which has no buyer to tell (StudioSupportCase.opened_by).
 */
async function decided(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  operatorId: string,
  locked: Pick<LockedCase, "opened_by">,
  caseId: string,
  action: "support_case.resolve" | "support_case.answer_appeal",
  reason: string,
  version: number,
  now: ServerNow,
): Promise<void> {
  await audit(tx, {
    actorId: operatorId,
    action,
    targetType: "support_case",
    targetId: caseId,
    reason,
    requestId: request.id,
    now,
  });
  if (locked.opened_by !== "buyer") return;
  await outbox(tx, {
    type: action === "support_case.answer_appeal" ? "support_case.updated" : "support_case.resolved",
    aggregateType: "support_case",
    aggregateId: caseId,
    aggregateVersion: version,
    requestId: request.id,
    now,
    payload: { case_id: caseId },
  });
}

/**
 * Lifts a held reservation's hold (FQ73): no longer `on_hold`, due at `deadline`, one version up; its request
 * reserved until then, one version up, or still removed with no end if Studio removed it (0035; FQ74); the lapse due then (`jobAt`); `reservation.hold_lifted` with ids
 * only (T46).
 */
async function liftHold(
  tx: postgres.TransactionSql,
  held: Omit<Held, "user_id" | "quantity">,
  deadline: bigint,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const until = pgInstant(deadline);
  const version = held.version + 1;
  await tx`
    UPDATE app.reservation SET on_hold = false, deadline = ${until}, version = ${version}, updated_at = ${at}
    WHERE id = ${held.id}
  `;
  if (held.intent_id !== null) {
    await tx`
      UPDATE app.intent
      SET reserved_until = CASE WHEN state = 'removed' THEN NULL ELSE ${until}::timestamptz END,
          version = version + 1, updated_at = ${at}
      WHERE id = ${held.intent_id}
    `;
  }
  await jobAt(tx, "reservation.lapse", held.id, newId("job"), deadline, now);
  await outbox(tx, {
    type: "reservation.hold_lifted",
    aggregateType: "reservation",
    aggregateId: held.id,
    aggregateVersion: version,
    requestId,
    now,
    payload: idsOf(held),
  });
}
