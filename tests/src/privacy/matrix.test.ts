// The privacy matrix over the API's own routes (docs/TECH-DESIGN.md section 9; T6, T7, T9, T13):
// every registered route has a row, every row's cells are the roles the world can make now, and
// every answer and log line of the run passes the leak scanner. Played in parts side by side
// (./matrix-part.ts): this file plays the first, and checks the matrix as a whole.
import { HANDLERS } from "@monbro/api";
import { expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ACTIVE_ROLES, MATRIX, PENDING, ROLES } from "./matrix.ts";
import { matrixPart, PARTS, rowsOf } from "./matrix-part.ts";
import { documentOperations } from "./operations.ts";
import { plantedCode } from "./world.ts";

matrixPart("getHealth", ({ world, codes }) => {
  it("lists section 9's roles, each either in the world now or pending with the slice that makes it", async () => {
    expect(ROLES).toHaveLength(31);
    expect([...ACTIVE_ROLES]).toEqual([
      "guest",
      "buyer.owner",
      "buyer.other",
      "plan.creator",
      "plan.member",
      "plan.non_member",
      "seller.eligible_branch",
      "seller.competing_branch",
      "cashier.branch",
      "cashier.other_branch",
      "staff.manager",
      "staff.owner",
      "staff.finance",
      "staff.revoked",
      "staff.suspended_branch",
      "seller.category_only",
      "seller.registration_pending",
      "seller.registration_paused",
      "seller.unavailable",
      "seller.attribute_unknown",
      "seller.wrong_condition",
      "seller.wrong_zone",
      "seller.version_ineligible",
      "seller.merchant_unapproved",
      "seller.eligibility_lost",
      "seller.stock_unknown",
      "seller.offer_holder_lost_eligibility",
      "studio.support",
      "studio.finance",
      "studio.admin",
    ]);
    for (const [role, slice] of Object.entries(PENDING)) {
      expect(ROLES, role).toContain(role);
      expect(slice, role).toMatch(/^Stage \d/u);
    }
    expect(await world().session("guest")).toBeUndefined();
    for (const role of ACTIVE_ROLES.filter((active) => active !== "guest")) {
      const session = await world().session(role);
      expect(session?.access, role).toMatch(/^mba_/u);
    }
  });

  it("fixes each sign-in number's code before it's asked for, and plants it for no answer and no log line", () => {
    const number = world().number();
    const code = codes.get(number.e164);
    expect(code).toMatch(/^[6-9]{2}[0-9]{4}$/u);
    expect(
      world().sentinels.some((sentinel) => sentinel.forms.includes(code ?? "") && sentinel.visibleTo.length === 0),
    ).toBe(true);
  });

  it("draws no code that an instant of the world holds, as a list's cursor writes it", async () => {
    const { instants, payouts } = world();
    const written = instants.map(String);
    const sql = appSql(1);
    try {
      // As `listBranchPayouts` writes them (services/api/src/branch-money.ts).
      const listed = await sql<{ micros: string }[]>`
        SELECT (extract(epoch FROM created_at) * 1000000)::int8::text AS micros
        FROM app.payout WHERE id = ANY(${Object.values(payouts).map(({ id }) => id)})`;
      expect(listed).toHaveLength(Object.keys(payouts).length);
      expect(written).toEqual(expect.arrayContaining(listed.map(({ micros }) => micros)));
    } finally {
      await sql.end({ timeout: 5 });
    }
    // One code in about 240 is in one of them: of 4,000 drawn without a look, some would be.
    const drawn = Array.from({ length: 4_000 }, plantedCode);
    expect(drawn.filter((code) => written.some((micros) => micros.includes(code)))).toEqual([]);
  });

  it("has one row for each operation the API builds, and none for any other", () => {
    expect(MATRIX.map((row) => row.operationId).sort()).toEqual(Object.keys(HANDLERS).sort());
    const ids = new Set(documentOperations().map((op) => op.id));
    for (const row of MATRIX) expect(ids, row.operationId).toContain(row.operationId);
  });

  it("plays every row in exactly one part, in the matrix's order", () => {
    expect(PARTS.flatMap((part) => rowsOf(part))).toEqual([...MATRIX]);
    for (const part of PARTS) expect(rowsOf(part).length, part).toBeGreaterThan(0);
  });
});
