// The staff-grant script's commands (docs/plans/stage-0-identity.md, "The staff-grant script"; spec
// §19, §32; ADR-008; T21). Studio's sign-in never makes an account or a role, so this is the only way
// in: `ops` runs it from slice 8b, as `monbro_app`, through ./staff-main.ts.
// - grant: makes the account if the number has none, grants the role, and opens the enrolment
//   window if the account has no second factor yet;
// - revoke: ends the role, kept for audit, and the account's Studio sessions, so the staff member
//   signs in again with the roles left, and a later grant revives no session. A second factor's
//   token issued before stays, and answers FORBIDDEN, as the contract says, even after a new grant
//   (it counts only roles it was issued under: ../auth/second-factor.ts);
// - reset-second-factor: removes the factor, ends the account's Studio sessions and unused second
//   factor tokens, and opens the window again;
// - unlock: clears the number's code limits and the account's second-factor lock.
// Each is one transaction: the number's limit row locked first, as the sign-in does, then the
// account's second factor (which the second factor's steps lock first), its roles and its sessions,
// then the clock (T1). What it reports names the number by its last two digits only
// (T13).

import type postgres from "postgres";
import { STUDIO_ROLES, type StudioRole } from "../authz/actor.ts";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { contractInstant, later, pgInstant } from "../time/instants.ts";
import { LIMITS } from "../auth/limits.ts";
import { activeStudioRoles } from "../auth/roles.ts";

export const STAFF_COMMANDS = ["grant", "revoke", "reset-second-factor", "unlock"] as const;
export type StaffCommand = (typeof STAFF_COMMANDS)[number];

const PHONE = /^\+226[0-9]{8}$/u;

/** What a command did, line by line, the number by its last two digits only. */
export type StaffReport = readonly string[];

export class StaffCommandError extends Error {}

function isRole(value: string | undefined): value is StudioRole {
  return value !== undefined && (STUDIO_ROLES as readonly string[]).includes(value);
}

/** Locks the number's limit row, made if it doesn't exist yet: the sign-in locks it first too. */
async function lockNumber(tx: postgres.TransactionSql, phone: string): Promise<void> {
  await tx`
    INSERT INTO app.sign_in_limit (limit_key, window_started_at, codes, wrong_tries, last_code_at)
    VALUES (${`phone:${phone}`}, '-infinity', 0, 0, NULL)
    ON CONFLICT (limit_key) DO NOTHING
  `;
  await tx`SELECT limit_key FROM app.sign_in_limit WHERE limit_key = ${`phone:${phone}`} FOR UPDATE`;
}

/** Locks the account's Studio sessions that aren't revoked, with when each ends. */
async function lockStudioSessions(tx: postgres.TransactionSql, userId: string): Promise<{ ends: string }[]> {
  return tx<{ ends: string }[]>`
    SELECT (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends
    FROM app.session WHERE user_id = ${userId} AND client = 'studio' AND revoked_at IS NULL
    ORDER BY id FOR UPDATE
  `;
}

/** Ends the account's Studio sessions at `at`. */
async function endStudioSessions(
  tx: postgres.TransactionSql,
  userId: string,
  at: string,
  because: "second_factor_reset" | "studio_role_revoked",
): Promise<void> {
  await tx`
    UPDATE app.session SET revoked_at = ${at}, revoked_because = ${because}
    WHERE user_id = ${userId} AND client = 'studio' AND revoked_at IS NULL
  `;
}

function liveCount(sessions: readonly { ends: string }[], now: bigint): number {
  return sessions.filter((session) => BigInt(session.ends) > now).length;
}

async function accountOf(tx: postgres.TransactionSql, phone: string): Promise<string | undefined> {
  const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${phone}`;
  return row?.user_id;
}

/**
 * Locks the account's second-factor row, made empty if `make` and it has none (its `updated_at` is
 * set by the command's own write, after the clock).
 */
async function lockFactor(
  tx: postgres.TransactionSql,
  userId: string,
  make: boolean,
): Promise<{ exists: boolean; enrolled: boolean }> {
  if (make) {
    await tx`
      INSERT INTO app.studio_second_factor (user_id, failures, updated_at)
      VALUES (${userId}, 0, '-infinity')
      ON CONFLICT (user_id) DO NOTHING
    `;
  }
  const [row] = await tx<{ enrolled: boolean }[]>`
    SELECT secret_sealed IS NOT NULL AS enrolled FROM app.studio_second_factor WHERE user_id = ${userId} FOR UPDATE
  `;
  return { exists: row !== undefined, enrolled: row?.enrolled ?? false };
}

/**
 * Runs `command` for `phone` (and `role`, for grant and revoke). Refuses a number outside +226 and
 * eight digits, or a role Studio doesn't have, before touching the database.
 */
export async function runStaffCommand(
  deps: Pick<Deps, "sql" | "clock">,
  command: StaffCommand,
  phone: string,
  role?: string,
): Promise<StaffReport> {
  if (!PHONE.test(phone)) throw new StaffCommandError("the number must be +226 and eight digits");
  const needsRole = command === "grant" || command === "revoke";
  if (needsRole && !isRole(role)) throw new StaffCommandError(`the role must be one of ${STUDIO_ROLES.join(", ")}`);
  if (!needsRole && role !== undefined) throw new StaffCommandError(`${command} takes no role`);
  const who = `the account ending ${phone.slice(-2)}`;

  return deps.sql.begin(async (tx): Promise<StaffReport> => {
    await lockNumber(tx, phone);
    const existing = await accountOf(tx, phone);

    switch (command) {
      case "grant": {
        const studioRole = role as StudioRole;
        const lines: string[] = [];
        let userId = existing;
        let enrolled = false;
        if (userId !== undefined) {
          enrolled = (await lockFactor(tx, userId, true)).enrolled;
          await tx`
            SELECT id FROM app.studio_role WHERE user_id = ${userId} AND role = ${studioRole} AND revoked_at IS NULL FOR UPDATE
          `;
        }
        const now = (await deps.clock.sample(tx)).epochMicroseconds;
        const at = pgInstant(now);
        if (userId === undefined) {
          // A new account: nobody else can hold its rows' locks yet.
          userId = newId("usr");
          await tx`
            INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
            VALUES (${userId}, NULL, NULL, 1, ${at}, ${at})
          `;
          await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${userId}, ${phone}, ${at})`;
          await lockFactor(tx, userId, true);
          lines.push(`made ${who}`);
        }
        const [held] = await tx`
          SELECT 1 FROM app.studio_role WHERE user_id = ${userId} AND role = ${studioRole} AND revoked_at IS NULL
        `;
        if (held) {
          lines.push(`${who} already holds ${studioRole}`);
        } else {
          await tx`
            INSERT INTO app.studio_role (id, user_id, role, granted_at, revoked_at)
            VALUES (${newId("srl")}, ${userId}, ${studioRole}, ${at}, NULL)
          `;
          lines.push(`granted ${studioRole} to ${who}`);
        }
        if (enrolled) {
          lines.push("second factor already enrolled");
        } else {
          const until = later(now, LIMITS.enrollmentWindow);
          await tx`
            UPDATE app.studio_second_factor
            SET enrollment_open_until = ${pgInstant(until)}, updated_at = ${at}
            WHERE user_id = ${userId}
          `;
          lines.push(`second factor not enrolled: enrolment open until ${contractInstant(until)}`);
        }
        return lines;
      }

      case "revoke": {
        const studioRole = role as StudioRole;
        if (existing === undefined) return [`no account holds this number: nothing to revoke`];
        await lockFactor(tx, existing, false);
        const [active] = await tx<{ id: string }[]>`
          SELECT id FROM app.studio_role WHERE user_id = ${existing} AND role = ${studioRole} AND revoked_at IS NULL FOR UPDATE
        `;
        const sessions = await lockStudioSessions(tx, existing);
        const now = (await deps.clock.sample(tx)).epochMicroseconds;
        if (!active) return [`${who} doesn't hold ${studioRole}`];
        const at = pgInstant(now);
        await tx`UPDATE app.studio_role SET revoked_at = ${at} WHERE id = ${active.id}`;
        await endStudioSessions(tx, existing, at, "studio_role_revoked");
        return [
          `revoked ${studioRole} from ${who}`,
          `ended its ${String(liveCount(sessions, now))} live Studio session(s): it signs in again with the roles left`,
        ];
      }

      case "reset-second-factor": {
        if (existing === undefined) return [`no account holds this number: nothing to reset`];
        const factor = await lockFactor(tx, existing, false);
        const sessions = await lockStudioSessions(tx, existing);
        const now = (await deps.clock.sample(tx)).epochMicroseconds;
        const at = pgInstant(now);
        const staff = (await activeStudioRoles(tx, existing)).length > 0;
        const until = staff ? later(now, LIMITS.enrollmentWindow) : null;
        if (!factor.exists && until !== null) {
          await tx`
            INSERT INTO app.studio_second_factor (user_id, failures, updated_at) VALUES (${existing}, 0, ${at})
          `;
        }
        if (factor.exists || until !== null) {
          await tx`
            UPDATE app.studio_second_factor
            SET secret_sealed = NULL, enrolled_at = NULL, pending_secret_sealed = NULL, pending_token_hash = NULL,
                pending_expires_at = NULL, last_used_step = NULL, failures = 0, locked_at = NULL,
                enrollment_open_until = ${until === null ? null : pgInstant(until)}, updated_at = ${at}
            WHERE user_id = ${existing}
          `;
        }
        await endStudioSessions(tx, existing, at, "second_factor_reset");
        await tx`UPDATE app.second_factor_token SET spent_at = ${at} WHERE user_id = ${existing} AND spent_at IS NULL`;
        return [
          factor.enrolled ? `removed ${who}'s second factor` : `${who} had no second factor enrolled`,
          `ended its ${String(liveCount(sessions, now))} live Studio session(s)`,
          until === null
            ? "no Studio role: enrolment stays closed until a grant"
            : `enrolment open until ${contractInstant(until)}`,
        ];
      }

      case "unlock": {
        const factor = existing === undefined ? { exists: false } : await lockFactor(tx, existing, false);
        const now = await deps.clock.sample(tx);
        const at = pgInstant(now.epochMicroseconds);
        await tx`
          UPDATE app.sign_in_limit
          SET window_started_at = '-infinity', codes = 0, wrong_tries = 0, last_code_at = NULL
          WHERE limit_key = ${`phone:${phone}`}
        `;
        const lines = [`cleared the code limits of the number ending ${phone.slice(-2)}`];
        if (existing !== undefined && factor.exists) {
          await tx`
            UPDATE app.studio_second_factor SET failures = 0, locked_at = NULL, updated_at = ${at}
            WHERE user_id = ${existing}
          `;
          lines.push(`cleared ${who}'s second-factor failures and lock`);
        }
        return lines;
      }
    }
  });
}
