// S04's accounts, slice 8's part 2 (the contract's searchStudioAccounts, createStudioSupportCase,
// openStudioAccount, getStudioAccount, revokeStudioAccountSessions and recordStudioAccountRequest; spec §19,
// §32; FQ75; ADR-057, ADR-058; T1, T7, T9, T13, T24, T54; docs/plans/stage-2-support.md section 3).
//
// Studio's support and admin find an account masked: by the end of its number or a reference, sent in the
// body, never logged, kept or cached, the search audited by who and when alone and limited per operator, so
// the digits can't be walked to a whole number (T13). They open a case for it, Studio's alone, and open the
// account itself, never their own, only through one of its cases, with a reason, audited before anything is
// shown: an access that is the operator's own and ends at its hour or once its case is resolved, an appeal
// never reviving it (ADR-058; `decide`'s `account.open` and `account.access`, and `accessLive`). Through it they revoke the account's app sessions (spec §32: a lost or recycled
// number) or record a recovery or deletion request, which Stage 8 processes. Every access and action is a
// step of its case's history and a row of the audit trail. No answer carries the whole number, a name, a
// budget or a code (T8, T13). Finance has nothing here (spec §32's least privilege): `decide`'s `studio.call`
// refuses it before anything is looked up.
//
// Locks (T24, ADR-057, ADR-058): an action through an access takes its case `FOR UPDATE`, then the account
// `FOR NO KEY UPDATE`, then, for a revocation, the account's app sessions `FOR UPDATE` in code-point order;
// opening an access takes its case alone; the clock after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { GUEST } from "./authz/actor.ts";
import { accessLive, decide, type Request as Decided } from "./authz/decide.ts";
import { problem } from "./answers.ts";
import {
  audit,
  idempotencyKey,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { operatorOf } from "./operators.ts";
import { takeRead } from "./read-limits.ts";
import { send } from "./respond.ts";
import { studioCase } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import { addEvent, bumpCase, insertCase, instantOf, lockCase } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

/** How long an access lasts at most (the contract's openStudioAccount; T13). */
const ACCESS_LIFETIME = 3_600_000_000n;
/** The most accounts a search answers (the contract's StudioAccountSearchResult; FQ75). */
const SEARCH_LIMIT = 20;

type AccountState = "active" | "recovery_requested" | "deletion_requested";
type ActionKind = "revoke_sessions" | "record_recovery" | "record_deletion";

const us = (tx: postgres.TransactionSql, column: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;

/** The operator a Studio session belongs to, for a receipt: the caller's own retries replay. */
function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
}

// ---- What an account reads as.

interface CaseRefRow {
  readonly user_id: string;
  readonly id: string;
  readonly reference: string;
  readonly kind: string;
  readonly state: string;
}

const caseRef = (row: CaseRefRow) => ({ id: row.id, reference: row.reference, kind: row.kind, state: row.state });

/**
 * The accounts' cases, newest first (then id), each as the contract's StudioCaseRef; with `waiting`, those not resolved.
 * As they stand for the account: a shop's appeal is no reason to open its customer's (T13).
 */
async function casesOf(
  tx: postgres.TransactionSql,
  userIds: readonly string[],
  waiting: boolean,
): Promise<Map<string, Record<string, unknown>[]>> {
  const rows = await tx<CaseRefRow[]>`
    SELECT user_id, id, reference, kind, state FROM app.support_case
    WHERE user_id = ANY(${[...userIds]}) AND (NOT ${waiting} OR state <> 'resolved')
    ORDER BY opened_at DESC, id COLLATE "C"
  `;
  const cases = new Map<string, Record<string, unknown>[]>(userIds.map((id) => [id, []]));
  for (const row of rows) cases.get(row.user_id)?.push(caseRef(row));
  return cases;
}

/**
 * The account's app sessions that can still be used at `at` (ADR-058): not revoked, with a refresh token
 * neither spent nor expired, which every live access token of the session's has beside it.
 */
const usable = (tx: postgres.TransactionSql, at: string) => tx`
  s.client = 'app' AND s.revoked_at IS NULL
  AND EXISTS (SELECT 1 FROM app.session_token t
              WHERE t.session_id = s.id AND t.kind = 'refresh' AND t.spent_at IS NULL AND t.expires_at > ${at})`;

async function activeSessions(tx: postgres.TransactionSql, userId: string, now: ServerNow): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS n FROM app.session s
    WHERE s.user_id = ${userId} AND ${usable(tx, pgInstant(now.epochMicroseconds))}
  `;
  return row?.n ?? 0;
}

async function stateOf(tx: postgres.TransactionSql, userId: string): Promise<AccountState> {
  const [row] = await tx<{ state: AccountState }[]>`SELECT app.account_state(${userId}) AS state`;
  if (row === undefined) throw new Error("studio-accounts: an account's state went missing");
  return row.state;
}

/** The account opened (the contract's StudioAccount), masked: never its whole number or its name (T13). */
async function accountOf(
  tx: postgres.TransactionSql,
  userId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await tx<{ reference: string; suffix: string; created_us: string }[]>`
    SELECT u.reference, pg_catalog.right(p.phone_e164, 2) AS suffix, ${us(tx, tx`u.created_at`)} AS created_us
    FROM app.app_user u JOIN app.user_phone p ON p.user_id = u.id
    WHERE u.id = ${userId}
  `;
  if (row === undefined) throw new Error("studio-accounts: an opened account went missing");
  // Mes zones as Me lists them (./me.ts): the open ones, by name.
  const zones = await tx<{ id: string; name: string }[]>`
    SELECT z.id, z.name
    FROM app.buyer_zone b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = z.locality_id
    WHERE b.user_id = ${userId} AND z.active AND l.active
    ORDER BY z.name COLLATE app.fr, z.id
  `;
  return {
    id: userId,
    reference: row.reference,
    phone_suffix: row.suffix,
    state: await stateOf(tx, userId),
    zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
    active_sessions: await activeSessions(tx, userId, now),
    created_at: instantOf(row.created_us),
    cases: (await casesOf(tx, [userId], false)).get(userId) ?? [],
  };
}

// ---- The access.

interface AccessRow {
  readonly id: string;
  readonly user_id: string;
  readonly case_id: string;
  readonly operator_id: string;
  readonly operator_name: string | null;
  readonly reason: string;
  readonly opened_us: string;
  readonly expires_us: string;
  readonly case_reference: string;
  readonly case_kind: string;
  readonly case_state: string;
  readonly case_resolved_us: string | null;
}

async function accessRow(tx: postgres.TransactionSql, accessId: string): Promise<AccessRow | undefined> {
  const [row] = await tx<AccessRow[]>`
    SELECT x.id, x.user_id, x.case_id, x.operator_id, o.display_name AS operator_name, x.reason,
           ${us(tx, tx`x.opened_at`)} AS opened_us, ${us(tx, tx`x.expires_at`)} AS expires_us,
           c.reference AS case_reference, c.kind AS case_kind, c.state AS case_state,
           CASE WHEN c.resolved_at IS NULL THEN NULL ELSE ${us(tx, tx`c.resolved_at`)} END AS case_resolved_us
    FROM app.account_access x
    JOIN app.support_case c ON c.id = x.case_id
    JOIN app.app_user o ON o.id = x.operator_id
    WHERE x.id = ${accessId}
  `;
  return row;
}

/** An access has ended at its hour, or once its case is resolved, an appeal never reviving it (`accessLive`). */
const ended = (row: AccessRow, now: ServerNow): boolean =>
  !accessLive(
    {
      openedAt: fromMicros(row.opened_us) ?? 0n,
      expiresAt: fromMicros(row.expires_us) ?? 0n,
      caseState: row.case_state,
      caseResolvedAt: row.case_resolved_us === null ? null : (fromMicros(row.case_resolved_us) ?? 0n),
    },
    now,
  );

/** The authorization module on an account (`account.open`, `account.access`), for the Studio caller. */
const allowed = (request: FastifyRequest, asked: Decided, now: ServerNow): boolean =>
  decide(request.authenticated?.actor ?? GUEST, asked, now).allowed;

/**
 * The access as its caller may see it at `now` (T7, ADR-058): another operator's, or none, NOT_FOUND; one
 * that ended STATE_CONFLICT; else the row.
 */
function seen(
  request: FastifyRequest,
  row: AccessRow | undefined,
  now: ServerNow,
): AccessRow | { readonly refusal: "NOT_FOUND" | "STATE_CONFLICT" } {
  if (row === undefined || !allowed(request, { action: "account.access", operatorId: row.operator_id }, now)) {
    return { refusal: "NOT_FOUND" };
  }
  return ended(row, now) ? { refusal: "STATE_CONFLICT" } : row;
}

const caseOfAccess = (row: AccessRow) => ({
  id: row.case_id,
  reference: row.case_reference,
  kind: row.case_kind,
  state: row.case_state,
});

/** The account through an access (the contract's StudioAccountView), with what may be done now. */
async function accountView(tx: postgres.TransactionSql, accessId: string, now: ServerNow) {
  const row = await accessRow(tx, accessId);
  if (row === undefined) throw new Error("studio-accounts: an access went missing in its own transaction");
  const account = await accountOf(tx, row.user_id, now);
  const state = account["state"] as AccountState;
  return {
    access: {
      id: row.id,
      case: caseOfAccess(row),
      reason: row.reason,
      opened_by: operatorOf(row.operator_id, row.operator_name),
      opened_at: instantOf(row.opened_us),
      expires_at: instantOf(row.expires_us),
    },
    account,
    allowed_actions: [
      "revoke_sessions",
      ...(state === "recovery_requested" ? [] : ["record_recovery"]),
      ...(state === "deletion_requested" ? [] : ["record_deletion"]),
    ],
    server_time: contractInstant(now.epochMicroseconds),
  };
}

// ---- The search.

interface MatchRow {
  readonly id: string;
  readonly reference: string;
  readonly suffix: string;
}

type Search =
  { readonly by: "phone_digits"; readonly digits: string } | { readonly by: "reference"; readonly reference: string };

/**
 * S04 / Recherche masquée (searchStudioAccounts; FQ75; T13), for support and admin: four to eight digits
 * matching the end of an account's number, or a reference that is an account's, or its case's or purchase's
 * (a reservation's is its purchase's). At most 20 accounts, by reference, with `more` when others match;
 * each masked, with its cases not resolved. The digits come in the body alone: the API logs no body, keeps
 * no receipt of a search (it takes no key) and answers `no-store`; the audit row names who searched and
 * when, never what.
 */
export async function searchStudioAccounts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Search;
  // The operator's turn (`account_searches`), in a transaction of its own before the search (./read-limits.ts).
  const turn = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "searchStudioAccounts", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    return takeRead(deps, tx, operator.userId, "account_searches");
  });
  if ("refusal" in turn) return problem(reply, turn.refusal, "facts" in turn ? turn.facts : undefined);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "searchStudioAccounts", now);
    if ("refusal" in operator) return operator;
    const found =
      body.by === "phone_digits"
        ? tx`pg_catalog.right(p.phone_e164, ${body.digits.length}::int4) = ${body.digits}`
        : tx`u.id IN (SELECT a.id FROM app.app_user a WHERE a.reference = ${body.reference}
                      UNION SELECT c.user_id FROM app.support_case c WHERE c.reference = ${body.reference}
                      UNION SELECT r.user_id FROM app.purchase b JOIN app.reservation r ON r.id = b.reservation_id
                            WHERE b.reference = ${body.reference})`;
    const rows = await tx<MatchRow[]>`
      SELECT u.id, u.reference, pg_catalog.right(p.phone_e164, 2) AS suffix
      FROM app.app_user u JOIN app.user_phone p ON p.user_id = u.id
      WHERE ${found}
      ORDER BY u.reference COLLATE "C"
      LIMIT ${SEARCH_LIMIT + 1}
    `;
    const shown = rows.slice(0, SEARCH_LIMIT);
    const cases = await casesOf(
      tx,
      shown.map((row) => row.id),
      true,
    );
    await audit(tx, {
      actorId: operator.userId,
      action: "account.search",
      targetType: null,
      targetId: null,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      value: {
        items: shown.map((row) => ({
          account_id: row.id,
          reference: row.reference,
          phone_suffix: row.suffix,
          cases: cases.get(row.id) ?? [],
        })),
        more: rows.length > SEARCH_LIMIT,
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioAccountSearchResult", answer.value);
}

// ---- Commands.

/**
 * A Studio command's receipt (T54), or its answer at once when there's no key: the refusal `refusal` gives
 * first (a role not held, an object the caller can't see), else INVALID_REQUEST naming the key.
 */
async function keyed(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  refusal: (tx: postgres.TransactionSql, answer?: string) => Promise<Refusing>,
): Promise<{ readonly receipt: Receipt } | { readonly answered: FastifyReply }> {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return { answered: await problem(reply, refused.refusal, refused.facts) };
    return { answered: await problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" }) };
  }
  return {
    receipt: {
      callerId: callerId(request),
      operationId,
      key,
      hash: requestHash(request.method, request.url, request.body),
      mayReplay: refusal,
    },
  };
}

const roleRefusal =
  (deps: Deps, request: FastifyRequest, operationId: string) =>
  async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    return "refusal" in operator ? operator : undefined;
  };

/**
 * The operator's own account, refused (ADR-058): FORBIDDEN naming `account_id`. The roles' check comes first
 * (`studioActor`), so a role that may not act on accounts is refused naming nothing.
 */
const OWN_ACCOUNT = { refusal: "FORBIDDEN", facts: { param: "account_id" } } as const;

/**
 * A case for an account (createStudioSupportCase; S04; spec §32), for support and admin, as one command
 * (T54): the receipt; the clock and the policy (T1); the operator's own account FORBIDDEN naming `account_id`,
 * as openStudioAccount refuses it (ADR-058), so no case is left that its opener could never open; an account
 * that isn't there NOT_FOUND naming `account_id`. The case opens `open`, Studio's alone (`opened_by` studio,
 * the operator its opener and the `opened` step's): no event for its buyer, who never lists or reads it
 * (./support-cases.ts). Audited.
 */
export async function createStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as {
    account_id: string;
    kind: "account_recovery" | "deletion_request" | "other";
    statement: string;
  };
  const operationId = "createStudioSupportCase";
  const prepared = await keyed(deps, request, reply, operationId, roleRefusal(deps, request, operationId));
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (!allowed(request, { action: "account.open", accountId: body.account_id }, now)) return OWN_ACCOUNT;
    const [account] = await tx`
      SELECT 1 FROM app.app_user u JOIN app.user_phone p ON p.user_id = u.id WHERE u.id = ${body.account_id}
    `;
    if (account === undefined) return { refusal: "NOT_FOUND", facts: { param: "account_id" } };
    const caseId = newId("cas");
    await insertCase(tx, {
      id: caseId,
      openedBy: "studio",
      openerId: operator.userId,
      userId: body.account_id,
      kind: body.kind,
      statement: body.statement,
      at: pgInstant(now.epochMicroseconds),
    });
    await addEvent(tx, caseId, { kind: "opened", text: body.statement, photos: 0, operatorId: operator.userId }, now);
    await audit(tx, {
      actorId: operator.userId,
      action: "support_case.open",
      targetType: "support_case",
      targetId: caseId,
      reason: null,
      requestId: request.id,
      now,
    });
    const value = await studioCase(tx, deps, request, caseId, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
  });
}

/**
 * A replay of openStudioAccount (T54, T7, ADR-058): the policy, then the access its stored answer opened, as
 * getStudioAccount reads it: the caller's own (NOT_FOUND otherwise) and live (STATE_CONFLICT once it ended),
 * so an answer kept for retries never shows the account past its access. Without a key, the policy alone.
 */
const openedRefusal =
  (deps: Deps, request: FastifyRequest, operationId: string) =>
  async (tx: postgres.TransactionSql, answer?: string): Promise<Refusing> => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (answer === undefined) return undefined;
    const stored = JSON.parse(answer) as { access?: { id?: unknown } };
    const accessId = stored.access?.id;
    if (typeof accessId !== "string") throw new Error("studio-accounts: a stored access answer names no access");
    const access = seen(request, await accessRow(tx, accessId), now);
    return "refusal" in access ? access : undefined;
  };

/**
 * Opens an account for one of its cases (openStudioAccount; S04 / Motif d'accès; spec §19, §32; T13), for
 * support and admin, as one command (T54): the receipt; the operator's own account FORBIDDEN naming
 * `account_id` (ADR-058), so Studio tells it from a role's refusal, which names nothing; an
 * account that isn't there NOT_FOUND naming `account_id`; the case `FOR UPDATE` (ADR-057); the clock and the
 * policy after it (T1); a case that isn't
 * there or isn't that account's INVALID_REQUEST naming `case_id`; a resolved one STATE_CONFLICT. The access
 * is the operator's, for an hour from now at most (ADR-058), with its reason in the case's history (an
 * `account_action` step, one version up) and in the audit trail, committed before the answer shows the
 * account.
 */
export async function openStudioAccount(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { account_id: string; case_id: string; reason: string };
  const operationId = "openStudioAccount";
  const prepared = await keyed(deps, request, reply, operationId, openedRefusal(deps, request, operationId));
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const at = await deps.clock.sample(tx);
    const first = studioActor(request, operationId, at);
    if ("refusal" in first) return first;
    if (!allowed(request, { action: "account.open", accountId: body.account_id }, at)) return OWN_ACCOUNT;
    const [account] = await tx`
      SELECT 1 FROM app.app_user u JOIN app.user_phone p ON p.user_id = u.id WHERE u.id = ${body.account_id}
    `;
    if (account === undefined) return { refusal: "NOT_FOUND", facts: { param: "account_id" } };
    const locked = await lockCase(tx, body.case_id);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (locked === undefined || locked.user_id !== body.account_id) {
      return { refusal: "INVALID_REQUEST", facts: { param: "case_id" } };
    }
    if (locked.state === "resolved") return { refusal: "STATE_CONFLICT" };
    const accessId = newId("acs");
    await tx`
      INSERT INTO app.account_access (id, user_id, case_id, operator_id, reason, opened_at, expires_at)
      VALUES (${accessId}, ${body.account_id}, ${body.case_id}, ${operator.userId}, ${body.reason},
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(now.epochMicroseconds + ACCESS_LIFETIME)})
    `;
    await addEvent(
      tx,
      body.case_id,
      { kind: "account_action", text: body.reason, photos: 0, operatorId: operator.userId },
      now,
    );
    await bumpCase(tx, body.case_id, now);
    await audit(tx, {
      actorId: operator.userId,
      action: "account.open",
      targetType: "account",
      targetId: body.account_id,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    const value = await accountView(tx, accessId, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioAccountView", value, now } };
  });
}

/**
 * The account through the operator's own access (getStudioAccount; S04 / Compte), for support and admin:
 * another operator's access NOT_FOUND, exactly as one that isn't there (T7); an access that ended, at its
 * hour or its case's resolution, STATE_CONFLICT (ADR-058).
 */
export async function getStudioAccount(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { access_id: accessId } = request.params as { access_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioAccount", now);
    if ("refusal" in operator) return operator;
    const row = seen(request, await accessRow(tx, accessId), now);
    if ("refusal" in row) return row;
    return { value: await accountView(tx, accessId, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioAccountView", answer.value);
}

/**
 * The policy, then the access as getStudioAccount reads it: the caller's own (another operator's, or none,
 * NOT_FOUND, T7) and live (STATE_CONFLICT once it ended), before a key is asked for and before a retry is
 * answered (ADR-058).
 */
const accessRefusal =
  (deps: Deps, request: FastifyRequest, operationId: string, accessId: string) =>
  async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const access = seen(request, await accessRow(tx, accessId), now);
    return "refusal" in access ? access : undefined;
  };

/** What an action does under its locks, at `now`: its state after and, for a revocation, the sessions it ended. */
type Act = (
  tx: postgres.TransactionSql,
  userId: string,
  before: AccountState,
  now: ServerNow,
) => Promise<
  { readonly after: AccountState; readonly sessionsEnded?: number } | { readonly refusal: "STATE_CONFLICT" }
>;

/**
 * An action through an access (revokeStudioAccountSessions, recordStudioAccountRequest; S04; spec §32), for
 * support and admin, as one command (T54): the receipt; the access, the caller's own (NOT_FOUND otherwise,
 * T7); its case `FOR UPDATE`, the account `FOR NO KEY UPDATE` and, for a revocation, its app sessions `FOR
 * UPDATE` in code-point order (ADR-057, ADR-058); the clock and the policy after them (T1); an access that
 * ended STATE_CONFLICT; then `act`. The action is numbered after the account's last, with the state before
 * and after and the sessions still active, an `account_action` step in the case's history (one version up)
 * and an audit row with the reason.
 */
async function throughAccess(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "revokeStudioAccountSessions" | "recordStudioAccountRequest",
  kind: ActionKind,
  act: Act,
): Promise<FastifyReply> {
  const { access_id: accessId } = request.params as { access_id: string };
  const { reason } = request.body as { reason: string };
  const prepared = await keyed(deps, request, reply, operationId, accessRefusal(deps, request, operationId, accessId));
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [found] = await tx<{ user_id: string; case_id: string; operator_id: string }[]>`
      SELECT user_id, case_id, operator_id FROM app.account_access WHERE id = ${accessId}
    `;
    const asked = await deps.clock.sample(tx);
    if (found === undefined || !allowed(request, { action: "account.access", operatorId: found.operator_id }, asked)) {
      return { refusal: "NOT_FOUND" };
    }
    await lockCase(tx, found.case_id);
    await tx`SELECT 1 FROM app.app_user WHERE id = ${found.user_id} FOR NO KEY UPDATE`;
    if (kind === "revoke_sessions") {
      await tx`
        SELECT id FROM app.session WHERE user_id = ${found.user_id} AND client = 'app' AND revoked_at IS NULL
        ORDER BY id COLLATE "C" FOR UPDATE
      `;
    }
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const live = seen(request, await accessRow(tx, accessId), now);
    if ("refusal" in live) return live;
    const before = await stateOf(tx, found.user_id);
    const done = await act(tx, found.user_id, before, now);
    if ("refusal" in done) return done;
    const activeAfter = await activeSessions(tx, found.user_id, now);
    const actionId = newId("aca");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.account_action (id, user_id, position, access_id, kind, reason, operator_id, at, sessions_ended,
                                      state_before, state_after, active_sessions_after)
      SELECT ${actionId}, ${found.user_id}, COALESCE(MAX(position), 0) + 1, ${accessId}, ${kind}, ${reason},
             ${operator.userId}, ${at}, ${done.sessionsEnded ?? null}, ${before}, ${done.after}, ${activeAfter}
      FROM app.account_action WHERE user_id = ${found.user_id}
    `;
    await addEvent(
      tx,
      found.case_id,
      { kind: "account_action", text: reason, photos: 0, operatorId: operator.userId },
      now,
    );
    await bumpCase(tx, found.case_id, now);
    await audit(tx, {
      actorId: operator.userId,
      action: `account.${kind}`,
      targetType: "account",
      targetId: found.user_id,
      reason,
      requestId: request.id,
      now,
    });
    const value = {
      id: actionId,
      kind,
      case: caseOfAccess(live),
      reason,
      by: operatorOf(operator.userId, live.operator_name),
      at: contractInstant(now.epochMicroseconds),
      ...(done.sessionsEnded === undefined ? {} : { sessions_ended: done.sessionsEnded }),
      state_before: before,
      state_after: done.after,
      active_sessions_after: activeAfter,
      server_time: contractInstant(now.epochMicroseconds),
    };
    return { ok: { status: 201, audience: "studio", schema: "StudioAccountAction", value, now } };
  });
}

/**
 * Ends the account's app sessions (revokeStudioAccountSessions; spec §32), every one not revoked and opened
 * by its clock, at once (`support_revocation`); counts those that could still be used. A session a sign-in
 * opened at a later instant, committing while this one waited, stays, counted in `active_sessions_after`
 * (ADR-058). A Studio session stays `ops`'s.
 */
export function revokeStudioAccountSessions(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  return throughAccess(
    deps,
    request,
    reply,
    "revokeStudioAccountSessions",
    "revoke_sessions",
    async (tx, userId, before, now) => {
      const at = pgInstant(now.epochMicroseconds);
      const [row] = await tx<{ ended: number }[]>`
      WITH ended AS (
        UPDATE app.session s SET revoked_at = ${at}, revoked_because = 'support_revocation'
        WHERE s.user_id = ${userId} AND s.client = 'app' AND s.revoked_at IS NULL AND s.created_at <= ${at}
        RETURNING EXISTS (SELECT 1 FROM app.session_token t
                          WHERE t.session_id = s.id AND t.kind = 'refresh' AND t.spent_at IS NULL
                            AND t.expires_at > ${at}) AS usable
      )
      SELECT pg_catalog.count(*) FILTER (WHERE usable)::int4 AS ended FROM ended
    `;
      return { after: before, sessionsEnded: row?.ended ?? 0 };
    },
  );
}

/**
 * Records a recovery or a deletion request on the account (recordStudioAccountRequest; spec §32), the state
 * it doesn't already have (STATE_CONFLICT otherwise); Stage 8 processes it.
 */
export function recordStudioAccountRequest(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { kind } = request.body as { kind: "recovery" | "deletion" };
  const after: AccountState = kind === "recovery" ? "recovery_requested" : "deletion_requested";
  return throughAccess(
    deps,
    request,
    reply,
    "recordStudioAccountRequest",
    kind === "recovery" ? "record_recovery" : "record_deletion",
    (_tx, _userId, before) => Promise.resolve(before === after ? { refusal: "STATE_CONFLICT" } : { after }),
  );
}
