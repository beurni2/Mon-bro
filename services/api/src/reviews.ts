// Reviews of a purchase handed over, slice 6's second part (the contract's createReview,
// listBranchReviews, respondToReview and reportReview; B24; spec §14, §20; FQ44, FQ70; T6, T7, T8, T13,
// T20, T46, T54; docs/plans/stage-2-reviews.md).
//
// A purchase's buyer reviews it once, after the handover (spec §20: "Review eligibility follows completed
// verified handover"): five ratings kept apart, an optional text without a phone number (T13), public at
// once as FQ44 says, never with the buyer's name, dated only by the handover's month. The branch's owner or
// a manager there (`manage_branches`, FQ70) reads every review of the branch, responds once, publicly, and
// may report one to Studio, which alone keeps or hides it (slice 8); a shop never edits or removes a review.
// Each write is one command (T54): the policy, the key, the review's purchase locked (ADR-042's purchase:
// every write on a review takes it, so T24's order gains no object, docs/plans/stage-2-reviews.md section 2),
// the policy again with the clock after it, the checks, the write with its event (ids only, T46), the
// receipt. A buyer who works at the shop never reviews it (FQ87).

import { holdsPhoneNumber } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person, StaffRole } from "./authz/actor.ts";
import { CAPABILITIES_BY_ROLE } from "./authz/capabilities.ts";
import { idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Receipt } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { mayOwn } from "./purchases.ts";
import { callerId, readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { branchReviewOf, myReviewOf, reviewRows, type ReviewRow } from "./review-reads.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

/** The contract's ReviewCreate. */
interface ReviewBody {
  readonly price_compliance: number;
  readonly accuracy: number;
  readonly availability: number;
  readonly service: number;
  readonly collection: number;
  readonly text?: string;
}

/** The contract's ReportReason. */
type Reason = "prohibited" | "contact_details" | "abusive" | "spam" | "other";

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/**
 * The roles whose capabilities hold `manage_branches` (the owner and a manager: FQ35's and FQ70's defaults),
 * as the authorization module gives them. 0030's checks take a response's and a report's grant as the owner's
 * or a manager's: a change that gives another role the capability fails here, as the API starts, until
 * 0030's `app.manages_reviews` and this module follow it.
 */
const MANAGERS = (Object.keys(CAPABILITIES_BY_ROLE) as StaffRole[]).filter((role) =>
  CAPABILITIES_BY_ROLE[role].includes("manage_branches"),
);
if (MANAGERS.some((role) => role !== "owner" && role !== "manager")) {
  throw new Error("reviews: a role other than the owner's or a manager's manages branches; see 0030's reviews");
}

// ---- The policies.

interface Managing {
  readonly person: Person;
  readonly now: ServerNow;
  readonly branch: { readonly id: string; readonly merchantId: string };
}

/**
 * The policy on a branch's reviews (`manage_branches` there, FQ70; T20), with the grants held when `hold`
 * (after a command's lock, so a revocation it waited for is seen: ./pro.ts): the branch's other staff
 * FORBIDDEN; anyone else, and any branch that isn't there, NOT_FOUND (T7).
 */
async function mayManage(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  hold: boolean,
): Promise<Managing | Refused> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, hold);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "branch.capability", branch, capability: "manage_branches" },
    hold,
  );
  return "refusal" in who ? who : { ...who, branch };
}

/**
 * Whether the review is the branch's (another branch's reads as a missing one, T7); with `lock`, its purchase
 * locked `FOR NO KEY UPDATE`, as every write on the review locks it (the review's purchase and branch never
 * change, so nothing is read again after the lock).
 */
async function reviewAt(tx: postgres.TransactionSql, reviewId: string, branchId: string, lock: boolean) {
  const [row] = await tx<{ purchase_id: string }[]>`
    SELECT purchase_id FROM app.review WHERE id = ${reviewId} AND branch_id = ${branchId}`;
  if (row === undefined) return false;
  if (lock) await tx`SELECT 1 FROM app.purchase WHERE id = ${row.purchase_id} FOR NO KEY UPDATE`;
  return true;
}

/**
 * The caller's grant a response or a report is recorded under: the owner's first, else their grant at the
 * branch that gives `manage_branches` (as ./purchases.ts `confirmingGrant` picks the handover's).
 */
async function managingGrant(tx: postgres.TransactionSql, who: Managing): Promise<string | undefined> {
  const at = pgInstant(who.now.epochMicroseconds);
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM app.staff_grant
    WHERE user_id = ${who.person.userId} AND merchant_id = ${who.branch.merchantId} AND starts_at <= ${at}
      AND (ends_at IS NULL OR ends_at > ${at}) AND (revoked_at IS NULL OR revoked_at > ${at})
      AND ((role = 'owner' AND branch_id IS NULL) OR (branch_id = ${who.branch.id} AND role = ANY(${[...MANAGERS]})))
    ORDER BY (role = 'owner') DESC, id
    LIMIT 1
  `;
  return row?.id;
}

async function readReview(tx: postgres.TransactionSql, reviewId: string): Promise<ReviewRow> {
  const [row] = await reviewRows(tx, tx`v.id = ${reviewId}`);
  if (row === undefined) throw new Error("reviews: a review went missing in its own transaction");
  return row;
}

/** The command's receipt for a branch's write on one of its reviews: replayed only to whom the policy allows. */
function branchReceipt(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  key: string,
  branchId: string,
  reviewId: string,
): Receipt {
  return {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx) => {
      const who = await mayManage(deps, tx, request, branchId, false);
      if ("refusal" in who) return who;
      return (await reviewAt(tx, reviewId, branchId, false)) ? undefined : NOT_FOUND;
    },
  };
}

/** Without a key: the policy's and the lookup's answer first (T7), then INVALID_REQUEST naming the header. */
async function keyless(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  branchId: string,
  reviewId: string,
): Promise<FastifyReply> {
  const found = await deps.sql.begin(async (tx) => {
    const who = await mayManage(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    return (await reviewAt(tx, reviewId, branchId, false)) ? undefined : NOT_FOUND;
  });
  if (found !== undefined) return problem(reply, found.refusal, found.facts);
  return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
}

// ---- The buyer's review.

/**
 * Reviews a purchase (createReview; B24; spec §20), for its buyer alone (`reservation.own`; anyone else
 * NOT_FOUND, T7): with a key; the purchase locked, the policy again and the clock after it; not handed over,
 * already reviewed, or bought by someone who works at the shop (at the handover or since, FQ87),
 * STATE_CONFLICT; a phone number in the text, INVALID_REQUEST naming `text` (T13); else the review, dated by
 * the handover's month in its locality's time (FQ44), with `review.created` (ids only), and `MyReview` as the
 * receipt. A retry with the key answers it.
 */
export async function createReview(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { purchase_id: purchaseId } = request.params as { purchase_id: string };
  const body = request.body as ReviewBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const who = await deps.sql.begin((tx) => mayOwn(deps, tx, request, purchaseId));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: "createReview",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx) => {
      const who = await mayOwn(deps, tx, request, purchaseId);
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayOwn(deps, tx, request, purchaseId);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR NO KEY UPDATE`;
    // The policy again after the lock, at the clock read after it (T1, T54).
    const who = await mayOwn(deps, tx, request, purchaseId);
    if ("refusal" in who) return who;
    const at = pgInstant(who.now.epochMicroseconds);
    const [state] = await tx<{ handed_over: boolean; reviewed: boolean; shop_staff: boolean }[]>`
      SELECT d.id IS NOT NULL AS handed_over,
             EXISTS (SELECT 1 FROM app.review v WHERE v.purchase_id = p.id) AS reviewed,
             d.id IS NOT NULL AND app.works_at_merchant(r.user_id, b.merchant_id, d.handed_over_at, ${at}) AS shop_staff
      FROM app.purchase p
      JOIN app.reservation r ON r.id = p.reservation_id
      JOIN app.branch b ON b.id = r.branch_id
      LEFT JOIN app.redemption d ON d.purchase_id = p.id
      WHERE p.id = ${purchaseId}
    `;
    if (state === undefined || !state.handed_over || state.reviewed || state.shop_staff) return CONFLICT;
    if (body.text !== undefined && holdsPhoneNumber(body.text)) return invalid("text");
    const id = newId("rev");
    const [made] = await tx<{ branch_id: string }[]>`
      INSERT INTO app.review (id, purchase_id, branch_id, user_id, price_compliance, accuracy, availability,
                              service, collection, text, purchase_month, created_at)
      SELECT ${id}, p.id, r.branch_id, r.user_id, ${body.price_compliance}, ${body.accuracy}, ${body.availability},
             ${body.service}, ${body.collection}, ${body.text ?? null},
             pg_catalog.to_char(pg_catalog.timezone(l.time_zone, d.handed_over_at), 'YYYY-MM'), ${at}
      FROM app.purchase p
      JOIN app.reservation r ON r.id = p.reservation_id
      JOIN app.redemption d ON d.purchase_id = p.id
      JOIN app.zone z ON z.id = d.zone_id
      JOIN app.locality l ON l.id = z.locality_id
      WHERE p.id = ${purchaseId}
      RETURNING branch_id
    `;
    if (made === undefined) throw new Error("reviews: a handed-over purchase lost its redemption under its lock");
    // A review's first event: its own aggregate, version 1 (it never changes but by Studio's decision).
    await outbox(tx, {
      type: "review.created",
      aggregateType: "review",
      aggregateId: id,
      aggregateVersion: 1,
      requestId: request.id,
      now: who.now,
      payload: { review_id: id, branch_id: made.branch_id },
    });
    return {
      ok: {
        status: 201,
        audience: "self",
        schema: "MyReview",
        value: myReviewOf(await readReview(tx, id)),
        now: who.now,
      },
    };
  });
}

// ---- The branch's reviews.

/**
 * The branch's reviews (listBranchReviews), for its owner or a manager there (FQ70): every one, those Studio
 * hid included, with its response, whether Studio hid it and whether the branch's report waits; the newest
 * month first, then by id, never by the instant it was written, which a shop could match to its handovers
 * (FQ44: the month alone; ids are random). The cursor names the last review shown, of this branch; one naming
 * none answers INVALID_REQUEST naming `cursor`, whatever it names (T7). Never the buyer, the purchase or a day.
 */
export async function listBranchReviews(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayManage(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    // The newest month first, then the id in code-point order, both descending, in 0030's `review_by_branch`
    // order, so the index serves it (a month is `YYYY-MM`: every collation orders it alike).
    let after: { month: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ purchase_month: string }[]>`
        SELECT v.purchase_month FROM app.review v WHERE v.id = ${query.cursor} AND v.branch_id = ${branchId}
      `;
      if (from === undefined) return { invalid: "cursor" };
      after = { month: from.purchase_month, id: query.cursor };
    }
    const rows = await reviewRows(
      tx,
      tx`v.branch_id = ${branchId}
         AND (${after === null}
              OR (v.purchase_month, v.id COLLATE "C") < (${after?.month ?? ""}::text, ${after?.id ?? ""}::text COLLATE "C"))
         ORDER BY v.purchase_month DESC, v.id COLLATE "C" DESC
         LIMIT ${limit + 1}`,
    );
    const branch = await readBranchRef(tx, branchId);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => branchReviewOf(row, branch)),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchReviewPage", answer.page);
}

/**
 * The branch's one public response to a review (respondToReview; spec §20), by its owner or a manager there
 * (FQ70): another branch's review NOT_FOUND (T7); with a key; its purchase locked, the policy again with the
 * grants held and the clock after it; a review answered already, or hidden by Studio, STATE_CONFLICT; a phone
 * number in the text, INVALID_REQUEST naming `text` (T13); else the response, under the caller's grant (kept,
 * never shown), with `review.responded`, and the review as the branch reads it as the receipt. A retry with the
 * key answers it as the branch reads it now (`hiddenSince`): once Studio hid the review, without its text (FQ91).
 */
export async function respondToReview(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, review_id: reviewId } = request.params as { branch_id: string; review_id: string };
  const body = request.body as { text: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return keyless(deps, request, reply, branchId, reviewId);
  const receipt = branchReceipt(deps, request, "respondToReview", key, branchId, reviewId);
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = await mayManage(deps, tx, request, branchId, false);
      if ("refusal" in first) return first;
      if (!(await reviewAt(tx, reviewId, branchId, true))) return NOT_FOUND;
      const who = await mayManage(deps, tx, request, branchId, true);
      if ("refusal" in who) return who;
      const row = await readReview(tx, reviewId);
      if (row.hidden || row.response_text !== null) return CONFLICT;
      if (holdsPhoneNumber(body.text)) return invalid("text");
      const grantId = await managingGrant(tx, who);
      if (grantId === undefined) throw new Error("reviews: the policy allowed a response no grant gives");
      const id = newId("rsp");
      await tx`
      INSERT INTO app.review_response (id, review_id, branch_id, user_id, grant_id, text, created_at)
      VALUES (${id}, ${reviewId}, ${branchId}, ${who.person.userId}, ${grantId}, ${body.text},
              ${pgInstant(who.now.epochMicroseconds)})
    `;
      await outbox(tx, {
        type: "review.responded",
        aggregateType: "review",
        aggregateId: reviewId,
        aggregateVersion: 1,
        requestId: request.id,
        now: who.now,
        payload: { review_id: reviewId, branch_id: branchId, response_id: id },
      });
      return {
        ok: {
          status: 201,
          audience: "branch",
          schema: "BranchReview",
          value: branchReviewOf(await readReview(tx, reviewId), await readBranchRef(tx, branchId)),
          now: who.now,
        },
      };
    },
    hiddenSince(deps),
  );
}

/**
 * `runCommand`'s finish for a response: a review Studio hid since answers marked hidden, without its text, as
 * its branch reads it now (FQ91; ./review-reads.ts `branchReviewOf`). Studio's hiding empties the stored copy
 * too (./studio-moderation.ts `decideStudioReviewReport`).
 */
const hiddenSince =
  (deps: Deps) =>
  async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const [row] = await deps.sql.begin(
      (tx) => tx<{ hidden: boolean }[]>`
        SELECT hidden_at IS NOT NULL AS hidden FROM app.review WHERE id = ${String(answer.id)}
      `,
    );
    if (row?.hidden !== true) return { ...answer };
    return { ...Object.fromEntries(Object.entries(answer).filter(([name]) => name !== "text")), hidden: true };
  };

/**
 * A branch's report of one of its reviews to Studio (reportReview; spec §20), by its owner or a manager there
 * (FQ70): another branch's review NOT_FOUND (T7); with a key; its purchase locked, the policy again with the
 * grants held and the clock after it; a review Studio hid STATE_CONFLICT (nothing left to hide; the purchase's
 * lock orders it with Studio's decision, ./studio-moderation.ts); the branch's report Studio hasn't decided
 * yet, if there is one, answers (reporting again changes nothing), else a new one, with `review.reported`, so
 * a review Studio kept may be reported again. The review stays public until Studio decides; its author isn't
 * told who reported it.
 */
export async function reportReview(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, review_id: reviewId } = request.params as { branch_id: string; review_id: string };
  const body = request.body as { reason: Reason; note?: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return keyless(deps, request, reply, branchId, reviewId);
  const receipt = branchReceipt(deps, request, "reportReview", key, branchId, reviewId);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayManage(deps, tx, request, branchId, false);
    if ("refusal" in first) return first;
    if (!(await reviewAt(tx, reviewId, branchId, true))) return NOT_FOUND;
    const who = await mayManage(deps, tx, request, branchId, true);
    if ("refusal" in who) return who;
    const [shown] = await tx`SELECT 1 FROM app.review WHERE id = ${reviewId} AND hidden_at IS NULL`;
    if (shown === undefined) return CONFLICT;
    const [open] = await tx<{ id: string; received_us: string }[]>`
      SELECT id, (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS received_us
      FROM app.review_report
      WHERE review_id = ${reviewId} AND branch_id = ${branchId} AND decided_at IS NULL
    `;
    let report = open === undefined ? undefined : { id: open.id, receivedUs: BigInt(open.received_us) };
    if (report === undefined) {
      const grantId = await managingGrant(tx, who);
      if (grantId === undefined) throw new Error("reviews: the policy allowed a report no grant gives");
      const id = newId("rrp");
      await tx`
        INSERT INTO app.review_report (id, review_id, branch_id, user_id, grant_id, reason, note, created_at)
        VALUES (${id}, ${reviewId}, ${branchId}, ${who.person.userId}, ${grantId}, ${body.reason},
                ${body.note ?? null}, ${pgInstant(who.now.epochMicroseconds)})
      `;
      await outbox(tx, {
        type: "review.reported",
        aggregateType: "review",
        aggregateId: reviewId,
        aggregateVersion: 1,
        requestId: request.id,
        now: who.now,
        payload: { review_id: reviewId, branch_id: branchId, report_id: id },
      });
      report = { id, receivedUs: who.now.epochMicroseconds };
    }
    return {
      ok: {
        status: 201,
        audience: "branch",
        schema: "ReportReceipt",
        value: { id: report.id, received_at: contractInstant(report.receivedUs) },
        now: who.now,
      },
    };
  });
}
