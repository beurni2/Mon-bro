// Sessions (ADR-008, ADR-080; T1, T13, T21; docs/plans/stage-0-identity.md, "Limits and lifetimes";
// docs/plans/stage-4-session-renewal.md), through the API, with the fake clock: the access token's 15 minutes; refresh
// rotation, the phone whose answer was lost, reuse and another installation revoking the whole session; the app's 30 days; sign-out; a Studio
// session ending at its 12 hours, refresh or not; every refused token answering alike.
import type { LightMyRequestResponse } from "fastify";
import { afterAll, describe, expect, it } from "vitest";
import { onceWaiting } from "../database.ts";
import { comparable, makeKit, type Json } from "./kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function refresh(token: string, installation: string) {
  return kit.post("/v1/auth/refresh", { refresh_token: token, installation_id: installation });
}

function pair(answer: LightMyRequestResponse): { access: string; refresh: string } {
  const body = answer.json<Json>();
  return { access: body["access_token"] as string, refresh: body["refresh_token"] as string };
}

/** The clock's time, in milliseconds. */
const now = () => Number(kit.clock.peek().epochMicroseconds / 1000n);

async function status(token: string): Promise<number> {
  return (await kit.get("/v1/me", token)).statusCode;
}

/** Why the session of `phone`'s one sign-in was revoked, or null. */
async function revokedBecause(phone: string): Promise<string | null | undefined> {
  const rows = await kit.sql<{ because: string | null }[]>`
    SELECT s.revoked_because AS because FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id
    WHERE p.phone_e164 = ${phone}`;
  expect(rows).toHaveLength(1);
  return rows[0]?.because;
}

/** A session renewed once, whose answer the phone never had: the token it still has, and the pair it hasn't. */
async function lost(phone = kit.number()) {
  const installation = kit.installation();
  const first = await kit.signIn(phone, installation);
  expect(await status(first.access)).toBe(200);
  const never = pair(await refresh(first.refresh, installation));
  return { phone, installation, first, never, again: () => refresh(first.refresh, installation) };
}

describe("an access token", () => {
  it("works for 15 minutes", async () => {
    const session = await kit.signIn(kit.number(), kit.installation());
    kit.clock.advance(15 * MINUTE - 1);
    expect(await status(session.access)).toBe(200);
    kit.clock.advance(1);
    expect(await status(session.access)).toBe(401);
  });

  it("is refused alike when missing, malformed, unknown, of another kind or another scheme", async () => {
    const session = await kit.signIn(kit.number(), kit.installation());
    const answers = [
      await kit.app.inject({ method: "GET", url: "/v1/me" }),
      await kit.get("/v1/me", "x"),
      await kit.get("/v1/me", `mba_${"A".repeat(43)}`),
      await kit.get("/v1/me", session.refresh),
      await kit.app.inject({ method: "GET", url: "/v1/me", headers: { authorization: `Basic ${session.access}` } }),
      await kit.app.inject({ method: "GET", url: "/v1/me", headers: { authorization: `Bearer  ${session.access}` } }),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(401);
      expect(answer.json<Json>()["code"]).toBe("UNAUTHENTICATED");
    }
    expect(new Set(answers.map((answer) => comparable(answer))).size).toBe(1);
  });

  it("is checked before the body is read: no session, or the wrong kind, learns nothing from what it sent", async () => {
    const broken = { "content-type": "application/json" };
    const guest = await kit.app.inject({ method: "POST", url: "/v1/auth/sign-out", headers: broken, payload: "{" });
    expect(guest.statusCode).toBe(401);
    const guestPatch = await kit.app.inject({ method: "PATCH", url: "/v1/me", headers: broken, payload: "{" });
    expect(guestPatch.json<Json>()["code"]).toBe("UNAUTHENTICATED");

    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff, "support");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const studio = (
      await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      })
    ).json<{ session: Json }>().session["access_token"] as string;
    for (const payload of ["{}", "{", JSON.stringify({ display_name: 7 })]) {
      const answer = await kit.app.inject({
        method: "PATCH",
        url: "/v1/me",
        headers: { ...broken, authorization: `Bearer ${studio}` },
        payload,
      });
      expect(answer.statusCode, payload).toBe(401);
      expect(answer.json<Json>()["code"], payload).toBe("UNAUTHENTICATED");
    }

    kit.clock.advance(MINUTE);
    const app = await kit.signIn(staff, kit.installation());
    const malformed = await kit.app.inject({
      method: "PATCH",
      url: "/v1/me",
      headers: { ...broken, authorization: `Bearer ${app.access}`, "if-match": '"1"' },
      payload: "{",
    });
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json<Json>()["code"]).toBe("INVALID_REQUEST");
  });
});

describe("refreshing (ADR-008, ADR-080)", () => {
  it("swaps the refresh token for a new pair, and a retry within 30 seconds gets the same pair", async () => {
    const installation = kit.installation();
    const first = await kit.signIn(kit.number(), installation);
    const swapped = await refresh(first.refresh, installation);
    expect(swapped.statusCode).toBe(200);
    const next = pair(swapped);
    expect(next.access).not.toBe(first.access);
    expect(next.refresh).not.toBe(first.refresh);
    expect(await status(next.access)).toBe(200);
    kit.clock.advance(30_000);
    const retried = await refresh(first.refresh, installation);
    expect(retried.statusCode).toBe(200);
    expect(pair(retried)).toEqual(next);
    expect(retried.json<Json>()["access_expires_at"]).toBe(swapped.json<Json>()["access_expires_at"]);
  });

  it("revokes the whole session when a spent refresh token comes back 30 seconds after, its successors in use", async () => {
    const { phone, installation, never: next, again } = await lost();
    expect(await status(next.access)).toBe(200);
    kit.clock.advance(30_001);
    expect((await again()).statusCode).toBe(401);
    expect(await status(next.access)).toBe(401);
    expect((await refresh(next.refresh, installation)).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBe("refresh_reuse");
  });

  it("revokes the whole session when a spent refresh token comes back after its successor was used", async () => {
    const { phone, installation, never: next, again } = await lost();
    const third = pair(await refresh(next.refresh, installation));
    expect((await again()).statusCode).toBe(401);
    expect(await status(third.access)).toBe(401);
    expect((await refresh(third.refresh, installation)).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBe("refresh_reuse");
  });

  it("revokes the whole session when its refresh token is used from another installation", async () => {
    const installation = kit.installation();
    const first = await kit.signIn(kit.number(), installation);
    expect((await refresh(first.refresh, kit.installation())).statusCode).toBe(401);
    expect(await status(first.access)).toBe(401);
    expect((await refresh(first.refresh, installation)).statusCode).toBe(401);
  });

  it("keeps an app session for 30 days from its last refresh", async () => {
    const installation = kit.installation();
    const first = await kit.signIn(kit.number(), installation);
    kit.clock.advance(30 * DAY - 1);
    const kept = await refresh(first.refresh, installation);
    expect(kept.statusCode).toBe(200);
    const next = pair(kept);
    kit.clock.advance(30 * DAY);
    expect((await refresh(next.refresh, installation)).statusCode).toBe(401);
    expect((await refresh(`mbr_${"A".repeat(43)}`, installation)).statusCode).toBe(401);
  });

  it("renews an app session past its first 30 days, at each refresh", async () => {
    const installation = kit.installation();
    const first = await kit.signIn(kit.number(), installation);
    kit.clock.advance(20 * DAY);
    const second = pair(await refresh(first.refresh, installation));
    kit.clock.advance(25 * DAY);
    // Day 45: past the first 30 days, within 30 of the last refresh.
    const third = await refresh(second.refresh, installation);
    expect(third.statusCode).toBe(200);
    expect(await status(pair(third).access)).toBe(200);
    kit.clock.advance(30 * DAY - 1);
    expect((await refresh(pair(third).refresh, installation)).statusCode).toBe(200);
  });

  it("takes the installation id in capitals as the session's own", async () => {
    const installation = kit.installation();
    const session = await kit.signIn(kit.number(), installation);
    const next = await refresh(session.refresh, installation.toUpperCase());
    expect(next.statusCode).toBe(200);
    expect(await status(pair(next).access)).toBe(200);
  });

  it("keeps a random seed on a spent refresh token, and nothing on an unspent one", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const session = await kit.signIn(phone, installation);
    // The fake clock stands still unless moved: without this the two tokens share an issued_at.
    kit.clock.advance(MINUTE);
    await refresh(session.refresh, installation);
    const rows = await kit.sql<{ spent: boolean; seed: Uint8Array | null }[]>`
      SELECT t.spent_at IS NOT NULL AS spent, t.successor_seed AS seed
      FROM app.session_token t JOIN app.session s ON s.id = t.session_id JOIN app.user_phone p ON p.user_id = s.user_id
      WHERE p.phone_e164 = ${phone} AND t.kind = 'refresh' ORDER BY t.issued_at, t.spent_at NULLS LAST
    `;
    expect(rows.map((row) => [row.spent, row.seed?.length ?? null])).toEqual([
      [true, 32],
      [false, null],
    ]);
  });
});

describe("a phone that never had the answer to its renewal (ADR-080, FQ147)", () => {
  it.each([
    ["30 seconds after, the access token it never had still working", 30_001],
    ["at the minute that access token ends", 15 * MINUTE],
    ["days later", 9 * DAY],
  ])("gets another pair, which works, %s", async (_when, wait) => {
    const { phone, installation, first, never, again } = await lost();
    kit.clock.advance(wait);
    const answer = await again();
    expect(answer.statusCode).toBe(200);
    const got = pair(answer);
    expect(new Set([got.access, never.access, first.access]).size).toBe(3);
    expect(new Set([got.refresh, never.refresh, first.refresh]).size).toBe(3);
    const body = answer.json<Json>();
    expect(Date.parse(body["access_expires_at"] as string)).toBe(now() + 15 * MINUTE);
    expect(Date.parse(body["refresh_expires_at"] as string)).toBe(now() + 30 * DAY);
    // That answer may be lost too: the same one at once, another later.
    expect(pair(await again())).toEqual(got);
    kit.clock.advance(MINUTE);
    const last = pair(await again());
    expect(last.access).not.toBe(got.access);
    expect(await status(got.access)).toBe(401);
    expect(await status(last.access)).toBe(200);
    kit.clock.advance(15 * MINUTE);
    const next = await refresh(last.refresh, installation);
    expect(next.statusCode).toBe(200);
    expect(await status(pair(next).access)).toBe(200);
    expect(await revokedBecause(phone)).toBeNull();
  });

  it("gets one however many answers are lost, and none past its own token's 30 days", async () => {
    const { phone, again } = await lost();
    for (let day = 0; day < 29; day += 1) {
      kit.clock.advance(DAY);
      expect((await again()).statusCode).toBe(200);
    }
    kit.clock.advance(DAY);
    expect((await again()).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBeNull();
  });

  it("has the only pair that works: the one it never had opens nothing, and ends the session if it's renewed", async () => {
    const { phone, installation, never, again } = await lost();
    kit.clock.advance(MINUTE);
    const got = pair(await again());
    expect(await status(never.access)).toBe(401);
    expect(await status(got.access)).toBe(200);
    expect(await revokedBecause(phone)).toBeNull();
    expect((await refresh(never.refresh, installation)).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBe("refresh_reuse");
    expect(await status(got.access)).toBe(401);
    expect((await refresh(got.refresh, installation)).statusCode).toBe(401);
  });

  it("shares no pair with whoever else has its key: once it's back, one of the two ends the session", async () => {
    for (const comesBack of ["with the key", "with the pair"]) {
      // Somebody else renewed first, and used nothing: `never` is theirs.
      const { phone, installation, never, again } = await lost();
      kit.clock.advance(5 * MINUTE);
      const mine = pair(await again());
      expect(mine.access).not.toBe(never.access);
      expect(await status(mine.access)).toBe(200);
      expect(await status(never.access)).toBe(401);
      kit.clock.advance(MINUTE);
      const theirs = comesBack === "with the key" ? await again() : await refresh(never.refresh, installation);
      expect(theirs.statusCode, comesBack).toBe(401);
      expect(await revokedBecause(phone), comesBack).toBe("refresh_reuse");
      expect(await status(mine.access), comesBack).toBe(401);
    }
  });

  it("is refused, and the session ends, once somebody used the pair it never had", async () => {
    const { phone, never, again } = await lost();
    kit.clock.advance(MINUTE);
    expect(await status(never.access)).toBe(200);
    kit.clock.advance(3 * DAY);
    expect((await again()).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBe("refresh_reuse");
  });

  it("is refused from another installation, whenever it asks, and the session ends", async () => {
    const { phone, first, never } = await lost();
    kit.clock.advance(16 * MINUTE);
    expect((await refresh(first.refresh, kit.installation())).statusCode).toBe(401);
    expect(await revokedBecause(phone)).toBe("refresh_reuse");
    expect((await refresh(never.refresh, kit.installation())).statusCode).toBe(401);
  });

  it("gets one pair when it asks twice at once, both before and after the access token's end", async () => {
    const { again } = await lost();
    for (const wait of [MINUTE, 16 * MINUTE]) {
      kit.clock.advance(wait);
      const [one, other] = await Promise.all([again(), again()]);
      expect([one.statusCode, other.statusCode]).toEqual([200, 200]);
      expect(pair(one)).toEqual(pair(other));
    }
  });

  it("asks while the pair it never had is first used: it gets another, or the session ends, never both", async () => {
    for (let round = 0; round < 12; round += 1) {
      const { phone, never, again } = await lost();
      kit.clock.advance(MINUTE);
      const use = () => status(never.access);
      const [first, second] = await Promise.all(round % 2 === 0 ? [use(), again()] : [again(), use()]);
      const [used, answer] = typeof first === "number" ? [first, second] : [second, first];
      const got = (answer as LightMyRequestResponse).statusCode;
      expect([
        { used: 200, got: 401 },
        { used: 401, got: 200 },
      ]).toContainEqual({ used, got });
      expect(await revokedBecause(phone)).toBe(got === 401 ? "refresh_reuse" : null);
    }
  });

  it("replaces that pair just before its first use is kept: the use is refused", async () => {
    const { phone, never } = await lost();
    let used = 0;
    const outcome = await onceWaiting(
      kit.sql,
      async (tx) => {
        // As a renewal does, between the question that finds the token and the one that keeps its use.
        const gone = await tx`
          DELETE FROM app.session_token t USING app.session s, app.user_phone p
          WHERE s.id = t.session_id AND p.user_id = s.user_id AND p.phone_e164 = ${phone}
            AND t.kind = 'access' AND t.used_at IS NULL`;
        expect(gone.count).toBe(1);
      },
      async () => {
        used = await status(never.access);
      },
    );
    expect(outcome).toBe("done");
    expect(used).toBe(401);
  });

  it("stays signed out once it's signed out, or refused for good", async () => {
    const { never, again } = await lost();
    const out = { authorization: `Bearer ${never.access}` };
    expect((await kit.app.inject({ method: "POST", url: "/v1/auth/sign-out", headers: out })).statusCode).toBe(204);
    kit.clock.advance(MINUTE);
    expect((await again()).statusCode).toBe(401);
    kit.clock.advance(DAY);
    expect((await again()).statusCode).toBe(401);
  });
});

describe("two pages that renew one session at once, as Studio's may", () => {
  it("have the same pair within 30 seconds, the first having used its access token already", async () => {
    const { never, again } = await lost();
    expect(await status(never.access)).toBe(200);
    kit.clock.advance(30_000);
    expect(pair(await again())).toEqual(never);
    expect(await status(never.access)).toBe(200);
  });
});

describe("an access token's first use", () => {
  /** When each of the phone's access tokens was first used, in the order they were issued. */
  const uses = async (phone: string) =>
    kit.sql<{ used: string | null }[]>`
      SELECT (EXTRACT(EPOCH FROM t.used_at) * 1000)::int8::text AS used
      FROM app.session_token t JOIN app.session s ON s.id = t.session_id JOIN app.user_phone p ON p.user_id = s.user_id
      WHERE p.phone_e164 = ${phone} AND t.kind = 'access' ORDER BY t.issued_at`;

  it("is kept once, whatever it asks, and not when it's refused", async () => {
    const phone = kit.number();
    const session = await kit.signIn(phone, kit.installation());
    expect(await uses(phone)).toEqual([{ used: null }]);
    kit.clock.advance(MINUTE);
    const used = String(now());
    // A person's token on one of Studio's routes: refused there, and theirs all the same.
    expect((await kit.get("/v1/studio/overview", session.access)).statusCode).toBe(403);
    expect(await uses(phone)).toEqual([{ used }]);
    kit.clock.advance(MINUTE);
    expect(await status(session.access)).toBe(200);
    expect(await uses(phone)).toEqual([{ used }]);

    const late = kit.number();
    const other = await kit.signIn(late, kit.installation());
    kit.clock.advance(15 * MINUTE);
    expect(await status(other.access)).toBe(401);
    expect(await uses(late)).toEqual([{ used: null }]);
  });
});

describe("a clock that steps back after an access token is issued", () => {
  it("keeps its first use at its issue, and answers", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const session = await kit.signIn(phone, installation);
    const issued = now();
    kit.clock.advance(-5);
    expect(await status(session.access)).toBe(200);
    const rows = await kit.sql<{ used: string }[]>`
      SELECT (EXTRACT(EPOCH FROM t.used_at) * 1000)::int8::text AS used
      FROM app.session_token t JOIN app.session s ON s.id = t.session_id JOIN app.user_phone p ON p.user_id = s.user_id
      WHERE p.phone_e164 = ${phone} AND t.kind = 'access'`;
    expect([...rows]).toEqual([{ used: String(issued) }]);
    kit.clock.advance(5);
  });
});

describe("signing out", () => {
  it("ends the session's access and refresh tokens together, and only that session", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const one = await kit.signIn(phone, installation);
    kit.clock.advance(MINUTE);
    const other = await kit.signIn(phone, kit.installation());
    const out = await kit.app.inject({
      method: "POST",
      url: "/v1/auth/sign-out",
      headers: { authorization: `Bearer ${one.access}` },
    });
    expect(out.statusCode).toBe(204);
    expect(out.body).toBe("");
    expect(await status(one.access)).toBe(401);
    expect((await refresh(one.refresh, installation)).statusCode).toBe(401);
    expect(await status(other.access)).toBe(200);
  });

  it("answers UNAUTHENTICATED without a session", async () => {
    const out = await kit.app.inject({ method: "POST", url: "/v1/auth/sign-out" });
    expect(out.statusCode).toBe(401);
  });
});

describe("a Studio session (spec §32)", () => {
  it("ends 12 hours after its second factor, refreshed or not", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff, "finance");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const answer = await kit.post("/v1/auth/second-factor/verify", {
      second_factor_token: token,
      totp_code: kit.totp(secret),
      installation_id: installation,
    });
    const session = answer.json<{ session: Json }>().session;
    const ends = Date.parse(session["refresh_expires_at"] as string);
    kit.clock.advance(12 * 60 * MINUTE - 5 * MINUTE);
    const late = await refresh(session["refresh_token"] as string, installation);
    expect(late.statusCode).toBe(200);
    const next = late.json<Json>();
    expect(Date.parse(next["refresh_expires_at"] as string)).toBe(ends);
    expect(Date.parse(next["access_expires_at"] as string)).toBe(ends);
    expect((await kit.get("/v1/studio/overview", next["access_token"] as string)).statusCode).toBe(200);
    kit.clock.advance(5 * MINUTE);
    expect((await kit.get("/v1/studio/overview", next["access_token"] as string)).statusCode).toBe(401);
    expect((await refresh(next["refresh_token"] as string, installation)).statusCode).toBe(401);
  });

  it("renews again for a browser that never had the answer, and no longer than its 12 hours", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff, "finance");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const answer = await kit.post("/v1/auth/second-factor/verify", {
      second_factor_token: token,
      totp_code: kit.totp(secret),
      installation_id: installation,
    });
    const session = answer.json<{ session: Json }>().session;
    const again = () => refresh(session["refresh_token"] as string, installation);
    expect((await again()).statusCode).toBe(200);
    kit.clock.advance(11 * 60 * MINUTE + 50 * MINUTE);
    const late = await again();
    expect(late.statusCode).toBe(200);
    expect(late.json<Json>()["refresh_expires_at"]).toBe(session["refresh_expires_at"]);
    expect(late.json<Json>()["access_expires_at"]).toBe(session["refresh_expires_at"]);
    expect((await kit.get("/v1/studio/overview", pair(late).access)).statusCode).toBe(200);
    kit.clock.advance(10 * MINUTE);
    expect((await again()).statusCode).toBe(401);
  });

  it("opens Studio's routes and not the app's, and an app session opens the app's and not Studio's", async () => {
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff, "admin");
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const studio = (
      await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      })
    ).json<{ session: Json }>().session["access_token"] as string;
    expect((await kit.get("/v1/studio/overview", studio)).statusCode).toBe(200);
    expect((await kit.get("/v1/me", studio)).json<Json>()["code"]).toBe("UNAUTHENTICATED");
    kit.clock.advance(MINUTE);
    const app = await kit.signIn(staff, kit.installation());
    expect((await kit.get("/v1/me", app.access)).statusCode).toBe(200);
    const refused = await kit.get("/v1/studio/overview", app.access);
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Json>()["code"]).toBe("FORBIDDEN");
    expect((await kit.get("/v1/studio/overview")).statusCode).toBe(401);
  });
});
