// Recovery (docs/plans/stage-0-identity.md, "Limits and lifetimes": recovery): when someone spends a
// staff number's codes and wrong tries, the number waits out its window, the same as any other, and
// then signs in; or `ops` runs the staff-grant script's `unlock`, and it signs in at once.
import { runStaffCommand } from "@monbro/api";
import { afterAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "./kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

const MINUTE = 60_000;

/**
 * Someone else spends what's left of the number's five codes an hour, with a wrong try at each, from
 * installations of their own, until a code request is refused.
 */
async function spend(phone: string): Promise<void> {
  for (let index = 0; index < 5; index += 1) {
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation);
    if (asked.statusCode === 429) return;
    const right = kit.sms.lastCode(phone) ?? "";
    await kit.post("/v1/auth/verify", {
      challenge_id: String(asked.json<Json>()["challenge_id"]),
      code: right === "000000" ? "000001" : "000000",
      installation_id: installation,
      client: "studio",
    });
    kit.clock.advance(MINUTE);
  }
}

async function signsIn(phone: string, secret: Buffer): Promise<boolean> {
  const installation = kit.installation();
  const asked = await kit.askCode(phone, installation);
  if (asked.statusCode !== 202) return false;
  const step = await kit.post("/v1/auth/verify", {
    challenge_id: String(asked.json<Json>()["challenge_id"]),
    code: kit.sms.lastCode(phone) ?? "",
    installation_id: installation,
    client: "studio",
  });
  if (step.statusCode !== 200) return false;
  const verified = await kit.post("/v1/auth/second-factor/verify", {
    second_factor_token: String(step.json<Json>()["second_factor_token"]),
    totp_code: kit.totp(secret),
    installation_id: installation,
  });
  return verified.statusCode === 200;
}

describe("a staff number someone else spent", () => {
  it("waits out its window, then signs in", async () => {
    const founder = kit.number();
    const secret = await kit.enrolledStaff(founder, "admin");
    await spend(founder);
    const refused = await kit.askCode(founder, kit.installation());
    expect(refused.statusCode).toBe(429);
    const wait = refused.json<Json>()["retry_after_seconds"] as number;
    expect(wait).toBeGreaterThan(50 * 60);
    kit.clock.advance((wait - 1) * 1000);
    expect(await signsIn(founder, secret)).toBe(false);
    kit.clock.advance(1000);
    expect(await signsIn(founder, secret)).toBe(true);
  });

  it("signs in at once after the staff-grant script's unlock clears five wrong tries on one code", async () => {
    const founder = kit.number();
    const secret = await kit.enrolledStaff(founder, "admin");
    const installation = kit.installation();
    const asked = await kit.askCode(founder, installation);
    const right = kit.sms.lastCode(founder) ?? "";
    for (let index = 0; index < 5; index += 1) {
      await kit.post("/v1/auth/verify", {
        challenge_id: String(asked.json<Json>()["challenge_id"]),
        code: right === "000000" ? "000001" : "000000",
        installation_id: installation,
        client: "studio",
      });
    }
    kit.clock.advance(MINUTE);
    expect((await kit.askCode(founder, kit.installation())).statusCode).toBe(429);
    await runStaffCommand({ sql: kit.sql, clock: kit.clock }, "unlock", founder);
    const [limit] = await kit.sql<{ wrong_tries: number; codes: number }[]>`
      SELECT wrong_tries, codes FROM app.sign_in_limit WHERE limit_key = ${`phone:${founder}`}
    `;
    expect(limit).toEqual({ wrong_tries: 0, codes: 0 });
    expect(await signsIn(founder, secret)).toBe(true);
  });

  it("signs in at once after the staff-grant script's unlock", async () => {
    const founder = kit.number();
    const secret = await kit.enrolledStaff(founder, "admin");
    await spend(founder);
    expect(await signsIn(founder, secret)).toBe(false);
    await runStaffCommand({ sql: kit.sql, clock: kit.clock }, "unlock", founder);
    expect(await signsIn(founder, secret)).toBe(true);
  });
});
