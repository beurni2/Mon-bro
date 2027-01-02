// « Signaler » a Plan d'achat, and what an administrator decides about it (reportBuyingPlan and decideStudioBuyingPlan;
// B33, S05; spec §19; T1, T6, T7, T12, T13, T24, T46, T54; FQ186; docs/plans/stage-7-api.md sections 4, 7 and 10), over
// HTTP against Postgres as `monbro_app`.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { Buying, but, planOf, refused } from "./buying.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const buying = new Buying(counter);
/** An administrator, Ben's plan, and two people who find it, one of them in it. */
let admin: { access: string; id: string };
let ben: Person;
let awa: Person;
let koffi: Person;
let id: string;

beforeAll(() => buying.setUp());
beforeEach(async () => {
  admin = await operator(kit);
  [ben, awa, koffi] = [await buying.person(), await buying.person("Awa"), await buying.person("Koffi")];
  id = idOf(planOf(await buying.started(ben)));
  await buying.joined(id, awa);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const NOT_THERE = [404, "NOT_FOUND"];
const TOO_LATE = [409, "STATE_CONFLICT"];

const report = (who: Who, plan = id, body: Json = { reason: "spam" }, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/buying-plans/${plan}/reports`, who?.access, { payload: body, headers: keyed(key) });
const reported = async (who: Who, plan = id, body?: Json): Promise<string> => idOf(made(await report(who, plan, body)));
const page = async (plan = id, who: { access: string } = admin): Promise<Json> => {
  const answer = await call(kit, "GET", `/v1/studio/buying-plans/${plan}`, who.access);
  if (answer.statusCode !== 200) throw new Error(`reports: answered ${answer.body}`);
  return answer.json<Json>();
};
interface Decides {
  readonly outcome?: "kept" | "removed";
  readonly reports: readonly string[];
  readonly version?: number | null;
  readonly who?: { access: string } | undefined;
  readonly key?: string | null;
  readonly plan?: string;
}
/** An administrator's decision, with the version the page says, unless it's given; null for none. */
async function decide({ outcome = "kept", reports, version, who = admin, key = randomUUID(), plan = id }: Decides) {
  const read = version === undefined ? ((await page(plan))["version"] as number) : version;
  return call(kit, "POST", `/v1/studio/buying-plans/${plan}/decisions`, who.access, {
    payload: { outcome, report_ids: [...reports], reason: "Lu avec l’équipe" },
    headers: { ...keyed(key), ...(read === null ? {} : { "if-match": `"${String(read)}"` }) },
  });
}
const events = (type: string) => kit.sql`
  SELECT aggregate_version AS version, payload FROM app.outbox_event
  WHERE aggregate_id = ${id} AND event_type = ${type} ORDER BY occurred_at`;
const audited = () => kit.sql`
  SELECT actor_id, action, reason FROM app.audit_event WHERE target_type = 'buying_plan' AND target_id = ${id}
  ORDER BY occurred_at`;
/** The plan as everyone reads it, whoever started it, and somebody in it. */
const readBy = async (): Promise<Json[]> => {
  const read = [await buying.page(id), await buying.of(id, ben), await buying.of(id, awa)];
  return read.map((one) => but(one, "server_time"));
};

describe("reporting one (reportBuyingPlan; B33)", () => {
  it("answers its receipt and changes nothing anybody reads", async () => {
    const before = await readBy();
    const receipt = made(await report(koffi, id, { reason: "other", note: "Ce n’est pas une télé" }));
    expect(receipt).toEqual({ id: receipt["id"], received_at: buying.now() });
    expect(await readBy()).toEqual(before);
    expect(await events("buying_plan.reported")).toEqual([
      { version: 1, payload: { buying_plan_id: id, report_id: receipt["id"] } },
    ]);
    // Nor does any event say who reported it.
    expect(await kit.sql`SELECT 1 FROM app.outbox_event WHERE payload::text LIKE ${`%${koffi.id}%`}`).toEqual([]);
  });

  it("counts once while it waits, whatever is said the second time", async () => {
    const key = randomUUID();
    const first = made(await report(koffi, id, { reason: "spam" }, key));
    kit.clock.advance(60_000);
    expect(made(await report(koffi, id, { reason: "spam" }, key))).toEqual(first);
    expect(made(await report(koffi, id, { reason: "abusive", note: "Encore" }))).toEqual(first);
    expect(refused(await report(koffi, id, { reason: "abusive" }, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await page()).toMatchObject({ open_reports: 1, reports: [{ id: first["id"], reason: "spam" }], version: 2 });
    expect(await events("buying_plan.reported")).toHaveLength(1);
    // Somebody else's is another one.
    expect(await reported(awa)).not.toBe(first["id"]);
    expect(await page()).toMatchObject({ open_reports: 2, version: 3 });
  });

  it("is anyone's who's signed in, a shop's owner too, but never its creator's", async () => {
    const at = await counter.seller(buying.zones[0] ?? "", 2);
    await reported(at.owner);
    expect(refused(await report(undefined))).toEqual([401, "UNAUTHENTICATED"]);
    expect(refused(await report(ben))).toEqual([403, "FORBIDDEN"]);
    expect(refused(await report(koffi, "pa_unknown"))).toEqual(NOT_THERE);
    expect(refused(await report(koffi, id, undefined, null))).toEqual([
      422,
      "INVALID_REQUEST",
      { param: "Idempotency-Key" },
    ]);
    expect(refused(await report(koffi, "pa_unknown", undefined, null))).toEqual(NOT_THERE);
  });

  it("takes one that ended; and one removed is there only for those in it, too late", async () => {
    made(await buying.close(id, ben));
    const key = randomUUID();
    const first = made(await report(koffi, id, { reason: "spam" }, key));
    made(await decide({ outcome: "removed", reports: [first["id"] as string] }));
    expect(refused(await report(awa))).toEqual(TOO_LATE);
    const stranger = await buying.person("Mariam");
    for (const who of [stranger, koffi]) expect(refused(await report(who))).toEqual(NOT_THERE);
    // Sent again after all that, theirs answers what it did.
    expect(made(await report(koffi, id, { reason: "spam" }, key))).toEqual(first);
  });

  it("is made twenty times in ten minutes at most, counted before anything is looked up", async () => {
    const key = randomUUID();
    const first = made(await report(koffi, id, { reason: "spam" }, key));
    for (let more = 1; more < 20; more += 1) expect(refused(await report(koffi, "pa_unknown"))).toEqual(NOT_THERE);
    for (const plan of ["pa_unknown", id])
      expect(refused(await report(koffi, plan))).toEqual([429, "RATE_LIMITED", { retry_after_seconds: 600 }]);
    // What was answered already is answered again.
    expect(made(await report(koffi, id, { reason: "spam" }, key))).toEqual(first);
    kit.clock.advance(600_000);
    expect(refused(await report(koffi, "pa_unknown"))).toEqual(NOT_THERE);
  });
});

describe("keeping it or removing it (decideStudioBuyingPlan; S05; FQ186)", () => {
  it("keeps it as it is, settles the reports named, and lets somebody report it again", async () => {
    const [one, two] = [await reported(koffi), await reported(awa, id, { reason: "abusive" })];
    const before = await readBy();
    const kept = made(await decide({ reports: [one] }));
    expect(kept).toEqual({
      ...(await page()),
      open_reports: 1,
      // The one that waits, then the one it settled.
      reports: [
        { id: two, state: "open", reason: "abusive", received_at: expect.any(String) as string },
        { id: one, state: "decided", reason: "spam", received_at: expect.any(String) as string },
      ],
      decisions: [
        {
          id: expect.any(String) as string,
          outcome: "kept",
          reason: "Lu avec l’équipe",
          by: { user_id: admin.id },
          decided_at: buying.now(),
          reports_decided: 1,
        },
      ],
      // Two reports and a decision since it was published.
      version: 4,
    });
    expect(await readBy()).toEqual(before);
    expect(await audited()).toEqual([
      { actor_id: admin.id, action: "buying_plan_reports.keep", reason: "Lu avec l’équipe" },
    ]);
    expect(await events("buying_plan.removed")).toEqual([]);
    expect(await reported(koffi)).not.toBe(one);
  });

  it("removes it for everyone but those in it, settles every report, and is final", async () => {
    const [one] = [await reported(koffi), await reported(awa)];
    const offered = await page();
    const key = randomUUID();
    const gone = made(await decide({ outcome: "removed", reports: [one], key }));
    expect(gone).toMatchObject({
      state: "removed",
      ended_at: buying.now(),
      takes_members: false,
      // Two are still in it, and its name isn't shown any more.
      interested: offered["interested"],
      open_reports: 0,
      reports: [{ state: "decided" }, { state: "decided" }],
      decisions: [{ outcome: "removed", reports_decided: 2 }],
      version: 4,
    });
    expect(gone).not.toHaveProperty("creator_name");
    expect(refused(await buying.read(id))).toEqual(NOT_THERE);
    expect(refused(await buying.mine(id, koffi))).toEqual(NOT_THERE);
    for (const who of [ben, awa]) {
      const mine = planOf(await buying.of(id, who));
      expect(mine).toMatchObject({ state: "removed", takes_members: false });
      // Never why, nor who said so (FQ186).
      for (const word of ["équipe", "spam", koffi.id, admin.id]) expect(JSON.stringify(mine)).not.toContain(word);
    }
    expect(refused(await buying.close(id, ben))).toEqual(TOO_LATE);
    expect(await events("buying_plan.removed")).toEqual([{ version: 3, payload: { buying_plan_id: id } }]);
    expect(await audited()).toEqual([{ actor_id: admin.id, action: "buying_plan.remove", reason: "Lu avec l’équipe" }]);
    // Once: the same key answers it again, another finds nothing that waits.
    expect(made(await decide({ outcome: "removed", reports: [one], key, version: 3 }))).toEqual(gone);
    expect(refused(await decide({ outcome: "removed", reports: [one] }))).toEqual(TOO_LATE);
  });

  it("leaves when it had ended, by its creator or by its last moment", async () => {
    made(await buying.close(id, ben));
    const closed = buying.now();
    kit.clock.advance(60_000);
    expect(made(await decide({ outcome: "removed", reports: [await reported(koffi)] }))).toMatchObject({
      state: "removed",
      ended_at: closed,
    });
    const other = idOf(planOf(await buying.started(ben)));
    const last = (await buying.page(other))["ends_at"] as string;
    kit.clock.set(new Date(Date.parse(last) + 60_000).toISOString());
    admin = await operator(kit);
    const waits = await reported(await counter.again(koffi), other);
    expect(made(await decide({ outcome: "removed", reports: [waits], plan: other }))).toMatchObject({ ended_at: last });
  });

  it("asks that a report waits, among those named, and for the page as it stands", async () => {
    const other = idOf(planOf(await buying.started(awa, { creator_name: "Awa" })));
    const [one, elsewhere] = [await reported(koffi), await reported(koffi, other)];
    for (const outcome of ["kept", "removed"] as const) {
      for (const reports of [["pap_unknown"], [elsewhere], [one, elsewhere]])
        expect(refused(await decide({ outcome, reports }))).toEqual(TOO_LATE);
      expect(refused(await decide({ outcome, reports: [one], version: 1 }))).toEqual([
        409,
        "VERSION_CONFLICT",
        { current_version: 2 },
      ]);
    }
    made(await decide({ reports: [one] }));
    // Nothing waits any more.
    expect(refused(await decide({ outcome: "removed", reports: [one] }))).toEqual(TOO_LATE);
    expect(await buying.page(id)).toMatchObject({ state: "open" });
    // One that's gone, though nobody decided it, is never decided: its report waits for good.
    await buying.removed(other);
    for (const outcome of ["kept", "removed"] as const)
      expect(refused(await decide({ outcome, reports: [elsewhere], plan: other }))).toEqual(TOO_LATE);
  });

  it("is an administrator's alone, with a key and a version", async () => {
    const one = await reported(koffi);
    const its = { reports: [one], version: 2 };
    for (const role of ["support", "finance"] as const)
      expect(refused(await decide({ ...its, who: await operator(kit, role) }))).toEqual([403, "FORBIDDEN"]);
    expect(refused(await decide({ ...its, who: koffi }))).toEqual([403, "FORBIDDEN"]);
    expect(refused(await decide({ ...its, plan: "pa_unknown" }))).toEqual(NOT_THERE);
    expect(refused(await decide({ ...its, key: null }))).toEqual([
      422,
      "INVALID_REQUEST",
      { param: "Idempotency-Key" },
    ]);
    expect(refused(await decide({ ...its, version: null }))).toEqual([422, "INVALID_REQUEST", { param: "If-Match" }]);
    for (const wrong of [{ key: null }, { version: null }])
      expect(refused(await decide({ ...its, ...wrong, plan: "pa_unknown" }))).toEqual(NOT_THERE);
    expect(await audited()).toEqual([]);
  });
});

describe("at once (T24)", () => {
  const held = (tx: TransactionSql) => tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR UPDATE`;
  const codes = (answers: readonly LightMyRequestResponse[]) => answers.map((answer) => answer.statusCode).sort();

  it("keeps one report of somebody who sends two", async () => {
    const two = await counter.inTurn(
      held,
      () => report(koffi),
      () => report(koffi, id, { reason: "abusive" }),
    );
    const [one, other] = two.map((answer) => idOf(made(answer)));
    expect(one).toBe(other);
    expect(await page()).toMatchObject({ open_reports: 1, version: 2 });
  });

  it("lets one of two administrators decide, and the other reads it again", async () => {
    const its = { reports: [await reported(koffi)], version: 2 };
    const second = await operator(kit);
    const two = await counter.inTurn(
      held,
      () => decide(its),
      () => decide({ ...its, outcome: "removed", who: second }),
    );
    expect(codes(two)).toEqual([201, 409]);
    expect(refused(two.find((answer) => answer.statusCode === 409) as LightMyRequestResponse)).toEqual([
      409,
      "VERSION_CONFLICT",
      { current_version: 3 },
    ]);
  });

  it("decides nothing about a report that came after what was read, and a report after a removal finds nothing", async () => {
    const one = await reported(koffi);
    // The report first, held open while the decision waits for it.
    let deciding: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`
        INSERT INTO app.buying_plan_report (id, buying_plan_id, user_id, reason, created_at)
        VALUES (${`pap_${randomUUID()}`}, ${id}, ${awa.id}, 'abusive', ${buying.now()})`;
      deciding = decide({ outcome: "removed", reports: [one], version: 2 });
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    expect(refused((await deciding) as LightMyRequestResponse)).toEqual([
      409,
      "VERSION_CONFLICT",
      { current_version: 3 },
    ]);
    // The removal first, held open while somebody who isn't in it reports it.
    const mariam = await buying.person("Mariam");
    let late: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`UPDATE app.buying_plan SET state = 'removed', ended_at = ${buying.now()} WHERE id = ${id}`;
      late = report(mariam);
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    expect(refused((await late) as LightMyRequestResponse)).toEqual(NOT_THERE);
  });
});
