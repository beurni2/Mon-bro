// Sessions (ADR-008; T1, T13, T21; docs/plans/stage-0-identity.md, "Limits and lifetimes"), through
// the API, with the fake clock: the access token's 15 minutes; refresh rotation, the 30-second retry,
// reuse and another installation revoking the whole session; the app's 30 days; sign-out; a Studio
// session ending at its 12 hours, refresh or not; every refused token answering alike.
import type { LightMyRequestResponse } from "fastify";
import { afterAll, describe, expect, it } from "vitest";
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

async function status(token: string): Promise<number> {
  return (await kit.get("/v1/me", token)).statusCode;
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

describe("refreshing (ADR-008)", () => {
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

  it("revokes the whole session when a spent refresh token comes back after 30 seconds", async () => {
    const installation = kit.installation();
    const first = await kit.signIn(kit.number(), installation);
    const next = pair(await refresh(first.refresh, installation));
    kit.clock.advance(30_001);
    expect((await refresh(first.refresh, installation)).statusCode).toBe(401);
    expect(await status(next.access)).toBe(401);
    expect((await refresh(next.refresh, installation)).statusCode).toBe(401);
  });

  it("revokes the whole session when a spent refresh token comes back after its successor was used", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const first = await kit.signIn(phone, installation);
    const next = pair(await refresh(first.refresh, installation));
    const third = pair(await refresh(next.refresh, installation));
    expect((await refresh(first.refresh, installation)).statusCode).toBe(401);
    expect(await status(third.access)).toBe(401);
    expect((await refresh(third.refresh, installation)).statusCode).toBe(401);
    const rows = await kit.sql<{ because: string | null }[]>`
      SELECT s.revoked_because AS because FROM app.session s JOIN app.user_phone p ON p.user_id = s.user_id
      WHERE p.phone_e164 = ${phone}
    `;
    expect(rows).toEqual([{ because: "refresh_reuse" }]);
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
