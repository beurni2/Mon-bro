// A merchant's staff (listStaffGrants, inviteStaff, acceptStaffGrant, revokeStaffGrant, and getMyPro's
// invitations; spec §18, §26; M21; T7, T13, T20, T21, T54, T60; docs/plans/stage-1-staff.md section
// 2): who may do what, an invitation that says nothing about an account, its acceptance by that
// number's account alone, revocation at once, the statuses in time, and races with real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { plantSession } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, Places } from "../geography/places.ts";
import { addBranch, comparable, listed, shop, staff, type Person, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let rival: Shop;
let annexe: string;
let manager: Person;
let clerk: Person;
let cashier: Person;
let finance: Person;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  const category = (await places.category(true, undefined, `Riz ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  rival = await shop(kit, zone.id, [category], { business_name: "Wend Électronique" });
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  finance = await staff(kit, boutique.merchantId, boutique.branchId, "finance");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/**
 * A fresh session for each of `people`, opened as the sign-in opens one: an access token lasts 15
 * minutes, some tests move the clock past that, and asking for codes again would meet the resend timer.
 */
async function signedIn(...people: Person[]): Promise<void> {
  for (const person of people) {
    person.access = (await plantSession(kit, person.id, "app", kit.installation())).accessToken;
  }
}

// Each test starts with the boutique's owner signed in now.
beforeEach(() => signedIn(boutique.owner));

const grantsOf = (token: string | undefined, merchantId = boutique.merchantId) =>
  call(kit, "GET", `/v1/merchants/${merchantId}/staff-grants`, token);

function invite(
  token: string | undefined,
  payload: Json,
  key: string | null = randomUUID(),
  merchantId = boutique.merchantId,
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/merchants/${merchantId}/staff-grants`, token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const accept = (token: string | undefined, id: string) => call(kit, "POST", `/v1/staff-grants/${id}/acceptance`, token);
const revoke = (token: string | undefined, id: string) => call(kit, "POST", `/v1/staff-grants/${id}/revocation`, token);
const proOf = async (token: string) => (await call(kit, "GET", "/v1/me/pro", token)).json<Json>();

/** A new number among `dev`'s test numbers, with no account yet. */
const number = () => listed(kit, kit.number());

/** A new buyer whose number is among `dev`'s test numbers, so it can be invited. */
async function invitee(): Promise<Person> {
  const person = await buyer(kit);
  listed(kit, person.phone);
  return person;
}

/** The owner's invitation of `phone` to `role` at the boutique's first branch, answered 201. */
async function invited(phone: string, role = "cashier", extra: Json = {}): Promise<Json> {
  const answer = await invite(boutique.owner.access, { phone, role, branch_id: boutique.branchId, ...extra });
  expect(answer.statusCode, answer.body).toBe(201);
  return answer.json<Json>();
}

const iso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

describe("who manages a merchant's staff (M21; T7, T20)", () => {
  it("lets the owner alone list and invite; its other staff are refused; anyone else answers as for a missing merchant", async () => {
    const phone = number();
    const body = { phone, role: "cashier", branch_id: boutique.branchId };
    expect((await grantsOf(boutique.owner.access)).statusCode).toBe(200);
    for (const person of [manager, clerk, cashier, finance]) {
      expect((await grantsOf(person.access)).json<Json>()["code"]).toBe("FORBIDDEN");
      expect((await invite(person.access, body)).json<Json>()["code"]).toBe("FORBIDDEN");
    }
    const outsider = await buyer(kit);
    for (const token of [rival.owner.access, outsider.access]) {
      expect((await grantsOf(token)).json<Json>()["code"]).toBe("NOT_FOUND");
      expect((await invite(token, body)).json<Json>()["code"]).toBe("NOT_FOUND");
    }
    // Without the Idempotency-Key, the policy first: the header is named to the owner alone (T7).
    expect((await invite(rival.owner.access, body, null)).json<Json>()["code"]).toBe("NOT_FOUND");
    expect((await invite(manager.access, body, null)).json<Json>()["code"]).toBe("FORBIDDEN");
    const keyless = (await invite(boutique.owner.access, body, null)).json<Json>();
    expect([keyless["code"], keyless["param"]]).toEqual(["INVALID_REQUEST", "Idempotency-Key"]);
    expect((await grantsOf(undefined)).statusCode).toBe(401);
    expect((await invite(undefined, body)).statusCode).toBe(401);
  });

  it("revokes only for the owner: to anyone else a grant is missing, like an id that names nothing", async () => {
    const target = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
    const grant = (await grantsOf(boutique.owner.access))
      .json<{ items: Json[] }>()
      .items.find((item) => item["member"] !== undefined && item["status"] === "active" && item["role"] === "cashier");
    expect(grant).toBeDefined();
    const id = grant?.["id"] as string;
    const nothing = comparable(await revoke(rival.owner.access, `grt_${"Q".repeat(22)}`));
    for (const person of [manager, clerk, cashier, finance, target]) {
      expect(comparable(await revoke(person.access, id))).toEqual(nothing);
    }
    expect(comparable(await revoke(rival.owner.access, id))).toEqual(nothing);
    expect((await revoke(undefined, id)).statusCode).toBe(401);
  });
});

describe("an invitation (inviteStaff; spec §18; T13, T21, T54, T60)", () => {
  it("is the same whether or not the number has an account, and never shows the number", async () => {
    // Two numbers ending in the same two digits: one with an account, one without.
    const withAccount = await invitee();
    const ending = withAccount.phone.slice(-2);
    let without = number();
    while (without.slice(-2) !== ending) without = number();
    const first = await invite(boutique.owner.access, {
      phone: withAccount.phone,
      role: "sales_clerk",
      branch_id: boutique.branchId,
    });
    const second = await invite(boutique.owner.access, {
      phone: without,
      role: "sales_clerk",
      branch_id: boutique.branchId,
    });
    const same = (answer: LightMyRequestResponse) => {
      const view = comparable(answer);
      const body = view["body"] as Json;
      expect(body["id"]).toMatch(/^grt_/u);
      return { ...view, body: { ...body, id: "grt" } };
    };
    expect(same(first)).toEqual(same(second));
    expect(first.statusCode).toBe(201);
    const body = first.json<Json>();
    expect(body).toMatchObject({
      merchant_id: boutique.merchantId,
      branch: { id: boutique.branchId, merchant_id: boutique.merchantId },
      role: "sales_clerk",
      capabilities: ["answer_requests", "confirm_prices"],
      status: "invited",
      member: { phone_suffix: ending },
      invited_at: iso(),
    });
    expect(body["member"]).toEqual({ phone_suffix: ending });
    expect(first.body).not.toContain(withAccount.phone.slice(4));
    expect(Object.keys(body)).not.toContain("accepted_at");
  });

  it("answers a retry with the first answer, a changed body with IDEMPOTENCY_MISMATCH, and writes once (T54)", async () => {
    const phone = number();
    const key = randomUUID();
    const payload = { phone, role: "finance", branch_id: boutique.branchId };
    const first = await invite(boutique.owner.access, payload, key);
    const again = await invite(boutique.owner.access, payload, key);
    expect(again.body).toBe(first.body);
    const changed = await invite(boutique.owner.access, { ...payload, role: "cashier" }, key);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const [row] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.staff_invitation WHERE phone_e164 = ${phone}`;
    expect(row?.n).toBe(1);
  });

  it("refuses a branch of another merchant, an end that has passed or isn't a moment, and a number dev doesn't hold", async () => {
    const phone = number();
    const send = (payload: Json) =>
      invite(boutique.owner.access, { phone, role: "cashier", branch_id: boutique.branchId, ...payload });
    const refused = async (payload: Json) => {
      const answer = (await send(payload)).json<Json>();
      return [answer["code"], answer["param"]];
    };
    expect(await refused({ branch_id: rival.branchId })).toEqual(["NOT_FOUND", "branch_id"]);
    expect(await refused({ branch_id: `brn_${"Q".repeat(22)}` })).toEqual(["NOT_FOUND", "branch_id"]);
    // Another merchant's branch answers exactly as one that doesn't exist (T7).
    expect(comparable(await send({ branch_id: rival.branchId }))).toEqual(
      comparable(await send({ branch_id: `brn_${"Q".repeat(22)}` })),
    );
    expect(await refused({ expires_at: iso() })).toEqual(["INVALID_REQUEST", "expires_at"]);
    expect(await refused({ expires_at: "2026-02-30T00:00:00Z" })).toEqual(["INVALID_REQUEST", "expires_at"]);
    // A number that isn't one of dev's test numbers (T60): nobody can sign in with it there.
    expect(await refused({ phone: kit.number() })).toEqual(["INVALID_REQUEST", "phone"]);
    // The owner's role isn't one an owner invites (the contract's InvitableRole).
    expect((await refused({ role: "owner" }))[0]).toBe("INVALID_REQUEST");
    const [row] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.staff_invitation WHERE phone_e164 = ${phone}`;
    expect(row?.n).toBe(0);
  });

  it("waits in Espace Pro for that number's account alone, with what the grant would let it do (getMyPro)", async () => {
    const person = await invitee();
    const grant = await invited(person.phone, "manager", { expires_at: "2027-01-31T00:00:00Z" });
    expect((await proOf(person.access))["invitations"]).toEqual([
      {
        grant_id: grant["id"],
        merchant: { id: boutique.merchantId, business_name: "Maison Awa" },
        branch: grant["branch"],
        role: "manager",
        capabilities: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
        invited_at: grant["invited_at"],
        expires_at: "2027-01-31T00:00:00.000Z",
      },
    ]);
    for (const token of [boutique.owner.access, manager.access, rival.owner.access, (await buyer(kit)).access]) {
      const pro = await proOf(token);
      expect((pro["invitations"] as Json[]).map((item) => item["grant_id"])).not.toContain(grant["id"]);
    }
  });
});

describe("accepting an invitation (acceptStaffGrant; T7, T20, T21)", () => {
  it("makes the grant for that number's account, once, with its capabilities at that branch alone", async () => {
    const person = await invitee();
    const grant = await invited(person.phone, "manager");
    const id = grant["id"] as string;
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, person.access)).statusCode).toBe(404);
    kit.clock.advance(60_000);
    const accepted = await accept(person.access, id);
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json<Json>()).toMatchObject({
      id,
      role: "manager",
      status: "active",
      member: { phone_suffix: person.phone.slice(-2) },
      invited_at: grant["invited_at"],
      accepted_at: iso(),
    });
    // At once: the branch and its tasks, and nothing at the merchant's other branch.
    const pro = await proOf(person.access);
    expect(pro["invitations"]).toEqual([]);
    expect(pro["branches"]).toEqual([
      expect.objectContaining({
        roles: ["manager"],
        capabilities: expect.arrayContaining(["adjust_stock"]) as unknown,
      }),
    ]);
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, person.access)).statusCode).toBe(200);
    expect((await call(kit, "GET", `/v1/branches/${annexe}`, person.access)).statusCode).toBe(404);
    // Twice: the same grant, nothing new written.
    kit.clock.advance(60_000);
    const again = await accept(person.access, id);
    expect(again.json<Json>()).toEqual(accepted.json<Json>());
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.staff_grant WHERE id = ${id}`;
    expect(row?.n).toBe(1);
  });

  it("answers anyone else as for an id that names nothing, before and after it's accepted", async () => {
    const person = await invitee();
    const id = (await invited(person.phone))["id"] as string;
    const nothing = comparable(await accept(boutique.owner.access, `grt_${"Q".repeat(22)}`));
    const someone = await invitee();
    for (const token of [boutique.owner.access, manager.access, rival.owner.access, someone.access]) {
      expect(comparable(await accept(token, id))).toEqual(nothing);
    }
    expect((await accept(undefined, id)).statusCode).toBe(401);
    expect((await accept(person.access, id)).statusCode).toBe(200);
    for (const token of [boutique.owner.access, someone.access]) {
      expect(comparable(await accept(token, id))).toEqual(nothing);
    }
  });

  it("refuses an invitation revoked, or past its end, and a grant revoked or ended since (STATE_CONFLICT)", async () => {
    const [a, b, c, d] = [await invitee(), await invitee(), await invitee(), await invitee()];
    const revokedFirst = (await invited(a.phone))["id"] as string;
    expect((await revoke(boutique.owner.access, revokedFirst)).json<Json>()["status"]).toBe("revoked");
    expect((await accept(a.access, revokedFirst)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    const end = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + 3_600_000).toISOString();
    const ending = (await invited(b.phone, "cashier", { expires_at: end }))["id"] as string;
    const acceptedThenEnded = (await invited(c.phone, "cashier", { expires_at: end }))["id"] as string;
    const acceptedThenRevoked = (await invited(d.phone))["id"] as string;
    expect((await accept(c.access, acceptedThenEnded)).statusCode).toBe(200);
    expect((await accept(d.access, acceptedThenRevoked)).statusCode).toBe(200);
    expect((await revoke(boutique.owner.access, acceptedThenRevoked)).json<Json>()["status"]).toBe("revoked");
    expect((await accept(d.access, acceptedThenRevoked)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    kit.clock.advance(3_600_000);
    await signedIn(b, c);
    expect((await accept(b.access, ending)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect((await accept(c.access, acceptedThenEnded)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect((await proOf(b.access))["invitations"]).toEqual([]);
  });
});

describe("revoking (revokeStaffGrant; spec §26)", () => {
  it("refuses the owner's own grant, revokes an invitation or a grant at once, and answers one ended as it is", async () => {
    const list = (await grantsOf(boutique.owner.access)).json<{ items: Json[] }>().items;
    const ownerGrant = list.find((item) => item["role"] === "owner");
    expect((await revoke(boutique.owner.access, ownerGrant?.["id"] as string)).json<Json>()["code"]).toBe(
      "STATE_CONFLICT",
    );

    const waiting = await invitee();
    const invitation = (await invited(waiting.phone))["id"] as string;
    kit.clock.advance(1_000);
    const revoked = await revoke(boutique.owner.access, invitation);
    expect(revoked.json<Json>()).toMatchObject({ id: invitation, status: "revoked", revoked_at: iso() });
    expect((await proOf(waiting.access))["invitations"]).toEqual([]);

    const holder = await invitee();
    const grant = (await invited(holder.phone, "manager"))["id"] as string;
    expect((await accept(holder.access, grant)).statusCode).toBe(200);
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, holder.access)).statusCode).toBe(200);
    kit.clock.advance(1_000);
    expect((await revoke(boutique.owner.access, grant)).json<Json>()).toMatchObject({
      status: "revoked",
      revoked_at: iso(),
    });
    // From the holder's next call: the branch is gone to them.
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, holder.access)).statusCode).toBe(404);
    expect((await proOf(holder.access))["branches"]).toEqual([]);
    // Again: as it is, nothing written.
    kit.clock.advance(1_000);
    const twice = await revoke(boutique.owner.access, grant);
    expect(twice.json<Json>()).toMatchObject({ status: "revoked" });
    expect(twice.json<Json>()["revoked_at"]).not.toBe(iso());
    // An ended grant: as it is, expired, never revoked.
    await staff(kit, boutique.merchantId, boutique.branchId, "finance", {
      startsAt: "2026-11-01T08:00:00Z",
      endsAt: "2026-11-30T08:00:00Z",
    });
    const endedGrant = (await grantsOf(boutique.owner.access))
      .json<{ items: Json[] }>()
      .items.find((item) => item["status"] === "expired" && item["member"] !== undefined && item["role"] === "finance");
    expect(endedGrant).toBeDefined();
    const answer = (await revoke(boutique.owner.access, endedGrant?.["id"] as string)).json<Json>();
    expect(answer["status"]).toBe("expired");
    expect(Object.keys(answer)).not.toContain("revoked_at");
  });
});

describe("the staff list (listStaffGrants; spec §26; T13)", () => {
  it("lists active and invited first, then the rest, newest first, with a name only once accepted and never a number", async () => {
    const other = await shop(kit, (await places.zone((await places.locality(true)).id, true, `Pissy ${label()}`)).id, [
      (await places.category(true, undefined, `Savon ${label()}`)).id,
    ]);
    const owner = other.owner.access;
    const inviteHere = async (phone: string, role: string, extra: Json = {}) => {
      kit.clock.advance(1_000);
      const answer = await invite(
        owner,
        { phone, role, branch_id: other.branchId, ...extra },
        randomUUID(),
        other.merchantId,
      );
      expect(answer.statusCode, answer.body).toBe(201);
      return answer.json<Json>()["id"] as string;
    };
    const named = await invitee();
    await kit.sql`UPDATE app.app_user SET display_name = 'Awa Ouédraogo' WHERE id = ${named.id}`;
    const soon = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + 600_000).toISOString();
    const expiring = await inviteHere(number(), "finance", { expires_at: soon });
    const revoked = await inviteHere(number(), "cashier");
    const active = await inviteHere(named.phone, "manager");
    const waiting = await inviteHere(number(), "sales_clerk");
    expect((await accept(named.access, active)).statusCode).toBe(200);
    expect((await revoke(owner, revoked)).statusCode).toBe(200);
    kit.clock.advance(600_000);
    const answer = await grantsOf(owner, other.merchantId);
    const items = answer.json<{ items: Json[] }>().items;
    expect(items.map((item) => [item["role"], item["status"]])).toEqual([
      ["sales_clerk", "invited"],
      ["manager", "active"],
      ["owner", "active"],
      ["cashier", "revoked"],
      ["finance", "expired"],
    ]);
    expect(items.map((item) => item["id"])).toEqual([waiting, active, expect.any(String), revoked, expiring]);
    expect(items[1]?.["member"]).toEqual({ display_name: "Awa Ouédraogo", phone_suffix: named.phone.slice(-2) });
    expect(items[0]?.["member"]).not.toHaveProperty("display_name");
    expect(items[2]).not.toHaveProperty("branch");
    expect(answer.body).not.toContain(named.phone.slice(4));
  });
});

describe("races between staff changes (T24)", () => {
  /** Runs `requests` while another transaction holds `lock`, then lets them go once all wait on it. */
  async function whileHolding(
    lock: (tx: TransactionSql) => Promise<unknown>,
    requests: (() => Promise<LightMyRequestResponse>)[],
    waiting = requests.length,
  ): Promise<LightMyRequestResponse[]> {
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await lock(tx);
      for (const request of requests) started.push(request());
      for (let look = 0; ; look += 1) {
        // Waiting on the lock held here, or behind another request already waiting on it.
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE pid <> ${me?.pid ?? 0}::int AND wait_event_type = 'Lock' AND datname = pg_catalog.current_database()`;
        if ((row?.waiting ?? 0) >= waiting) break;
        if (look === 250) throw new Error("staff: the requests never waited on the lock");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    return Promise.all(started);
  }

  it("runs a revocation and an acceptance of one invitation one after the other: either way, it ends revoked", async () => {
    const person = await invitee();
    const id = (await invited(person.phone))["id"] as string;
    const [accepted, revoked] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.merchant WHERE id = ${boutique.merchantId} FOR UPDATE`,
      [() => accept(person.access, id), () => revoke(boutique.owner.access, id)],
    );
    expect(revoked?.statusCode, revoked?.body).toBe(200);
    expect(revoked?.json<Json>()["status"]).toBe("revoked");
    if (accepted?.statusCode === 200) {
      // The acceptance went first: its grant exists, and the revocation ended it.
      const [grant] = await kit.sql<{ revoked: boolean }[]>`
        SELECT revoked_at IS NOT NULL AS revoked FROM app.staff_grant WHERE id = ${id}`;
      expect(grant?.revoked).toBe(true);
    } else {
      expect(accepted?.json<Json>()["code"]).toBe("STATE_CONFLICT");
      const [grant] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.staff_grant WHERE id = ${id}`;
      expect(grant?.n).toBe(0);
    }
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, person.access)).statusCode).toBe(404);
  });

  it("makes a revocation wait for a write that holds the grant, and refuses the holder's next one", async () => {
    const person = await invitee();
    const id = (await invited(person.phone, "manager"))["id"] as string;
    expect((await accept(person.access, id)).statusCode).toBe(200);
    // The holder's command in flight holds its grant FOR SHARE (services/api/src/grants.ts): the
    // revocation waits for it, then revokes.
    const [revoked] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.staff_grant WHERE id = ${id} FOR SHARE`,
      [() => revoke(boutique.owner.access, id)],
    );
    expect(revoked?.json<Json>()["status"]).toBe("revoked");
    expect((await call(kit, "GET", `/v1/branches/${boutique.branchId}`, person.access)).statusCode).toBe(404);
  });
});
