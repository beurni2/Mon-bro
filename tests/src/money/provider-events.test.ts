// The route a payment partner's servers call (spec §15, §30; T7, T13, T34, T56, T57; F03;
// docs/plans/stage-4-payments.md section 5): only its own message is stored, once, and nothing of it is logged.
import { randomBytes } from "node:crypto";
import { SIGNATURE_HEADER } from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { logText } from "../logs.ts";
import { removeOrders } from "./orders.ts";
import { MINUTE, paymentWorld, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

let world: PaymentWorld;
beforeEach(async () => {
  world = await paymentWorld(sql);
});

const JSON_BODY = { "content-type": "application/json" };
/** A message no test sent before, whose every word can be looked for in a log. */
const message = (id = `evt-${randomBytes(9).toString("hex")}`) =>
  JSON.stringify({
    simulation: true,
    id,
    transaction: { kind: "collection", transaction: `SIM-${id}`, amount: 987_654 },
  });
const kept = async (body: string) => {
  const rows = await sql<{ raw: Buffer; event_id: string; jobs: number }[]>`
    SELECT m.raw, m.event_id,
           (SELECT count(*)::int FROM app.job j WHERE j.subject_id = m.id AND j.kind = 'partner.message') AS jobs
    FROM app.partner_message m WHERE m.raw = ${Buffer.from(body)}`;
  return rows.map(({ raw, event_id, jobs }) => ({ raw: raw.toString("utf8"), event_id, jobs }));
};

describe("a message of the partner's", () => {
  it("is stored as its bytes, with one job, and answers 204 with nothing", async () => {
    const id = `evt-${randomBytes(9).toString("hex")}`;
    // Its own spacing: what's kept is what was signed, not what it reads as.
    const body = ` { "simulation": true,\n "id": "${id}", "transaction": null }`;
    const answer = await world.app.inject({
      method: "POST",
      url: "/v1/provider-events/simulated",
      headers: { ...JSON_BODY, [SIGNATURE_HEADER]: world.sign(body) },
      payload: body,
    });
    expect([answer.statusCode, answer.body]).toEqual([204, ""]);
    expect(await kept(body)).toEqual([{ raw: body, event_id: id, jobs: 1 }]);
  });
  it("answers the same again and changes nothing (F03), at once or later, before its job or after", async () => {
    const body = message();
    const send = () => world.post(body, { ...JSON_BODY, [SIGNATURE_HEADER]: world.sign(body) });
    expect(await Promise.all([send(), send(), send(), send()])).toEqual([204, 204, 204, 204]);
    expect(await kept(body)).toHaveLength(1);
    await world.work();
    world.clock.advance(MINUTE);
    expect(await send()).toBe(204);
    const [after, ...others] = await kept(body);
    expect(others).toEqual([]);
    expect(after?.jobs).toBe(1);
  });
  it("is read as bytes, whatever media type it names, or none", async () => {
    for (const type of ["application/json", "text/plain", "application/x-www-form-urlencoded", null]) {
      const body = message();
      const headers = { ...(type === null ? {} : { "content-type": type }), [SIGNATURE_HEADER]: world.sign(body) };
      expect([type, await world.post(body, headers)]).toEqual([type, 204]);
      expect(await kept(body)).toHaveLength(1);
    }
  });
  it("is kept for a person when it's signed and can't be read", async () => {
    const body = `not a message ${randomBytes(9).toString("hex")}`;
    expect(await world.post(body, { [SIGNATURE_HEADER]: world.sign(body) })).toBe(204);
    await world.work();
    const [row] = await sql`SELECT outcome FROM app.partner_message WHERE raw = ${Buffer.from(body)}`;
    expect(row).toEqual({ outcome: "unread" });
  });
  it("tells of no movement when its date can't be: before Mon Bro's first day, or over an hour ahead (T1, T56)", async () => {
    const now = world.now().epochMicroseconds;
    const [firstDay, hour, ms] = [BigInt(Date.UTC(2026, 11, 1)) * 1000n, 3_600_000_000n, 1000n];
    const told = [];
    for (const [effectiveAt, reversedAt] of [
      ...[firstDay, firstDay - ms, now + hour, now + hour + ms].map((at) => [at, null] as const),
      ...[now + hour, now + hour + ms, firstDay - ms].map((at) => [now, at] as const),
    ]) {
      const status = reversedAt === null ? ("confirmed" as const) : ("reversed" as const);
      const movement = world.movement({ reference: "AAAA-BBBB" }, "nobody", { status, effectiveAt, reversedAt });
      const id = await world.tell(movement);
      const [row] = await sql<[{ whole: boolean; about: string }]>`
        SELECT said IS NOT NULL AS whole, about_reference AS about FROM app.partner_message WHERE event_id = ${id}`;
      expect(row.about).toBe("AAAA-BBBB");
      told.push(row.whole);
    }
    expect(told).toEqual([true, false, true, false, true, false, false]);
    await sql`DELETE FROM app.job`;
  });
  it.each([
    ["refund", "unread"],
    ["payout", "unread"],
  ])("is kept when it's about a %s nobody knows: %s", async (kind, outcome) => {
    const id = `evt-${randomBytes(9).toString("hex")}`;
    const body = JSON.stringify({ id, transaction: { kind, client_reference: "AAAA-BBBB" } });
    expect(await world.post(body, { [SIGNATURE_HEADER]: world.sign(body) })).toBe(204);
    await world.work();
    const [row] =
      await sql`SELECT outcome, about_kind, about_reference FROM app.partner_message WHERE event_id = ${id}`;
    expect(row).toEqual({ outcome, about_kind: kind, about_reference: "AAAA-BBBB" });
  });
});

describe("anything else", () => {
  const refused = async (name: string, headers: (body: string) => Record<string, string>, sent = message()) => {
    const answer = await world.app.inject({
      method: "POST",
      url: "/v1/provider-events/simulated",
      headers: headers(sent),
      payload: sent,
    });
    expect([name, answer.statusCode, answer.json<{ code: string }>().code]).toEqual([name, 401, "UNAUTHENTICATED"]);
    expect(answer.body).not.toContain("987654");
    expect(await kept(sent)).toEqual([]);
    return answer;
  };
  it("is refused alike, and leaves nothing: unsigned, changed, another's, too old or too early", async () => {
    const now = world.now().epochMicroseconds;
    const signed = (header: (body: string) => string) => (body: string) => ({ [SIGNATURE_HEADER]: header(body) });
    await refused("unsigned", () => ({}));
    await refused(
      "signed for another body",
      signed((body) => world.sign(`${body} `)),
    );
    await refused(
      "another's key",
      signed((body) => world.sign(body, randomBytes(32))),
    );
    await refused(
      "too old",
      signed((body) => world.sign(body, undefined, now - 301_000_000n)),
    );
    await refused(
      "too early",
      signed((body) => world.sign(body, undefined, now + 301_000_000n)),
    );
    await refused(
      "not a signature",
      signed(() => "t=1,v1=zz"),
    );
    await refused("empty", () => ({}), "");
    // A session says nothing here: the signature is the only proof.
    await refused("with a session", () => ({ authorization: `Bearer ${randomBytes(32).toString("base64url")}` }));
  });
  it("is a path that isn't served, for a partner this environment doesn't have", async () => {
    const body = message();
    const headers = { [SIGNATURE_HEADER]: world.sign(body) };
    expect(await world.post(body, headers, "another")).toBe(404);
    expect(await kept(body)).toEqual([]);
  });
  it("is refused before it's read when it's too long", async () => {
    const body = message() + " ".repeat(65_536);
    expect(await world.post(body, { [SIGNATURE_HEADER]: world.sign(body) })).toBe(422);
    expect(await kept(body)).toEqual([]);
  });
});

it("logs that a message was refused and why, and nothing of any message (T13, T57)", async () => {
  const bodies = [message(), message()];
  await world.post(bodies[0] ?? "", { [SIGNATURE_HEADER]: world.sign(bodies[0] ?? "") });
  await world.post(bodies[1] ?? "", { [SIGNATURE_HEADER]: "t=1,v1=0" });
  await world.work();
  const log = logText(world.logs);
  expect(log).toContain('"event":"partner_message_refused","reason":"signature"');
  expect(log).not.toMatch(/evt-|SIM-|987654|v1=/u);
});
