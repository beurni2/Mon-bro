// The sign-in code (spec §32: "Limit OTP attempts and resends"; ADR-008; T1, T13, T21;
// docs/plans/stage-0-identity.md, "Limits and lifetimes"), through the API, against Postgres, with
// the fake clock: the same answer for every number, the resend timer, the limits per number and per
// installation, wrong tries across codes and their reset, expiry, replacement, single use, the
// installation binding (in either case), what the code table keeps, and the account made once.
import type { LightMyRequestResponse } from "fastify";
import { afterAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "./kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

const MINUTE = 60_000;

function challengeOf(answer: LightMyRequestResponse): string {
  return answer.json<Json>()["challenge_id"] as string;
}

async function verify(challenge: string, code: string, installation: string, client: "app" | "studio" = "app") {
  return kit.post("/v1/auth/verify", { challenge_id: challenge, code, installation_id: installation, client });
}

/** A code that isn't `right`. */
function wrong(right: string): string {
  return right === "000000" ? "000001" : "000000";
}

describe("asking for a code (T21)", () => {
  it("answers the same for a buyer's number, a Studio staff number and a number with no account, and keeps only a hash", async () => {
    const buyer = kit.number();
    await kit.signIn(buyer, kit.installation());
    const staff = kit.number();
    await kit.grant(staff, "support");
    const none = kit.number();
    kit.clock.advance(MINUTE);

    const answers = [];
    for (const phone of [buyer, staff, none]) answers.push(await kit.askCode(phone, kit.installation()));
    const shapes = answers.map((answer) => {
      const body = answer.json<Json>();
      expect(answer.statusCode).toBe(202);
      expect(body["challenge_id"]).toMatch(/^chl_[A-Za-z0-9_-]{22}$/u);
      delete body["challenge_id"];
      delete body["phone_suffix"];
      return JSON.stringify({ status: answer.statusCode, body });
    });
    expect(new Set(shapes).size).toBe(1);
    expect(answers[2]?.json<Json>()).toMatchObject({
      phone_suffix: none.slice(-2),
      expires_at: "2026-12-02T08:51:00.000Z",
      resend_available_at: "2026-12-02T08:42:00.000Z",
      server_time: "2026-12-02T08:41:00.000Z",
    });

    const code = kit.sms.lastCode(none) ?? "";
    expect(code).toMatch(/^[0-9]{6}$/u);
    const rows = await kit.sql<{ row: string }[]>`
      SELECT row_to_json(c)::text AS row FROM app.sign_in_code c WHERE phone_e164 = ${none}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.row).not.toContain(code);
  });

  it("keeps the resend timer, the server's, and a new code deletes the last; a used one forgets its installation", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const first = await kit.askCode(phone, installation);
    const firstCode = kit.sms.lastCode(phone) ?? "";
    kit.clock.advance(30_000);
    const early = await kit.askCode(phone, installation);
    expect(early.statusCode).toBe(429);
    expect(early.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 30 });
    expect(early.headers["retry-after"]).toBe("30");
    kit.clock.advance(30_000);
    const second = await kit.askCode(phone, installation);
    expect(second.statusCode).toBe(202);
    const codes = () => kit.sql<{ id: string; installation_id: string | null; ended_because: string | null }[]>`
      SELECT id, installation_id::text AS installation_id, ended_because FROM app.sign_in_code WHERE phone_e164 = ${phone}
    `;
    expect((await codes()).map((row) => row.id)).toEqual([challengeOf(second)]);
    expect((await verify(challengeOf(first), firstCode, installation)).json<Json>()["code"]).toBe("CODE_EXPIRED");
    expect((await verify(challengeOf(second), kit.sms.lastCode(phone) ?? "", installation)).statusCode).toBe(200);
    expect(await codes()).toEqual([{ id: challengeOf(second), installation_id: null, ended_because: "used" }]);
  });

  it("says when the next code can come: the resend timer, or the end of the window a code filled", async () => {
    const phone = kit.number();
    const start = Number(kit.clock.peek().epochMicroseconds / 1000n);
    const resendAts: unknown[] = [];
    for (let index = 0; index < 5; index += 1) {
      resendAts.push((await kit.askCode(phone, kit.installation())).json<Json>()["resend_available_at"]);
      kit.clock.advance(MINUTE);
    }
    // The fifth fills the number's window, which ends an hour after its first code.
    expect(resendAts).toEqual([1, 2, 3, 4, 60].map((minutes) => new Date(start + minutes * MINUTE).toISOString()));
  });

  it("starts a new window after an hour, whatever its last code's time (no 500 at a window's end)", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    await kit.askCode(phone, installation);
    kit.clock.advance(58 * MINUTE);
    const asked = await kit.askCode(phone, installation);
    expect(asked.statusCode).toBe(202);
    kit.clock.advance(3 * MINUTE);
    const answer = await verify(challengeOf(asked), wrong(kit.sms.lastCode(phone) ?? ""), installation);
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({ code: "CODE_INVALID", attempts_left: 4 });
    kit.clock.advance(MINUTE);
    expect((await kit.askCode(phone, installation)).statusCode).toBe(202);
  });

  it("takes an installation id in capitals as the same installation, for the limits and the code", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation.toUpperCase());
    expect(asked.statusCode).toBe(202);
    const code = kit.sms.lastCode(phone) ?? "";
    expect((await verify(challengeOf(asked), code, installation)).statusCode).toBe(200);
    kit.clock.advance(MINUTE);
    const again = await kit.askCode(phone, installation);
    expect(
      (await verify(challengeOf(again), kit.sms.lastCode(phone) ?? "", installation.toUpperCase())).statusCode,
    ).toBe(200);
    const [limit] = await kit.sql<{ codes: number }[]>`
      SELECT codes FROM app.sign_in_limit WHERE limit_key = ${`installation:${installation}`}
    `;
    expect(limit?.codes).toBe(2);
  });

  it("gives a number five codes an hour, counted from its first", async () => {
    const phone = kit.number();
    for (let index = 0; index < 5; index += 1) {
      expect((await kit.askCode(phone, kit.installation())).statusCode).toBe(202);
      kit.clock.advance(MINUTE);
    }
    const sixth = await kit.askCode(phone, kit.installation());
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json<Json>()["retry_after_seconds"]).toBe(55 * 60);
    kit.clock.advance(55 * MINUTE - 1);
    expect((await kit.askCode(phone, kit.installation())).statusCode).toBe(429);
    kit.clock.advance(1);
    expect((await kit.askCode(phone, kit.installation())).statusCode).toBe(202);
  });

  it("gives an installation ten codes an hour, whatever the numbers", async () => {
    const installation = kit.installation();
    const start = Number(kit.clock.peek().epochMicroseconds / 1000n);
    const resendAts: unknown[] = [];
    for (let index = 0; index < 10; index += 1) {
      const asked = await kit.askCode(kit.number(), installation);
      expect(asked.statusCode).toBe(202);
      resendAts.push(asked.json<Json>()["resend_available_at"]);
    }
    // The tenth fills the installation's window, which ends an hour after its first code.
    expect(resendAts[8]).toBe(new Date(start + MINUTE).toISOString());
    expect(resendAts[9]).toBe(new Date(start + 60 * MINUTE).toISOString());
    const eleventh = await kit.askCode(kit.number(), installation);
    expect(eleventh.statusCode).toBe(429);
    expect(eleventh.json<Json>()["retry_after_seconds"]).toBe(3600);
    expect((await kit.askCode(kit.number(), kit.installation())).statusCode).toBe(202);
  });
});

describe("verifying a code (T21)", () => {
  it("takes a code for ten minutes, once", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation);
    kit.clock.advance(10 * MINUTE - 1);
    const code = kit.sms.lastCode(phone) ?? "";
    expect((await verify(challengeOf(asked), code, installation)).statusCode).toBe(200);
    const again = await verify(challengeOf(asked), code, installation);
    expect(again.statusCode).toBe(422);
    expect(again.json<Json>()["code"]).toBe("CODE_EXPIRED");

    const late = kit.number();
    const lateAsk = await kit.askCode(late, installation);
    kit.clock.advance(10 * MINUTE);
    expect((await verify(challengeOf(lateAsk), kit.sms.lastCode(late) ?? "", installation)).json<Json>()["code"]).toBe(
      "CODE_EXPIRED",
    );
  });

  it("answers an unknown challenge as an ended code", async () => {
    const unknown = await verify("chl_AAAAAAAAAAAAAAAAAAAAAA", "123456", kit.installation());
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json<Json>()["code"]).toBe("CODE_EXPIRED");
  });

  it("counts wrong tries per number across codes, and a right code resets them", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    let asked = await kit.askCode(phone, installation);
    for (const left of [4, 3]) {
      const answer = await verify(challengeOf(asked), wrong(kit.sms.lastCode(phone) ?? ""), installation);
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "CODE_INVALID", attempts_left: left });
    }
    kit.clock.advance(MINUTE);
    asked = await kit.askCode(phone, installation);
    const third = await verify(challengeOf(asked), wrong(kit.sms.lastCode(phone) ?? ""), installation);
    expect(third.json<Json>()["attempts_left"]).toBe(2);
    expect((await verify(challengeOf(asked), kit.sms.lastCode(phone) ?? "", installation)).statusCode).toBe(200);
    kit.clock.advance(MINUTE);
    asked = await kit.askCode(phone, installation);
    const after = await verify(challengeOf(asked), wrong(kit.sms.lastCode(phone) ?? ""), installation);
    expect(after.json<Json>()["attempts_left"]).toBe(4);
  });

  it("ends the code at the fifth wrong try, and the number waits for its window", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation);
    const right = kit.sms.lastCode(phone) ?? "";
    for (const left of [4, 3, 2, 1, 0]) {
      kit.clock.advance(1000);
      const answer = await verify(challengeOf(asked), wrong(right), installation);
      expect(answer.json<Json>()).toMatchObject({ code: "CODE_INVALID", attempts_left: left });
    }
    expect((await verify(challengeOf(asked), right, installation)).json<Json>()["code"]).toBe("CODE_EXPIRED");
    kit.clock.advance(MINUTE);
    const waiting = await kit.askCode(phone, installation);
    expect(waiting.statusCode).toBe(429);
    expect(waiting.json<Json>()["retry_after_seconds"]).toBe(3600 - 65);
    kit.clock.advance((3600 - 65) * 1000);
    expect((await kit.askCode(phone, installation)).statusCode).toBe(202);
  });

  it("takes a code only from the installation that asked for it, and counts another's as a wrong try", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation);
    const code = kit.sms.lastCode(phone) ?? "";
    const elsewhere = await verify(challengeOf(asked), code, kit.installation());
    expect(elsewhere.statusCode).toBe(422);
    expect(elsewhere.json<Json>()).toMatchObject({ code: "CODE_INVALID", attempts_left: 4 });
    expect((await verify(challengeOf(asked), code, installation)).statusCode).toBe(200);
  });

  it("makes the account at the app's first sign-in, and finds it at the next", async () => {
    const phone = kit.number();
    const first = await kit.signIn(phone, kit.installation());
    const me = (await kit.get("/v1/me", first.access)).json<Json>();
    expect(me).toMatchObject({ phone_suffix: phone.slice(-2), profile_complete: false, version: 1, zones: [] });
    kit.clock.advance(MINUTE);
    const second = await kit.signIn(phone, kit.installation());
    expect((await kit.get("/v1/me", second.access)).json<Json>()["id"]).toBe(me["id"]);
    const [count] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.user_phone WHERE phone_e164 = ${phone}`;
    expect(count?.n).toBe(1);
  });

  it("signs in once when the same code is verified twice at once", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = await kit.askCode(phone, installation);
    const code = kit.sms.lastCode(phone) ?? "";
    const answers = await Promise.all([
      verify(challengeOf(asked), code, installation),
      verify(challengeOf(asked), code, installation),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 422]);
    const [counts] = await kit.sql<{ accounts: number; sessions: number }[]>`
      SELECT (SELECT count(*)::int FROM app.user_phone WHERE phone_e164 = ${phone}) AS accounts,
             (SELECT count(*)::int FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id
              WHERE p.phone_e164 = ${phone}) AS sessions
    `;
    expect(counts).toEqual({ accounts: 1, sessions: 1 });
  });

  it("answers wrong, expired and limited the same for every number", async () => {
    const buyer = kit.number();
    await kit.signIn(buyer, kit.installation());
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const none = kit.number();
    kit.clock.advance(MINUTE);
    const seen: Record<string, string[]> = { wrong: [], expired: [], limited: [] };
    const asked: { challenge: string; right: string; installation: string }[] = [];
    for (const phone of [buyer, staff, none]) {
      const installation = kit.installation();
      const challenge = challengeOf(await kit.askCode(phone, installation));
      const right = kit.sms.lastCode(phone) ?? "";
      seen["wrong"]?.push(comparable(await verify(challenge, wrong(right), installation)));
      seen["limited"]?.push(comparable(await kit.askCode(phone, installation)));
      asked.push({ challenge, right, installation });
    }
    kit.clock.advance(10 * MINUTE);
    for (const { challenge, right, installation } of asked) {
      seen["expired"]?.push(comparable(await verify(challenge, right, installation)));
    }
    for (const [what, answers] of Object.entries(seen)) expect(new Set(answers).size, what).toBe(1);
  });
});

describe("dev's test numbers (ADR-008)", () => {
  it("send a listed number its fixed code, and any other a random one", async () => {
    const listed = `+22600${String(Date.now() % 1_000_000).padStart(6, "0")}`;
    const devKit = makeKit({ testCodes: { [listed]: "246810" } });
    devKit.adopt(listed);
    try {
      const installation = devKit.installation();
      const asked = await devKit.post("/v1/auth/code", { phone: listed, installation_id: installation });
      expect(devKit.sms.lastCode(listed)).toBe("246810");
      const signedIn = await devKit.post("/v1/auth/verify", {
        challenge_id: challengeOf(asked),
        code: "246810",
        installation_id: installation,
        client: "app",
      });
      expect(signedIn.statusCode).toBe(200);
      const other = devKit.number();
      await devKit.askCode(other, devKit.installation());
      expect(devKit.sms.lastCode(other)).toMatch(/^[0-9]{6}$/u);
    } finally {
      await devKit.close();
    }
  });
});

describe("the logs (T13)", () => {
  it("never carry a number, a code, a challenge, a token or an installation", async () => {
    const own = makeKit();
    try {
      const phone = own.number();
      const installation = own.installation();
      const asked = await own.post("/v1/auth/code", { phone, installation_id: installation });
      const wrongTry = await own.post("/v1/auth/verify", {
        challenge_id: challengeOf(asked),
        code: wrong(own.sms.lastCode(phone) ?? ""),
        installation_id: installation,
        client: "app",
      });
      expect(wrongTry.statusCode).toBe(422);
      const session = await own.post("/v1/auth/verify", {
        challenge_id: challengeOf(asked),
        code: own.sms.lastCode(phone) ?? "",
        installation_id: installation,
        client: "app",
      });
      const tokens = session.json<{ session: Json }>().session;
      expect(own.logs).toHaveLength(3);
      // Each line as the API wrote it, without pino's time, process and host, whose digits aren't ours.
      const text = own.logs
        .map((line) => {
          const fields = Object.entries(JSON.parse(line) as Json);
          return JSON.stringify(fields.filter(([key]) => !["time", "pid", "hostname"].includes(key)));
        })
        .join("\n");
      expect(own.sms.sent).toHaveLength(1);
      for (const sent of own.sms.sent) {
        expect(text).not.toContain(sent.phone.slice(4));
        expect(text).not.toContain(sent.code);
      }
      expect(text).not.toContain(challengeOf(asked));
      expect(text).not.toContain(installation);
      expect(text).not.toContain(tokens["access_token"] as string);
      expect(text).not.toContain(tokens["refresh_token"] as string);
    } finally {
      await own.close();
    }
  });
});
