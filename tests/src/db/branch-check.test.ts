// An address's own check holds the shape db/migrations/0077_branch_check.sql gives it, whatever the API sends
// (spec §18, §19; FQ88, FQ146; T6, T15, T24, T55, T59; docs/plans/stage-4-branch-check.md): which addresses a shop's
// file judges, kept from its first sending; where an address's check stands and whether it's published; a check
// that changes one version at a time and never after its answer; a history that's append-only; a document sent
// once. Each test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { branch } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const BEFORE = "2026-12-24T08:00:00Z";
const SENT = "2026-12-24T08:40:00Z";
const AFTER = "2026-12-24T08:40:00.000001Z";
const LATER = "2026-12-25T08:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"b".repeat(22)}`;

/** A shop's branch made at `made`, its file sent at `SENT` and since `status`; the two ids. */
async function shop(tx: TransactionSql, status: string, made = AFTER) {
  const at = await branch(tx, made);
  await tx`
    INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, submitted_at,
                                  decided_at, version, created_at, updated_at)
    VALUES (${id("ver")}, ${at.merchant}, ${status},
            ${status === "approved" || status === "restricted" ? ["answer_requests"] : []}, '[]'::jsonb, NULL,
            ${status === "draft" ? null : SENT}, ${status === "approved" ? LATER : null}, 1, ${BEFORE}, ${LATER})`;
  return { branchId: at.id, merchantId: at.merchant };
}

/** The address's own check, `state`. */
const check = (tx: TransactionSql, at: { branchId: string; merchantId: string }, state = "submitted") => tx`
  INSERT INTO app.branch_check (branch_id, merchant_id, state, requested_items, reason, submitted_at, decided_at,
                                version, created_at, updated_at)
  VALUES (${at.branchId}, ${at.merchantId}, ${state},
          ${tx.json(state === "needs_information" ? ["branch_photo"] : [])},
          ${["needs_information", "rejected"].includes(state) ? "Motif" : null}, ${LATER},
          ${state === "submitted" ? null : LATER}, 1, ${LATER}, ${LATER})`;

const step = (tx: TransactionSql, branchId: string, version = 1, by = "merchant", state = "submitted") => {
  const stepId = id("bck");
  return tx<{ id: string }[]>`
    INSERT INTO app.branch_check_step (id, branch_id, state, by_party, actor_id, requested_items, request_id, occurred_at,
                                       version)
    VALUES (${stepId}, ${branchId}, ${state}, ${by}, 'usr_x', '[]'::jsonb, ${REQUEST}, ${LATER}, ${version})
    RETURNING id`;
};

const reads = async (tx: TransactionSql, branchId: string) => {
  const [row] = await tx<{ state: string | null; published: boolean }[]>`
    SELECT app.branch_check_state(${branchId}) AS state, app.branch_published(${branchId}) AS published`;
  return [row?.state, row?.published];
};

describe("which addresses a shop's file judges", () => {
  it("those made by its first sending, to the instant, whatever it's sent or decided again; none has a check while it's a draft", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await reads(tx, (await shop(tx, "draft")).branchId)).toEqual([null, false]);
      expect(await reads(tx, (await shop(tx, "approved", BEFORE)).branchId)).toEqual([null, true]);
      expect(await reads(tx, (await shop(tx, "approved", SENT)).branchId)).toEqual([null, true]);
      const added = await shop(tx, "approved");
      expect(await reads(tx, added.branchId)).toEqual(["to_send", false]);
      await tx`UPDATE app.verification SET status = 'submitted', permitted_activities = '{}', submitted_at = ${LATER}
               WHERE merchant_id = ${added.merchantId}`;
      expect(await reads(tx, added.branchId)).toEqual(["to_send", false]);
      // The instant is the first sending's for good.
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.verification SET branches_until = ${LATER} WHERE merchant_id = ${added.merchantId}`,
        ),
      ).toBe(REFUSED);
      expect(await reads(tx, id("brn"))).toEqual([null, false]);
    });
  });

  it("writes that instant itself when the file leaves its draft", async () => {
    await rolledBack(sql, async (tx) => {
      const drafted = await shop(tx, "draft");
      const until = async () =>
        (
          await tx<{ at: Date | null }[]>`
            SELECT branches_until AS at FROM app.verification WHERE merchant_id = ${drafted.merchantId}`
        )[0]?.at;
      expect(await until()).toBeNull();
      await tx`UPDATE app.verification SET status = 'submitted', submitted_at = ${LATER}
               WHERE merchant_id = ${drafted.merchantId}`;
      expect(await until()).toEqual(new Date(LATER));
      expect(await reads(tx, drafted.branchId)).toEqual([null, false]);
    });
  });
});

describe("whether an address may meet buyers (app.branch_published)", () => {
  it("only once its own check is approved, while its shop's file is approved or restricted", async () => {
    await rolledBack(sql, async (tx) => {
      for (const state of ["submitted", "needs_information", "rejected", "approved"]) {
        for (const file of ["submitted", "needs_information", "rejected", "approved", "restricted"]) {
          const at = await shop(tx, file);
          await check(tx, at, state);
          const open = state === "approved" && (file === "approved" || file === "restricted");
          expect(await reads(tx, at.branchId), `${state}, ${file}`).toEqual([state, open]);
        }
      }
    });
  });
});

describe("a check and its history", () => {
  it("moves one version at a time, never to another address, and never once it's answered for good", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await shop(tx, "approved");
      await check(tx, at);
      const change = (set: Record<string, unknown>) =>
        sqlState(tx, (sp) => sp`UPDATE app.branch_check SET ${sp(set)} WHERE branch_id = ${at.branchId}`);
      expect(await change({ version: 3 })).toBe(REFUSED);
      expect(await change({ version: 1 })).toBe(REFUSED);
      expect(await change({ version: 2, created_at: BEFORE })).toBe(REFUSED);
      // The address changed while Studio was looking: still sent, one version up.
      expect(await change({ version: 2 })).toBe("none");
      expect(await change({ version: 3, state: "approved", decided_at: LATER })).toBe("none");
      for (const state of ["submitted", "rejected", "needs_information"]) {
        expect(
          await change({
            version: 4,
            state,
            reason: state === "submitted" ? null : "Motif",
            requested_items: tx.json(state === "needs_information" ? ["branch_photo"] : []),
          }),
          state,
        ).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.branch_check WHERE branch_id = ${at.branchId}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => check(sp, at))).toBe(UNIQUE);
    });
  });

  it("asks for something only with what and why, and refuses only with why", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await shop(tx, "approved");
      await check(tx, at);
      const change = (set: Record<string, unknown>) =>
        sqlState(
          tx,
          (sp) => sp`
            UPDATE app.branch_check SET ${sp({ version: 2, decided_at: LATER, ...set })} WHERE branch_id = ${at.branchId}`,
        );
      const items = tx.json(["branch_photo"]);
      expect(await change({ state: "needs_information", reason: "Motif" })).toBe(CHECK);
      expect(await change({ state: "needs_information", requested_items: items })).toBe(CHECK);
      expect(await change({ state: "rejected" })).toBe(CHECK);
      expect(await change({ state: "approved", reason: "Bien" })).toBe(CHECK);
      expect(await change({ state: "approved", decided_at: null })).toBe(CHECK);
      expect(await change({ state: "needs_information", reason: "Motif", requested_items: items })).toBe("none");
    });
  });

  it("keeps each step as it was written, each party its own, and a document with the sending it came with, once", async () => {
    await rolledBack(sql, async (tx) => {
      const [at, other] = [await shop(tx, "approved"), await shop(tx, "approved")];
      for (const one of [at, other]) await check(tx, one);
      const [sent] = await step(tx, at.branchId);
      expect(await sqlState(tx, (sp) => step(sp, at.branchId))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => step(sp, at.branchId, 2, "studio"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => step(sp, at.branchId, 2, "merchant", "approved"))).toBe(CHECK);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.branch_check_step SET note = 'Autre' WHERE id = ${sent?.id ?? ""}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.branch_check_step WHERE id = ${sent?.id ?? ""}`)).toBe(
        REFUSED,
      );
      const uploader = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${uploader}, 1, ${BEFORE}, ${BEFORE})`;
      const plant = async (merchantId: string, purpose = "verification_document", status = "ready") => {
        const upload = id("upl");
        const ready = status === "ready";
        await tx`
          INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                                  url_expires_at, created_at, ready_at, updated_at)
          VALUES (${upload}, ${merchantId}, ${uploader}, ${purpose}, 'application/pdf', 1200, ${status},
                  ${ready ? 1100 : null}, ${LATER}, ${SENT}, ${ready ? SENT : null}, ${SENT})`;
        return upload;
      };
      const attach = (upload: string, of = at, stepId = sent?.id ?? "") =>
        sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.branch_check_document (upload_id, merchant_id, branch_id, step_id)
            VALUES (${upload}, ${of.merchantId}, ${of.branchId}, ${stepId})`,
        );
      const document = await plant(at.merchantId);
      const inUse = async () => (await tx<{ used: boolean }[]>`SELECT app.upload_in_use(${document}) AS used`)[0]?.used;
      expect(await inUse()).toBe(false);
      // Another shop's, one not ready, or a sending of another address.
      expect(await attach(await plant(other.merchantId))).not.toBe("none");
      expect(await attach(await plant(at.merchantId, "verification_document", "processing"))).not.toBe("none");
      expect(await attach(await plant(other.merchantId), other)).not.toBe("none");
      expect(await attach(document)).toBe("none");
      expect(await inUse()).toBe(true);
      expect(await attach(document)).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.branch_check_document WHERE upload_id = ${document}`)).toBe(
        REFUSED,
      );
    });
  });
});
