// The worker's `records.sweep` job (spec §32; FQ151; T1, T13, T21, T54, T55; docs/plans/stage-6-records-sweep.md),
// against Postgres as `monbro_app` with the fake clock: a code goes at its expiry and not a microsecond before, and
// who asked for it reads the same answer; its counters go once their hour has passed, and never the limits they hold;
// a command's answer goes after its thirty days, or a guided session's after its day, and is given again until then; the
// number of an invitation that's over goes after its own thirty; what somebody holds is left for the next run; and the
// worker makes the job once, and again after it died.
import { randomUUID } from "node:crypto";
import {
  ANSWER_KEEP_MS,
  claimJob,
  ensureRecordsSweep,
  fakeEmbedding,
  GUIDED_COMMANDS,
  GUIDED_KEEP_MS,
  INVITATION_KEEP_MS,
  lockCounters,
  RECORDS_EVERY_MS,
  reserve,
  runWorker,
  sweepRecords,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buyer, call, label, Places, uid } from "../geography/places.ts";
import { listed, shop } from "../pro/shops.ts";
import { makeKit, type Json } from "./kit.ts";

const kit = makeKit();
const places = new Places(kit);
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  embedding: fakeEmbedding(),
};
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const OPERATION = "testSweep";

const endJobs = () => kit.sql`
  UPDATE app.job SET state = 'done', lease_until = NULL WHERE kind = 'records.sweep' AND state IN ('queued', 'running')`;

/** Runs the sweep now, before whatever else is due, `batch` rows of each kind at most. */
async function sweep(batch?: number): Promise<string> {
  await ensureRecordsSweep(deps);
  await kit.sql`UPDATE app.job SET run_at = '-infinity' WHERE kind = 'records.sweep' AND state = 'queued'`;
  const job = await claimJob(deps);
  if (job?.kind !== "records.sweep") throw new Error("records-sweep: another job came first");
  return sweepRecords(deps, job, batch);
}

const codesOf = async (phone: string) =>
  (await kit.sql`SELECT 1 FROM app.sign_in_code WHERE phone_e164 = ${phone}`).length;
const counterOf = async (key: string) =>
  (await kit.sql<{ codes: number }[]>`SELECT codes FROM app.sign_in_limit WHERE limit_key = ${key}`)[0]?.codes;

const nowUs = () => kit.clock.peek().epochMicroseconds;
/** Moves the clock to `us`, to the microsecond. */
const to = (us: bigint) => {
  kit.clock.set(
    new Date(Number(us / 1000n)).toISOString().replace("Z", `${(us % 1000n).toString().padStart(3, "0")}Z`),
  );
};
const us = (ms: number) => BigInt(ms) * 1000n;

let zoneId = "";
let categoryId = "";
beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  zoneId = (await places.zone(city.id, true, `Dassasgho ${tag}`)).id;
  categoryId = (await places.category(true, undefined, `Sucre ${tag}`)).id;
});
beforeEach(async () => {
  // What the tests before left has had its time, so each starts with nothing old.
  kit.clock.advance(ANSWER_KEEP_MS + HOUR);
  while ((await sweep()) === "more");
});
afterAll(async () => {
  await endJobs();
  await kit.sql`DELETE FROM app.idempotency_record WHERE operation_id = ${OPERATION}`;
  await places.remove();
  await kit.close();
});

describe("a code sent by SMS (T13, T21)", () => {
  it("goes at its expiry, not a microsecond before, and is answered the same once gone", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const asked = nowUs();
    const challenge = (await kit.askCode(phone, installation)).json<Json>()["challenge_id"] as string;
    const code = kit.sms.lastCode(phone) ?? "";
    const tried = async () => {
      const answer = await kit.post("/v1/auth/verify", {
        challenge_id: challenge,
        code,
        installation_id: installation,
        client: "app",
      });
      return { status: answer.statusCode, code: answer.json<Json>()["code"] };
    };
    to(asked + us(10 * MINUTE) - 1n);
    expect(await sweep()).toBe("swept");
    expect(await codesOf(phone)).toBe(1);
    to(asked + us(10 * MINUTE));
    const expired = await tried();
    expect(expired).toEqual({ status: 422, code: "CODE_EXPIRED" });
    expect(await codesOf(phone)).toBe(1);
    expect(await sweep()).toBe("swept");
    expect(await codesOf(phone)).toBe(0);
    expect(await tried()).toEqual(expired);
  });

  it("goes at its expiry too when it's a payout account's", async () => {
    const at = await shop(kit, zoneId, [categoryId]);
    const asked = nowUs();
    const micros = (value: bigint) =>
      kit.sql`'epoch'::timestamptz + ${value.toString()}::int8 * interval '1 microsecond'`;
    await kit.sql`
      INSERT INTO app.payout_account_code (id, user_id, merchant_id, installation_id, code_hash, created_at, expires_at)
      VALUES (${uid("pcc")}, ${at.owner.id}, ${at.merchantId}, ${randomUUID()}, ${Buffer.alloc(32, 7)}, ${micros(asked)},
              ${micros(asked + us(10 * MINUTE))})`;
    const left = async () =>
      (await kit.sql`SELECT 1 FROM app.payout_account_code WHERE merchant_id = ${at.merchantId}`).length;
    to(asked + us(10 * MINUTE) - 1n);
    await sweep();
    expect(await left()).toBe(1);
    to(asked + us(10 * MINUTE));
    await sweep();
    expect(await left()).toBe(0);
  });

  it("leaves a code that still works, and signs its person in after a sweep", async () => {
    const phone = kit.number();
    const installation = kit.installation();
    const challenge = (await kit.askCode(phone, installation)).json<Json>()["challenge_id"] as string;
    kit.clock.advance(9 * MINUTE);
    expect(await sweep()).toBe("swept");
    const answer = await kit.post("/v1/auth/verify", {
      challenge_id: challenge,
      code: kit.sms.lastCode(phone) ?? "",
      installation_id: installation,
      client: "app",
    });
    expect(answer.statusCode).toBe(200);
  });
});

describe("the codes' counters (T13, T21)", () => {
  it("go an hour after the window's first code, and hold their limit until then", async () => {
    const phone = kit.number();
    const installations = Array.from({ length: 5 }, () => kit.installation());
    const first = nowUs();
    for (const [index, installation] of installations.entries()) {
      if (index > 0) kit.clock.advance(MINUTE);
      expect((await kit.askCode(phone, installation)).statusCode).toBe(202);
    }
    to(first + us(HOUR) - 1n);
    await sweep();
    expect(await counterOf(`phone:${phone}`)).toBe(5);
    expect(await counterOf(`installation:${installations[0] ?? ""}`)).toBe(1);
    expect((await kit.askCode(phone, kit.installation())).statusCode).toBe(429);
    // The window has passed, but its last code is not an hour old: the resend timer reads it.
    to(first + us(HOUR));
    await sweep();
    expect(await counterOf(`phone:${phone}`)).toBe(5);
    expect(await counterOf(`installation:${installations[0] ?? ""}`)).toBeUndefined();
    expect(await counterOf(`installation:${installations[4] ?? ""}`)).toBe(1);
    to(first + us(HOUR + 4 * MINUTE));
    await sweep();
    expect(await counterOf(`phone:${phone}`)).toBeUndefined();
    expect(await counterOf(`installation:${installations[4] ?? ""}`)).toBeUndefined();
    // And the number asks as any other does.
    expect((await kit.askCode(phone, kit.installation())).statusCode).toBe(202);
    expect(await counterOf(`phone:${phone}`)).toBe(1);
  });

  it("leaves what a sign-in holds for the next run; one that comes while a run deletes waits, then counts from one", async () => {
    const held = kit.number();
    const swept = kit.number();
    for (const phone of [held, swept]) await kit.askCode(phone, kit.installation());
    kit.clock.advance(2 * HOUR);
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.sign_in_limit WHERE limit_key = ${`phone:${held}`} FOR UPDATE`;
      expect(await sweep()).toBe("swept");
      expect(await counterOf(`phone:${swept}`)).toBeUndefined();
      expect(await counterOf(`phone:${held}`)).toBe(1);
    });
    // A run has taken the counters and hasn't finished: whoever asks for a code waits, and is counted.
    const asking = await kit.sql.begin(async (tx) => {
      await tx`DELETE FROM app.sign_in_limit WHERE limit_key = ${`phone:${held}`}`;
      const asked = kit.askCode(held, kit.installation());
      await tx`SELECT pg_catalog.pg_sleep(0.3)`;
      return { asked };
    });
    expect((await asking.asked).statusCode).toBe(202);
    expect(await counterOf(`phone:${held}`)).toBe(1);
  });

  it("are locked as they're made: a run between two steps of a sign-in finds nothing to take", async () => {
    const phone = kit.number();
    await kit.askCode(phone, kit.installation());
    kit.clock.advance(2 * HOUR);
    await kit.sql.begin(async (tx) => {
      const between = async (strings: TemplateStringsArray, ...values: string[]) => {
        const rows = await tx(strings, ...values);
        await sweep();
        return rows;
      };
      await lockCounters(between as unknown as typeof tx, `phone:${phone}`);
      expect((await tx`SELECT 1 FROM app.sign_in_limit WHERE limit_key = ${`phone:${phone}`}`).length).toBe(1);
    });
  });
});

describe("a command's answer (T54; FQ151)", () => {
  const kept = async (key: string) =>
    (await kit.sql`SELECT 1 FROM app.idempotency_record WHERE idempotency_key = ${key}`).length;
  /** An answer stored at `at`, in microseconds. */
  const plant = async (caller: string, at: bigint, operation = OPERATION) => {
    const key = randomUUID();
    await kit.sql`
      INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256, status, answer, stored_at)
      VALUES (${caller}, ${operation}, ${key}, ${Buffer.alloc(32, 7)}, 200, '{}',
              'epoch'::timestamptz + ${at.toString()}::int8 * interval '1 microsecond')`;
    return key;
  };

  it("goes thirty days after its command, not a microsecond before", async () => {
    const caller = (await buyer(kit)).id;
    const at = nowUs();
    const key = await plant(caller, at);
    to(at + us(ANSWER_KEEP_MS) - 1n);
    await sweep();
    expect(await kept(key)).toBe(1);
    to(at + us(ANSWER_KEEP_MS));
    await sweep();
    expect(await kept(key)).toBe(0);
    expect(ANSWER_KEEP_MS).toBe(30 * 24 * HOUR);
  });

  it("is given again until its last microsecond, to the phone that asks with the same key", async () => {
    const at = await shop(kit, zoneId, [categoryId]);
    const payload = { phone: listed(kit, kit.number()), role: "cashier", branch_id: at.branchId };
    const key = randomUUID();
    const send = (access: string) =>
      call(kit, "POST", `/v1/merchants/${at.merchantId}/staff-grants`, access, {
        payload,
        headers: { "idempotency-key": key },
      });
    const asked = nowUs();
    const first = await send(at.owner.access);
    expect(first.statusCode, first.body).toBe(201);
    to(asked + us(ANSWER_KEEP_MS) - 1n);
    await sweep();
    const again = await send((await kit.signIn(at.owner.phone, kit.installation())).access);
    expect(again.statusCode, again.body).toBe(201);
    expect(again.json<Json>()).toEqual(first.json<Json>());
    const made = await kit.sql`SELECT 1 FROM app.staff_invitation WHERE merchant_id = ${at.merchantId}`;
    expect(made).toHaveLength(1);
  });

  it("is reserved anew when a run deletes it while its key is looked for", async () => {
    const callerId = (await buyer(kit)).id;
    const key = await plant(callerId, nowUs() - us(ANSWER_KEEP_MS));
    await kit.sql.begin(async (tx) => {
      const between = async (strings: TemplateStringsArray, ...values: string[]) => {
        const rows = await tx(strings, ...values);
        // The job's run between the first look, which finds the key taken, and the second, for its answer.
        if (rows.length === 0) await sweep();
        return rows;
      };
      const receipt = { callerId, operationId: OPERATION, key, hash: Buffer.alloc(32, 1) };
      expect(await reserve(between as unknown as typeof tx, receipt)).toEqual({ kind: "reserved" });
    });
  });

  it("goes a day after its command when it's a guided session's, whatever it guides (T68)", async () => {
    const caller = (await buyer(kit)).id;
    const at = nowUs();
    expect(GUIDED_COMMANDS).toEqual(
      expect.arrayContaining([
        "answerIntentGuidance",
        "sendDailyPriceGuidanceMessage",
        "transcribeProductSelectionRecording",
        "createOfferGuidance",
      ]),
    );
    const guided = await Promise.all(GUIDED_COMMANDS.map((command) => plant(caller, at, command)));
    const other = await plant(caller, at);
    const left = async () => (await Promise.all(guided.map(kept))).reduce((sum, one) => sum + one, 0);
    to(at + us(GUIDED_KEEP_MS) - 1n);
    await sweep();
    expect(await left()).toBe(GUIDED_COMMANDS.length);
    to(at + us(GUIDED_KEEP_MS));
    await sweep();
    expect(await left()).toBe(0);
    expect(await kept(other)).toBe(1);
    expect(GUIDED_KEEP_MS).toBe(24 * HOUR);
  });

  it("goes a batch at a time, oldest first, and the job is due again at once while there's more", async () => {
    const caller = (await buyer(kit)).id;
    const at = nowUs();
    const keys = [await plant(caller, at + 2n), await plant(caller, at), await plant(caller, at + 1n)];
    const left = async () => Promise.all(keys.map(kept));
    to(at + us(ANSWER_KEEP_MS + HOUR));
    // The buyer's own sign-in left two answers' worth of codes and counters older than these: gone first.
    while ((await sweep(2)) === "more" && (await left()).join("") === "111");
    const due = async () =>
      (
        await kit.sql<{ due_ms: number }[]>`
          SELECT (extract(epoch FROM run_at - updated_at) * 1000)::float8 AS due_ms FROM app.job
          WHERE kind = 'records.sweep' AND state = 'queued'`
      )[0]?.due_ms;
    expect(await left()).toEqual([1, 0, 0]);
    expect(await due()).toBe(0);
    expect(await sweep(2)).toBe("swept");
    expect(await left()).toEqual([0, 0, 0]);
    expect(await due()).toBe(RECORDS_EVERY_MS);
  });

  // The planner believes the table as small as it was when last looked at, and may then list the batch once for each row.
  it.each(["idempotency_record", "sign_in_limit"] as const)(
    "never takes more than its batch, whatever the database expects of its size: %s",
    async (table) => {
      const caller = (await buyer(kit)).id;
      to(nowUs() + us(ANSWER_KEEP_MS + HOUR));
      while ((await sweep()) === "more");
      const old = (rows: number) =>
        table === "idempotency_record"
          ? kit.sql`
              INSERT INTO app.idempotency_record
              SELECT ${caller}, ${OPERATION}, gen_random_uuid(), decode(repeat('07', 32), 'hex'), 200, '{}',
                     '2020-01-01'::timestamptz + n * interval '1 minute'
              FROM generate_series(1, ${rows}) AS n`
          : kit.sql`
              INSERT INTO app.sign_in_limit
              SELECT 'installation:' || gen_random_uuid(), '2020-01-01', 1, 0, NULL FROM generate_series(1, ${rows})`;
      await old(1);
      await kit.sql`ANALYZE app.${kit.sql(table)}`;
      await old(39);
      const left = async () => (await kit.sql`SELECT 1 FROM app.${kit.sql(table)}`).length;
      const before = await left();
      const runs: [string, number][] = [];
      for (let run = 0; run < 9; run += 1) runs.push([await sweep(5), before - (await left())]);
      expect(runs).toEqual([...[5, 10, 15, 20, 25, 30, 35, 40].map((gone) => ["more", gone]), ["swept", 40]]);
    },
  );
});

describe("the number an invitation names (T13, T21; spec §32)", () => {
  const numberOf = async (id: string) =>
    (await kit.sql<{ phone_e164: string | null }[]>`SELECT phone_e164 FROM app.staff_invitation WHERE id = ${id}`)[0]
      ?.phone_e164;

  it("goes thirty days after it was revoked: its invitee reads it's over until then, then what anyone else does", async () => {
    const at = await shop(kit, zoneId, [categoryId]);
    const invitee = await buyer(kit);
    listed(kit, invitee.phone);
    const invite = async () => {
      const answer = await call(kit, "POST", `/v1/merchants/${at.merchantId}/staff-grants`, at.owner.access, {
        payload: { phone: invitee.phone, role: "cashier", branch_id: at.branchId },
        headers: { "idempotency-key": randomUUID() },
      });
      expect(answer.statusCode, answer.body).toBe(201);
      return answer.json<Json>()["id"] as string;
    };
    const id = await invite();
    const revoked = nowUs();
    expect((await call(kit, "POST", `/v1/staff-grants/${id}/revocation`, at.owner.access)).statusCode).toBe(200);
    const open = await invite();
    const accept = async () => {
      const { access } = await kit.signIn(invitee.phone, kit.installation());
      return (await call(kit, "POST", `/v1/staff-grants/${id}/acceptance`, access)).json<Json>()["code"];
    };
    to(revoked + us(INVITATION_KEEP_MS) - 1n);
    await sweep();
    expect(await numberOf(id)).toBe(invitee.phone);
    expect(await accept()).toBe("STATE_CONFLICT");
    to(revoked + us(INVITATION_KEEP_MS));
    await sweep();
    expect(await numberOf(id)).toBeNull();
    kit.clock.advance(HOUR);
    expect(await accept()).toBe("NOT_FOUND");
    // One still open keeps it, however old.
    expect(await numberOf(open)).toBe(invitee.phone);
    expect(INVITATION_KEEP_MS).toBe(30 * 24 * HOUR);
  });

  it("goes thirty days after its end, and waits for the database's own clock to pass it", async () => {
    const at = await shop(kit, zoneId, [categoryId]);
    const plant = async (created: string, ends: string) => {
      const id = uid("grt");
      const phone = kit.number();
      await kit.sql`
        INSERT INTO app.staff_invitation (id, merchant_id, branch_id, role, phone_e164, phone_suffix, invited_by, ends_at,
                                          created_at)
        VALUES (${id}, ${at.merchantId}, ${at.branchId}, 'cashier', ${phone}, ${phone.slice(-2)}, ${at.owner.id}, ${ends},
                ${created})`;
      return id;
    };
    const today = nowUs();
    const ended = await plant("2026-01-01T08:00:00Z", "2026-02-01T08:00:00Z");
    const ends = BigInt(Date.parse("2026-02-01T08:00:00Z")) * 1000n;
    // By the server's clock it ended long ago too, but the database's is years behind.
    const notYet = await plant("2026-01-01T08:00:00Z", "2126-01-01T08:00:00Z");
    // Back in time, where a job of now can't be.
    await endJobs();
    to(ends + us(INVITATION_KEEP_MS) - 1n);
    await sweep();
    expect(await numberOf(ended)).not.toBeNull();
    to(ends + us(INVITATION_KEEP_MS));
    await sweep();
    expect(await numberOf(ended)).toBeNull();
    to(BigInt(Date.parse("2126-06-01T08:00:00Z")) * 1000n);
    expect(await sweep()).not.toBe("superseded");
    expect(await numberOf(notYet)).not.toBeNull();
    await endJobs();
    to(today);
  });
});

describe("the worker's job (T55)", () => {
  it("is made once, and again after it died; a run that another overtook writes nothing", async () => {
    await endJobs();
    await ensureRecordsSweep(deps);
    await ensureRecordsSweep(deps);
    const open = async () =>
      (await kit.sql`SELECT 1 FROM app.job WHERE kind = 'records.sweep' AND state IN ('queued', 'running')`).length;
    expect(await open()).toBe(1);
    await kit.sql`UPDATE app.job SET run_at = '-infinity' WHERE kind = 'records.sweep' AND state = 'queued'`;
    const job = await claimJob(deps);
    if (job === undefined) throw new Error("records-sweep: no job");
    expect(await sweepRecords(deps, { ...job, claim: job.claim - 1 })).toBe("superseded");
    expect(await sweepRecords(deps, job)).toBe("swept");
    await endJobs();
    expect(await open()).toBe(0);
    await ensureRecordsSweep(deps);
    expect(await open()).toBe(1);
  });

  it("is made and run by the worker when it starts, and its line says no number", async () => {
    const phone = kit.number();
    await kit.askCode(phone, kit.installation());
    kit.clock.advance(HOUR + MINUTE);
    await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    const stop = new AbortController();
    const lines: string[] = [];
    const write = (text: string) => {
      lines.push(text);
      const line = JSON.parse(text) as Json;
      if (line["kind"] === "records.sweep" && line["outcome"] === "swept") stop.abort();
    };
    await runWorker(deps, AbortSignal.any([stop.signal, AbortSignal.timeout(4_000)]), { log: { write }, idleMs: 10 });
    expect(stop.signal.aborted).toBe(true);
    expect(lines.join("")).not.toContain(phone.slice(1));
    expect(await codesOf(phone)).toBe(0);
    expect(await counterOf(`phone:${phone}`)).toBeUndefined();
  });
});
