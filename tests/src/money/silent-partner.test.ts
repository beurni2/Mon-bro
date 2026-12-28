// A partner that stays silent holds nobody else up (spec §15, §31; T35, T41, T55; F15;
// docs/plans/stage-6-partner-heard.md section 1): what asks it about money going back, a shop's account or a statement
// waits in its own few places, while the next payment is confirmed and the worker's other work goes on.
import { randomUUID } from "node:crypto";
import { ASKERS_AT_ONCE, fakeEmbedding, runWorker } from "@monbro/api/testing";
import { afterAll, beforeAll, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { people } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { paid, SECOND, trialOn } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
/** As many connections as the worker has (`WORKER_LINK`). */
const its = appSql(4);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await Promise.all([its.end({ timeout: 5 }), sql.end({ timeout: 5 })]);
});

it(
  "a partner silent about refunds holds up neither a payment nor the other work",
  trialOn(sql)(async (world) => {
    // One refund more than the places for the partner's other questions.
    const sales: Awaited<ReturnType<typeof paid>>[] = [];
    while (sales.length <= ASKERS_AT_ONCE) sales.push(await paid(world));
    for (const sale of sales) await sale.end("seller_cancelled");
    const theirs = { ...world.partner };
    const [full, speaks] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()];
    let [waiting, most] = [0, 0];
    world.partner.requestRefund = async (instruction) => {
      waiting += 1;
      most = Math.max(most, waiting);
      if (waiting === ASKERS_AT_ONCE) full.resolve(undefined);
      await speaks.promise;
      waiting -= 1;
      return theirs.requestRefund(instruction);
    };
    const order = await world.order();
    const { clock, storage, partner } = world;
    const stop = new AbortController();
    const other = `job_${randomUUID().replaceAll("-", "")}`;
    const done = Promise.withResolvers<undefined>();
    const write = (line: string) => {
      if (line.includes(other)) done.resolve(undefined);
    };
    const deps = { sql: its, clock, storage, embedding: fakeEmbedding(), partner };
    const working = runWorker(deps, stop.signal, { log: { write }, idleMs: 10 });
    await full.promise;

    // Someone pays, and something else comes due, while the partner says nothing of the refunds.
    await world.start(order);
    const [due] = await sql<[{ at: Date }]>`SELECT max(run_at) AS at FROM app.job WHERE kind = 'refund.follow'`;
    await sql`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${other}, 'campaign.place', 'par_nobody', 'queued', 0, 0, 0, ${due.at}, ${due.at}, ${due.at})`;
    await done.promise;
    while (!(await world.payment(order)).pays) {
      world.clock.advance(5 * SECOND);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(waiting).toBe(ASKERS_AT_ONCE);

    speaks.resolve(undefined);
    stop.abort();
    await working;
    expect([waiting, most]).toEqual([0, ASKERS_AT_ONCE]);
    // What the partner did then: the worker hears it, and the books are the partner's.
    await world.work();
  }),
);
