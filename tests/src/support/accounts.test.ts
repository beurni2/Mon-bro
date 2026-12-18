// S04's accounts, slice 8's part 2 (docs/plans/stage-2-support.md section 3; spec §19, §32; FQ75; ADR-057,
// ADR-058; T1, T7, T9, T13, T24, T54): the masked search, by digits and by reference, audited by who and when
// alone and never kept; a case Studio opens for an account, which its buyer never reads; an account opened
// only through a case of its own with a reason, for an hour at most and never past its case's resolution,
// another operator's access answering as a missing one; the app sessions revoked and the requests recorded
// through it, each a step of the case and a row of the audit trail; and the races T24's locks settle (the
// case, then the account, then its sessions).
import { randomInt, randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { plantSession } from "@monbro/api/testing";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { Counter, idOf, items, keyed, made, refusalOf, type Person, type Who } from "../counter/counter.ts";
import { logText } from "../logs.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const HOUR_MS = 3_600_000;
const STATEMENT = "Le titulaire a perdu son numéro et appelle d'un autre.";
const REASON = "Le titulaire confirme son identité par téléphone.";
const REFERENCE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u;

const search = (who: Who, body: Json) =>
  call(kit, "POST", "/v1/studio/account-searches", who?.access, { payload: body });
const openCase = (who: Who, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/studio/support-cases", who?.access, { payload: body, headers: keyed(key) });
const openAccount = (who: Who, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/studio/account-accesses", who?.access, { payload: body, headers: keyed(key) });
const account = (who: Who, accessId: string) =>
  call(kit, "GET", `/v1/studio/account-accesses/${accessId}`, who?.access);
const revoke = (who: Who, accessId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/account-accesses/${accessId}/session-revocations`, who?.access, {
    payload: { reason: REASON },
    headers: keyed(key),
  });
const record = (who: Who, accessId: string, kind: "recovery" | "deletion", key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/account-accesses/${accessId}/account-requests`, who?.access, {
    payload: { kind, reason: REASON },
    headers: keyed(key),
  });
const seen = (who: Who, caseId: string) => call(kit, "GET", `/v1/studio/support-cases/${caseId}`, who?.access);
const resolveClosed = async (admin: Who, caseId: string) => {
  const version = read(await seen(admin, caseId))["version"] as number;
  return made(
    await call(kit, "POST", `/v1/studio/support-cases/${caseId}/resolution`, admin?.access, {
      payload: { action: "resolve", outcome: "closed", message: "Votre demande est traitée.", reason: REASON },
      headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` },
    }),
  );
};
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];
/** An answer without its `server_time`, which every read moves. */
const timeless = (value: Json): Json => {
  const { server_time: time, ...rest } = value;
  expect(time).toEqual(expect.any(String));
  return rest;
};

/** A buyer with Mes zones (one zone of the city), signed in once. */
async function shopper(): Promise<Person & { zone: { id: string; name: string } }> {
  const zone = await counter.area();
  return { ...(await counter.shopper([zone.id])), zone };
}

/** A session of `userId`'s opened as a sign-in would, without a code (the sign-in's limits stay out of it). */
async function session(userId: string, client: "app" | "studio") {
  const installation = kit.installation();
  const issued = await plantSession({ sql: kit.sql, clock: kit.clock, auth: kit.auth }, userId, client, installation);
  return { access: issued.accessToken, refresh: issued.refreshToken, installation };
}

/** Another app session of `who`'s, as a second phone signs in. */
const signedIn = (who: Person) => session(who.id, "app");

/** A fresh Studio session of the operator's, once the clock has run past their access token's minutes. */
async function fresh<T extends { id: string }>(op: T): Promise<T & { access: string }> {
  return { ...op, access: (await session(op.id, "studio")).access };
}

/** A read's answer, which must be 200. */
function read(answer: LightMyRequestResponse): Json {
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
}

/** A case Studio opened for `userId`'s account, by `by`. */
async function caseFor(by: Who, userId: string, kind = "account_recovery"): Promise<Json> {
  return made(await openCase(by, { account_id: userId, kind, statement: STATEMENT }));
}

/** An access `by` opened to `userId`'s account through a fresh case of Studio's: the view, its access's id. */
async function opened(by: Who, userId: string): Promise<{ view: Json; accessId: string; caseId: string }> {
  const caseId = idOf(await caseFor(by, userId));
  const view = made(await openAccount(by, { account_id: userId, case_id: caseId, reason: REASON }));
  return { view, accessId: (view["access"] as Json)["id"] as string, caseId };
}

async function accountRow(userId: string): Promise<{ reference: string }> {
  const [row] = await kit.sql<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${userId}`;
  if (row === undefined) throw new Error("accounts: no account");
  return row;
}

async function receipts(callerId: string): Promise<number> {
  const [row] = await kit.sql<{ n: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS n FROM app.idempotency_record WHERE caller_id = ${callerId}`;
  return row?.n ?? 0;
}

async function actions(userId: string): Promise<Json[]> {
  return kit.sql<Json[]>`
    SELECT position, kind, sessions_ended, state_before, state_after, active_sessions_after
    FROM app.account_action WHERE user_id = ${userId} ORDER BY position`;
}

async function sessionsOf(userId: string): Promise<Json[]> {
  return kit.sql<Json[]>`
    SELECT client, revoked_because FROM app.session WHERE user_id = ${userId}
    ORDER BY revoked_because NULLS FIRST, client`;
}

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("searchStudioAccounts (S04 / Recherche masquée; FQ75; T13)", () => {
  it("finds an account by its number's last digits, masked, with its cases not resolved, newest first; audited by who and when alone; no receipt, no log, no-store", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const resolved = await caseFor(support, awa.id, "other");
    await resolveClosed(admin, idOf(resolved));
    const older = await caseFor(support, awa.id, "deletion_request");
    kit.clock.advance(60_000);
    const newer = await caseFor(support, awa.id);
    const kept = await receipts(support.id);
    const digits = awa.phone.slice(-6);
    const lines = kit.logs.length;

    const answer = await search(support, { by: "phone_digits", digits });
    expect(answer.statusCode, answer.body).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const found = items(answer).filter((match) => match["account_id"] === awa.id);
    expect(found).toEqual([
      {
        account_id: awa.id,
        reference: (await accountRow(awa.id)).reference,
        phone_suffix: awa.phone.slice(-2),
        cases: [
          { id: idOf(newer), reference: newer["reference"], kind: "account_recovery", state: "open" },
          { id: idOf(older), reference: older["reference"], kind: "deletion_request", state: "open" },
        ],
      },
    ]);
    expect(answer.json<Json>()["more"]).toBe(false);
    expect(answer.body).not.toContain(awa.phone.slice(-8));
    expect(answer.body).not.toContain(digits);
    // Who searched and when, never what; nothing kept under a key; nothing of the body in a log line.
    const audited = await kit.sql<Json[]>`
      SELECT action, target_type, target_id, reason FROM app.audit_event
      WHERE actor_id = ${support.id} AND action = 'account.search'`;
    expect(audited).toEqual([{ action: "account.search", target_type: null, target_id: null, reason: null }]);
    expect(await receipts(support.id)).toBe(kept);
    expect(kit.logs.slice(lines).filter((line) => logText([line]).includes(digits))).toEqual([]);
    expect(kit.logs.slice(lines).length).toBeGreaterThan(0);
  });

  it("answers at most 20 accounts, by reference, with `more` when others match: type more digits", async () => {
    const support = await operator(kit, "support");
    const tail = String(randomInt(0, 10_000)).padStart(4, "0");
    const ids: string[] = [];
    for (let at = 0; at < 21; at += 1) {
      const phone = kit.adopt(`+226${String(10 + at)}${String(randomInt(0, 100)).padStart(2, "0")}${tail}`);
      const id = `usr_${randomUUID().replaceAll("-", "")}`;
      await kit.sql.begin(async (tx) => {
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${id}, 1, now(), now())`;
        await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone}, now())`;
      });
      ids.push(id);
    }
    const answer = await search(support, { by: "phone_digits", digits: tail });
    expect(answer.statusCode, answer.body).toBe(200);
    const found = items(answer);
    expect(found).toHaveLength(20);
    expect(answer.json<Json>()["more"]).toBe(true);
    for (const match of found) expect(match["phone_suffix"]).toBe(tail.slice(-2));
    const references = found.map((match) => match["reference"] as string);
    expect(references).toEqual([...references].sort());
  });

  it("finds the account by its reference, a case's, or a purchase's; an unknown reference finds none", async () => {
    const support = await operator(kit, "support");
    const { awa, reservation } = await counter.world();
    const ofAccount = (await accountRow(awa.id)).reference;
    const studioCase = await caseFor(support, awa.id);
    for (const reference of [ofAccount, studioCase["reference"] as string, reservation["reference"] as string]) {
      const answer = await search(support, { by: "reference", reference });
      expect(answer.statusCode, answer.body).toBe(200);
      expect(items(answer).map((match) => match["account_id"])).toContain(awa.id);
      expect(answer.body).not.toContain(awa.phone.slice(-8));
    }
    const none = await search(support, { by: "reference", reference: "ZZZZ-ZZZ9" });
    expect(none.statusCode).toBe(200);
    expect(none.json<Json>()).toMatchObject({ items: [], more: false });
  });

  it("is support's and admin's alone: finance and a buyer FORBIDDEN, a guest UNAUTHENTICATED, nothing audited", async () => {
    const finance = await operator(kit, "finance");
    const awa = await shopper();
    const body = { by: "phone_digits", digits: awa.phone.slice(-6) };
    const refused = await search(finance, body);
    expect([refused.statusCode, codeOf(refused)]).toEqual([403, "FORBIDDEN"]);
    const buyerAnswer = await search(awa, body);
    expect([buyerAnswer.statusCode, codeOf(buyerAnswer)]).toEqual([403, "FORBIDDEN"]);
    expect((await search(undefined, body)).statusCode).toBe(401);
    expect(await kit.sql`SELECT 1 FROM app.audit_event WHERE actor_id = ${finance.id}`).toHaveLength(0);
  });

  it("lets an operator search 20 times in 10 minutes, then RATE_LIMITED with the seconds left, before anything is looked up or audited; another operator searches on (T13)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const body = { by: "reference", reference: "ZZZZ-ZZZ9" };
    for (let at = 0; at < 20; at += 1) expect((await search(support, body)).statusCode).toBe(200);
    kit.clock.advance(60_000);
    const limited = await search(support, body);
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect(limited.json<Json>()["retry_after_seconds"]).toBe(9 * 60);
    const audited =
      await kit.sql`SELECT 1 FROM app.audit_event WHERE actor_id = ${support.id} AND action = 'account.search'`;
    expect(audited).toHaveLength(20);
    expect((await search(admin, body)).statusCode).toBe(200);
    kit.clock.advance(9 * 60_000);
    expect((await search(await fresh(support), body)).statusCode).toBe(200);
  });
});

describe("createStudioSupportCase (S04; spec §32; T7, T54)", () => {
  it("opens Studio's own case for an account: open, its opener the operator, never its buyer's to list or read, no event; audited; a retry answers it again", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const key = randomUUID();
    const answer = await openCase(support, { account_id: awa.id, kind: "account_recovery", statement: STATEMENT }, key);
    expect(answer.statusCode, answer.body).toBe(201);
    const value = answer.json<Json>();
    expect(value).toMatchObject({
      kind: "account_recovery",
      state: "open",
      opened_by: "studio",
      account: {
        account_id: awa.id,
        reference: (await accountRow(awa.id)).reference,
        phone_suffix: awa.phone.slice(-2),
      },
      statement: STATEMENT,
      evidence: [],
      on_hold: false,
      history: [{ kind: "opened", text: STATEMENT, by: { user_id: support.id } }],
      version: 1,
    });
    expect(value["reference"]).toMatch(REFERENCE);
    expect(value).not.toHaveProperty("subject");
    expect(answer.body).not.toContain(awa.phone.slice(-8));
    const again = await openCase(support, { account_id: awa.id, kind: "account_recovery", statement: STATEMENT }, key);
    expect([again.statusCode, again.body]).toEqual([201, answer.body]);
    expect(await kit.sql`SELECT 1 FROM app.support_case WHERE user_id = ${awa.id}`).toHaveLength(1);
    // Its buyer never lists or reads it (T7), and nothing is queued to tell them.
    const listed = await call(kit, "GET", "/v1/me/support-cases", awa.access);
    expect(items(listed).map(idOf)).not.toContain(idOf(value));
    const read = await call(kit, "GET", `/v1/support-cases/${idOf(value)}`, awa.access);
    expect([read.statusCode, codeOf(read)]).toEqual([404, "NOT_FOUND"]);
    expect(await kit.sql`SELECT 1 FROM app.outbox_event WHERE aggregate_id = ${idOf(value)}`).toHaveLength(0);
    expect(
      await kit.sql`SELECT action, actor_id, reason FROM app.audit_event WHERE target_id = ${idOf(value)}`,
    ).toEqual([{ action: "support_case.open", actor_id: support.id, reason: null }]);
  });

  it("refuses an account that isn't there (NOT_FOUND naming account_id), a missing key, and finance first; nothing written", async () => {
    const support = await operator(kit, "support");
    const finance = await operator(kit, "finance");
    const awa = await shopper();
    const unknown = await openCase(support, { account_id: `usr_${randomUUID()}`, kind: "other", statement: STATEMENT });
    expect([unknown.statusCode, codeOf(unknown), paramOf(unknown)]).toEqual([404, "NOT_FOUND", "account_id"]);
    const keyless = await openCase(support, { account_id: awa.id, kind: "other", statement: STATEMENT }, null);
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    const forbidden = await openCase(finance, { account_id: awa.id, kind: "other", statement: STATEMENT }, null);
    expect([forbidden.statusCode, codeOf(forbidden)]).toEqual([403, "FORBIDDEN"]);
    expect(await kit.sql`SELECT 1 FROM app.support_case WHERE user_id = ${awa.id}`).toHaveLength(0);
  });
});

describe("openStudioAccount and getStudioAccount (S04 / Motif d'accès, Compte; T7, T13; ADR-058)", () => {
  it("opens the account for an hour through its case, with the reason in the case's history and the audit trail; the view masked, with Mes zones, its app sessions and its cases", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const studioCase = await caseFor(support, awa.id);
    kit.clock.advance(5 * 60_000);
    const answer = await openAccount(support, { account_id: awa.id, case_id: idOf(studioCase), reason: REASON });
    expect(answer.statusCode, answer.body).toBe(201);
    const view = answer.json<Json>();
    const access = view["access"] as Json;
    expect(access).toMatchObject({
      case: { id: idOf(studioCase), reference: studioCase["reference"], kind: "account_recovery", state: "open" },
      reason: REASON,
      opened_by: { user_id: support.id },
    });
    expect(Date.parse(access["expires_at"] as string) - Date.parse(access["opened_at"] as string)).toBe(HOUR_MS);
    expect(view["account"]).toEqual({
      id: awa.id,
      reference: (await accountRow(awa.id)).reference,
      phone_suffix: awa.phone.slice(-2),
      state: "active",
      zones: [{ id: awa.zone.id, name: awa.zone.name }],
      active_sessions: 1,
      created_at: expect.any(String) as unknown,
      cases: [{ id: idOf(studioCase), reference: studioCase["reference"], kind: "account_recovery", state: "open" }],
    });
    expect(view["allowed_actions"]).toEqual(["revoke_sessions", "record_recovery", "record_deletion"]);
    expect(answer.body).not.toContain(awa.phone.slice(-8));
    // The case's history gains the access, with the operator; its version moves.
    const after = read(await seen(support, idOf(studioCase)));
    expect(after["version"]).toBe(2);
    expect((after["history"] as Json[]).at(-1)).toMatchObject({
      kind: "account_action",
      text: REASON,
      by: { user_id: support.id },
    });
    expect(
      await kit.sql`SELECT action, actor_id, target_type, reason FROM app.audit_event
                    WHERE action = 'account.open' AND target_id = ${awa.id}`,
    ).toEqual([{ action: "account.open", actor_id: support.id, target_type: "account", reason: REASON }]);
    // Read again through the access: the same view.
    expect(timeless(read(await account(support, access["id"] as string)))).toEqual(timeless(view));
  });

  it("refuses in order: finance first; an account that isn't there; a case missing or another account's (INVALID_REQUEST naming case_id); a resolved case; nothing written", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const finance = await operator(kit, "finance");
    const awa = await shopper();
    const other = await shopper();
    const own = await caseFor(support, awa.id);
    const others = await caseFor(support, other.id);
    const settled = await caseFor(support, awa.id, "other");
    await resolveClosed(admin, idOf(settled));
    const body = (caseId: string, accountId = awa.id) => ({ account_id: accountId, case_id: caseId, reason: REASON });

    const forbidden = await openAccount(finance, body(idOf(own)));
    expect([forbidden.statusCode, codeOf(forbidden)]).toEqual([403, "FORBIDDEN"]);
    const nobody = await openAccount(support, body(idOf(own), `usr_${randomUUID()}`));
    expect([nobody.statusCode, codeOf(nobody), paramOf(nobody)]).toEqual([404, "NOT_FOUND", "account_id"]);
    for (const caseId of [idOf(others), `cas_${randomUUID()}`]) {
      const misfit = await openAccount(support, body(caseId));
      expect([misfit.statusCode, codeOf(misfit), paramOf(misfit)]).toEqual([422, "INVALID_REQUEST", "case_id"]);
    }
    const closed = await openAccount(support, body(idOf(settled)));
    expect([closed.statusCode, codeOf(closed)]).toEqual([409, "STATE_CONFLICT"]);
    const keyless = await openAccount(support, body(idOf(own)), null);
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    expect(await kit.sql`SELECT 1 FROM app.account_access WHERE user_id = ANY(${[awa.id, other.id]})`).toHaveLength(0);
    expect(read(await seen(support, idOf(own)))["version"]).toBe(1);
  });

  it("opens through the buyer's own case, which the buyer reads unchanged (T9)", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const mine = made(
      await call(kit, "POST", "/v1/support-cases", awa.access, {
        payload: { kind: "deletion_request", statement: "Je veux supprimer mon compte." },
        headers: keyed(randomUUID()),
      }),
    );
    const before = read(await call(kit, "GET", `/v1/support-cases/${idOf(mine)}`, awa.access));
    kit.clock.advance(60_000);
    const answer = await openAccount(support, { account_id: awa.id, case_id: idOf(mine), reason: REASON });
    expect(answer.statusCode, answer.body).toBe(201);
    const after = read(await call(kit, "GET", `/v1/support-cases/${idOf(mine)}`, awa.access));
    expect(timeless(after)).toEqual(timeless(before));
  });

  it("is the operator's own: another's access answers exactly as one that isn't there (T7); it ends at its hour, and at its case's resolution (ADR-058)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const { accessId, caseId } = await opened(support, awa.id);
    const theirs = await account(admin, accessId);
    const missing = await account(admin, `acs_${randomUUID().replaceAll("-", "")}`);
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    expect(refusalOf(theirs)).toEqual(refusalOf(missing));

    kit.clock.advance(HOUR_MS - 1);
    expect((await account(await fresh(support), accessId)).statusCode).toBe(200);
    kit.clock.advance(1);
    const late = await account(await fresh(support), accessId);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);

    // A new access through the same case, then the case resolved: it ends at once.
    const later = await fresh(support);
    const again = made(await openAccount(later, { account_id: awa.id, case_id: caseId, reason: REASON }));
    const accessAgain = (again["access"] as Json)["id"] as string;
    expect((await account(later, accessAgain)).statusCode).toBe(200);
    await resolveClosed(await fresh(admin), caseId);
    const settled = await account(later, accessAgain);
    expect([settled.statusCode, codeOf(settled)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("never opens the operator's own account, nor a case on it: FORBIDDEN naming account_id, nothing written; a colleague may (ADR-058)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    // A case of one's own account would be left behind, never opened (web lane's review of PR #183).
    const ownCase = await openCase(support, { account_id: support.id, kind: "account_recovery", statement: STATEMENT });
    expect([ownCase.statusCode, codeOf(ownCase), paramOf(ownCase)]).toEqual([403, "FORBIDDEN", "account_id"]);
    expect(await kit.sql`SELECT 1 FROM app.support_case WHERE user_id = ${support.id}`).toHaveLength(0);
    const own = await caseFor(admin, support.id);
    const answer = await openAccount(support, { account_id: support.id, case_id: idOf(own), reason: REASON });
    expect([answer.statusCode, codeOf(answer), paramOf(answer)]).toEqual([403, "FORBIDDEN", "account_id"]);
    expect(await kit.sql`SELECT 1 FROM app.account_access WHERE user_id = ${support.id}`).toHaveLength(0);
    // A role that may not open accounts is refused naming nothing.
    const finance = await operator(kit, "finance");
    const refused = await openAccount(finance, { account_id: support.id, case_id: idOf(own), reason: REASON });
    expect([refused.statusCode, codeOf(refused), paramOf(refused)]).toEqual([403, "FORBIDDEN", undefined]);
    const colleague = await openAccount(admin, { account_id: support.id, case_id: idOf(own), reason: REASON });
    expect(colleague.statusCode, colleague.body).toBe(201);
  });

  it("answers a retry with the access it opened while it lasts, another body under its key IDEMPOTENCY_MISMATCH; once it ended, at its hour or its case's resolution, STATE_CONFLICT, as an action's retry (T54; ADR-058)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const first = await caseFor(support, awa.id);
    const second = await caseFor(support, awa.id, "other");
    const key = randomUUID();
    const body = { account_id: awa.id, case_id: idOf(first), reason: REASON };
    const answer = await openAccount(support, body, key);
    expect(answer.statusCode, answer.body).toBe(201);
    const again = await openAccount(support, body, key);
    expect([again.statusCode, again.body]).toEqual([201, answer.body]);
    const changed = await openAccount(support, { ...body, reason: "Un autre motif." }, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await kit.sql`SELECT 1 FROM app.account_access WHERE user_id = ${awa.id}`).toHaveLength(1);
    kit.clock.advance(HOUR_MS);
    const late = await openAccount(await fresh(support), body, key);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);

    const later = await fresh(support);
    const laterKey = randomUUID();
    const laterBody = { account_id: awa.id, case_id: idOf(second), reason: REASON };
    const view = made(await openAccount(later, laterBody, laterKey));
    const accessId = (view["access"] as Json)["id"] as string;
    const recordKey = randomUUID();
    made(await record(later, accessId, "recovery", recordKey));
    await resolveClosed(await fresh(admin), idOf(second));
    for (const retry of [
      await openAccount(later, laterBody, laterKey),
      await record(later, accessId, "recovery", recordKey),
    ]) {
      expect([retry.statusCode, codeOf(retry)]).toEqual([409, "STATE_CONFLICT"]);
    }
  });

  it("stays ended once its case is resolved, even when the buyer appeals and the case waits again; a new access through the appealed case opens (ADR-058)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const mine = made(
      await call(kit, "POST", "/v1/support-cases", awa.access, {
        payload: { kind: "deletion_request", statement: "Je veux supprimer mon compte." },
        headers: keyed(randomUUID()),
      }),
    );
    const view = made(await openAccount(support, { account_id: awa.id, case_id: idOf(mine), reason: REASON }));
    const accessId = (view["access"] as Json)["id"] as string;
    kit.clock.advance(60_000);
    await resolveClosed(admin, idOf(mine));
    kit.clock.advance(60_000);
    const appealed = await call(kit, "POST", `/v1/support-cases/${idOf(mine)}/appeal`, awa.access, {
      payload: { statement: "Je n'ai pas eu de réponse claire." },
      headers: keyed(randomUUID()),
    });
    expect(appealed.statusCode, appealed.body).toBe(201);
    expect(read(await seen(admin, idOf(mine)))["state"]).toBe("appealed");
    const reread = await account(support, accessId);
    expect([reread.statusCode, codeOf(reread)]).toEqual([409, "STATE_CONFLICT"]);
    const acted = await revoke(support, accessId);
    expect([acted.statusCode, codeOf(acted)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await actions(awa.id)).toEqual([]);
    const reopened = made(await openAccount(support, { account_id: awa.id, case_id: idOf(mine), reason: REASON }));
    expect((await account(support, (reopened["access"] as Json)["id"] as string)).statusCode).toBe(200);
  });
});

describe("revokeStudioAccountSessions (S04; spec §32; ADR-058)", () => {
  it("ends every app session of the account at once and counts those still usable; the old tokens stop, a new sign-in works; a retry answers it again; a step of the case and an audit row", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const second = await signedIn(awa);
    const third = await signedIn(awa);
    expect((await call(kit, "POST", "/v1/auth/sign-out", third.access)).statusCode).toBe(204);
    const { accessId, caseId } = await opened(support, awa.id);
    expect(read(await account(support, accessId))["account"]).toMatchObject({ active_sessions: 2 });

    const key = randomUUID();
    const answer = await revoke(support, accessId, key);
    expect(answer.statusCode, answer.body).toBe(201);
    const value = answer.json<Json>();
    expect(value).toMatchObject({
      kind: "revoke_sessions",
      case: { id: caseId, kind: "account_recovery", state: "open" },
      reason: REASON,
      by: { user_id: support.id },
      sessions_ended: 2,
      state_before: "active",
      state_after: "active",
      active_sessions_after: 0,
    });
    expect((await call(kit, "GET", "/v1/me", awa.access)).statusCode).toBe(401);
    expect((await call(kit, "GET", "/v1/me", second.access)).statusCode).toBe(401);
    const refreshed = await kit.post("/v1/auth/refresh", {
      refresh_token: second.refresh,
      installation_id: second.installation,
    });
    expect(refreshed.statusCode).toBe(401);
    expect(await sessionsOf(awa.id)).toEqual([
      { client: "app", revoked_because: "sign_out" },
      { client: "app", revoked_because: "support_revocation" },
      { client: "app", revoked_because: "support_revocation" },
    ]);

    const replay = await revoke(support, accessId, key);
    expect([replay.statusCode, replay.body]).toEqual([201, answer.body]);
    expect(await actions(awa.id)).toEqual([
      {
        position: 1,
        kind: "revoke_sessions",
        sessions_ended: 2,
        state_before: "active",
        state_after: "active",
        active_sessions_after: 0,
      },
    ]);
    const history = read(await seen(support, caseId))["history"] as Json[];
    expect(history.map((step) => step["kind"])).toEqual(["opened", "account_action", "account_action"]);
    expect(
      await kit.sql`SELECT actor_id, reason FROM app.audit_event
                    WHERE action = 'account.revoke_sessions' AND target_id = ${awa.id}`,
    ).toEqual([{ actor_id: support.id, reason: REASON }]);

    kit.clock.advance(2 * 60_000);
    const back = await counter.again(awa);
    expect((await call(kit, "GET", "/v1/me", back.access)).statusCode).toBe(200);
    expect(read(await account(support, accessId))["account"]).toMatchObject({ active_sessions: 1 });
  });

  it("leaves a staff member's Studio session to ops (ADR-058)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const { accessId } = await opened(support, admin.id);
    const answer = await revoke(support, accessId);
    expect(answer.statusCode, answer.body).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ sessions_ended: 0, active_sessions_after: 0 });
    expect((await call(kit, "GET", "/v1/studio/overview", admin.access)).statusCode).toBe(200);
  });

  it("refuses another operator's access as a missing one (T7), an access that ended, and finance first; nothing revoked", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const finance = await operator(kit, "finance");
    const awa = await shopper();
    const { accessId } = await opened(support, awa.id);
    const theirs = await revoke(admin, accessId);
    const missing = await revoke(admin, `acs_${randomUUID().replaceAll("-", "")}`);
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    expect(refusalOf(theirs)).toEqual(refusalOf(missing));
    const keylessTheirs = await revoke(admin, accessId, null);
    expect([keylessTheirs.statusCode, codeOf(keylessTheirs)]).toEqual([404, "NOT_FOUND"]);
    const keyless = await revoke(support, accessId, null);
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    const forbidden = await revoke(finance, accessId);
    expect([forbidden.statusCode, codeOf(forbidden)]).toEqual([403, "FORBIDDEN"]);
    kit.clock.advance(HOUR_MS);
    const late = await revoke(await fresh(support), accessId);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await sessionsOf(awa.id)).toEqual([{ client: "app", revoked_because: null }]);
    expect(await actions(awa.id)).toEqual([]);
  });

  it("counts only the sessions that could still be used, and ends every one opened by its clock; a session opened at a later instant stays, counted after it (ADR-058)", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const stale = await signedIn(awa);
    const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    await kit.sql`
      UPDATE app.session_token SET issued_at = issued_at - interval '1 day', expires_at = ${now}
      WHERE kind = 'refresh'
        AND session_id = (SELECT id FROM app.session WHERE installation_id = ${stale.installation})`;
    const { accessId } = await opened(support, awa.id);
    // A sign-in whose clock read a later instant than the revocation's, committed before it acts.
    const late = await signedIn(awa);
    await kit.sql`UPDATE app.session SET created_at = created_at + interval '1 second'
                  WHERE installation_id = ${late.installation}`;
    const answer = await revoke(support, accessId);
    expect(answer.statusCode, answer.body).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ sessions_ended: 1, active_sessions_after: 1 });
    expect(await sessionsOf(awa.id)).toEqual([
      { client: "app", revoked_because: null },
      { client: "app", revoked_because: "support_revocation" },
      { client: "app", revoked_because: "support_revocation" },
    ]);
    expect((await call(kit, "GET", "/v1/me", late.access)).statusCode).toBe(200);
  });
});

describe("recordStudioAccountRequest (S04 / Récupération ou suppression; spec §32)", () => {
  it("records a recovery, then a deletion, then a recovery again, each the state the account doesn't have; the same state twice STATE_CONFLICT; the view's actions follow", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const version = read(await call(kit, "GET", "/v1/me", awa.access))["version"];
    const { accessId } = await opened(support, awa.id);

    const recovery = await record(support, accessId, "recovery");
    expect(recovery.statusCode, recovery.body).toBe(201);
    expect(recovery.json<Json>()).toMatchObject({
      kind: "record_recovery",
      state_before: "active",
      state_after: "recovery_requested",
      active_sessions_after: 1,
    });
    expect(recovery.json<Json>()).not.toHaveProperty("sessions_ended");
    const view = read(await account(support, accessId));
    expect(view["account"]).toMatchObject({ state: "recovery_requested" });
    expect(view["allowed_actions"]).toEqual(["revoke_sessions", "record_deletion"]);

    const twice = await record(support, accessId, "recovery");
    expect([twice.statusCode, codeOf(twice)]).toEqual([409, "STATE_CONFLICT"]);
    expect(made(await record(support, accessId, "deletion"))).toMatchObject({
      kind: "record_deletion",
      state_before: "recovery_requested",
      state_after: "deletion_requested",
    });
    expect(read(await account(support, accessId))["allowed_actions"]).toEqual(["revoke_sessions", "record_recovery"]);
    expect(made(await record(support, accessId, "recovery"))).toMatchObject({ state_after: "recovery_requested" });
    expect((await actions(awa.id)).map((row) => [row["position"], row["kind"], row["state_after"]])).toEqual([
      [1, "record_recovery", "recovery_requested"],
      [2, "record_deletion", "deletion_requested"],
      [3, "record_recovery", "recovery_requested"],
    ]);
    // Nothing of Studio's is written to the account's own row: the buyer's version stays.
    expect(read(await call(kit, "GET", "/v1/me", awa.access))["version"]).toBe(version);
  });
});

describe("races (T24; ADR-057, ADR-058)", () => {
  it("a refresh that takes a session's lock first leaves a pair the revocation then ends and counts; a revocation first leaves the refresh refused", async () => {
    const support = await operator(kit, "support");
    const awa = await shopper();
    const sessionOf = async (installation: string) => {
      const [row] = await kit.sql<{ id: string }[]>`SELECT id FROM app.session WHERE installation_id = ${installation}`;
      if (row === undefined) throw new Error("accounts: no session");
      return row.id;
    };
    const refresh = (phone: { refresh: string; installation: string }) =>
      kit.post("/v1/auth/refresh", { refresh_token: phone.refresh, installation_id: phone.installation });

    const phone = await signedIn(awa);
    const held = await sessionOf(phone.installation);
    const { accessId } = await opened(support, awa.id);
    const [refreshed, revoked] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.session WHERE id = ${held} FOR UPDATE`,
      () => refresh(phone),
      () => revoke(support, accessId),
    );
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    expect(made(revoked)).toMatchObject({ sessions_ended: 2, active_sessions_after: 0 });
    const pair = refreshed.json<Json>();
    expect((await call(kit, "GET", "/v1/me", pair["access_token"] as string)).statusCode).toBe(401);
    const next = await refresh({ refresh: pair["refresh_token"] as string, installation: phone.installation });
    expect(next.statusCode).toBe(401);

    const other = await signedIn(awa);
    const otherHeld = await sessionOf(other.installation);
    const { accessId: again } = await opened(support, awa.id);
    const [ended, refused] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.session WHERE id = ${otherHeld} FOR UPDATE`,
      () => revoke(support, again),
      () => refresh(other),
    );
    expect(made(ended)).toMatchObject({ sessions_ended: 1, active_sessions_after: 0 });
    expect(refused.statusCode).toBe(401);
  });

  it("a revocation and a record through two cases wait on the account's lock: both made, numbered in turn, the second's state before the first's after", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const first = await opened(support, awa.id);
    const second = await opened(admin, awa.id);
    const [a, b] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${awa.id} FOR NO KEY UPDATE`,
      () => record(support, first.accessId, "deletion"),
      () => revoke(admin, second.accessId),
    );
    expect(made(a)).toMatchObject({
      kind: "record_deletion",
      state_before: "active",
      state_after: "deletion_requested",
    });
    expect(made(b)).toMatchObject({
      kind: "revoke_sessions",
      state_before: "deletion_requested",
      state_after: "deletion_requested",
      sessions_ended: 1,
    });
    expect((await actions(awa.id)).map((row) => [row["position"], row["kind"]])).toEqual([
      [1, "record_deletion"],
      [2, "revoke_sessions"],
    ]);
  });

  it("two records through two cases wait on the account's lock: one records, the other finds the state taken", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const first = await opened(support, awa.id);
    const second = await opened(admin, awa.id);
    const [a, b] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${awa.id} FOR NO KEY UPDATE`,
      () => record(support, first.accessId, "recovery"),
      () => record(admin, second.accessId, "recovery"),
    );
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    expect(await actions(awa.id)).toHaveLength(1);
  });

  it("an action waiting on its case's lock while the case is resolved finds its access ended (T1)", async () => {
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const awa = await shopper();
    const { accessId, caseId } = await opened(support, awa.id);
    let revoked: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
      revoked = revoke(support, accessId);
      await counter.waitingOn([me?.pid ?? 0], 1);
      const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
      await tx`
        UPDATE app.support_case
        SET state = 'resolved', outcome = 'closed', resolution_message = 'Traité.', resolution_reason = ${REASON},
            resolved_by = ${admin.id}, resolved_at = ${now}, version = version + 1, updated_at = ${now}
        WHERE id = ${caseId}`;
    });
    if (revoked === undefined) throw new Error("accounts: the revocation didn't start");
    const answer = await revoked;
    expect([answer.statusCode, codeOf(answer)]).toEqual([409, "STATE_CONFLICT"]);
    expect((await call(kit, "GET", "/v1/me", awa.access)).statusCode).toBe(200);
    expect(await actions(awa.id)).toEqual([]);
  });
});
