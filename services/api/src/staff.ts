// A merchant's staff (M21; spec §18, §26; T13, T20, T21; docs/plans/stage-1-staff.md): the owner
// invites a phone number to a role at one of the merchant's branches; the account signed in with that
// number sees the invitation in Espace Pro (getMyPro) and accepts it, which makes the grant under the
// invitation's id; the owner lists every grant and invitation, and revokes them. Every decision is the
// authorization module's (`decide`): `staff.manage`, `grant.revoke`, `invitation.accept`.
//
// An invitation names a number, never an account: nothing in an answer about it comes from one, so
// the owner learns nothing of whether the number signs in anywhere (T21). The number is read to
// match the account that accepts and to list a person's own invitations, and an answer carries its
// last two digits (T13). No SMS and no push go out: FQ11's provider isn't chosen, and the invitee
// finds the invitation in Espace Pro.
//
// Lock order (./grants.ts): the merchant's row, then the invitation or the grant, then the caller's
// grants (FOR SHARE, `allowed`), then the clock. Locking the merchant first serialises its staff
// changes, so a revocation and an acceptance of one invitation, or two revocations, run one after the
// other, each judging what the other committed. The merchant is locked FOR NO KEY UPDATE, never FOR
// UPDATE: a holder's write that holds its grant and then checks a foreign key to the merchant (an
// upload, a branch) takes FOR KEY SHARE on it, so a revocation waiting for that grant would otherwise
// wait in a cycle.
//
// The invited number is cleared when the invitation is accepted (spec §32); a revoked or ended one
// keeps it 30 days, so its invitee still gets the contract's STATE_CONFLICT, then ./records-sweep.ts clears it.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person, StaffRole } from "./authz/actor.ts";
import { capabilitiesOf } from "./authz/capabilities.ts";
import { decide } from "./authz/decide.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant, requestedInstant } from "./time/instants.ts";

/** A grant or an invitation not accepted, as `listStaffGrants` and the commands answer them. */
interface StaffRow {
  id: string;
  merchant_id: string;
  branch_id: string | null;
  branch_name: string | null;
  zone_id: string | null;
  zone_name: string | null;
  role: StaffRole;
  /** The holder's number's last two digits, or the invited number's: never the number (T13). */
  suffix: string;
  /** The holder's name, for an accepted grant only. */
  display_name: string | null;
  /** True for a grant, false for an invitation not accepted. */
  granted: boolean;
  invited_us: string;
  accepted_us: string | null;
  ends_us: string | null;
  revoked_us: string | null;
}

type Status = "invited" | "active" | "revoked" | "expired";

/** A grant's or an invitation's status at the server's time (the contract's StaffGrantStatus). */
function statusOf(row: StaffRow, now: ServerNow): Status {
  const at = now.epochMicroseconds;
  const revoked = fromMicros(row.revoked_us);
  if (revoked !== null && revoked <= at) return "revoked";
  const ends = fromMicros(row.ends_us);
  if (ends !== null && ends <= at) return "expired";
  return row.granted ? "active" : "invited";
}

/**
 * The merchant's grants and its invitations not accepted (an accepted one is its grant, under the
 * same id), restricted by `where` over either's columns `id` and `merchant_id`. A grant made before
 * invitations existed (the owner's, at registration) counts as invited and accepted when it was made.
 */
function staffRows(tx: postgres.TransactionSql, merchantId: string, id?: string) {
  return tx<StaffRow[]>`
    SELECT s.*, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM (
      SELECT g.id, g.merchant_id, g.branch_id, g.role, right(p.phone_e164, 2) AS suffix, u.display_name,
             true AS granted,
             (EXTRACT(EPOCH FROM COALESCE(i.created_at, g.created_at)) * 1000000)::int8::text AS invited_us,
             (EXTRACT(EPOCH FROM g.starts_at) * 1000000)::int8::text AS accepted_us,
             (EXTRACT(EPOCH FROM g.ends_at) * 1000000)::int8::text AS ends_us,
             (EXTRACT(EPOCH FROM g.revoked_at) * 1000000)::int8::text AS revoked_us
      FROM app.staff_grant g
      JOIN app.app_user u ON u.id = g.user_id
      JOIN app.user_phone p ON p.user_id = g.user_id
      LEFT JOIN app.staff_invitation i ON i.id = g.id
      WHERE g.merchant_id = ${merchantId} AND (${id === undefined} OR g.id = ${id ?? ""})
      UNION ALL
      SELECT i.id, i.merchant_id, i.branch_id, i.role, i.phone_suffix AS suffix, NULL AS display_name,
             false AS granted,
             (EXTRACT(EPOCH FROM i.created_at) * 1000000)::int8::text AS invited_us,
             NULL AS accepted_us,
             (EXTRACT(EPOCH FROM i.ends_at) * 1000000)::int8::text AS ends_us,
             (EXTRACT(EPOCH FROM i.revoked_at) * 1000000)::int8::text AS revoked_us
      FROM app.staff_invitation i
      WHERE i.merchant_id = ${merchantId} AND i.accepted_at IS NULL AND (${id === undefined} OR i.id = ${id ?? ""})
    ) s
    LEFT JOIN app.branch b ON b.id = s.branch_id
    LEFT JOIN app.zone z ON z.id = b.zone_id
  `;
}

/**
 * The contract's StaffGrant of `row` at the server's time. The holder's name only while the grant is
 * active: their name now, which a person changes as they like, isn't one a former employer keeps
 * (spec §26: accepted records apart from editable ones).
 */
function grantOf(row: StaffRow, now: ServerNow): Record<string, unknown> {
  const status = statusOf(row, now);
  const accepted = fromMicros(row.accepted_us);
  const ends = fromMicros(row.ends_us);
  const revoked = fromMicros(row.revoked_us);
  return {
    id: row.id,
    merchant_id: row.merchant_id,
    ...(row.branch_id === null
      ? {}
      : {
          branch: {
            id: row.branch_id,
            merchant_id: row.merchant_id,
            name: row.branch_name,
            zone: { id: row.zone_id, name: row.zone_name },
          },
        }),
    role: row.role,
    capabilities: capabilitiesOf([row.role]),
    status,
    member: {
      ...(status === "active" && row.display_name !== null ? { display_name: row.display_name } : {}),
      phone_suffix: row.suffix,
    },
    invited_at: contractInstant(BigInt(row.invited_us)),
    ...(accepted === null ? {} : { accepted_at: contractInstant(accepted) }),
    ...(ends === null ? {} : { expires_at: contractInstant(ends) }),
    ...(revoked === null ? {} : { revoked_at: contractInstant(revoked) }),
  };
}

/** Someone's access to a branch as Studio reads it (the contract's StudioTeamMember): masked, never a name (T13). */
interface TeamLine {
  readonly grant_id: string;
  readonly role: StaffRole;
  readonly capabilities: readonly string[];
  readonly status: "active" | "invited";
  readonly phone_suffix: string;
  readonly expires_at?: string;
}

/**
 * A merchant's team for Studio's page of the shop: who has access now, by branch, active first, then
 * invited, each newest first; and the owner's number's last two digits (none for `dev`'s sample shops,
 * whose owners have no number). A grant revoked, expired or not started yet gives no access
 * (./authz/decide.ts `isActive`), so it isn't said.
 */
export async function teamOf(
  tx: postgres.TransactionSql,
  merchantId: string,
  now: ServerNow,
): Promise<{ readonly ownerSuffix: string | undefined; readonly members: (branchId: string) => TeamLine[] }> {
  const rows = (await staffRows(tx, merchantId)).flatMap((row) => {
    const status = statusOf(row, now);
    const starts = fromMicros(row.accepted_us);
    if (starts !== null && starts > now.epochMicroseconds) return [];
    return status === "active" || status === "invited" ? [{ ...row, status }] : [];
  });
  rows.sort(
    (a, b) =>
      Number(a.status === "invited") - Number(b.status === "invited") ||
      Number(BigInt(b.invited_us) - BigInt(a.invited_us)) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return {
    ownerSuffix: rows.find((row) => row.role === "owner")?.suffix,
    members: (branchId) =>
      rows
        .filter((row) => row.branch_id === branchId)
        .map((row) => {
          const ends = fromMicros(row.ends_us);
          return {
            grant_id: row.id,
            role: row.role,
            capabilities: capabilitiesOf([row.role]),
            status: row.status,
            phone_suffix: row.suffix,
            ...(ends === null ? {} : { expires_at: contractInstant(ends) }),
          };
        }),
  };
}

/** One grant or invitation not accepted, by id, of the merchant. */
async function staffRow(tx: postgres.TransactionSql, merchantId: string, id: string): Promise<StaffRow | null> {
  const [row] = await staffRows(tx, merchantId, id);
  return row ?? null;
}

/**
 * A merchant's staff (listStaffGrants; M21): for its owner, every grant and every invitation not yet
 * accepted, revoked and expired ones kept (spec §26): active and invited first, then the rest, each
 * group newest first, then by id. The merchant's other staff can see it, so they're refused; to anyone
 * else it doesn't exist (T7).
 */
export async function listStaffGrants(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "staff.manage", merchantId });
    if ("refusal" in who) return who;
    const rows = await staffRows(tx, merchantId);
    const current = (row: StaffRow) => {
      const status = statusOf(row, who.now);
      return status === "active" || status === "invited" ? 0 : 1;
    };
    rows.sort(
      (a, b) =>
        current(a) - current(b) ||
        Number(BigInt(b.invited_us) - BigInt(a.invited_us)) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    return { items: rows.map((row) => grantOf(row, who.now)) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "owner", "StaffGrantList", answer);
}

interface InviteBody {
  readonly phone: string;
  readonly role: Exclude<StaffRole, "owner">;
  readonly branch_id: string;
  readonly expires_at?: string;
}

/**
 * An owner's invitation (inviteStaff; M21; spec §18): the policy before the Idempotency-Key (T7);
 * then, under the merchant's lock, the policy again, a branch of the merchant (else NOT_FOUND naming
 * `branch_id`), an end after now (else INVALID_REQUEST naming `expires_at`), and on `dev` one of the
 * founder's test numbers (else INVALID_REQUEST naming `phone`; T60). The answer is the same whether
 * or not the number has an account (T21).
 */
export async function inviteStaff(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const body = request.body as InviteBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "staff.manage", merchantId }));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "inviteStaff",
    key,
    hash: requestHash(request.method, request.url, body),
    // The merchant's owner still, as the first time: a caller who has lost it gets the refusal (T7).
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await allowed(deps, tx, request, { action: "staff.manage", merchantId });
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before the merchant's lock, holding nothing, then again under it.
    const first = await allowed(deps, tx, request, { action: "staff.manage", merchantId }, false);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.merchant WHERE id = ${merchantId} FOR NO KEY UPDATE`;
    const who = await allowed(deps, tx, request, { action: "staff.manage", merchantId });
    if ("refusal" in who) return who;
    const [branch] = await tx<{ id: string }[]>`
      SELECT id FROM app.branch WHERE id = ${body.branch_id} AND merchant_id = ${merchantId}
    `;
    if (branch === undefined) return { refusal: "NOT_FOUND", facts: { param: "branch_id" } };
    let ends: bigint | null = null;
    if (body.expires_at !== undefined) {
      ends = requestedInstant(body.expires_at);
      if (ends === null || ends <= who.now.epochMicroseconds) {
        return { refusal: "INVALID_REQUEST", facts: { param: "expires_at" } };
      }
    }
    // `dev` holds no one's number but the founder's test numbers (T60): the only ones that can sign
    // in there, so the only ones that could accept.
    if (deps.environment === "dev" && !deps.auth.testCodes.has(body.phone)) {
      return { refusal: "INVALID_REQUEST", facts: { param: "phone" } };
    }
    const id = newId("grt");
    await tx`
      INSERT INTO app.staff_invitation (id, merchant_id, branch_id, role, phone_e164, phone_suffix, invited_by, ends_at,
                                        created_at)
      VALUES (${id}, ${merchantId}, ${body.branch_id}, ${body.role}, ${body.phone}, right(${body.phone}, 2),
              ${who.person.userId}, ${ends === null ? null : pgInstant(ends)}, ${pgInstant(who.now.epochMicroseconds)})
    `;
    const row = await staffRow(tx, merchantId, id);
    if (row === null) throw new Error("staff: an invitation went missing in its own transaction");
    return { ok: { status: 201, audience: "owner", schema: "StaffGrant", value: grantOf(row, who.now), now: who.now } };
  });
}

/** An invitation's facts, as the database has them, and its row locked when `lock` says so. */
interface InvitationFacts {
  merchant_id: string;
  branch_id: string;
  role: StaffRole;
  /** None once accepted, or cleared after it closed. */
  phone_e164: string | null;
  accepted_by: string | null;
  ends_us: string | null;
  revoked_us: string | null;
}

async function invitationFacts(
  tx: postgres.TransactionSql,
  id: string,
  lock: boolean,
): Promise<InvitationFacts | null> {
  const [row] = lock
    ? await tx<InvitationFacts[]>`
        SELECT merchant_id, branch_id, role, phone_e164, accepted_by,
               (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends_us,
               (EXTRACT(EPOCH FROM revoked_at) * 1000000)::int8::text AS revoked_us
        FROM app.staff_invitation WHERE id = ${id} FOR UPDATE
      `
    : await tx<InvitationFacts[]>`
        SELECT merchant_id, branch_id, role, phone_e164, accepted_by,
               (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends_us,
               (EXTRACT(EPOCH FROM revoked_at) * 1000000)::int8::text AS revoked_us
        FROM app.staff_invitation WHERE id = ${id}
      `;
  return row ?? null;
}

/** The caller's verified number, as the database has it; none for an account without one. */
async function phoneOf(tx: postgres.TransactionSql, person: Person): Promise<string | null> {
  const [row] = await tx<
    { phone_e164: string }[]
  >`SELECT phone_e164 FROM app.user_phone WHERE user_id = ${person.userId}`;
  return row?.phone_e164 ?? null;
}

/**
 * The caller, if the invitation `id` is theirs to accept (`decide`'s `invitation.accept`), with the
 * invitation as the database has it, locked when `lock` says so; a guest UNAUTHENTICATED; anyone
 * else, and an id that names nothing, NOT_FOUND (T7), after the same reads. Unlocked, the caller's
 * grants are read before the invitation, as every other path reads the two tables; locked, the
 * invitation's row comes before the grants', the lock order.
 */
async function mayAccept(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  id: string,
  lock: boolean,
): Promise<{ readonly invitation: InvitationFacts; readonly who: { person: Person; now: ServerNow } } | Refused> {
  const locked = lock ? await invitationFacts(tx, id, true) : null;
  const who = await allowed(deps, tx, request, { action: "app.call" }, lock);
  if ("refusal" in who) return who;
  const callerPhone = await phoneOf(tx, who.person);
  const invitation = lock ? locked : await invitationFacts(tx, id, false);
  if (invitation === null) return { refusal: "NOT_FOUND" };
  const decision = decide(
    who.person,
    {
      action: "invitation.accept",
      invitedPhone: invitation.phone_e164,
      callerPhone,
      acceptedBy: invitation.accepted_by,
    },
    who.now,
  );
  return decision.allowed ? { invitation, who } : { refusal: decision.refusal };
}

/**
 * Accepting an invitation (acceptStaffGrant; M21's Invitation reçue): only the invited number's
 * account, or once accepted the account that accepted; anyone else NOT_FOUND, as for an id that names
 * nothing (T7). Under the merchant's lock, then the invitation's: accepted already by the caller, the
 * grant as it is now (200 if active; STATE_CONFLICT once revoked or expired); revoked, or past its
 * end, STATE_CONFLICT; otherwise the grant made from now under the invitation's id, with its role,
 * branch and end, and the invitation marked accepted, together (the database's backstop:
 * `app.check_acceptance`).
 */
export async function acceptStaffGrant(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { grant_id: id } = request.params as { grant_id: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a caller the invitation isn't for holds nothing; then again under
    // the locks, with the invitation as it is now.
    const first = await mayAccept(deps, tx, request, id, false);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.merchant WHERE id = ${first.invitation.merchant_id} FOR NO KEY UPDATE`;
    const judged = await mayAccept(deps, tx, request, id, true);
    if ("refusal" in judged) return judged;
    const { invitation, who } = judged;
    const at = who.now.epochMicroseconds;
    if (invitation.accepted_by === null) {
      const revoked = fromMicros(invitation.revoked_us);
      const ends = fromMicros(invitation.ends_us);
      if ((revoked !== null && revoked <= at) || (ends !== null && ends <= at)) return { refusal: "STATE_CONFLICT" };
      const now = pgInstant(at);
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at,
                                     updated_at)
        VALUES (${id}, ${invitation.merchant_id}, ${invitation.branch_id}, ${who.person.userId}, ${invitation.role},
                ${now}, ${ends === null ? null : pgInstant(ends)}, ${now}, ${now})
      `;
      // The number has done its work: the grant names the account (spec §32).
      await tx`
        UPDATE app.staff_invitation SET accepted_at = ${now}, accepted_by = ${who.person.userId}, phone_e164 = NULL
        WHERE id = ${id}
      `;
    }
    const row = await staffRow(tx, invitation.merchant_id, id);
    if (row === null) throw new Error("staff: an accepted invitation has no grant");
    if (statusOf(row, who.now) !== "active") return { refusal: "STATE_CONFLICT" };
    return { ok: { status: 200, audience: "self", schema: "StaffGrant", value: grantOf(row, who.now), now: who.now } };
  });
}

/**
 * Revoking a grant or an invitation (revokeStaffGrant; M21): for the merchant's owner; to anyone else
 * it's missing (T7). Under the merchant's lock, then the row's: the owner's own grant STATE_CONFLICT;
 * an invitation not accepted, revoked; an active grant, revoked now, so it gives nothing from its
 * holder's next call (every handler reads the grants again in its own transaction, ./grants.ts); one
 * revoked or expired already answers as it is, nothing written. Kept for audit (spec §26).
 */
export async function revokeStaffGrant(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { grant_id: id } = request.params as { grant_id: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const [owned] = await tx<{ merchant_id: string }[]>`
      SELECT merchant_id FROM app.staff_grant WHERE id = ${id}
      UNION ALL
      SELECT merchant_id FROM app.staff_invitation WHERE id = ${id} AND accepted_at IS NULL
    `;
    // The policy before any lock, so someone who isn't the merchant's owner holds nothing; then again
    // under the locks.
    const first = await allowed(
      deps,
      tx,
      request,
      owned === undefined ? { action: "app.call" } : { action: "grant.revoke", merchantId: owned.merchant_id },
      false,
    );
    if ("refusal" in first) return first;
    if (owned === undefined) return { refusal: "NOT_FOUND" };
    await tx`SELECT 1 FROM app.merchant WHERE id = ${owned.merchant_id} FOR NO KEY UPDATE`;
    const [grant] = await tx<{ merchant_id: string; role: StaffRole }[]>`
      SELECT merchant_id, role FROM app.staff_grant WHERE id = ${id} FOR UPDATE
    `;
    const invitation = grant === undefined ? await invitationFacts(tx, id, true) : null;
    const merchantId = grant?.merchant_id ?? invitation?.merchant_id;
    if (merchantId === undefined) throw new Error("staff: a grant went missing under its merchant's lock");
    const who = await allowed(deps, tx, request, { action: "grant.revoke", merchantId });
    if ("refusal" in who) return who;
    if (grant?.role === "owner") return { refusal: "STATE_CONFLICT" };
    const before = await staffRow(tx, merchantId, id);
    if (before === null) throw new Error("staff: a grant went missing under its lock");
    const status = statusOf(before, who.now);
    const now = pgInstant(who.now.epochMicroseconds);
    if (status === "active") {
      await tx`UPDATE app.staff_grant SET revoked_at = ${now}, updated_at = ${now} WHERE id = ${id}`;
    } else if (status === "invited") {
      await tx`UPDATE app.staff_invitation SET revoked_at = ${now} WHERE id = ${id}`;
    }
    const row = status === "active" || status === "invited" ? await staffRow(tx, merchantId, id) : before;
    if (row === null) throw new Error("staff: a revoked grant went missing");
    return { ok: { status: 200, audience: "owner", schema: "StaffGrant", value: grantOf(row, who.now), now: who.now } };
  });
}

/**
 * The invitations waiting for `person` (getMyPro's `invitations`; M21's Invitation reçue): sent to
 * their verified number, not accepted, not revoked, not past their end, each one the authorization
 * module shows them (T6), oldest first, with what the grant would let them do (T20).
 */
export async function invitationsFor(
  tx: postgres.TransactionSql,
  person: Person,
  now: ServerNow,
): Promise<Record<string, unknown>[]> {
  const callerPhone = await phoneOf(tx, person);
  if (callerPhone === null) return [];
  const at = pgInstant(now.epochMicroseconds);
  const rows = await tx<
    {
      id: string;
      merchant_id: string;
      business_name: string;
      branch_id: string;
      branch_name: string;
      zone_id: string;
      zone_name: string;
      role: StaffRole;
      phone_e164: string;
      invited_us: string;
      ends_us: string | null;
    }[]
  >`
    SELECT i.id, i.merchant_id, m.business_name, i.branch_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name, i.role, i.phone_e164,
           (EXTRACT(EPOCH FROM i.created_at) * 1000000)::int8::text AS invited_us,
           (EXTRACT(EPOCH FROM i.ends_at) * 1000000)::int8::text AS ends_us
    FROM app.staff_invitation i
    JOIN app.merchant m ON m.id = i.merchant_id
    JOIN app.branch b ON b.id = i.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    WHERE i.phone_e164 = ${callerPhone} AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      AND (i.ends_at IS NULL OR i.ends_at > ${at})
    ORDER BY i.created_at, i.id
  `;
  return rows
    .filter(
      (row) =>
        decide(
          person,
          { action: "invitation.accept", invitedPhone: row.phone_e164, callerPhone, acceptedBy: null },
          now,
        ).allowed,
    )
    .map((row) => {
      const ends = fromMicros(row.ends_us);
      return {
        grant_id: row.id,
        merchant: { id: row.merchant_id, business_name: row.business_name },
        branch: {
          id: row.branch_id,
          merchant_id: row.merchant_id,
          name: row.branch_name,
          zone: { id: row.zone_id, name: row.zone_name },
        },
        role: row.role,
        capabilities: capabilitiesOf([row.role]),
        invited_at: contractInstant(BigInt(row.invited_us)),
        ...(ends === null ? {} : { expires_at: contractInstant(ends) }),
      };
    });
}
