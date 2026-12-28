// A shop's cases, for whoever may read them at its branch (the contract's listBranchCases, createBranchCase,
// getBranchCase, addBranchCaseMessage and appealBranchCase; M19; spec §17, §18, §19; T1, T6, T7, T9, T14, T20, T24, T54; FQ128;
// docs/plans/stage-4-disputes.md). An owner reads them all; a manager those about a sale, a dispute or a restriction; a
// finance role those about a payout (docs/plans/stage-4-shop-finances.md section 5). What a side holds and says is ./shop-side.ts's.
//
// Locks (T24, ADR-057, ADR-077): an answer takes its support case `FOR UPDATE`, its order, then the uploads. A new case takes the
// order or the payout it's about, or its branch when it's about the restriction, so two can't both be the first; then the
// uploads. The
// clock and the policy, its grants held, come after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide, type BranchCaseKind, type BranchFacts } from "./authz/decide.ts";
import {
  idempotencyKey,
  requestHash,
  runCommand,
  type Finish,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { payoutRows } from "./money/payout-reads.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import {
  answerFromSide,
  appealSide,
  branchCase,
  mayAdd,
  openSide,
  sideOf,
  sideRows,
  sideSummary,
  type SideKind,
} from "./shop-side.ts";
import { sideWaits } from "./side-state.ts";
import { addEvent, bumpCase, bumpFollowing, insertCase, lockCaseAndOrder, signEvidence } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";

type Tx = postgres.TransactionSql;

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const ABOUT_NOTHING: Refused = { refusal: "NOT_FOUND", facts: { param: "about" } };

/** Every kind a side has. */
const KINDS: readonly SideKind[] = ["dispute", "sale", "payout", "restriction", "payment_taken_back", "not_collected"];

interface AtBranch {
  readonly person: Person;
  readonly now: ServerNow;
  readonly branch: BranchFacts;
}

/** The policy on one kind of the branch's cases (`branch.case`), with its grants held when `hold`; a branch that isn't there is missing (T7). */
async function may(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  branchId: string,
  kind: BranchCaseKind,
  hold: boolean,
): Promise<AtBranch | Refused> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, hold);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "branch.case", branch, kind }, hold);
  return "refusal" in who ? who : { ...who, branch };
}

/** Who may read some of the branch's cases, and which kinds: staff who may read none are refused (FORBIDDEN). */
async function mayRead(deps: Deps, tx: Tx, request: FastifyRequest, branchId: string, hold: boolean) {
  let refused: Refused = NOT_FOUND;
  for (const kind of KINDS) {
    const who = await may(deps, tx, request, branchId, kind, hold);
    if ("refusal" in who) {
      refused = who;
      continue;
    }
    const { person, now, branch } = who;
    return {
      ...who,
      kinds: KINDS.filter((each) => decide(person, { action: "branch.case", branch, kind: each }, now).allowed),
    };
  }
  return refused;
}

/** One of the branch's cases that the caller may read, with the support case it's a side of; any other is missing (T7, T9). */
async function mayReadOne(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  { branchId, sideId }: { readonly branchId: string; readonly sideId: string },
  hold = false,
) {
  const who = await mayRead(deps, tx, request, branchId, hold);
  if ("refusal" in who) return who;
  const [row] = await tx<{ case_id: string }[]>`
    SELECT case_id FROM app.branch_case
    WHERE id = ${sideId} AND branch_id = ${branchId} AND kind = ANY (${[...who.kinds]})
  `;
  return row === undefined ? NOT_FOUND : { ...who, caseId: row.case_id };
}

const callerId = (request: FastifyRequest): string => {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
};

/** Signs the case's own photos for whoever reads it, after the transaction (T14, T24). */
const signed =
  (deps: Deps): Finish =>
  async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signEvidence(deps, out);
    return out;
  };

// ---- The reads.

/** Where a page ended, as it saw it: the case's group, when its shop's side last changed, and its id. */
const CURSOR = /^([012])\.(\d{1,18})\.([A-Za-z0-9_-]{1,64})$/u;
/** A question that waits first, then the cases not resolved. */
const GROUP = (tx: Tx) => tx`(CASE WHEN ${sideWaits(tx)} THEN 0 WHEN b.state = 'resolved' THEN 2 ELSE 1 END)`;

/** « Assistance » in Boutique (listBranchCases; M19): the branch's cases the caller may read. */
export async function listBranchCases(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    const from = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
    if (from === null) return { invalid: "cursor" };
    const place = tx`${GROUP(tx)}, -(extract(epoch FROM b.updated_at) * 1000000)::int8, b.id COLLATE "C"`;
    const after =
      from === undefined
        ? tx`true`
        : tx`(${place}) > (${from[1] ?? ""}::int4, -(${from[2] ?? ""}::int8), ${from[3] ?? ""} COLLATE "C")`;
    const rows = await sideRows(
      tx,
      tx`b.branch_id = ${branchId} AND b.kind = ANY (${who.kinds})
         AND ${query.state === undefined ? tx`true` : tx`b.state = ${query.state}`} AND ${after}
         ORDER BY ${place} LIMIT ${limit + 1}`,
      who.now,
    );
    const branch = await readBranchRef(tx, branchId);
    const items = [];
    for (const row of rows.slice(0, limit)) items.push(await sideSummary(tx, deps, row, branch, who.now));
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    const group = last && (last.waits ? 0 : last.state === "resolved" ? 2 : 1);
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: `${String(group)}.${last.updated_us}.${last.id}` }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchCasePage", answer.page);
}

/** One of them (getBranchCase; M19). */
export async function getBranchCase(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, case_id: sideId } = request.params as { branch_id: string; case_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayReadOne(deps, tx, request, { branchId, sideId });
    return "refusal" in who ? who : { value: await branchCase(tx, deps, sideId, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "BranchCase", await signed(deps)(answer.value));
}

/** Mon Bro's questions that wait for the branch, for whoever reads its cases (BranchDashboard.case_questions); null for one who reads none. */
export async function questionsWaiting(
  tx: Tx,
  person: Person,
  branch: BranchFacts,
  now: ServerNow,
): Promise<number | null> {
  const reads = (kind: BranchCaseKind) => decide(person, { action: "branch.case", branch, kind }, now).allowed;
  if (!KINDS.some(reads)) return null;
  const [row] = await tx<{ n: number }[]>`
    SELECT count(*)::int4 AS n FROM app.branch_case b
    WHERE b.branch_id = ${branch.id} AND b.kind = ANY (${KINDS.filter(reads)}) AND ${GROUP(tx)} = 0
  `;
  return row?.n ?? 0;
}

// ---- What the shop writes.

/**
 * Whether `ids` may be attached by the caller: each their own upload for this shop, made as a case's photo, attached
 * nowhere yet and not discarded, else missing, naming them (T7); then each ready. Read after the uploads' lock.
 */
async function photosRefused(tx: Tx, who: AtBranch, ids: readonly string[]): Promise<Refused | undefined> {
  if (ids.length === 0) return undefined;
  const rows = await tx<{ status: string }[]>`
    SELECT u.status FROM app.upload u
    WHERE u.id = ANY (${[...ids]}) AND u.merchant_id = ${who.branch.merchantId} AND u.uploader_id = ${who.person.userId}
      AND u.purpose = 'case_evidence' AND u.status <> 'discarded'
      AND NOT EXISTS (SELECT 1 FROM app.branch_case_photo p WHERE p.upload_id = u.id)
  `;
  const facts = { param: "photo_upload_ids" };
  if (rows.length !== ids.length) return { refusal: "NOT_FOUND", facts };
  return rows.every(({ status }) => status === "ready") ? undefined : { refusal: "MEDIA_NOT_READY", facts };
}

/** The receipt of a shop's command, or the answer to one without a key: the policy's first (T7). */
async function receiptOf(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  mayReplay: (tx: Tx) => Promise<Refusing>,
): Promise<{ readonly receipt: Receipt } | { readonly answered: FastifyReply }> {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    return {
      answered: await (refused === undefined
        ? problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" })
        : problem(reply, refused.refusal, refused.facts)),
    };
  }
  const hash = requestHash(request.method, request.url, request.body);
  return { receipt: { callerId: callerId(request), operationId, key, hash, mayReplay } };
}

const refusedOnly = (who: object | Refused): Refusing => ("refusal" in who ? who : undefined);

interface Create {
  readonly about:
    | { readonly type: "sale"; readonly sale_id: string }
    | { readonly type: "payout"; readonly payout_id: string }
    | { readonly type: "restriction" };
  readonly statement: string;
  readonly photo_upload_ids?: readonly string[];
}

/** Of the branch's cases `b`: those about the same thing. */
const SAME_THING = (tx: Tx, about: Create["about"]) => {
  if (about.type === "sale") return tx`b.order_id = ${about.sale_id}`;
  return about.type === "payout" ? tx`b.payout_id = ${about.payout_id}` : tx`b.kind = 'restriction'`;
};

/**
 * « Nouveau dossier » (createBranchCase; M19), as one command (T54): the policy on what it's about; then the lock that
 * makes one case the first, the order's, the payout's or the branch's; the uploads; the policy again, at the clock after
 * them. A sale of this branch's with its final price, or a payout of its own that it may read, else missing, naming
 * `about`. A payout that was sent: until then its sales may all leave it. The restriction in force, and nothing open about
 * the same thing, a dispute included, else STATE_CONFLICT. It holds no money.
 */
export async function createBranchCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const { about, statement, photo_upload_ids: photoIds = [] } = request.body as Create;
  const prepared = await receiptOf(deps, request, reply, "createBranchCase", async (tx) =>
    refusedOnly(await may(deps, tx, request, branchId, about.type, false)),
  );
  if ("answered" in prepared) return prepared.answered;
  return runCommand(
    deps,
    reply,
    prepared.receipt,
    async (tx): Promise<Outcome> => {
      const first = await may(deps, tx, request, branchId, about.type, false);
      if ("refusal" in first) return first;
      const { merchantId } = first.branch;
      if (about.type === "sale")
        await tx`SELECT 1 FROM app.paid_order WHERE id = ${about.sale_id} AND branch_id = ${branchId} FOR UPDATE`;
      if (about.type === "payout")
        await tx`SELECT 1 FROM app.payout WHERE id = ${about.payout_id} AND branch_id = ${branchId} FOR UPDATE`;
      if (about.type === "restriction") await branchFacts(tx, branchId, true);
      await lockUploads(tx, merchantId, photoIds);
      const who = await may(deps, tx, request, branchId, about.type, true);
      if ("refusal" in who) return who;
      const { person, now } = who;

      if (about.type === "payout") {
        const [payout] = await payoutRows(tx, tx`p.id = ${about.payout_id} AND p.branch_id = ${branchId}`, now, false);
        if (payout === undefined) return ABOUT_NOTHING;
        if (payout.state === "preparing") return CONFLICT;
      }
      if (about.type === "sale") {
        const [sale] = await tx`
          SELECT 1 FROM app.paid_order
          WHERE id = ${about.sale_id} AND branch_id = ${branchId} AND final_price_xof IS NOT NULL
        `;
        if (sale === undefined) return ABOUT_NOTHING;
      }
      const photos = await photosRefused(tx, who, photoIds);
      if (photos !== undefined) return photos;
      const [facts] = await tx<{ restricted: boolean; open: boolean }[]>`
        SELECT app.branch_suspended(${branchId})
                 OR EXISTS (SELECT 1 FROM app.verification v
                            WHERE v.merchant_id = ${merchantId} AND v.status = 'restricted') AS restricted,
               EXISTS (SELECT 1 FROM app.branch_case b
                       WHERE b.branch_id = ${branchId} AND b.state <> 'resolved'
                         AND ${SAME_THING(tx, about)}) AS open
      `;
      if (facts?.open !== false || (about.type === "restriction" && !facts.restricted)) return CONFLICT;

      const caseId = newId("cas");
      const at = pgInstant(now.epochMicroseconds);
      await insertCase(tx, {
        id: caseId,
        openedBy: "shop",
        openerId: person.userId,
        kind: `shop_${about.type}`,
        statement,
        at,
      });
      await addEvent(tx, caseId, { kind: "opened", text: statement, photos: photoIds.length, operatorId: null }, now);
      const side = {
        caseId,
        branch: who.branch,
        kind: about.type,
        orderId: about.type === "sale" ? about.sale_id : null,
        payoutId: about.type === "payout" ? about.payout_id : null,
        shops: { staffId: person.userId, statement, photoIds },
      };
      const value = await branchCase(tx, deps, await openSide(tx, side, request.id, now), now);
      return { ok: { status: 201, audience: "branch", schema: "BranchCase", value, now } };
    },
    signed(deps),
  );
}

/**
 * « Envoyer ma réponse » (addBranchCaseMessage; M19), as one command (T54): the case locked, then the uploads; the
 * policy again, at the clock after them. It answers the question that waits, its time passed or not (FQ128); a case the
 * shop can't add to any more, STATE_CONFLICT. Its customer never reads it, nor learns of it (T9).
 */
export async function addBranchCaseMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, case_id: sideId } = request.params as { branch_id: string; case_id: string };
  const { text, photo_upload_ids: photoIds = [] } = request.body as Partial<Pick<Create, "photo_upload_ids">> & {
    readonly text?: string;
  };
  const at = { branchId, sideId };
  const prepared = await receiptOf(deps, request, reply, "addBranchCaseMessage", async (tx) =>
    refusedOnly(await mayReadOne(deps, tx, request, at)),
  );
  if ("answered" in prepared) return prepared.answered;
  return runCommand(
    deps,
    reply,
    prepared.receipt,
    async (tx): Promise<Outcome> => {
      const first = await mayReadOne(deps, tx, request, at);
      if ("refusal" in first) return first;
      await lockCaseAndOrder(tx, first.caseId);
      await lockUploads(tx, first.branch.merchantId, photoIds);
      const who = await mayReadOne(deps, tx, request, at, true);
      if ("refusal" in who) return who;
      const { person, now, caseId } = who;
      const photos = await photosRefused(tx, who, photoIds);
      if (photos !== undefined) return photos;
      const side = await sideOf(tx, caseId);
      if (side === undefined) throw new Error("branch-cases: a shop's case went missing under its lock");
      if (!mayAdd(side)) return CONFLICT;
      await answerFromSide(tx, side, { text: text ?? null, photoIds, staffId: person.userId }, now);
      // Studio's case moved, and the one that follows what the shop owes; its buyer isn't told, and reads no other time
      // than their own steps' (T9).
      await bumpCase(tx, caseId, now);
      await bumpFollowing(tx, caseId, now);
      const value = await branchCase(tx, deps, sideId, now);
      return { ok: { status: 201, audience: "branch", schema: "BranchCase", value, now } };
    },
    signed(deps),
  );
}

/**
 * « Contester cette décision » (appealBranchCase; M19; FQ128), as one command (T54): the case locked; the policy again,
 * at the clock after it. Once, and only a decision by which it loses its sale's money, else STATE_CONFLICT. It moves no
 * money, and the customer isn't told (T9).
 */
export async function appealBranchCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, case_id: sideId } = request.params as { branch_id: string; case_id: string };
  const { statement } = request.body as { readonly statement: string };
  const at = { branchId, sideId };
  const prepared = await receiptOf(deps, request, reply, "appealBranchCase", async (tx) =>
    refusedOnly(await mayReadOne(deps, tx, request, at)),
  );
  if ("answered" in prepared) return prepared.answered;
  return runCommand(
    deps,
    reply,
    prepared.receipt,
    async (tx): Promise<Outcome> => {
      const first = await mayReadOne(deps, tx, request, at);
      if ("refusal" in first) return first;
      await lockCaseAndOrder(tx, first.caseId);
      const who = await mayReadOne(deps, tx, request, at, true);
      if ("refusal" in who) return who;
      const { person, now, caseId } = who;
      const side = await sideOf(tx, caseId);
      if (side === undefined) throw new Error("branch-cases: a shop's case went missing under its lock");
      if (!(await appealSide(tx, side, { statement, staffId: person.userId }, now))) return CONFLICT;
      // Studio's case moved, and waits again; its buyer reads no other time than their own steps' (T9).
      await bumpCase(tx, caseId, now);
      const value = await branchCase(tx, deps, sideId, now);
      return { ok: { status: 201, audience: "branch", schema: "BranchCase", value, now } };
    },
    signed(deps),
  );
}
