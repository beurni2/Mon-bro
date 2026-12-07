// The staff-grant script (services/api/src/ops/staff.ts; docs/plans/stage-0-identity.md, "The
// staff-grant script"; spec §19, §32; T13, T21): its four commands, the enrolment window it opens,
// and what it prints, which names a number by its last two digits only.
import { runStaffCommand, StaffCommandError } from "@monbro/api";
import { afterAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "./kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

const MINUTE = 60_000;

function run(command: "grant" | "revoke" | "reset-second-factor" | "unlock", phone: string, role?: string) {
  return runStaffCommand({ sql: kit.sql, clock: kit.clock }, command, phone, role);
}

async function factorOf(phone: string) {
  const [row] = await kit.sql<
    { enrolled: boolean; open_until: Date | null; failures: number; locked: boolean; roles: string[] }[]
  >`
    SELECT f.secret_sealed IS NOT NULL AS enrolled, f.enrollment_open_until AS open_until, f.failures,
           f.locked_at IS NOT NULL AS locked,
           ARRAY(SELECT role FROM app.studio_role r WHERE r.user_id = p.user_id AND r.revoked_at IS NULL ORDER BY role) AS roles
    FROM app.user_phone p LEFT JOIN app.studio_second_factor f ON f.user_id = p.user_id
    WHERE p.phone_e164 = ${phone}
  `;
  return row;
}

/** Nothing printed names the number beyond its last two digits. */
function noNumber(lines: readonly string[], phone: string): void {
  const text = lines.join("\n");
  expect(text).not.toContain(phone.slice(4, -2));
  expect(text).not.toMatch(/(?:\+?226)?\d{8}/u);
}

describe("grant", () => {
  it("makes the account for a number with none, grants the role and opens the 12-hour window", async () => {
    const phone = kit.number();
    const lines = await run("grant", phone, "support");
    expect(lines).toEqual([
      `made the account ending ${phone.slice(-2)}`,
      `granted support to the account ending ${phone.slice(-2)}`,
      "second factor not enrolled: enrolment open until 2026-12-02T20:40:00.000Z",
    ]);
    noNumber(lines, phone);
    expect(await factorOf(phone)).toMatchObject({ enrolled: false, roles: ["support"], failures: 0, locked: false });
    expect((await factorOf(phone))?.open_until?.toISOString()).toBe("2026-12-02T20:40:00.000Z");
  });

  it("adds a role to a buyer's account, says so when it's held already, and leaves an enrolled factor alone", async () => {
    const phone = kit.number();
    await kit.signIn(phone, kit.installation());
    const lines = await run("grant", phone, "finance");
    expect(lines[0]).toBe(`granted finance to the account ending ${phone.slice(-2)}`);
    expect((await run("grant", phone, "finance"))[0]).toBe(
      `the account ending ${phone.slice(-2)} already holds finance`,
    );
    kit.clock.advance(MINUTE);
    await kit.enrolledStaff(phone, "admin");
    expect(await run("grant", phone, "support")).toEqual([
      `granted support to the account ending ${phone.slice(-2)}`,
      "second factor already enrolled",
    ]);
    expect(await factorOf(phone)).toMatchObject({ enrolled: true, roles: ["admin", "finance", "support"] });
    const [accounts] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.user_phone WHERE phone_e164 = ${phone}`;
    expect(accounts?.n).toBe(1);
  });

  it("refuses a number outside +226 and eight digits, a role Studio doesn't have, and a role where none is taken", async () => {
    await expect(run("grant", "+22512345678", "admin")).rejects.toThrow(StaffCommandError);
    await expect(run("grant", "+2260000000", "admin")).rejects.toThrow("the number must be +226 and eight digits");
    await expect(run("grant", kit.number(), "owner")).rejects.toThrow(
      "the role must be one of admin, support, finance",
    );
    await expect(run("grant", kit.number())).rejects.toThrow(StaffCommandError);
    await expect(run("unlock", kit.number(), "admin")).rejects.toThrow("unlock takes no role");
  });
});

describe("revoke", () => {
  it("ends a role, kept for audit, with the account's Studio sessions, which a new grant doesn't revive, nor an earlier token", async () => {
    const phone = kit.number();
    const secret = await kit.enrolledStaff(phone, "support");
    const installation = kit.installation();
    const { token } = await kit.studioToken(phone, installation);
    const access = (
      await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      })
    ).json<{ session: Json }>().session["access_token"] as string;
    expect((await kit.get("/v1/studio/overview", access)).statusCode).toBe(200);
    kit.clock.advance(MINUTE);
    const unused = await kit.studioToken(phone, installation);
    const lines = await run("revoke", phone, "support");
    expect(lines).toEqual([
      `revoked support from the account ending ${phone.slice(-2)}`,
      "ended its 2 live Studio session(s): it signs in again with the roles left",
    ]);
    noNumber(lines, phone);
    expect((await kit.get("/v1/studio/overview", access)).statusCode).toBe(401);
    const stale = () =>
      kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: unused.token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      });
    expect((await stale()).json<Json>()["code"]).toBe("FORBIDDEN");
    const revoked = await kit.sql<{ because: string }[]>`
      SELECT s.revoked_because AS because FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id
      WHERE p.phone_e164 = ${phone}
    `;
    expect(revoked).toEqual([{ because: "studio_role_revoked" }, { because: "studio_role_revoked" }]);
    kit.clock.advance(1000);
    await run("grant", phone, "support");
    expect((await kit.get("/v1/studio/overview", access)).statusCode).toBe(401);
    expect((await stale()).json<Json>()["code"]).toBe("FORBIDDEN");
    await run("revoke", phone, "support");
    expect(await run("revoke", phone, "support")).toEqual([
      `the account ending ${phone.slice(-2)} doesn't hold support`,
    ]);
    const [kept] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.studio_role r JOIN app.user_phone p ON p.user_id = r.user_id
      WHERE p.phone_e164 = ${phone} AND r.revoked_at IS NOT NULL
    `;
    expect(kept?.n).toBe(2);
    kit.clock.advance(MINUTE);
    const refused = await kit.verifyNew(phone, kit.installation(), "studio");
    expect(refused.statusCode).toBe(403);
    expect(await run("revoke", kit.number(), "admin")).toEqual(["no account holds this number: nothing to revoke"]);
  });
});

describe("reset-second-factor", () => {
  it("removes the factor, ends the Studio sessions and unused tokens, and opens the window again", async () => {
    const phone = kit.number();
    // Two Studio sessions: the enrolment's, and the sign-in's below.
    const secret = await kit.enrolledStaff(phone, "admin");
    const installation = kit.installation();
    const { token } = await kit.studioToken(phone, installation);
    const session = (
      await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      })
    ).json<{ session: Json }>().session;
    kit.clock.advance(MINUTE);
    const unused = await kit.studioToken(phone, installation);
    kit.clock.advance(MINUTE);
    const appSession = await kit.signIn(phone, kit.installation());

    const lines = await run("reset-second-factor", phone);
    expect(lines[0]).toBe(`removed the account ending ${phone.slice(-2)}'s second factor`);
    expect(lines[1]).toBe("ended its 2 live Studio session(s)");
    expect(lines[2]).toMatch(/^enrolment open until \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
    expect(lines).toHaveLength(3);
    noNumber(lines, phone);
    expect((await kit.get("/v1/studio/overview", session["access_token"] as string)).statusCode).toBe(401);
    expect((await kit.get("/v1/me", appSession.access)).statusCode).toBe(200);
    const stale = await kit.post("/v1/auth/second-factor/enrollment", {
      second_factor_token: unused.token,
      installation_id: installation,
    });
    expect(stale.json<Json>()["code"]).toBe("UNAUTHENTICATED");
    expect(await factorOf(phone)).toMatchObject({ enrolled: false, failures: 0, locked: false });

    kit.clock.advance(MINUTE);
    const again = await kit.studioToken(phone, installation);
    expect(again.enrollmentRequired).toBe(true);
    const fresh = await kit.enroll(again.token, installation);
    expect(fresh.equals(secret)).toBe(false);
    expect(await run("reset-second-factor", kit.number())).toEqual(["no account holds this number: nothing to reset"]);
  });

  it("says so for an account with no second factor, and leaves enrolment closed without a role", async () => {
    const buyer = kit.number();
    await kit.signIn(buyer, kit.installation());
    expect(await run("reset-second-factor", buyer)).toEqual([
      `the account ending ${buyer.slice(-2)} had no second factor enrolled`,
      "ended its 0 live Studio session(s)",
      "no Studio role: enrolment stays closed until a grant",
    ]);
    expect(await factorOf(buyer)).toMatchObject({ enrolled: false, open_until: null, roles: [] });
  });
});

describe("unlock", () => {
  it("clears the number's code limits and the account's second-factor lock", async () => {
    const phone = kit.number();
    const secret = await kit.enrolledStaff(phone);
    const installation = kit.installation();
    const step = await kit.studioToken(phone, installation);
    const wrong = kit.totp(secret) === "000000" ? "000001" : "000000";
    for (let index = 0; index < 5; index += 1) {
      await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: step.token,
        totp_code: wrong,
        installation_id: installation,
      });
    }
    expect(await factorOf(phone)).toMatchObject({ failures: 5, locked: true });
    expect((await kit.askCode(phone, installation)).statusCode).toBe(429);
    const lines = await run("unlock", phone);
    expect(lines).toEqual([
      `cleared the code limits of the number ending ${phone.slice(-2)}`,
      `cleared the account ending ${phone.slice(-2)}'s second-factor failures and lock`,
    ]);
    noNumber(lines, phone);
    expect(await factorOf(phone)).toMatchObject({ failures: 0, locked: false });
    expect((await kit.askCode(phone, installation)).statusCode).toBe(202);
    const unknown = kit.number();
    expect(await run("unlock", unknown)).toEqual([`cleared the code limits of the number ending ${unknown.slice(-2)}`]);
  });
});
