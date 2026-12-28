// What Mon Bro does by itself and hasn't done (the contract's getStudioServiceHealth, getWorkHealth and
// getStudioOverview's `late_since`; spec §33; T1, T6, T9, T13, T55; docs/plans/stage-6-service-page.md), over HTTP against
// Postgres as `monbro_app`: a job is late half an hour after it was due, if nobody has it in hand, or after it began to
// fail, and no longer is once it's done. One that gave up tries again a day later.
import { randomUUID } from "node:crypto";
import {
  claimJob,
  ensureSecondTries,
  failJob,
  fakeEmbedding,
  finishJob,
  LATE_MS,
  LEASE_MS,
  MAX_ATTEMPTS,
  runWorker,
  waitJob,
  type JobKind,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { call, operator } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";

const kit = makeKit();
const deps: WorkerDeps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const nowMs = () => Number(kit.clock.peek().epochMicroseconds / 1000n);
/** An administrator's session as the clock stands: one lasts fifteen minutes. */
let session = { access: "", until: 0 };
async function admin(): Promise<string> {
  if (nowMs() >= session.until) session = { ...(await operator(kit)), until: nowMs() + 10 * MINUTE };
  return session.access;
}
/** Each test's own jobs are the only ones: every other file's is settled, and nothing it left fails. */
beforeEach(async () => {
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL, last_error = NULL, failing_since = NULL
                WHERE state <> 'done' OR failing_since IS NOT NULL`;
});
const mine: string[] = [];
afterAll(async () => {
  await kit.sql`DELETE FROM app.job WHERE id = ANY (${mine})`;
  await kit.close();
});

const millis = (instant: unknown) => new Date(String(instant)).getTime();

/** A job due `minutes` ago. */
async function due(kind: JobKind, minutes: number, subject: string = randomUUID()): Promise<string> {
  const id = `job_${randomUUID().replaceAll("-", "")}`;
  mine.push(id);
  const at = new Date(nowMs() - minutes * MINUTE).toISOString();
  await kit.sql`
    INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
    VALUES (${id}, ${kind}, ${subject}, 'queued', 0, 0, 0, ${at}, ${at}, ${at})`;
  return id;
}
/** Takes the next due job, which must be `id`. */
async function taken(id: string) {
  const job = await claimJob(deps);
  if (job?.id !== id) throw new Error("another job was due");
  return job;
}
/** Fails the job once, or until it gives up; how it's left. */
async function fails(id: string, options: { until?: "dead"; transient?: boolean } = {}): Promise<string | undefined> {
  for (;;) {
    const state = await failJob(deps, await taken(id), { error: "unexpected", transient: options.transient ?? false });
    if (options.until === undefined || state === "dead") return state;
    kit.clock.advance(10 * MINUTE);
  }
}
const stateOf = async (id: string) =>
  (await kit.sql<{ state: string; attempts: number }[]>`SELECT state, attempts FROM app.job WHERE id = ${id}`)[0];

async function late(): Promise<Json[]> {
  const answer = await call(kit, "GET", "/v1/studio/service-health", await admin());
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>()["late"] as Json[];
}
/** What everyone may ask, and the overview's line, which always agree with the page. */
async function agrees(): Promise<Json[]> {
  const works = await late();
  const outside = await kit.app.inject({ method: "GET", url: "/v1/health/work" });
  expect(outside.statusCode).toBe(works.length === 0 ? 200 : 503);
  if (works.length > 0) expect(outside.body).toBe("");
  else expect(Object.keys(outside.json<Json>())).toEqual(["status", "server_time"]);
  const overview = (await call(kit, "GET", "/v1/studio/overview", await admin())).json<Json>();
  expect(overview["late_since"]).toBe(works[0]?.["since"]);
  return works;
}

describe("what's late", () => {
  it("is what was due half an hour ago and nobody has taken, the oldest first, by what's missed", async () => {
    await due("payment.follow", 5);
    await due("campaign.close", 20);
    expect(await agrees()).toEqual([]);
    const now = nowMs();
    await due("refund.follow", 40);
    await due("refund.follow", 90);
    await due("money_recovery.end", 35);
    await due("branch_photo.derive", 31);
    const works = await agrees();
    expect(works).toEqual([
      { work: "refunds", waiting: 3, since: expect.any(String) as string },
      { work: "photos", waiting: 1, since: expect.any(String) as string },
    ]);
    expect(Math.abs(millis(works[0]?.["since"]) - (now - 90 * MINUTE))).toBeLessThan(5_000);
    expect(Math.abs(millis(works[1]?.["since"]) - (now - 31 * MINUTE))).toBeLessThan(5_000);
  });

  it("isn't what a worker has in hand, until its lease ends", async () => {
    const id = await due("statements.fetch", 120);
    await taken(id);
    expect(await agrees()).toEqual([]);
    kit.clock.advance(LEASE_MS + 1_000);
    expect(await agrees()).toMatchObject([{ work: "statements", waiting: 1 }]);
  });

  it("is what has failed for half an hour, since its first failure, whether it tries again or gave up", async () => {
    const id = await due("payouts.prepare", 0);
    const first = nowMs();
    await fails(id, { transient: true });
    expect(await agrees()).toEqual([]);
    kit.clock.advance(LATE_MS - 10 * MINUTE);
    await fails(id, { transient: true });
    expect(await agrees()).toEqual([]);
    kit.clock.advance(10 * MINUTE);
    const works = await agrees();
    expect(works).toMatchObject([{ work: "payouts", waiting: 1 }]);
    expect(Math.abs(millis(works[0]?.["since"]) - first)).toBeLessThan(5_000);
    // Done at last: nothing waits.
    kit.clock.advance(20 * MINUTE);
    const job = await taken(id);
    expect(await kit.sql.begin(async (tx) => finishJob(tx, job, await kit.clock.sample(tx)))).toBe(true);
    expect(await agrees()).toEqual([]);
  });

  it("is what keeps stopping the worker that takes it", async () => {
    const id = await due("branch_photo.derive", 0);
    for (let stop = 0; stop < 8; stop += 1) {
      await taken(id);
      kit.clock.advance(LEASE_MS);
    }
    await taken(id);
    expect(await agrees()).toMatchObject([{ work: "photos", waiting: 1 }]);
  });

  it("counts one subject once, whichever of its jobs gave up, and none once a later one is done", async () => {
    const subject = randomUUID();
    const first = await due("upload.retention", 0, subject);
    expect(await fails(first, { until: "dead" })).toBe("dead");
    kit.clock.advance(MINUTE);
    // The hourly look makes it again: until it has done its work once, the first one's failure stands.
    const next = await due("upload.retention", 0, subject);
    expect(await agrees()).toMatchObject([{ work: "cleanup", waiting: 1 }]);
    await fails(next);
    kit.clock.advance(LATE_MS + MINUTE);
    expect(await agrees()).toMatchObject([{ work: "cleanup", waiting: 1 }]);
    const job = await taken(next);
    await kit.sql.begin(async (tx) => waitJob(tx, job, await kit.clock.sample(tx), 24 * 60 * MINUTE));
    expect(await agrees()).toEqual([]);
  });

  it("counts one subject once, whichever kinds of its work wait", async () => {
    const [image, another] = [randomUUID(), randomUUID()];
    await due("catalog_image.derive", 50, image);
    await due("catalog_image.withdraw", 40, image);
    await due("branch_photo.derive", 35, another);
    expect(await agrees()).toMatchObject([{ work: "photos", waiting: 2 }]);
  });

  it("is what waits for someone who doesn't answer, since the first silence, until they do", async () => {
    const id = await due("payout.follow", 0);
    const first = nowMs();
    const waits = async (heard: "well" | "silence" | "not_asked") => {
      const job = await taken(id);
      await kit.sql.begin(async (tx) => waitJob(tx, job, await kit.clock.sample(tx), 10 * MINUTE, heard));
      kit.clock.advance(10 * MINUTE);
    };
    await waits("silence");
    await waits("silence");
    expect(await agrees()).toEqual([]);
    await waits("silence");
    // Somebody asked meanwhile, so it didn't: it has still heard nothing.
    await waits("not_asked");
    const works = await agrees();
    expect(works).toMatchObject([{ work: "payouts", waiting: 1 }]);
    expect(Math.abs(millis(works[0]?.["since"]) - first)).toBeLessThan(5_000);
    await waits("well");
    expect(await agrees()).toEqual([]);
    await waits("not_asked");
    expect(await agrees()).toEqual([]);
  });

  it("isn't what the worker before this one ended or put back to wait, which leaves the failure's hour behind", async () => {
    const [ended, waiting] = [await due("refund.follow", 0), await due("payment.follow", 0)];
    const hours = new Date(nowMs() - 120 * MINUTE).toISOString();
    const later = new Date(nowMs() + 120 * MINUTE).toISOString();
    await kit.sql`UPDATE app.job SET failing_since = ${hours}, last_error = 'unexpected' WHERE id = ANY (${[ended, waiting]})`;
    expect(await agrees()).toMatchObject([
      { work: "payments", waiting: 1 },
      { work: "refunds", waiting: 1 },
    ]);
    await kit.sql`UPDATE app.job SET state = 'done', last_error = NULL WHERE id = ${ended}`;
    await kit.sql`UPDATE app.job SET run_at = ${later}, last_error = NULL WHERE id = ${waiting}`;
    expect(await agrees()).toEqual([]);
  });

  it("leaves out an evaluation of the models, which nobody waits for but whoever asked", async () => {
    await due("ai.evaluate", 600);
    expect(await agrees()).toEqual([]);
  });
});

describe("a job that gave up (T55)", () => {
  it("has another round of tries a day later, and is late meanwhile", async () => {
    const id = await due("price_alert.match", 0);
    expect(await fails(id, { until: "dead" })).toBe("dead");
    kit.clock.advance(DAY - MINUTE);
    await ensureSecondTries(deps);
    expect(await stateOf(id)).toMatchObject({ state: "dead", attempts: MAX_ATTEMPTS });
    expect(await agrees()).toMatchObject([{ work: "alerts", waiting: 1 }]);
    kit.clock.advance(MINUTE);
    await ensureSecondTries(deps);
    expect(await stateOf(id)).toMatchObject({ state: "queued", attempts: 0 });
    // Still the same failure, until it's done.
    expect(await agrees()).toMatchObject([{ work: "alerts", waiting: 1 }]);
    expect(await fails(id, { until: "dead" })).toBe("dead");
    kit.clock.advance(DAY);
    await ensureSecondTries(deps);
    const job = await taken(id);
    await kit.sql.begin(async (tx) => finishJob(tx, job, await kit.clock.sample(tx)));
    expect(await agrees()).toEqual([]);
  });

  it("has it from the worker, which looks each hour, even when the one before this gave it up and kept no hour", async () => {
    const id = await due("branch_photo.derive", 0);
    expect(await fails(id, { until: "dead" })).toBe("dead");
    await kit.sql`UPDATE app.job SET failing_since = NULL WHERE id = ${id}`;
    kit.clock.advance(DAY);
    const before = (await kit.sql<{ id: string }[]>`SELECT id FROM app.job`).map((job) => job.id);
    const stop = new AbortController();
    const lines: Json[] = [];
    const write = (text: string) => {
      const line = JSON.parse(text) as Json;
      lines.push(line);
      if (line["kind"] === "branch_photo.derive") stop.abort();
    };
    await runWorker(deps, AbortSignal.any([stop.signal, AbortSignal.timeout(4_000)]), { log: { write }, idleMs: 10 });
    expect(lines.filter((line) => line["kind"] === "branch_photo.derive")).not.toEqual([]);
    expect(await stateOf(id)).not.toMatchObject({ state: "dead" });
    // The recurring jobs that its looks made.
    await kit.sql`DELETE FROM app.job WHERE NOT id = ANY (${before})`;
  });

  it("has none when another was made since for the same subject, or when it's an evaluation", async () => {
    const subject = randomUUID();
    const old = await due("branch_photo.derive", 0, subject);
    await fails(old, { until: "dead" });
    const evaluation = await due("ai.evaluate", 0);
    await fails(evaluation, { until: "dead" });
    kit.clock.advance(MINUTE);
    const next = await due("branch_photo.derive", 0, subject);
    kit.clock.advance(DAY);
    await ensureSecondTries(deps);
    expect(await stateOf(old)).toMatchObject({ state: "dead" });
    const job = await taken(next);
    await kit.sql.begin(async (tx) => finishJob(tx, job, await kit.clock.sample(tx)));
    await ensureSecondTries(deps);
    expect([await stateOf(old), await stateOf(evaluation)]).toMatchObject([{ state: "dead" }, { state: "dead" }]);
  });
});

describe("who may read it (T6, T9)", () => {
  it("is an administrator alone, and the overview says nothing of it to anyone else", async () => {
    await due("payment.follow", 60);
    for (const role of ["support", "finance"] as const) {
      const { access } = await operator(kit, role);
      expect((await call(kit, "GET", "/v1/studio/service-health", access)).statusCode).toBe(403);
      expect((await call(kit, "GET", "/v1/studio/overview", access)).json<Json>()).not.toHaveProperty("late_since");
    }
    expect((await call(kit, "GET", "/v1/studio/service-health", undefined)).statusCode).toBe(401);
    expect(await agrees()).toEqual([{ work: "payments", waiting: 1, since: expect.any(String) as string }]);
  });
});
