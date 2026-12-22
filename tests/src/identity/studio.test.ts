// Studio's sign-in (spec §19, §32: staff MFA; ADR-008; T21; PR #9's "For slice 6" list in
// docs/plans/stage-0.md): a right `studio` code gives staff the second factor's step and anyone else
// FORBIDDEN, writing nothing; every other answer is the same for every number; codes and tokens are
// bound to the installation that asked; enrolment only inside the window `ops` opens; a new secret
// voids the old; no code twice in its step; the lock after five failures, lifted only by `ops`.
import { runStaffCommand } from "@monbro/api";
import { totpAt } from "@monbro/api/testing";
import { afterAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "./kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

const MINUTE = 60_000;

async function studioVerify(challenge: string, code: string, installation: string) {
  return kit.post("/v1/auth/verify", {
    challenge_id: challenge,
    code,
    installation_id: installation,
    client: "studio",
  });
}

function enrol(token: string, installation: string) {
  return kit.post("/v1/auth/second-factor/enrollment", { second_factor_token: token, installation_id: installation });
}

function second(token: string, code: string, installation: string) {
  return kit.post("/v1/auth/second-factor/verify", {
    second_factor_token: token,
    totp_code: code,
    installation_id: installation,
  });
}

async function counts(phone: string): Promise<{ accounts: number; sessions: number }> {
  const [row] = await kit.sql<{ accounts: number; sessions: number }[]>`
    SELECT (SELECT count(*)::int FROM app.user_phone WHERE phone_e164 = ${phone}) AS accounts,
           (SELECT count(*)::int FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id
            WHERE p.phone_e164 = ${phone}) AS sessions
  `;
  return row ?? { accounts: -1, sessions: -1 };
}

describe("a right code at client: studio (T21)", () => {
  it("answers FORBIDDEN to a number that isn't staff, the same with an account or without, writing no account and no session", async () => {
    const buyer = kit.number();
    await kit.signIn(buyer, kit.installation());
    const none = kit.number();
    kit.clock.advance(MINUTE);
    const answers = [
      await kit.verifyNew(buyer, kit.installation(), "studio"),
      await kit.verifyNew(none, kit.installation(), "studio"),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(403);
      expect(answer.json<Json>()["code"]).toBe("FORBIDDEN");
    }
    expect(comparable(answers[0] as never)).toBe(comparable(answers[1] as never));
    expect(await counts(buyer)).toEqual({ accounts: 1, sessions: 1 });
    expect(await counts(none)).toEqual({ accounts: 0, sessions: 0 });
  });

  it("spends the code it refuses: the same code at client: app then answers CODE_EXPIRED", async () => {
    const none = kit.number();
    const installation = kit.installation();
    const challenge = (await kit.askCode(none, installation)).json<Json>()["challenge_id"] as string;
    const code = kit.sms.lastCode(none) ?? "";
    expect((await studioVerify(challenge, code, installation)).json<Json>()["code"]).toBe("FORBIDDEN");
    const again = await kit.post("/v1/auth/verify", {
      challenge_id: challenge,
      code,
      installation_id: installation,
      client: "app",
    });
    expect(again.statusCode).toBe(422);
    expect(again.json<Json>()["code"]).toBe("CODE_EXPIRED");
    expect(await counts(none)).toEqual({ accounts: 0, sessions: 0 });
  });

  it("gives staff the second factor's step, never a session, and asks a new member to enrol", async () => {
    const staff = kit.number();
    await kit.grant(staff, "support");
    const answer = await kit.verifyNew(staff, kit.installation(), "studio");
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Json>();
    expect(Object.keys(body).sort()).toEqual([
      "enrollment_required",
      "expires_at",
      "second_factor_token",
      "server_time",
      "step",
    ]);
    expect(body).toMatchObject({ step: "second_factor", enrollment_required: true });
    expect(body["second_factor_token"]).toMatch(/^mbf_[A-Za-z0-9_-]{43}$/u);
    expect(await counts(staff)).toEqual({ accounts: 1, sessions: 0 });
  });

  it("answers wrong, expired and limited codes the same for a staff number, a buyer's number and a number with no account", async () => {
    const staff = kit.number();
    await kit.grant(staff, "finance");
    const buyer = kit.number();
    await kit.signIn(buyer, kit.installation());
    const none = kit.number();
    kit.clock.advance(MINUTE);
    const seen: Record<string, string[]> = { wrong: [], limited: [], expired: [] };
    const asked: { challenge: string; right: string; installation: string }[] = [];
    for (const phone of [staff, buyer, none]) {
      const installation = kit.installation();
      const challenge = (await kit.askCode(phone, installation)).json<Json>()["challenge_id"] as string;
      const right = kit.sms.lastCode(phone) ?? "";
      seen["wrong"]?.push(
        comparable(await studioVerify(challenge, right === "000000" ? "000001" : "000000", installation)),
      );
      seen["limited"]?.push(comparable(await kit.askCode(phone, installation)));
      asked.push({ challenge, right, installation });
    }
    kit.clock.advance(10 * MINUTE);
    for (const { challenge, right, installation } of asked) {
      seen["expired"]?.push(comparable(await studioVerify(challenge, right, installation)));
    }
    for (const [what, answers] of Object.entries(seen)) expect(new Set(answers).size, what).toBe(1);
  });
});

describe("the installation (T21)", () => {
  it("is required to ask for a code and to enrol", async () => {
    const asked = await kit.post("/v1/auth/code", { phone: kit.number() });
    expect(asked.statusCode).toBe(422);
    expect(asked.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "installation_id" });
    const enrolled = await kit.post("/v1/auth/second-factor/enrollment", { second_factor_token: "mbf_x" });
    expect(enrolled.statusCode).toBe(422);
    expect(enrolled.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "installation_id" });
  });

  it("binds a studio code, and the token it gives, to the installation that asked", async () => {
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const installation = kit.installation();
    const asked = await kit.askCode(staff, installation);
    const challenge = asked.json<Json>()["challenge_id"] as string;
    const elsewhere = await studioVerify(challenge, kit.sms.lastCode(staff) ?? "", kit.installation());
    expect(elsewhere.json<Json>()).toMatchObject({ code: "CODE_INVALID", attempts_left: 4 });
    const step = await studioVerify(challenge, kit.sms.lastCode(staff) ?? "", installation);
    const token = step.json<Json>()["second_factor_token"] as string;
    const other = kit.installation();
    for (const answer of [await enrol(token, other), await second(token, "123456", other)]) {
      expect(answer.statusCode).toBe(401);
      expect(answer.json<Json>()["code"]).toBe("UNAUTHENTICATED");
    }
    expect((await enrol(token, installation)).statusCode).toBe(200);
  });

  it("takes the installation id in capitals as the same installation, for the code, the enrolment and the second factor", async () => {
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const installation = kit.installation();
    const asked = await kit.askCode(staff, installation.toUpperCase());
    const challenge = asked.json<Json>()["challenge_id"] as string;
    const step = await studioVerify(challenge, kit.sms.lastCode(staff) ?? "", installation);
    expect(step.statusCode).toBe(200);
    const token = step.json<Json>()["second_factor_token"] as string;
    const secret = await kit.enroll(token, installation.toUpperCase());
    const signedIn = await second(token, kit.totp(secret), installation.toUpperCase());
    expect(signedIn.statusCode).toBe(200);
    const [session] = await kit.sql<{ installation_id: string }[]>`
      SELECT s.installation_id::text AS installation_id
      FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id WHERE p.phone_e164 = ${staff}
    `;
    expect(session?.installation_id).toBe(installation);
  });

  it("checks the token before the role: revoked since the code, FORBIDDEN, but UNAUTHENTICATED from another installation", async () => {
    const staff = kit.number();
    await kit.grant(staff, "support");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    await runStaffCommand({ sql: kit.sql, clock: kit.clock }, "revoke", staff, "support");
    const forbidden = await enrol(token, installation);
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json<Json>()["code"]).toBe("FORBIDDEN");
    expect((await second(token, "123456", installation)).json<Json>()["code"]).toBe("FORBIDDEN");
    expect((await enrol(token, kit.installation())).json<Json>()["code"]).toBe("UNAUTHENTICATED");
  });

  it("refuses an expired or malformed token as UNAUTHENTICATED", async () => {
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    kit.clock.advance(10 * MINUTE);
    expect((await enrol(token, installation)).json<Json>()["code"]).toBe("UNAUTHENTICATED");
    expect((await enrol("mbf_short", installation)).json<Json>()["code"]).toBe("UNAUTHENTICATED");
    expect((await enrol(`mba_${"A".repeat(43)}`, installation)).json<Json>()["code"]).toBe("UNAUTHENTICATED");
  });
});

describe("enrolling the second factor (ADR-008)", () => {
  it("works only inside the window the staff-grant script opened, and once", async () => {
    const late = kit.number();
    await kit.grant(late, "admin");
    kit.clock.advance(12 * 60 * MINUTE - 1);
    const inTime = kit.installation();
    const open = await kit.studioToken(late, inTime);
    expect(open.enrollmentRequired).toBe(true);
    kit.clock.advance(1);
    const closed = await enrol(open.token, inTime);
    expect(closed.statusCode).toBe(409);
    expect(closed.json<Json>()["code"]).toBe("STATE_CONFLICT");

    const staff = kit.number();
    await kit.enrolledStaff(staff);
    const signedBefore = kit.installation();
    const step = await kit.studioToken(staff, signedBefore);
    expect(step.enrollmentRequired).toBe(false);
    const twice = await enrol(step.token, signedBefore);
    expect(twice.statusCode).toBe(409);
    expect(twice.json<Json>()["code"]).toBe("STATE_CONFLICT");
  });

  it("answers a new secret at each call, and the earlier one stops working", async () => {
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const first = await kit.enroll(token, installation);
    const answer = await enrol(token, installation);
    const uri = answer.json<Json>()["otpauth_uri"] as string;
    expect(uri).toMatch(
      /^otpauth:\/\/totp\/Mon%20Bro%20Studio%3A%E2%80%A2%E2%80%A2[0-9]{2}\?secret=[A-Z2-7]{32}&issuer=Mon\+Bro\+Studio&algorithm=SHA1&digits=6&period=30$/u,
    );
    expect(uri).not.toContain(staff.slice(4, -2));
    const stale = await second(token, kit.totp(first), installation);
    expect(stale.json<Json>()).toMatchObject({ code: "TOTP_INVALID", attempts_left: 4 });
    const secret = await kit.enroll(token, installation);
    const signedIn = await second(token, kit.totp(secret), installation);
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.json<Json>()["step"]).toBe("signed_in");
  });

  it("ties a pending secret to its sign-in: another sign-in can't finish it", async () => {
    const staff = kit.number();
    await kit.grant(staff, "admin");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const secret = await kit.enroll(token, installation);
    kit.clock.advance(MINUTE);
    const other = await kit.studioToken(staff, installation);
    expect((await second(other.token, kit.totp(secret), installation)).json<Json>()["code"]).toBe("TOTP_INVALID");
  });
});

describe("verifying the second factor (T21)", () => {
  it("opens a Studio session for 12 hours, and spends the token", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff, "support");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const answer = await second(token, kit.totp(secret), installation);
    expect(answer.statusCode).toBe(200);
    const session = answer.json<{ session: Json }>().session;
    expect(session["access_token"]).toMatch(/^mba_[A-Za-z0-9_-]{43}$/u);
    const now = Date.parse(session["server_time"] as string);
    expect(Date.parse(session["refresh_expires_at"] as string) - now).toBe(12 * 60 * MINUTE);
    expect(Date.parse(session["access_expires_at"] as string) - now).toBe(15 * MINUTE);
    const overview = await kit.get("/v1/studio/overview", session["access_token"] as string);
    expect(overview.statusCode).toBe(200);
    expect(overview.json<Json>()["viewer_roles"]).toEqual(["support"]);
    expect(overview.json<Json>()["environment"]).toBe("dev");
    kit.clock.advance(30_000);
    expect((await second(token, kit.totp(secret), installation)).json<Json>()["code"]).toBe("UNAUTHENTICATED");
  });

  it("gives each operator their own name in Studio's overview, and none before the account has one", async () => {
    const staff = [
      { name: "Ben Ouédraogo", role: "admin" },
      { name: "Debby", role: "support" },
      { name: "Rasmané", role: "finance" },
    ] as const;
    const named: { readonly name: string; readonly access: string }[] = [];
    for (const { name, role } of staff) {
      const number = kit.number();
      const secret = await kit.enrolledStaff(number, role);
      const installation = kit.installation();
      const { token } = await kit.studioToken(number, installation);
      const signedIn = await second(token, kit.totp(secret), installation);
      const access = signedIn.json<{ session: Json }>().session["access_token"] as string;
      const before = (await kit.get("/v1/studio/overview", access)).json<Json>();
      expect(before).toMatchObject({ viewer_roles: [role] });
      expect(before).not.toHaveProperty("viewer_display_name");
      await kit.sql`
        UPDATE app.app_user SET display_name = ${name}
        WHERE id = (SELECT user_id FROM app.user_phone WHERE phone_e164 = ${number})`;
      const after = (await kit.get("/v1/studio/overview", access)).json<Json>();
      expect(after).toEqual({ ...before, viewer_display_name: name, server_time: after["server_time"] });
      named.push({ name, access });
    }
    for (const { name, access } of named) {
      const overview = (await kit.get("/v1/studio/overview", access)).json<Json>();
      expect(overview["viewer_display_name"]).toBe(name);
    }
  });

  it("takes no code twice in its time step, even at another sign-in", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff);
    const installation = kit.installation();
    const first = await kit.studioToken(staff, installation);
    kit.clock.advance(MINUTE);
    const next = await kit.studioToken(staff, installation);
    const code = kit.totp(secret);
    expect((await second(first.token, code, installation)).statusCode).toBe(200);
    const reused = await second(next.token, code, installation);
    expect(reused.json<Json>()).toMatchObject({ code: "TOTP_INVALID", attempts_left: 4 });
  });

  it("locks the account after five wrong codes across sign-ins, until the staff-grant script unlocks it", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff);
    const installation = kit.installation();
    let step = await kit.studioToken(staff, installation);
    const wrongCode = (): string => (kit.totp(secret) === "000000" ? "000001" : "000000");
    for (const left of [4, 3]) {
      expect((await second(step.token, wrongCode(), installation)).json<Json>()).toMatchObject({ attempts_left: left });
    }
    kit.clock.advance(MINUTE);
    step = await kit.studioToken(staff, installation);
    for (const left of [2, 1, 0]) {
      expect((await second(step.token, wrongCode(), installation)).json<Json>()).toMatchObject({
        code: "TOTP_INVALID",
        attempts_left: left,
      });
    }
    // No time ends a lock; the contract's RATE_LIMITED always says a wait, so it says its longest.
    const locked = await second(step.token, kit.totp(secret), installation);
    expect(locked.statusCode).toBe(429);
    expect(locked.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 86_400 });
    expect(locked.headers["retry-after"]).toBe("86400");
    kit.clock.advance(24 * 60 * MINUTE);
    step = await kit.studioToken(staff, installation);
    expect((await second(step.token, kit.totp(secret), installation)).statusCode).toBe(429);
    await runStaffCommand({ sql: kit.sql, clock: kit.clock }, "unlock", staff);
    expect((await second(step.token, kit.totp(secret), installation)).statusCode).toBe(200);
  });
});

// Its own kit, so the offset it moves stays with these tests, as it stays on dev.
describe("the code against real time, whatever dev's clock says (ADR-039)", () => {
  const moved = makeKit();
  afterAll(() => moved.close());

  function verify(token: string, code: string, installation: string) {
    return moved.post("/v1/auth/second-factor/verify", {
      second_factor_token: token,
      totp_code: code,
      installation_id: installation,
    });
  }

  it("signs in with the authenticator's code after dev's clock moved past the enrolment, and refuses a code of the moved time", async () => {
    // As on dev on 9 December: enrolled, then SP3 moved dev's clock 696 seconds ahead (23 steps).
    const staff = moved.number();
    const secret = await moved.enrolledStaff(staff);
    moved.clock.shift(696_000);
    const installation = moved.installation();
    const { token } = await moved.studioToken(staff, installation);
    const ofMovedTime = totpAt(secret, moved.clock.peek().epochMicroseconds);
    const shown = [-1, 0, 1].map((steps) => moved.totp(secret, steps));
    expect(shown).not.toContain(ofMovedTime);
    expect((await verify(token, ofMovedTime, installation)).json<Json>()).toMatchObject({
      code: "TOTP_INVALID",
      attempts_left: 4,
    });
    const answer = await verify(token, moved.totp(secret), installation);
    expect(answer.statusCode).toBe(200);
    // Only the code reads real time: the session's times are still the server's, dev's moved clock (T1).
    const session = answer.json<{ session: Json }>().session;
    expect(Date.parse(session["server_time"] as string)).toBe(Number(moved.clock.peek().epochMicroseconds / 1000n));
  });

  it("still takes no code twice in its step while dev's clock is moved, and takes the next step's", async () => {
    const staff = moved.number();
    const secret = await moved.enrolledStaff(staff);
    moved.clock.shift(696_000);
    const installation = moved.installation();
    const first = await moved.studioToken(staff, installation);
    moved.clock.advance(MINUTE);
    const next = await moved.studioToken(staff, installation);
    const code = moved.totp(secret);
    expect((await verify(first.token, code, installation)).statusCode).toBe(200);
    expect((await verify(next.token, code, installation)).json<Json>()).toMatchObject({
      code: "TOTP_INVALID",
      attempts_left: 4,
    });
    moved.clock.advance(30_000);
    expect((await verify(next.token, moved.totp(secret), installation)).statusCode).toBe(200);
  });

  it("finishes an enrolment begun while dev's clock is moved with the authenticator's first code", async () => {
    moved.clock.shift(30 * MINUTE);
    const staff = moved.number();
    await moved.grant(staff, "admin");
    const installation = moved.installation();
    const { token } = await moved.studioToken(staff, installation);
    const secret = await moved.enroll(token, installation);
    expect((await verify(token, moved.totp(secret), installation)).statusCode).toBe(200);
  });
});
