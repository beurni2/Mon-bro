// What db/migrations/0033_account_access.sql holds whatever the API sends (docs/plans/stage-2-support.md
// section 3.1; spec §19, §32; ADR-058; T13): an access opened only for a case of its account's own not
// resolved, for exactly an hour, kept; an action numbered after the account's last, its state before the
// account's state then, through its operator's own access live at that instant, a revocation keeping the state
// and a record changing it to its own, kept; a session revoked by support; and the audit trail's search row,
// with no target, the only one. Each check runs in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { operator, Places } from "../geography/places.ts";
import { makeKit } from "../identity/kit.ts";
import { Counter } from "../counter/counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const sql = appSql(2);
const REFUSED = "23000";
const CHECK = "23514";
const AT = "2026-12-02T08:40:00Z";
const HOUR_LATER = "2026-12-02T09:40:00Z";
const REASON = "Le titulaire confirme son identité.";

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await sql.end({ timeout: 5 });
  await kit.close();
});

const fresh = (prefix: string) => `${prefix}_${randomUUID().replaceAll("-", "")}`;

/** A case of `userId`'s, Studio's (opened by `operatorId`), in `state`. */
async function caseOf(tx: TransactionSql, userId: string, operatorId: string, state = "open"): Promise<string> {
  const id = fresh("cas");
  const resolved = state === "resolved";
  await tx`
    INSERT INTO app.support_case (id, reference, user_id, opened_by, opener_id, kind, statement, state, version,
                                  opened_at, updated_at)
    VALUES (${id}, app.draw_reference(), ${userId}, 'studio', ${operatorId}, 'account_recovery', 'Numéro perdu.', 'open',
            1, ${AT}, ${AT})`;
  if (resolved) {
    await tx`
      UPDATE app.support_case
      SET state = 'resolved', outcome = 'closed', resolution_message = 'Traité.', resolution_reason = ${REASON},
          resolved_by = ${operatorId}, resolved_at = ${AT}, version = 2
      WHERE id = ${id}`;
  }
  return id;
}

const accessRow =
  (a: { id?: string; user: string; caseId: string; operator: string; openedAt?: string; expiresAt?: string }) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.account_access (id, user_id, case_id, operator_id, reason, opened_at, expires_at)
       VALUES (${a.id ?? fresh("acs")}, ${a.user}, ${a.caseId}, ${a.operator}, ${REASON}, ${a.openedAt ?? AT},
               ${a.expiresAt ?? HOUR_LATER})`;

const actionRow =
  (a: {
    user: string;
    access: string;
    operator: string;
    position?: number;
    kind?: string;
    at?: string;
    sessionsEnded?: number | null;
    before?: string;
    after?: string;
  }) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.account_action (id, user_id, position, access_id, kind, reason, operator_id, at, sessions_ended,
                                       state_before, state_after, active_sessions_after)
       VALUES (${fresh("aca")}, ${a.user}, ${a.position ?? 1}, ${a.access}, ${a.kind ?? "record_recovery"}, ${REASON},
               ${a.operator}, ${a.at ?? "2026-12-02T09:00:00Z"},
               ${a.sessionsEnded === undefined ? null : a.sessionsEnded}, ${a.before ?? "active"},
               ${a.after ?? "recovery_requested"}, 0)`;

describe("app.account_access (T13; ADR-058)", () => {
  it("opens only for a case of its account's own not resolved, for exactly an hour; never changed or deleted", async () => {
    const support = await operator(kit, "support");
    const awa = await counter.shopper([]);
    const other = await counter.shopper([]);
    await rolledBack(sql, async (tx) => {
      const open = await caseOf(tx, awa.id, support.id);
      const settled = await caseOf(tx, awa.id, support.id, "resolved");
      const others = await caseOf(tx, other.id, support.id);
      const base = { user: awa.id, operator: support.id };
      expect(await sqlState(tx, accessRow({ ...base, caseId: others }))).toBe(REFUSED);
      expect(await sqlState(tx, accessRow({ ...base, caseId: settled }))).toBe(REFUSED);
      expect(await sqlState(tx, accessRow({ ...base, caseId: open, expiresAt: "2026-12-02T09:41:00Z" }))).toBe(CHECK);
      const id = fresh("acs");
      expect(await sqlState(tx, accessRow({ ...base, caseId: open, id }))).toBe("none");
      expect(await sqlState(tx, (sp) => sp`UPDATE app.account_access SET reason = 'Autre.' WHERE id = ${id}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.account_access WHERE id = ${id}`)).toBe(REFUSED);
    });
  });
});

describe("app.account_action (spec §32; ADR-058)", () => {
  it("follows the account's last action, through its operator's own access live at that instant; a record changes the state to its own, a revocation keeps it; never changed or deleted", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await counter.shopper([]);
    await rolledBack(sql, async (tx) => {
      const caseId = await caseOf(tx, awa.id, support.id);
      const access = fresh("acs");
      await accessRow({ id: access, user: awa.id, caseId, operator: support.id })(tx);
      const base = { user: awa.id, access, operator: support.id };
      // Another operator's, before the access opened, at its hour's end.
      expect(await sqlState(tx, actionRow({ ...base, operator: admin.id }))).toBe(REFUSED);
      expect(await sqlState(tx, actionRow({ ...base, at: "2026-12-02T08:39:59Z" }))).toBe(REFUSED);
      expect(await sqlState(tx, actionRow({ ...base, at: HOUR_LATER }))).toBe(REFUSED);
      // Not after the last (a gap), or a state before that isn't the account's.
      expect(await sqlState(tx, actionRow({ ...base, position: 2 }))).toBe(REFUSED);
      expect(
        await sqlState(tx, actionRow({ ...base, before: "deletion_requested", after: "recovery_requested" })),
      ).toBe(REFUSED);
      // A record to a state not its own; a revocation without its count, or changing the state (the trigger
      // passes each: BEFORE triggers run before the checks).
      expect(await sqlState(tx, actionRow({ ...base, after: "deletion_requested" }))).toBe(CHECK);
      expect(await sqlState(tx, actionRow({ ...base, kind: "revoke_sessions", after: "active" }))).toBe(CHECK);
      expect(await sqlState(tx, actionRow({ ...base, kind: "revoke_sessions", sessionsEnded: 1 }))).toBe(CHECK);

      expect(await sqlState(tx, actionRow(base))).toBe("none");
      const [state] = await tx<{ state: string }[]>`SELECT app.account_state(${awa.id}) AS state`;
      expect(state?.state).toBe("recovery_requested");
      // The same position again, refused by the trigger before the unique key has to.
      const deletion = { kind: "record_deletion", before: "recovery_requested", after: "deletion_requested" };
      expect(await sqlState(tx, actionRow({ ...base, ...deletion, position: 1 }))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          actionRow({
            ...base,
            position: 2,
            kind: "revoke_sessions",
            sessionsEnded: 0,
            before: "recovery_requested",
            after: "recovery_requested",
          }),
        ),
      ).toBe("none");
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.account_action SET reason = 'Autre.' WHERE user_id = ${awa.id}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.account_action WHERE user_id = ${awa.id}`)).toBe(REFUSED);
    });
  });

  it("refuses an action through an access whose case is resolved since", async () => {
    const support = await operator(kit, "support");
    const awa = await counter.shopper([]);
    await rolledBack(sql, async (tx) => {
      const caseId = await caseOf(tx, awa.id, support.id);
      const access = fresh("acs");
      await accessRow({ id: access, user: awa.id, caseId, operator: support.id })(tx);
      await tx`
        UPDATE app.support_case
        SET state = 'resolved', outcome = 'closed', resolution_message = 'Traité.', resolution_reason = ${REASON},
            resolved_by = ${support.id}, resolved_at = '2026-12-02T08:50:00Z', version = 2,
            updated_at = '2026-12-02T08:50:00Z'
        WHERE id = ${caseId}`;
      expect(await sqlState(tx, actionRow({ user: awa.id, access, operator: support.id }))).toBe(REFUSED);
    });
  });
});

describe("app.session and app.audit_event (spec §32; T13)", () => {
  it("names a session support revoked; a search's audit row alone has no target, and every other row has one", async () => {
    const support = await operator(kit, "support");
    await rolledBack(sql, async (tx) => {
      const [session] = await tx<{ id: string }[]>`
        SELECT id FROM app.session WHERE user_id = ${support.id} LIMIT 1`;
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.session SET revoked_at = created_at, revoked_because = 'support_revocation' WHERE id = ${session?.id ?? ""}`,
        ),
      ).toBe("none");
      const auditRow = (action: string, target: string | null) => (sp: TransactionSql) =>
        sp`INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
           VALUES (${fresh("aud")}, ${support.id}, ${action}, ${target === null ? null : "account"}, ${target}, NULL,
                   ${`req_${"a".repeat(22)}`}, ${AT})`;
      expect(await sqlState(tx, auditRow("account.search", null))).toBe("none");
      expect(await sqlState(tx, auditRow("account.search", support.id))).toBe(CHECK);
      expect(await sqlState(tx, auditRow("support_case.open", null))).toBe(CHECK);
    });
  });
});
