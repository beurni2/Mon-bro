// What db/migrations/0032_support_cases.sql holds whatever the API sends (docs/plans/stage-2-support.md
// section 2.1; spec §14, §17, §24; FQ40; T13, T14, T22): every account's reference, a label in the
// purchase's alphabet, unique; a case opened open at version 1 about a subject of its account's own, keeping
// what it's about and its resolution once written, never deleted; its history append-only, Studio's steps
// naming their operator and the buyer's naming none; its evidence the buyer's own ready upload, attached
// once and in use for retention; and a reservation held exactly while a pickup problem not resolved names
// it. The worlds are made through the API (../counter/counter.ts); each check runs in a transaction that is
// rolled back.
import type { TransactionSql } from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit } from "../identity/kit.ts";
import { Counter, idOf, keyed, made } from "../counter/counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const sql = appSql(2);
const REFUSED = "23000";
const CHECK = "23514";
const UNIQUE = "23505";
const AT = "2026-12-02T08:40:00Z";
const WHOLE = "app.reservation_whole, app.support_case_whole, app.support_case_resolution_whole";
/** Checks the reservation's and the case's commit-time rules at once, as at commit. */
const whole = (sp: TransactionSql) => sp.unsafe(`SET CONSTRAINTS ${WHOLE} IMMEDIATE`);

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await sql.end({ timeout: 5 });
  await kit.close();
});

/** A ready `case_evidence` upload of `ownerId`'s (or another purpose or status). */
async function upload(tx: TransactionSql, ownerId: string, status = "ready", purpose = "case_evidence") {
  const id = `upl_${randomUUID().replaceAll("-", "")}`;
  const ready = status === "ready";
  await tx`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, NULL, ${ownerId}, ${purpose}, 'image/jpeg', 120000, ${status}, ${ready ? 98000 : null},
            ${ready ? 1200 : null}, ${ready ? 900 : null}, '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z',
            ${ready ? "2026-12-02T08:41:00Z" : null}, '2026-12-02T08:41:00Z')`;
  return id;
}

/** A case row, as the API writes it unless `c` says otherwise. */
const caseRow =
  (c: {
    id?: string;
    user: string;
    kind?: string;
    reservation?: string | null;
    intent?: string | null;
    state?: string;
    version?: number;
    openedBy?: string;
    opener?: string | null;
    holdLeft?: string | null;
  }) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.support_case (id, reference, user_id, opened_by, opener_id, kind, reservation_id, intent_id,
                                     statement, state, hold_left, version, opened_at, updated_at)
       VALUES (${c.id ?? `cas_${randomUUID().replaceAll("-", "")}`}, app.draw_reference(), ${c.user},
               ${c.openedBy ?? "buyer"}, ${c.opener ?? null}, ${c.kind ?? "other"}, ${c.reservation ?? null},
               ${c.intent ?? null}, 'Un problème.', ${c.state ?? "open"},
               ${c.holdLeft === undefined ? null : c.holdLeft}::interval, ${c.version ?? 1}, ${AT}, ${AT})`;

describe("app.app_user.reference (spec §24; T13)", () => {
  it("draws every account a label in the purchase's alphabet, unique, never changed by a sign-in", async () => {
    const awa = await counter.shopper([]);
    const [row] = await kit.sql<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${awa.id}`;
    expect(row?.reference).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
    // A minute on, past the sign-in code's resend wait.
    kit.clock.advance(61_000);
    const again = await counter.again(awa);
    const [after] = await kit.sql<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${again.id}`;
    expect(after?.reference).toBe(row?.reference);
    await rolledBack(sql, async (tx) => {
      const other = `usr_${randomUUID().replaceAll("-", "")}`;
      const insert = (reference: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.app_user (id, reference, version, created_at, updated_at)
           VALUES (${other}, ${reference}, 1, ${AT}, ${AT})`;
      expect(await sqlState(tx, insert(row?.reference ?? ""))).toBe(UNIQUE);
      for (const wrong of ["ABCD-EFG0", "abcd-efgh", "ABCDEFGH", "ABCD-EFGI"]) {
        expect(await sqlState(tx, insert(wrong))).toBe(CHECK);
      }
    });
  });
});

describe("app.support_case", () => {
  it("is opened open at version 1 about a subject of its account's own; keeps what it's about; never deleted", async () => {
    const { awa, reservation } = await counter.world();
    const other = await counter.shopper([]);
    const admin = await operator(kit, "admin");
    await rolledBack(sql, async (tx) => {
      const subject = { user: awa.id, reservation: idOf(reservation) };
      expect(await sqlState(tx, caseRow({ ...subject, state: "in_review" }))).toBe(REFUSED);
      expect(await sqlState(tx, caseRow({ ...subject, version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, caseRow({ user: other.id, reservation: idOf(reservation) }))).toBe(REFUSED);
      // A kind with the wrong subject; Studio's account_recovery from a buyer; a hold's time left elsewhere.
      expect(await sqlState(tx, caseRow({ ...subject, kind: "deletion_request" }))).toBe(CHECK);
      expect(await sqlState(tx, caseRow({ user: awa.id, kind: "account_recovery" }))).toBe(CHECK);
      expect(await sqlState(tx, caseRow({ ...subject, holdLeft: "04:00:00" }))).toBe(CHECK);
      const cas = `cas_${randomUUID().replaceAll("-", "")}`;
      expect(await sqlState(tx, caseRow({ ...subject, id: cas }))).toBe("none");
      for (const change of [
        tx`statement = 'Autre chose.', version = version + 1`,
        tx`user_id = ${other.id}, version = version + 1`,
        tx`reference = 'AAAA-BBBB', version = version + 1`,
        tx`version = version + 2`,
      ]) {
        expect(await sqlState(tx, (sp) => sp`UPDATE app.support_case SET ${change} WHERE id = ${cas}`)).toBe(REFUSED);
      }
      // A resolution written all at once, or not at all; then kept.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.support_case SET state = 'resolved', outcome = 'closed', version = version + 1
                     WHERE id = ${cas}`,
        ),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.support_case WHERE id = ${cas}`)).toBe(REFUSED);
      // One case not resolved per subject; a pickup problem beside a case of another kind, never two (FQ90).
      expect(await sqlState(tx, caseRow(subject))).toBe(UNIQUE);
      const hold = { ...subject, kind: "pickup_problem", holdLeft: "04:00:00" };
      expect(await sqlState(tx, caseRow(hold))).toBe("none");
      expect(await sqlState(tx, caseRow(hold))).toBe(UNIQUE);
      // Resolved, a case leaves its subject to another; appealed, it waits again, so it can't beside one.
      await tx`
        UPDATE app.support_case
        SET state = 'resolved', outcome = 'closed', resolution_message = 'Clos.', resolution_reason = 'Motif.',
            resolved_by = ${admin.id}, resolved_at = ${AT}, version = version + 1
        WHERE id = ${cas}`;
      expect(await sqlState(tx, caseRow(subject))).toBe("none");
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.support_case
                     SET state = 'appealed', appeal_statement = 'Je conteste.', appealed_at = ${AT},
                         version = version + 1
                     WHERE id = ${cas}`,
        ),
      ).toBe(UNIQUE);
    });
  });

  it("holds a reservation exactly while a pickup problem not resolved names it (app.check_reservation_whole)", async () => {
    const held = await counter.world();
    made(
      await call(kit, "POST", "/v1/support-cases", held.awa.access, {
        payload: {
          kind: "pickup_problem",
          subject: { type: "reservation", id: idOf(held.reservation) },
          statement: "Le vendeur ne retrouve pas l'écran.",
        },
        headers: keyed(randomUUID()),
      }),
    );
    const plain = await counter.world();
    const admin = await operator(kit, "admin");
    await rolledBack(sql, async (tx) => {
      // The hold dropped with its case still waiting.
      expect(
        await sqlState(tx, async (sp) => {
          await sp`UPDATE app.reservation SET on_hold = false, version = version + 1 WHERE id = ${idOf(held.reservation)}`;
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // The case resolved with the reservation still held.
      expect(
        await sqlState(tx, async (sp) => {
          await sp`
            UPDATE app.support_case
            SET state = 'resolved', outcome = 'hold_lifted', resolution_message = 'Levée.', resolution_reason = 'Motif.',
                resolved_by = ${admin.id}, resolved_at = now(), new_deadline = now() + interval '1 day',
                version = version + 1, updated_at = now()
            WHERE reservation_id = ${idOf(held.reservation)}`;
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // A hold with no case.
      expect(
        await sqlState(tx, async (sp) => {
          await sp`UPDATE app.reservation SET on_hold = true, version = version + 1 WHERE id = ${idOf(plain.reservation)}`;
          await sp`UPDATE app.intent SET reserved_until = 'infinity', version = version + 1
                   WHERE id = (SELECT intent_id FROM app.reservation WHERE id = ${idOf(plain.reservation)})`;
          await whole(sp);
        }),
      ).toBe(REFUSED);
      // A pickup problem written without its hold.
      expect(
        await sqlState(tx, async (sp) => {
          await caseRow({
            user: plain.awa.id,
            kind: "pickup_problem",
            reservation: idOf(plain.reservation),
            holdLeft: "04:00:00",
          })(sp);
          await whole(sp);
        }),
      ).toBe(REFUSED);
    });
  });
});

describe("app.support_case_event and app.support_case_photo", () => {
  it("keeps the history append-only: Studio's steps name their operator, the buyer's none", async () => {
    const { awa } = await counter.world();
    const admin = await operator(kit, "admin");
    await rolledBack(sql, async (tx) => {
      const cas = `cas_${randomUUID().replaceAll("-", "")}`;
      await caseRow({ id: cas, user: awa.id, kind: "deletion_request" })(tx);
      const event =
        (position: number, kind: string, text: string | null, by: string | null, photos = 0) =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
             VALUES (${cas}, ${position}, ${kind}, ${AT}, ${text}, ${photos}, ${by})`;
      expect(await sqlState(tx, event(1, "opened", "Un problème.", null))).toBe("none");
      expect(await sqlState(tx, event(2, "taken", null, null))).toBe(CHECK);
      expect(await sqlState(tx, event(2, "note", "Note.", null))).toBe(CHECK);
      expect(await sqlState(tx, event(2, "buyer_message", "Bonjour.", admin.id))).toBe(CHECK);
      expect(await sqlState(tx, event(2, "evidence_added", "Texte.", null, 1))).toBe(CHECK);
      expect(await sqlState(tx, event(2, "note", "Note.", admin.id, 1))).toBe(CHECK);
      expect(await sqlState(tx, event(2, "taken", null, admin.id))).toBe("none");
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.support_case_event SET text = 'Autre.' WHERE case_id = ${cas}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.support_case_event WHERE case_id = ${cas}`)).toBe(REFUSED);
    });
  });

  it("takes no words to or from the buyer on a case Studio opened (part 2): Studio's notes and steps only", async () => {
    const awa = await counter.shopper([]);
    const admin = await operator(kit, "admin");
    await rolledBack(sql, async (tx) => {
      const cas = `cas_${randomUUID().replaceAll("-", "")}`;
      await caseRow({ id: cas, user: awa.id, kind: "account_recovery", openedBy: "studio", opener: admin.id })(tx);
      await tx`INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
               VALUES (${cas}, 1, 'opened', ${AT}, 'Un problème.', 0, ${admin.id})`;
      const event =
        (kind: string, text: string | null, by: string | null, photos = 0) =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
             VALUES (${cas}, 2, ${kind}, ${AT}, ${text}, ${photos}, ${by})`;
      expect(await sqlState(tx, event("buyer_message", "Bonjour.", null))).toBe(REFUSED);
      expect(await sqlState(tx, event("evidence_added", null, null, 1))).toBe(REFUSED);
      expect(await sqlState(tx, event("appealed", "Je conteste.", null))).toBe(REFUSED);
      expect(await sqlState(tx, event("support_message", "Bonjour.", admin.id))).toBe(REFUSED);
      expect(await sqlState(tx, event("note", "Note.", admin.id))).toBe("none");
    });
  });

  it("attaches the buyer's own ready evidence to one case once, in use for retention (FQ40); never Studio's case", async () => {
    const { awa } = await counter.world();
    const other = await counter.shopper([]);
    const admin = await operator(kit, "admin");
    await rolledBack(sql, async (tx) => {
      const cas = `cas_${randomUUID().replaceAll("-", "")}`;
      const studio = `cas_${randomUUID().replaceAll("-", "")}`;
      await caseRow({ id: cas, user: awa.id, kind: "deletion_request" })(tx);
      await caseRow({ id: studio, user: awa.id, kind: "account_recovery", openedBy: "studio", opener: admin.id })(tx);
      for (const at of [cas, studio]) {
        await tx`INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
                 VALUES (${at}, 1, 'opened', ${AT}, 'Un problème.', 1, ${at === studio ? admin.id : null})`;
      }
      const attach =
        (at: string, uploadId: string, position = 1) =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.support_case_photo (case_id, upload_id, position, event_position, attached_at)
           VALUES (${at}, ${uploadId}, ${position}, 1, ${AT})`;
      expect(await sqlState(tx, attach(cas, await upload(tx, other.id)))).toBe(REFUSED);
      expect(await sqlState(tx, attach(cas, await upload(tx, awa.id, "pending")))).toBe(REFUSED);
      expect(await sqlState(tx, attach(cas, await upload(tx, awa.id, "ready", "request_photo")))).toBe(REFUSED);
      expect(await sqlState(tx, attach(studio, await upload(tx, awa.id)))).toBe(REFUSED);
      const mine = await upload(tx, awa.id);
      expect(await sqlState(tx, attach(cas, mine))).toBe("none");
      expect(await sqlState(tx, attach(cas, mine, 2))).toBe(UNIQUE);
      const [use] = await tx<{ used: boolean }[]>`SELECT app.upload_in_use(${mine}) AS used`;
      expect(use?.used).toBe(true);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.support_case_photo WHERE upload_id = ${mine}`)).toBe(
        REFUSED,
      );
    });
  });
});
